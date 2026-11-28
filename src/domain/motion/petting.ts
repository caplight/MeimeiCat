/**
 * 被摸时的反应（T004-04/05 · REQ-F3-002/003/004 · PLAN-004 §2）：
 * - 覆盖层：眯眼、耳朵后压、头和身体朝光标方向倾斜；进入 200 ms、退出 300 ms 缓动；
 * - 加法层：随光标往复的「蹭」（光标水平速度经阻尼平滑）；
 * - 爱心：每 400–700 ms 一颗，同时最多 5 颗；退出时再冒最后一颗。
 */
import { clamp } from '../math';
import type { Point } from '../hit/hitTest';
import type { Rng } from '../ports/rng';
import { damperStep, type DamperState } from './damper';
import type { HeadGeometry } from './lookAt';
import type { ParamValues } from './mixer';

export interface PettingConfig {
  readonly enterMs: number;
  readonly exitMs: number;
  readonly heartMinMs: number;
  readonly heartMaxMs: number;
  readonly maxHearts: number;
  readonly retryMs: number;
  readonly lean: number;
  readonly earBack: number;
  readonly rubAmount: number;
  /** 达到满幅摆动的光标速度（px/s） */
  readonly rubVelocityRef: number;
  readonly rubHalflife: number;
}

export const DEFAULT_PETTING: PettingConfig = {
  enterMs: 200,
  exitMs: 300,
  heartMinMs: 400,
  heartMaxMs: 700,
  maxHearts: 5,
  retryMs: 100,
  lean: 0.5,
  earBack: -0.4,
  rubAmount: 0.25,
  rubVelocityRef: 600,
  rubHalflife: 0.06,
};

export interface PettingInput {
  readonly now: number;
  /** 秒 */
  readonly dt: number;
  readonly petting: boolean;
  readonly cursor: Point | null;
  readonly head: HeadGeometry;
  readonly activeHearts: number;
}

export interface PettingOutput {
  /** 覆盖层权重 w_pet */
  readonly weight: number;
  readonly values: ParamValues;
  readonly additive: ParamValues;
  readonly spawnHeart: boolean;
}

export class PettingController {
  private ramp = 0;
  private wasPetting = false;
  private nextHeartAt = Infinity;
  private lastX: number | null = null;
  private velocity: DamperState = { x: 0, v: 0 };

  constructor(
    private readonly rng: Rng,
    private readonly cfg: PettingConfig = DEFAULT_PETTING,
  ) {}

  update(input: PettingInput): PettingOutput {
    const { now, dt, petting, cursor, head } = input;
    const ms = dt * 1000;
    this.ramp = clamp(this.ramp + (petting ? ms / this.cfg.enterMs : -ms / this.cfg.exitMs), 0, 1);
    const weight = 1 - (1 - this.ramp) * (1 - this.ramp); // easeOut

    // 爱心节奏
    let spawnHeart = false;
    if (petting && !this.wasPetting) this.nextHeartAt = now + this.heartInterval();
    if (petting && now >= this.nextHeartAt) {
      if (input.activeHearts < this.cfg.maxHearts) {
        spawnHeart = true;
        this.nextHeartAt = now + this.heartInterval();
      } else {
        this.nextHeartAt = now + this.cfg.retryMs;
      }
    }
    if (!petting && this.wasPetting && input.activeHearts < this.cfg.maxHearts) spawnHeart = true;
    this.wasPetting = petting;

    // 朝光标倾斜
    const lean = cursor
      ? clamp((cursor.x - head.center.x) / head.radius, -1, 1) * this.cfg.lean
      : 0;

    // 蹭：光标水平速度（px/s）经阻尼平滑
    let vx = 0;
    if (cursor && this.lastX !== null && dt > 0) vx = (cursor.x - this.lastX) / dt;
    this.lastX = cursor ? cursor.x : null;
    this.velocity = damperStep(this.velocity, vx, this.cfg.rubHalflife, dt);
    const rub =
      clamp(this.velocity.x / this.cfg.rubVelocityRef, -1, 1) * this.cfg.rubAmount * weight;

    return {
      weight,
      values: {
        eyeHappy: 1,
        earL: this.cfg.earBack,
        earR: this.cfg.earBack,
        headYaw: lean,
        headRoll: lean,
        bodyLean: lean * 0.5,
      },
      additive: { headRoll: rub },
      spawnHeart,
    };
  }

  private heartInterval(): number {
    return this.rng.uniform(this.cfg.heartMinMs, this.cfg.heartMaxMs);
  }
}
