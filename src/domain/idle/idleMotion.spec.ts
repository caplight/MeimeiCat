import { describe, expect, it } from 'vitest';
import { IdleMotion, type IdleMotionOutput } from './idleMotion';
import { SeededRng } from '../ports/rng';
import type { Mode } from '../state/petState';

// T005-04 · REQ-IDLE-002/003/005 · PLAN-005 §2

const FRAME = 1000 / 60;

function run(m: IdleMotion, fromMs: number, toMs: number, mode: Mode): IdleMotionOutput[] {
  const out: IdleMotionOutput[] = [];
  for (let i = 0, t = fromMs; t <= toMs; i++, t = fromMs + i * FRAME) {
    out.push(m.update({ now: t, dt: FRAME / 1000, mode }));
  }
  return out;
}

const zeroCrossings = (xs: number[]) =>
  xs.slice(1).filter((x, i) => Math.sign(x) !== Math.sign(xs[i]!)).length;

describe('IdleMotion', () => {
  it('REQ-IDLE-002 呼吸：在 [0, 1] 内，周期约 4 s（0.25 Hz）', () => {
    const out = run(new IdleMotion(new SeededRng(1)), 0, 20_000, 'tracking');
    const breath = out.map((o) => o.additive.breath ?? 0);
    expect(Math.min(...breath)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...breath)).toBeLessThanOrEqual(1);
    const centered = breath.map((b) => b - 0.5);
    // 20 s × 0.25 Hz = 5 个周期 ≈ 10 次过零
    expect(zeroCrossings(centered)).toBeGreaterThanOrEqual(9);
    expect(zeroCrossings(centered)).toBeLessThanOrEqual(11);
  });

  it('头部微动：幅度不超过 0.03，但不为 0', () => {
    const out = run(new IdleMotion(new SeededRng(2)), 0, 10_000, 'tracking');
    const yaw = out.map((o) => o.additive.headYaw ?? 0);
    expect(Math.max(...yaw.map(Math.abs))).toBeLessThanOrEqual(0.03);
    expect(Math.max(...yaw.map(Math.abs))).toBeGreaterThan(0.005);
  });

  it('REQ-IDLE-003 尾巴慢摆在 [−1, 1] 内；打字时摆得更快', () => {
    const calm = run(new IdleMotion(new SeededRng(3)), 0, 30_000, 'tracking').map(
      (o) => o.tailSwing,
    );
    const typing = run(new IdleMotion(new SeededRng(3)), 0, 30_000, 'typing').map(
      (o) => o.tailSwing,
    );
    for (const v of [...calm, ...typing]) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    expect(zeroCrossings(typing)).toBeGreaterThan(zeroCrossings(calm) * 1.2);
  });

  it('切换状态时尾巴不跳变（相位连续）', () => {
    const m = new IdleMotion(new SeededRng(4));
    const a = run(m, 0, 3_000, 'tracking');
    const b = run(m, 3_000 + FRAME, 3_200, 'typing');
    expect(Math.abs(b[0]!.tailSwing - a.at(-1)!.tailSwing)).toBeLessThan(0.08);
  });

  it('REQ-IDLE-005 困倦：眼睛半睁（0.45），并有向下的点头', () => {
    const out = run(new IdleMotion(new SeededRng(5)), 0, 10_000, 'drowsy');
    expect(out.at(-1)!.eyeOpenScale).toBeCloseTo(0.45, 5);
    expect(Math.min(...out.map((o) => o.additive.headPitch ?? 0))).toBeLessThan(-0.05);
  });

  it('睡觉：闭眼，没有头部微动，尾巴几乎不动', () => {
    const out = run(new IdleMotion(new SeededRng(6)), 0, 10_000, 'sleeping');
    expect(out.at(-1)!.eyeOpenScale).toBe(0);
    expect(out.every((o) => (o.additive.headYaw ?? 0) === 0)).toBe(true);
    expect(Math.max(...out.map((o) => Math.abs(o.tailSwing)))).toBeLessThan(0.35);
  });

  it('被摸时尾巴摆幅比平时小（高举慢摇）', () => {
    const peak = (mode: Mode) =>
      Math.max(
        ...run(new IdleMotion(new SeededRng(8)), 0, 20_000, mode)
          .slice(120)
          .map((o) => Math.abs(o.tailSwing)),
      );
    expect(peak('petting')).toBeLessThan(peak('tracking'));
  });

  it('醒来过程中眼睛逐渐睁开；其他状态完全睁开', () => {
    expect(
      run(new IdleMotion(new SeededRng(7)), 0, 100, 'waking').at(-1)!.eyeOpenScale,
    ).toBeLessThan(1);
    expect(run(new IdleMotion(new SeededRng(7)), 0, 100, 'tracking').at(-1)!.eyeOpenScale).toBe(1);
  });
});
