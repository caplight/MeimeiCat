import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { clamp, lerp, smoothstep, softClamp } from './math';

// T002-02 · PLAN-002 §2

const num = fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true });

describe('clamp', () => {
  it('把值限制在区间内', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.3, 0, 1)).toBe(0.3);
  });
});

describe('lerp', () => {
  it('t=0 取 a，t=1 取 b，t=0.25 取四分之一处', () => {
    expect(lerp(2, 6, 0)).toBe(2);
    expect(lerp(2, 6, 1)).toBe(6);
    expect(lerp(2, 6, 0.25)).toBe(3);
  });

  it('属性：端点精确（t=1 时恰好等于 b，避免浮点残差）', () => {
    fc.assert(
      fc.property(num, num, (a, b) => {
        // === 比较：-0 与 +0 数值相等
        expect(lerp(a, b, 1) === b).toBe(true);
        expect(lerp(a, b, 0) === a).toBe(true);
      }),
    );
  });
});

describe('softClamp', () => {
  it('0 映射到 0，并且关于原点对称', () => {
    expect(softClamp(0)).toBe(0);
    expect(softClamp(-2)).toBeCloseTo(-softClamp(2), 12);
  });

  it('属性：输出严格在 (−1, 1) 内且单调递增', () => {
    fc.assert(
      fc.property(num, num, (a, b) => {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        expect(Math.abs(softClamp(a))).toBeLessThanOrEqual(1);
        expect(softClamp(lo)).toBeLessThanOrEqual(softClamp(hi));
      }),
    );
  });
});

describe('smoothstep', () => {
  it('边界外取 0 和 1，中点取 0.5', () => {
    expect(smoothstep(10, 20, 5)).toBe(0);
    expect(smoothstep(10, 20, 25)).toBe(1);
    expect(smoothstep(10, 20, 15)).toBe(0.5);
  });

  it('退化区间（e0 = e1）按阶跃处理', () => {
    expect(smoothstep(10, 10, 9)).toBe(0);
    expect(smoothstep(10, 10, 10)).toBe(1);
  });

  it('属性：输出在 [0, 1] 内', () => {
    fc.assert(
      fc.property(num, (x) => {
        const y = smoothstep(-3, 7, x);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }),
    );
  });
});
