import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { makeNoise1D } from './noise';
import { SeededRng } from '../ports/rng';

// PLAN-005 §2：平滑噪声（替代纯正弦，去掉机械感）

describe('makeNoise1D', () => {
  it('属性：输出在 [−1, 1] 内', () => {
    const n = makeNoise1D(new SeededRng(1));
    fc.assert(
      fc.property(fc.double({ min: -1e4, max: 1e4, noNaN: true }), (t) => {
        expect(Math.abs(n(t))).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('属性：连续（相邻 1 ms 的变化很小）', () => {
    const n = makeNoise1D(new SeededRng(2));
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1e3, noNaN: true }), (t) => {
        expect(Math.abs(n(t + 0.001) - n(t))).toBeLessThan(0.01);
      }),
    );
  });

  it('不是常数：10 s 内既有正值也有负值', () => {
    const n = makeNoise1D(new SeededRng(3));
    const vs = Array.from({ length: 200 }, (_, i) => n(i * 0.05));
    expect(Math.max(...vs)).toBeGreaterThan(0.2);
    expect(Math.min(...vs)).toBeLessThan(-0.2);
  });

  it('同一种子同一结果；不同种子不同结果', () => {
    const a = makeNoise1D(new SeededRng(9));
    const b = makeNoise1D(new SeededRng(9));
    const c = makeNoise1D(new SeededRng(10));
    expect(a(3.7)).toBe(b(3.7));
    expect(a(3.7)).not.toBe(c(3.7));
  });
});
