/**
 * 应用装配（app 层，PLAN-000 §2 帧循环）：
 *   Rust 光标样本 → PetBrain（域层）→ 渲染器（占位形象或 rig 形象）→ 命中测试 → 点击穿透
 * 这一层负责一切 IO：Tauri 事件与命令、Pixi、单调时钟、随机种子。
 */
import { Application, Assets, Text } from 'pixi.js';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ClickThroughPolicy } from '../domain/hit/clickThroughPolicy';
import { hitAny } from '../domain/hit/hitTest';
import { toLocal, type PointerSample } from '../domain/input/pointer';
import { PetBrain } from '../domain/pet/petBrain';
import type { PetEvent } from '../domain/state/petState';
import type { RawKey } from '../domain/input/normalizer';
import { SeededRng } from '../domain/ports/rng';
import { PlaceholderRenderer } from '../renderer/placeholderRenderer';
import type { PetRenderer } from '../renderer/petRenderer';
import { bundledSkins, RigRenderer } from '../renderer/rigRenderer';
import { parseSkin, PLACEHOLDER_SKIN, SkinRegistry } from '../rig/skinRegistry';
import { formatHeartbeat, HEARTBEAT_SCHEDULE_MS } from './heartbeat';
import { parseDiagFlags } from './diagFlags';
import { decodeDataUrl, opaqueStats } from './snapshot';

/** 经 Rust 命令切换穿透：Windows 上会在 tao 重算样式后重新隐藏 Alt-Tab（REQ-SHELL-004） */
let noClickThrough = false; // 诊断开关 noclick（T001-28）
const setClickThrough = (ignore: boolean) =>
  noClickThrough ? Promise.resolve() : invoke<void>('set_click_through', { ignore });

/** 与 src-tauri/src/shell.rs 的 SettingsSnapshot 对应 */
interface SettingsSnapshot {
  readonly scale: number;
  readonly visible: boolean;
  readonly alwaysOnTop: boolean;
  readonly privacyMode: boolean;
  readonly skin: string;
}

export async function startPet(root: HTMLElement): Promise<void> {
  const win = getCurrentWebviewWindow();
  // 诊断实验开关（T001-28，环境变量 MEIMEI_DIAG；平时为空）
  const diag = parseDiagFlags(await invoke<string | null>('get_diag_flags').catch(() => null));
  noClickThrough = diag.has('noclick');
  if (diag.size > 0) {
    void invoke('log_frontend_info', { message: `诊断开关：${[...diag].join(',')}` }).catch(
      () => undefined,
    );
  }
  if (diag.has('dom')) {
    const box = document.createElement('div');
    box.textContent = 'DOM 可见';
    box.style.cssText =
      'position:fixed;left:8px;top:8px;width:120px;height:60px;background:rgba(220,0,0,.8);color:#fff;font:14px sans-serif;z-index:10';
    document.body.appendChild(box);
  }
  if (diag.has('polyfill')) await import('pixi.js/unsafe-eval');
  if (diag.has('bitmap')) Assets.setPreferences({ preferCreateImageBitmap: true });
  // 诊断（T001-28）：形象贴图解码后的实际像素——判断是「图片没解出来」还是「上传到 GPU 后丢了」
  const probeTexture = (rig: RigRenderer, id: string) => {
    const t = rig.textureInfo('body');
    if (!t) return;
    let detail = '';
    try {
      const c = document.createElement('canvas');
      c.width = t.width;
      c.height = t.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(t.resource as CanvasImageSource, 0, 0);
      const st = opaqueStats(ctx.getImageData(0, 0, t.width, t.height).data, t.width, t.height);
      detail = `解码后不透明 ${st.opaque}/${st.total}`;
    } catch (err) {
      detail = `读取像素失败：${String(err)}`;
    }
    const kind =
      (t.resource as { constructor?: { name?: string } } | null)?.constructor?.name ??
      typeof t.resource;
    void invoke('log_frontend_info', {
      message: `形象 ${id} 贴图 body：${t.width}×${t.height} 资源=${kind} mipmap=${t.mipmaps} ${detail}`,
    }).catch(() => undefined);
  };
  const app = new Application();
  await app.init({
    backgroundAlpha: diag.has('opaque') ? 1 : 0,
    background: 0xffffff,
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio,
    preserveDrawingBuffer: diag.has('preserve'),
    ...(diag.has('canvas') ? { preference: 'canvas' as const } : {}),
  });
  root.appendChild(app.canvas);
  let contextLost = false;
  app.canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    void invoke('log_frontend_error', { message: 'WebGL 上下文丢失' }).catch(() => undefined);
  });

  let renderer: PetRenderer = new PlaceholderRenderer();
  app.stage.addChild(renderer.root);

  const hud = new Text({ text: '', style: { fontSize: 12, fill: 0x222222 } });
  hud.position.set(8, 8);
  if (import.meta.env.DEV) app.stage.addChild(hud);

  const brain = new PetBrain(
    new SeededRng(Date.now() >>> 0),
    () => renderer.headGeometry(),
    () => renderer.keyboardAnchor(),
  );
  const platform = navigator.userAgent.includes('Mac') ? 'macos' : 'windows';
  const policy = new ClickThroughPolicy();
  await setClickThrough(true);

  let latest: PointerSample | null = null;
  let loggedSamples = 0;
  await listen<PointerSample>('pointer', (e) => {
    latest = e.payload;
    // 诊断（T001-28）：记录最先收到的 3 个光标样本原始值（只有坐标，不含按键）
    if (loggedSamples < 3) {
      loggedSamples += 1;
      void invoke('log_frontend_info', { message: `光标样本 ${JSON.stringify(e.payload)}` }).catch(
        () => undefined,
      );
    }
  });

  // 形象切换（REQ-SHELL-019、ADR-0008）：新形象加载完成前继续显示旧的；加载失败回退到占位形象
  const registry = new SkinRegistry(bundledSkins().map(parseSkin));
  let skinId = PLACEHOLDER_SKIN;
  let loadToken = 0;
  const switchSkin = async (wanted: string) => {
    const id = registry.resolve(wanted);
    if (id === skinId) return;
    const token = ++loadToken;
    let next: PetRenderer;
    try {
      if (id === PLACEHOLDER_SKIN) {
        next = new PlaceholderRenderer();
      } else {
        const rig = await RigRenderer.load(id, {
          mipmaps: !diag.has('nomip'),
          inline: diag.has('inline'),
        });
        probeTexture(rig, id);
        next = rig;
      }
    } catch (err) {
      console.error(err);
      void invoke('log_frontend_error', {
        message: `形象 ${id} 加载失败，回退占位形象：${err instanceof Error ? err.message : String(err)}`,
      }).catch(() => undefined);
      next = new PlaceholderRenderer();
    }
    if (token !== loadToken) {
      next.destroy(); // 加载期间又切换了别的形象
      return;
    }
    next.setScale(scale);
    app.stage.addChildAt(next.root, 0);
    app.stage.removeChild(renderer.root);
    renderer.destroy();
    renderer = next;
    skinId = id;
    app.ticker.start();
  };

  // 设置：缩放（REQ-SHELL-014）、显示/隐藏（REQ-SHELL-013）、形象（REQ-SHELL-019）
  const pending: PetEvent[] = [];
  let visible = true;
  let scale = 1;
  let privacy = false;
  const applySettings = (s: SettingsSnapshot) => {
    scale = s.scale;
    privacy = s.privacyMode;
    renderer.setScale(s.scale);
    void switchSkin(s.skin);
    if (s.visible !== visible) {
      visible = s.visible;
      pending.push({ type: s.visible ? 'show' : 'hide' });
      app.ticker.start(); // 让状态机处理事件；隐藏后由 frameCap 0 停下
    }
  };
  applySettings(await invoke<SettingsSnapshot>('get_settings'));
  await listen<SettingsSnapshot>('settings-changed', (e) => applySettings(e.payload));

  // 全局按键（Rust 只发物理键名和方向）。隐藏时 ticker 停止，队列设上限防止堆积；
  // 被丢弃的抬起事件由 InputNormalizer 的抬起保护兜底
  const keys: RawKey[] = [];
  await listen<RawKey>('key', (e) => {
    keys.push(e.payload);
    if (keys.length > 64) keys.shift();
  });

  // 按住鼠标键 = 拖拽，不是抚摸（AC-F3-001-c）。原生拖拽期间收不到 pointerup，
  // 所以在恢复穿透（光标离开煤煤）时也会复位。
  let buttonsDown = false;
  app.canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || policy.clickThrough) return;
    buttonsDown = true;
    void win.startDragging();
  });
  for (const type of ['pointerup', 'pointercancel', 'blur'] as const) {
    window.addEventListener(type, () => (buttonsDown = false));
  }

  let frames = 0;
  let lastMode = '';
  let lastParams: Record<string, number> = {};
  app.ticker.add(() => {
    frames += 1;
    const now = performance.now();
    const out = brain.tick(now, {
      pointer: latest,
      events: pending.splice(0),
      buttonsDown,
      scale,
      keys: keys.splice(0),
      privacy,
      platform,
    });

    for (const effect of out.effects) {
      if (effect.type !== 'frameCap') continue;
      // Pixi 的 maxFPS = 0 表示「不限速」，所以上限为 0（隐藏）时直接停掉 ticker
      if (effect.fps === 0) app.ticker.stop();
      else app.ticker.maxFPS = effect.fps;
    }
    lastMode = out.mode;
    lastParams = out.params;
    renderer.apply(out.params, out.particles, now);

    if (latest) {
      const cmd = policy.update(hitAny(renderer.hitShapes(), toLocal(latest)), now);
      if (cmd !== null) void setClickThrough(cmd).catch(() => undefined);
      if (cmd === true) buttonsDown = false;
    }

    if (import.meta.env.DEV) {
      hud.text = `状态: ${out.mode}  穿透: ${policy.clickThrough ? '是' : '否'}  yaw ${out.params.headYaw.toFixed(2)}  pitch ${out.params.headPitch.toFixed(2)}`;
    }
  });

  // 诊断心跳（T001-28）：前 30 秒定时记录运行状态（不含按键）
  const started = performance.now();
  for (const at of HEARTBEAT_SCHEDULE_MS) {
    setTimeout(() => {
      const message = formatHeartbeat({
        t: performance.now() - started,
        visibility: document.visibilityState,
        focused: document.hasFocus(),
        renderer: app.renderer.name,
        canvas: [app.canvas.width, app.canvas.height],
        css: [window.innerWidth, window.innerHeight],
        dpr: window.devicePixelRatio,
        tickerStarted: app.ticker.started,
        fps: app.ticker.FPS,
        frames,
        mode: lastMode,
        skin: skinId,
        clickThrough: policy.clickThrough,
        contextLost,
      });
      void invoke('log_frontend_info', { message }).catch(() => undefined);
      // 场景诊断：渲染器根节点的边界、可见性、透明度、子节点数，以及几个关键参数
      const root = renderer.root;
      const b = root.getBounds();
      const r = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : String(v));
      const p = ['headYaw', 'headPitch', 'bodyLean', 'mouseX', 'mouseY', 'breath', 'eyeOpenL']
        .map((k) => `${k}=${r(lastParams[k] ?? NaN)}`)
        .join(' ');
      const scene = `场景 t=${(at / 1000).toFixed(1)}s 边界=(${r(b.x)},${r(b.y)},${r(b.width)}×${r(b.height)}) 可见=${root.visible} 透明度=${r(root.alpha)} 全局透明度=${r(root.groupAlpha)} 子节点=${root.children.length} 缩放=${r(scale)} 舞台子节点=${app.stage.children.length} ${p}`;
      void invoke('log_frontend_info', { message: scene }).catch(() => undefined);
    }, at);
  }

  // 诊断截图（T001-28）：判断「Pixi 有没有把煤煤画进画布」。
  // stage：把场景单独渲染一遍；canvas：在一帧刚渲染完时读回屏幕上那个画布的实际像素
  const info = (message: string) =>
    void invoke('log_frontend_info', { message }).catch(() => undefined);
  const savePng = (name: string, url: string) => {
    const base64 = decodeDataUrl(url);
    if (base64) void invoke('save_diag_png', { name, base64 }).catch(() => undefined);
  };
  const snapshot = async (tag: string) => {
    try {
      const { pixels, width, height } = app.renderer.extract.pixels(app.stage);
      const st = opaqueStats(pixels, width, height);
      info(
        `截图 ${tag} stage：${width}×${height} 不透明 ${st.opaque}/${st.total} 外接框 ${JSON.stringify(st.box)}`,
      );
      savePng(`stage-${tag}.png`, await app.renderer.extract.base64(app.stage));
    } catch (err) {
      info(`截图 ${tag} stage 失败：${String(err)}`);
    }
    const hook = {
      postrender: () => {
        app.renderer.runners.postrender.remove(hook);
        try {
          const c = document.createElement('canvas');
          c.width = app.canvas.width;
          c.height = app.canvas.height;
          const ctx = c.getContext('2d')!;
          ctx.drawImage(app.canvas, 0, 0);
          const st = opaqueStats(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
          info(
            `截图 ${tag} canvas：${c.width}×${c.height} 不透明 ${st.opaque}/${st.total} 外接框 ${JSON.stringify(st.box)}`,
          );
          savePng(`canvas-${tag}.png`, c.toDataURL('image/png'));
        } catch (err) {
          info(`截图 ${tag} canvas 失败：${String(err)}`);
        }
      },
    };
    app.renderer.runners.postrender.add(hook);
  };
  setTimeout(() => void snapshot('2s'), 2000);
  setTimeout(() => void snapshot('10s'), 10_000);
}
