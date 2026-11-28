import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SeededRng } from './rng';

// PLAN-000 §8：可设种子的随机数，保证测试确定

describe('SeededRng', () => {
  it('同一种子产生同一序列', () => {
    const a = new SeededRng(42);
    const b = new SeededRng(42);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('不同种子产生不同序列', () => {
    expect(new SeededRng(1).next()).not.toBe(new SeededRng(2).next());
  });

  it('属性：next() ∈ [0, 1)，uniform(a, b) ∈ [a, b)', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: -100, max: 100 }), (seed, a) => {
        const r = new SeededRng(seed);
        for (let i = 0; i < 50; i++) {
          const x = r.next();
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(1);
          const u = r.uniform(a, a + 10);
          expect(u).toBeGreaterThanOrEqual(a);
          expect(u).toBeLessThan(a + 10);
        }
      }),
    );
  });

  it('分布大致均匀：10000 个样本的均值接近 0.5', () => {
    const r = new SeededRng(7);
    let sum = 0;
    for (let i = 0; i < 10000; i++) sum += r.next();
    expect(sum / 10000).toBeCloseTo(0.5, 1);
  });

  it('pick 从数组中取元素；空数组抛错', () => {
    const r = new SeededRng(3);
    const items = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 20; i++) expect(items).toContain(r.pick(items));
    expect(() => r.pick([])).toThrow();
  });
});
