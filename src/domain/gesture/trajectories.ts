/**
 * 合成光标轨迹（T004-01）：给手势测试用的确定性输入序列。
 * 每个样本是 60 Hz 下的一帧：{ t, x, y }（毫秒、窗口局部逻辑 px）。
 */
export interface Sample {
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

const FRAME = 1000 / 60;

/** 水平往复：以 (cx, cy) 为中心，振幅 amp，周期 periodMs，持续 durationMs */
export function backAndForth(
  cx: number,
  cy: number,
  amp: number,
  periodMs: number,
  durationMs: number,
  t0 = 0,
): Sample[] {
  const out: Sample[] = [];
  for (let t = 0; t <= durationMs; t += FRAME) {
    out.push({ t: t0 + t, x: cx + amp * Math.sin((2 * Math.PI * t) / periodMs), y: cy });
  }
  return out;
}

/** 从 a 到 b 的匀速直线 */
export function straightLine(
  a: { x: number; y: number },
  b: { x: number; y: number },
  durationMs: number,
  t0 = 0,
): Sample[] {
  const out: Sample[] = [];
  for (let t = 0; t <= durationMs; t += FRAME) {
    const k = t / durationMs;
    out.push({ t: t0 + t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  }
  return out;
}

/** 原地不动 */
export function still(x: number, y: number, durationMs: number, t0 = 0): Sample[] {
  const out: Sample[] = [];
  for (let t = 0; t <= durationMs; t += FRAME) out.push({ t: t0 + t, x, y });
  return out;
}

/** 原地抖动（幅度 amp 的方波），用来验证抖动不会被当成往复 */
export function jitter(x: number, y: number, amp: number, durationMs: number, t0 = 0): Sample[] {
  return still(x, y, durationMs, t0).map((s, i) => ({ ...s, x: s.x + (i % 2 === 0 ? amp : -amp) }));
}
