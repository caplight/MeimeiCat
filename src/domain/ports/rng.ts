/**
 * 随机数端口（宪章 V：域层不得直接使用 Math.random）。
 * 生产环境与测试都用 SeededRng；生产环境用启动时刻作种子。
 */
export interface Rng {
  /** [0, 1) */
  next(): number;
  /** [a, b) */
  uniform(a: number, b: number): number;
  pick<T>(items: ReadonlyArray<T>): T;
}

/** mulberry32：小而快、质量足够的 32 位 PRNG */
export class SeededRng implements Rng {
  private s: number;

  constructor(seed: number) {
    this.s = seed >>> 0;
  }

  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  uniform(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  pick<T>(items: ReadonlyArray<T>): T {
    if (items.length === 0) throw new Error('SeededRng.pick：空数组');
    return items[Math.floor(this.next() * items.length)]!;
  }
}
