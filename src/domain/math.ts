/** 通用数学工具（纯函数）。T002-02 · PLAN-002 §2 */

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** 端点精确的线性插值：t=0 恰好为 a，t=1 恰好为 b（override 权重 1 必须精确替换） */
export function lerp(a: number, b: number, t: number): number {
  return a * (1 - t) + b * t;
}

/** 平滑饱和：x / √(1 + x²)，输出 ∈ (−1, 1)，没有硬拐角 */
export function softClamp(x: number): number {
  return x / Math.sqrt(1 + x * x);
}

/** Hermite 平滑阶跃：x ≤ e0 → 0，x ≥ e1 → 1 */
export function smoothstep(e0: number, e1: number, x: number): number {
  if (e1 <= e0) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
