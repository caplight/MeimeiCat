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
