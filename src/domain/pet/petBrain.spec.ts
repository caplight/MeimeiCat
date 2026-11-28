import { describe, expect, it } from 'vitest';
import { PetBrain } from './petBrain';
import { SeededRng } from '../ports/rng';
import type { PointerSample } from '../input/pointer';

// T002-09 · PLAN-000 §2：每帧「输入 → 状态机 → 各控制器 → ParamMixer → PetParams」的集成测试

const head = { center: { x: 240, y: 175 }, radius: 85 };
const display = { displayX: 0, displayY: 0, displayWidth: 1920, displayHeight: 1080 };

/** 窗口在 (100, 100)、缩放 1：局部坐标 = 物理坐标 − 100 */
function sample(localX: number, localY: number): PointerSample {
  return {
    x: localX + 100,
    y: localY + 100,
    windowX: 100,
    windowY: 100,
    scaleFactor: 1,
    ...display,
  };
}

function run(brain: PetBrain, from: number, to: number, pointer: PointerSample | null, fps = 60) {
  let last = brain.tick(from, { pointer });
  for (let t = from + 1000 / fps; t <= to; t += 1000 / fps) last = brain.tick(t, { pointer });
  return last;
}

describe('PetBrain', () => {
  it('光标在猫头右侧时，0.5 s 后头和眼都看向右边，状态为 tracking', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    brain.tick(0, { pointer: sample(240, 175) });
    const r = run(brain, 16, 500, sample(800, 175));
    expect(r.mode).toBe('tracking');
    expect(r.params.headYaw).toBeGreaterThan(0.3);
    expect(r.params.eyeX).toBeGreaterThan(0.5);
  });

  it('迷你鼠标按显示器绝对映射：光标在屏幕右半边时 mouseX > 0', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const r = run(brain, 0, 300, sample(1600, 400)); // 物理 x = 1700（屏幕右侧）
    expect(r.params.mouseX).toBeGreaterThan(0.5);
  });

  it('没有显示器信息时迷你鼠标保持不动', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const s = { ...sample(1600, 400), displayWidth: 0, displayHeight: 0 };
    expect(run(brain, 0, 300, s).params.mouseX).toBe(0);
  });

  it('光标静止 8 s：状态机进入 idle 并发出 30 fps 的帧率上限', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    brain.tick(0, { pointer: sample(800, 175) });
    let sawCap = false;
    for (let t = 16; t <= 8_100; t += 16) {
      const r = brain.tick(t, { pointer: sample(800, 175) });
      if (r.effects.some((e) => e.type === 'frameCap' && e.fps === 30)) sawCap = true;
    }
    expect(brain.mode).toBe('idle');
    expect(sawCap).toBe(true);
  });

  it('REQ-F1-007 睡着后停止跟随，头逐渐回正', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    brain.tick(0, { pointer: sample(800, 175) });
    run(brain, 16, 1_000, sample(800, 175)); // 先看向右边
    const r = run(brain, 1_016, 9 * 60_000, sample(800, 175), 10); // 无输入 9 分钟
    expect(r.mode).toBe('sleeping');
    expect(Math.abs(r.params.headYaw)).toBeLessThan(0.05);
  });

  it('输出的参数总在契约范围内（极端光标位置）', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const r = run(brain, 0, 500, sample(-1e6, 1e6));
    expect(r.params.headYaw).toBeGreaterThanOrEqual(-1);
    expect(r.params.headPitch).toBeGreaterThanOrEqual(-1);
    expect(r.params.mouseX).toBeGreaterThanOrEqual(-1);
  });

  it('没有光标样本时也能运行（Rust 还没推送第一帧）', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const r = run(brain, 0, 200, null);
    expect(r.params.headYaw).toBe(0);
    expect(r.mode).toBe('idle');
  });
});

describe('PetBrain · F3 摸头', () => {
  /** 在头上左右往复（幅度 20 px、周期 333 ms） */
  function stroke(brain: PetBrain, fromMs: number, toMs: number, buttonsDown = false) {
    const outs = [];
    for (let t = fromMs; t <= toMs; t += 1000 / 60) {
      const x = head.center.x + 20 * Math.sin((2 * Math.PI * t) / 333);
      outs.push(brain.tick(t, { pointer: sample(x, head.center.y), buttonsDown }));
    }
    return outs;
  }

  it('AC-F3-001-a / AC-F3-005-a 在头上来回抚摸 → petting：眯眼，700 ms 内冒出第一颗爱心', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    const outs = stroke(brain, 0, 1500);
    const startIdx = outs.findIndex((o) => o.mode === 'petting');
    expect(startIdx).toBeGreaterThan(0);
    const afterStart = outs.slice(startIdx);
    expect(afterStart[Math.round(300 / (1000 / 60))]!.params.eyeHappy).toBeGreaterThan(0.8);
    const firstHeart = afterStart.findIndex((o) => o.particles.length > 0);
    expect(firstHeart).toBeGreaterThanOrEqual(0);
    expect(firstHeart * (1000 / 60)).toBeLessThanOrEqual(700);
  });

  it('爱心从头顶上方生成', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    const last = stroke(brain, 0, 2000).at(-1)!;
    expect(last.particles.length).toBeGreaterThan(0);
    for (const p of last.particles) expect(p.y0).toBeLessThan(head.center.y - head.radius * 0.5);
  });

  it('AC-F3-001-c 按住鼠标键来回移动不会进入 petting', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    expect(stroke(brain, 0, 1500, true).some((o) => o.mode === 'petting')).toBe(false);
  });

  it('REQ-F3-004 停止抚摸后回到 tracking，眯眼消退', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    stroke(brain, 0, 1500);
    const still = run(brain, 1517, 2500, sample(head.center.x, head.center.y));
    expect(still.mode).toBe('tracking');
    expect(still.params.eyeHappy).toBeLessThan(0.2);
  });
});
