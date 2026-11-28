/**
 * 注意力模型（T002-06 · REQ-F1-004 · PLAN-002 §4）。
 *
 * - engaged：光标在动，目标就是光标；
 * - 光标静止 ≥ 8 s → wandering：每 2–5 s 从种子 Rng 选一个张望点（或回正看前方），
 *   新旧目标在 1.2 s 内平滑过渡；
 * - 光标移动 ≥ 1 px → 立刻回到 engaged，并发出 perk（耳朵一抖）。
 */
import { lerp, smoothstep } from '../math';
import type { Point } from '../hit/hitTest';
import type { Rng } from '../ports/rng';

export interface AttentionConfig {
  readonly lookIdleMs: number;
  readonly glanceMinMs: number;
  readonly glanceMaxMs: number;
  readonly blendMs: number;
  readonly glanceRadiusMin: number;
  readonly glanceRadiusMax: number;
  /** 张望时「回正」的概率 */
  readonly neutralChance: number;
  readonly moveThresholdPx: number;
}

export const DEFAULT_ATTENTION: AttentionConfig = {
  lookIdleMs: 8_000,
  glanceMinMs: 2_000,
  glanceMaxMs: 5_000,
  blendMs: 1_200,
  glanceRadiusMin: 150,
  glanceRadiusMax: 400,
  neutralChance: 0.3,
  moveThresholdPx: 1,
};

export interface AttentionResult {
  readonly mode: 'engaged' | 'wandering';
  readonly target: Point;
  /** 刚从 wandering 回到 engaged 的那一帧为 true */
  readonly perk: boolean;
}

export class AttentionModel {
  private mode: 'engaged' | 'wandering' = 'engaged';
  private lastCursor: Point | null = null;
  private lastMoveAt = 0;
  /** 相对头部中心的张望偏移（null 表示回正） */
  private from: Point = { x: 0, y: 0 };
  private to: Point = { x: 0, y: 0 };
  private blendStart = 0;
  private nextGlanceAt = 0;

  constructor(
    private readonly rng: Rng,
    private readonly cfg: AttentionConfig = DEFAULT_ATTENTION,
  ) {}

  update(now: number, cursor: Point, head: Point): AttentionResult {
    const moved =
      this.lastCursor === null ||
      Math.hypot(cursor.x - this.lastCursor.x, cursor.y - this.lastCursor.y) >=
        this.cfg.moveThresholdPx;
    if (moved) {
      this.lastCursor = cursor;
      this.lastMoveAt = now;
    }

    if (moved) {
      const perk = this.mode === 'wandering';
      this.mode = 'engaged';
      return { mode: 'engaged', target: cursor, perk };
    }

    if (this.mode === 'engaged') {
      if (now - this.lastMoveAt < this.cfg.lookIdleMs) {
        return { mode: 'engaged', target: cursor, perk: false };
      }
      // 进入 wandering：从「光标方向」出发，过渡到第一个张望点
      this.mode = 'wandering';
      this.from = { x: cursor.x - head.x, y: cursor.y - head.y };
      this.startGlance(now);
    } else if (now >= this.nextGlanceAt) {
      this.from = this.currentOffset(now);
      this.startGlance(now);
    }

    const off = this.currentOffset(now);
    return { mode: 'wandering', target: { x: head.x + off.x, y: head.y + off.y }, perk: false };
  }

  private startGlance(now: number): void {
    this.blendStart = now;
    this.nextGlanceAt = now + this.rng.uniform(this.cfg.glanceMinMs, this.cfg.glanceMaxMs);
    if (this.rng.next() < this.cfg.neutralChance) {
      this.to = { x: 0, y: 0 };
    } else {
      const r = this.rng.uniform(this.cfg.glanceRadiusMin, this.cfg.glanceRadiusMax);
      const a = this.rng.uniform(0, 2 * Math.PI);
      this.to = { x: r * Math.cos(a), y: r * Math.sin(a) };
    }
  }

  private currentOffset(now: number): Point {
    const t = smoothstep(0, this.cfg.blendMs, now - this.blendStart);
    return { x: lerp(this.from.x, this.to.x, t), y: lerp(this.from.y, this.to.y, t) };
  }
}
