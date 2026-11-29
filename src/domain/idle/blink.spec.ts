import { describe, expect, it } from 'vitest';
import { BLINK, BlinkScheduler } from './blink';
import { SeededRng } from '../ports/rng';

// T005-03 · REQ-IDLE-001 · PLAN-005 §2：间隔 ~ clamp(Exp(3.5 s), 2, 6)；0.06 闭 → 0.04 保持 → 0.08 睁；10% 连眨

const FRAME = 1000 / 60;

function simulate(seed: number, ms: number) {
  const b = new BlinkScheduler(new SeededRng(seed));
  const starts: number[] = [];
  const opens: number[] = [];
  for (let i = 0, t = 0; t <= ms; i++, t = i * FRAME) {
    const r = b.update(t);
    if (r.blinkStarted) starts.push(t);
    opens.push(r.eyeOpen);
  }
  return { starts, opens };
}

describe('BlinkScheduler', () => {
  it('AC-IDLE-001-a 模拟 10 分钟：眨眼 140–220 次，相邻两次（不含连眨的第二下）间隔 ≥ 1.5 s', () => {
    const { starts } = simulate(42, 10 * 60_000);
    expect(starts.length).toBeGreaterThanOrEqual(140);
    expect(starts.length).toBeLessThanOrEqual(220);
    for (let i = 1; i < starts.length; i++)
      expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(1_500);
  });

  it('一次眨眼约 180 ms：会完全闭上，然后回到 1', () => {
    const b = new BlinkScheduler(new SeededRng(1));
    let t = 0;
    while (!b.update(t).blinkStarted) t += FRAME;
    const start = t;
    let min = 1;
    for (; t <= start + 400; t += 5) min = Math.min(min, b.update(t).eyeOpen);
    expect(min).toBe(0);
    // 第一下眨完（≤ 180 ms）且没有连眨时，眼睛已睁开；有连眨时 ≤ 0.15 + 0.18 s 内结束
    expect(b.update(start + 600).eyeOpen).toBe(1);
  });

  it('眼睛开度总在 [0, 1] 内，大部分时间是睁开的', () => {
    const { opens } = simulate(7, 60_000);
    expect(Math.min(...opens)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...opens)).toBeLessThanOrEqual(1);
    const openRatio = opens.filter((v) => v === 1).length / opens.length;
    expect(openRatio).toBeGreaterThan(0.9);
  });

  it('约 10% 的眨眼是连眨两下', () => {
    const b = new BlinkScheduler(new SeededRng(11));
    let blinks = 0;
    let doubles = 0;
    let closuresInBlink = 0;
    let wasClosed = false;
    for (let i = 0, t = 0; t <= 30 * 60_000; i++, t = i * 5) {
      const r = b.update(t);
      if (r.blinkStarted) {
        if (closuresInBlink >= 2) doubles++;
        blinks++;
        closuresInBlink = 0;
      }
      const closed = r.eyeOpen === 0;
      if (closed && !wasClosed) closuresInBlink++;
      wasClosed = closed;
    }
    expect(doubles / blinks).toBeGreaterThan(0.05);
    expect(doubles / blinks).toBeLessThan(0.16);
  });

  it('同一种子得到同一节奏（确定性）', () => {
    expect(simulate(3, 20_000).starts).toEqual(simulate(3, 20_000).starts);
  });

  it('参数与规格一致', () => {
    expect(BLINK.closeMs + BLINK.holdMs + BLINK.openMs).toBe(180);
  });
});
