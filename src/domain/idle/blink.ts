/**
 * 眨眼调度（T005-03 · REQ-IDLE-001 · PLAN-005 §2）。
 * 间隔服从截断指数分布 clamp(Exp(3.5 s), 2 s, 6 s)；一次眨眼：60 ms 闭眼 → 40 ms 保持 → 80 ms 睁开；
 * 10% 的概率在 150 ms 后再眨一下。
 */
import type { Rng } from '../ports/rng';

export const BLINK = {
  meanMs: 3_500,
  minMs: 2_000,
  maxMs: 6_000,
  closeMs: 60,
  holdMs: 40,
  openMs: 80,
  doubleChance: 0.1,
  doubleGapMs: 150,
} as const;

const SINGLE_MS = BLINK.closeMs + BLINK.holdMs + BLINK.openMs;

export interface BlinkResult {
  /** 0 = 闭眼，1 = 睁眼 */
  readonly eyeOpen: number;
  /** 这一帧开始了一次（可能是连眨的）眨眼 */
  readonly blinkStarted: boolean;
}

/** 一次眨眼的开度曲线（dt：距开始的毫秒数） */
function curve(dt: number): number {
  if (dt < 0 || dt >= SINGLE_MS) return 1;
  if (dt < BLINK.closeMs) return 1 - dt / BLINK.closeMs;
  if (dt < BLINK.closeMs + BLINK.holdMs) return 0;
  return (dt - BLINK.closeMs - BLINK.holdMs) / BLINK.openMs;
}

export class BlinkScheduler {
  private nextAt: number | null = null;
  private startAt = -Infinity;
  private double = false;

  constructor(private readonly rng: Rng) {}

  update(now: number): BlinkResult {
    this.nextAt ??= now + this.interval();
    let blinkStarted = false;
    if (now >= this.nextAt) {
      this.startAt = now;
      this.double = this.rng.next() < BLINK.doubleChance;
      const sequence = this.double ? 2 * SINGLE_MS + BLINK.doubleGapMs : SINGLE_MS;
      this.nextAt = now + sequence + this.interval();
      blinkStarted = true;
    }
    const first = curve(now - this.startAt);
    const second = this.double ? curve(now - this.startAt - SINGLE_MS - BLINK.doubleGapMs) : 1;
    return { eyeOpen: Math.min(first, second), blinkStarted };
  }

  private interval(): number {
    const exp = -BLINK.meanMs * Math.log(1 - this.rng.next());
    return Math.min(BLINK.maxMs, Math.max(BLINK.minMs, exp));
  }
}
