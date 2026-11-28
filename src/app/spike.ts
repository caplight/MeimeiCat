/**
 * Phase 0 技术验证（T001-01..04，ADR-0002 退出条件）。
 *
 * - 透明、无边框、置顶、不抢焦点的窗口里，用 Pixi 画一只占位猫
 * - Rust 60 Hz 推送光标 → 命中测试 → ClickThroughPolicy → setIgnoreCursorEvents
 * - 瞳孔用 damperStep 跟随光标；按住猫身拖动窗口
 * - URL 带 #stress 或环境变量 VITE_SPIKE_STRESS=1 时：连续切换穿透 1000 次并报告耗时与错误数
 *
 * 这是 spike 代码：验证结论写入 docs/research/06-phase0-spike.md 后，会按 PLAN-000 重构进正式的 app/renderer 层。
 */
import { Application, Graphics, Text } from 'pixi.js';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ClickThroughPolicy } from '../domain/hit/clickThroughPolicy';
import { hitAny, type HitShape } from '../domain/hit/hitTest';
import { toLocal, type PointerSample } from '../domain/input/pointer';
import { damperStep, type DamperState } from '../domain/motion/damper';

const COLORS = {
  body: 0xf1ebe4,
  point: 0x8b90a3,
  mask: 0xb6bac8,
  outline: 0x5b6175,
  iris: 0x4f86e8,
  keyboard: 0xe4e6eb,
  pad: 0x6b7aa1,
};

// 占位猫的命中区（窗口局部逻辑 px，窗口 480×400）
const HIT_SHAPES: HitShape[] = [
  { kind: 'ellipse', cx: 240, cy: 175, rx: 90, ry: 80 }, // 头
  { kind: 'ellipse', cx: 240, cy: 300, rx: 150, ry: 75 }, // 身体
  { kind: 'ellipse', cx: 388, cy: 268, rx: 30, ry: 58 }, // 尾巴
  {
    kind: 'polygon',
    points: [
      [160, 135],
      [182, 62],
      [222, 112],
    ],
  }, // 左耳
  {
    kind: 'polygon',
    points: [
      [258, 112],
      [298, 62],
      [320, 135],
    ],
  }, // 右耳
  {
    kind: 'polygon',
    points: [
      [145, 325],
      [405, 325],
      [405, 380],
      [145, 380],
    ],
  }, // 键盘与鼠标垫
];

/** 经 Rust 命令切换穿透：Windows 上会在 tao 重算样式后重新隐藏 Alt-Tab（REQ-SHELL-004） */
const setClickThrough = (ignore: boolean) => invoke<void>('set_click_through', { ignore });

const EYES = [
  { x: 205, y: 170 },
  { x: 275, y: 170 },
];
const PUPIL_RANGE = 6;
const PUPIL_HALFLIFE = 0.05;

function drawStatic(g: Graphics): void {
  g.ellipse(388, 268, 30, 58).fill(COLORS.point).stroke({ width: 3, color: COLORS.outline });
  g.ellipse(240, 300, 150, 75).fill(COLORS.body).stroke({ width: 3, color: COLORS.outline });
  g.poly([160, 135, 182, 62, 222, 112])
    .fill(COLORS.point)
    .stroke({ width: 3, color: COLORS.outline });
  g.poly([258, 112, 298, 62, 320, 135])
    .fill(COLORS.point)
    .stroke({ width: 3, color: COLORS.outline });
  g.ellipse(240, 175, 90, 80).fill(COLORS.body).stroke({ width: 3, color: COLORS.outline });
  g.ellipse(240, 182, 58, 42).fill({ color: COLORS.mask, alpha: 0.7 });
  for (const e of EYES)
    g.ellipse(e.x, e.y, 17, 15).fill(0xffffff).stroke({ width: 2, color: COLORS.outline });
  g.poly([233, 195, 247, 195, 240, 204]).fill(0x4b5563);
  g.roundRect(150, 332, 140, 36, 8)
    .fill(COLORS.keyboard)
    .stroke({ width: 2, color: COLORS.outline });
  g.roundRect(305, 336, 95, 40, 10).fill(COLORS.pad);
}

export async function startSpike(root: HTMLElement): Promise<void> {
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

  const staticG = new Graphics();
  drawStatic(staticG);
  const dynamicG = new Graphics();
  const hud = new Text({ text: '', style: { fontSize: 12, fill: 0x222222 } });
  hud.position.set(8, 8);
  app.stage.addChild(staticG, dynamicG, hud);

  // 与策略的初始状态（穿透）同步
  const policy = new ClickThroughPolicy();
  await setClickThrough(true);

  let latest: PointerSample | null = null;
  let toggles = 0;
  let errors = 0;
  let stressReport = '';
  await listen<PointerSample>('pointer', (e) => {
    latest = e.payload;
  });

  app.canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && !policy.clickThrough) void win.startDragging();
  });

  const pupils: { x: DamperState; y: DamperState }[] = EYES.map(() => ({
    x: { x: 0, v: 0 },
    y: { x: 0, v: 0 },
  }));
  let mouse: { x: DamperState; y: DamperState } = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };

  app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS, 50) / 1000;
    const local = latest ? toLocal(latest) : null;

    if (local) {
      const cmd = policy.update(hitAny(HIT_SHAPES, local), performance.now());
      if (cmd !== null) {
        toggles++;
        setClickThrough(cmd).catch(() => errors++);
      }
    }

    dynamicG.clear();
    EYES.forEach((eye, i) => {
      const p = pupils[i]!;
      let tx = 0;
      let ty = 0;
      if (local) {
        const dx = local.x - eye.x;
        const dy = local.y - eye.y;
        const d = Math.hypot(dx, dy) || 1;
        const r = Math.min(PUPIL_RANGE, d / 20);
        tx = (dx / d) * r;
        ty = (dy / d) * r;
      }
      p.x = damperStep(p.x, tx, PUPIL_HALFLIFE, dt);
      p.y = damperStep(p.y, ty, PUPIL_HALFLIFE, dt);
      dynamicG.circle(eye.x + p.x.x, eye.y + p.y.x, 9).fill(COLORS.iris);
      dynamicG.circle(eye.x + p.x.x, eye.y + p.y.x, 4).fill(0x111111);
    });

    // 迷你鼠标：spike 简化为相对窗口中心的映射（正式版按显示器绝对映射，PLAN-002 §3）
    const mx = local ? Math.max(-1, Math.min(1, (local.x - 240) / 600)) * 30 : 0;
    const my = local ? Math.max(-1, Math.min(1, (local.y - 200) / 400)) * 10 : 0;
    mouse = { x: damperStep(mouse.x, mx, 0.03, dt), y: damperStep(mouse.y, my, 0.03, dt) };
    dynamicG
      .ellipse(352 + mouse.x.x, 356 + mouse.y.x, 13, 17)
      .fill(0xf8f8f8)
      .stroke({ width: 2, color: COLORS.outline });

    hud.text =
      `穿透: ${policy.clickThrough ? '是' : '否'}  切换: ${toggles}  错误: ${errors}` +
      (local ? `  光标: ${local.x.toFixed(0)},${local.y.toFixed(0)}` : '') +
      (stressReport ? `\n${stressReport}` : '');
  });

  if (location.hash === '#stress' || import.meta.env['VITE_SPIKE_STRESS'] === '1') {
    const n = 1000;
    let failed = 0;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      await setClickThrough(i % 2 === 0).catch(() => failed++);
    }
    const ms = performance.now() - t0;
    await setClickThrough(policy.clickThrough);
    stressReport = `压力测试：${n} 次切换，用时 ${ms.toFixed(0)} ms，失败 ${failed} 次`;
    console.info(stressReport);
  }
}
