/**
 * 「来回抚摸」手势识别（T004-02 · REQ-F3-001/004/005 · PLAN-004 §1）。纯逻辑状态机：
 *
 *   outside ──进入头部且未按键──► hovering
 *   hovering：保留最近 1.2 s 的样本；沿变化更大的轴统计方向反转（忽略 < 4 px 的抖动）
 *             反转 ≥ 2 且累计轨迹 ≥ 80 px × 缩放 ──► stroking（petStart）
 *   stroking：离开头部超过 150 ms，或停止移动超过 400 ms，或按下鼠标键 ──► outside（petEnd）
 *
 * 判定只依赖全局光标流，所以窗口处于点击穿透时同样有效（REQ-F3-005）。
 */
import type { Point } from '../hit/hitTest';

export interface StrokeConfig {
  readonly windowMs: number;
  readonly minReversals: number;
  readonly minPathPx: number;
  readonly minPathFloorPx: number;
  readonly jitterPx: number;
  readonly slipToleranceMs: number;
  readonly graceMs: number;
  readonly moveEpsilonPx: number;
}

export const DEFAULT_STROKE: StrokeConfig = {
  windowMs: 1_200,
  minReversals: 2,
  minPathPx: 80,
  minPathFloorPx: 40,
  jitterPx: 4,
  slipToleranceMs: 150,
  graceMs: 400,
  moveEpsilonPx: 0.5,
};

export interface StrokeInput {
  readonly now: number;
  /** 窗口局部逻辑 px */
  readonly cursor: Point;
  readonly insideHead: boolean;
  readonly buttonsDown: boolean;
  /** 当前缩放比例（REQ-SHELL-014），轨迹长度阈值随之缩放 */
  readonly scale: number;
}

export type StrokeState = 'outside' | 'hovering' | 'stroking';

export interface StrokeResult {
  readonly state: StrokeState;
  readonly event: 'petStart' | 'petEnd' | null;
}

interface TimedPoint {
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

export class StrokeDetector {
  private state: StrokeState = 'outside';
  private samples: TimedPoint[] = [];
  private lastInsideAt = -Infinity;
  private lastMoveAt = -Infinity;
  private last: Point | null = null;

  constructor(private readonly cfg: StrokeConfig = DEFAULT_STROKE) {}

  update(input: StrokeInput): StrokeResult {
    const { now, cursor } = input;
    const moved =
      this.last !== null &&
      Math.hypot(cursor.x - this.last.x, cursor.y - this.last.y) >= this.cfg.moveEpsilonPx;
    this.last = cursor;
    if (moved) this.lastMoveAt = now;
    if (input.insideHead) this.lastInsideAt = now;
    const inside = now - this.lastInsideAt <= this.cfg.slipToleranceMs;

    if (input.buttonsDown) return this.reset();

    switch (this.state) {
      case 'outside':
        if (input.insideHead) {
          this.state = 'hovering';
          this.samples = [{ t: now, ...cursor }];
        }
        return { state: this.state, event: null };

      case 'hovering': {
        if (!inside) return this.reset();
        this.samples.push({ t: now, ...cursor });
        while (this.samples.length > 0 && now - this.samples[0]!.t > this.cfg.windowMs) {
          this.samples.shift();
        }
        const minPath = Math.max(this.cfg.minPathPx * input.scale, this.cfg.minPathFloorPx);
        const { reversals, path } = analyze(this.samples, this.cfg.jitterPx);
        if (reversals >= this.cfg.minReversals && path >= minPath) {
          this.state = 'stroking';
          this.lastMoveAt = now;
          return { state: 'stroking', event: 'petStart' };
        }
        return { state: 'hovering', event: null };
      }

      case 'stroking':
        if (!inside || now - this.lastMoveAt > this.cfg.graceMs) return this.reset();
        return { state: 'stroking', event: null };
    }
  }

  private reset(): StrokeResult {
    const wasStroking = this.state === 'stroking';
    this.state = 'outside';
    this.samples = [];
    return { state: 'outside', event: wasStroking ? 'petEnd' : null };
  }
}

/** 沿变化更大的轴统计方向反转次数（带抖动滞回），并计算累计轨迹长度 */
function analyze(
  samples: ReadonlyArray<TimedPoint>,
  jitter: number,
): { reversals: number; path: number } {
  if (samples.length < 2) return { reversals: 0, path: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y);
    maxY = Math.max(maxY, s.y);
  }
  const axis: 'x' | 'y' = maxX - minX >= maxY - minY ? 'x' : 'y';

  let path = 0;
  let reversals = 0;
  let dir = 0; // 当前确认的方向：+1 / −1 / 0（未确认）
  let pending = 0; // 未确认方向前的累计位移，或与当前方向相反的回退量
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    path += Math.hypot(b.x - a.x, b.y - a.y);
    const d = b[axis] - a[axis];
    if (dir === 0) {
      pending += d;
      if (Math.abs(pending) >= jitter) {
        dir = Math.sign(pending);
        pending = 0;
      }
    } else if (Math.sign(d) === dir || d === 0) {
      pending = 0;
    } else {
      pending += Math.abs(d);
      if (pending >= jitter) {
        reversals++;
        dir = -dir;
        pending = 0;
      }
    }
  }
  return { reversals, path };
}
