/**
 * 应用装配（app 层，PLAN-000 §2 帧循环）：
 *   Rust 光标样本 → PetBrain（域层）→ PlaceholderRenderer → 命中测试 → 点击穿透
 * 这一层负责一切 IO：Tauri 事件与命令、Pixi、单调时钟、随机种子。
 */
import { Application, Text } from 'pixi.js';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ClickThroughPolicy } from '../domain/hit/clickThroughPolicy';
import { hitAny } from '../domain/hit/hitTest';
import { toLocal, type PointerSample } from '../domain/input/pointer';
import { PetBrain } from '../domain/pet/petBrain';
import { SeededRng } from '../domain/ports/rng';
import { PlaceholderRenderer } from '../renderer/placeholderRenderer';

/** 经 Rust 命令切换穿透：Windows 上会在 tao 重算样式后重新隐藏 Alt-Tab（REQ-SHELL-004） */
const setClickThrough = (ignore: boolean) => invoke<void>('set_click_through', { ignore });

export async function startPet(root: HTMLElement): Promise<void> {
  const win = getCurrentWebviewWindow();
  const app = new Application();
  await app.init({
    backgroundAlpha: 0,
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio,
  });
  root.appendChild(app.canvas);

  const renderer = new PlaceholderRenderer();
  app.stage.addChild(renderer.root);

  const hud = new Text({ text: '', style: { fontSize: 12, fill: 0x222222 } });
  hud.position.set(8, 8);
  if (import.meta.env.DEV) app.stage.addChild(hud);

  const brain = new PetBrain(new SeededRng(Date.now() >>> 0), () => renderer.headGeometry());
  const policy = new ClickThroughPolicy();
  await setClickThrough(true);

  let latest: PointerSample | null = null;
  await listen<PointerSample>('pointer', (e) => {
    latest = e.payload;
  });

  app.canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && !policy.clickThrough) void win.startDragging();
  });

  app.ticker.add(() => {
    const now = performance.now();
    const out = brain.tick(now, { pointer: latest });

    for (const effect of out.effects) {
      if (effect.type === 'frameCap') app.ticker.maxFPS = effect.fps;
    }
    renderer.apply(out.params);

    if (latest) {
      const cmd = policy.update(hitAny(renderer.hitShapes(), toLocal(latest)), now);
      if (cmd !== null) void setClickThrough(cmd).catch(() => undefined);
    }

    if (import.meta.env.DEV) {
      hud.text = `状态: ${out.mode}  穿透: ${policy.clickThrough ? '是' : '否'}  yaw ${out.params.headYaw.toFixed(2)}  pitch ${out.params.headPitch.toFixed(2)}`;
    }
  });
}
