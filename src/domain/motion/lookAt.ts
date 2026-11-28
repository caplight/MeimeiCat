/**
 * 看向（T002-03 · SPEC-002 · PLAN-002 §2）。
 * 按「光标相对猫头中心」的方向计算转头、抬头、歪头和眼球的目标值（纯函数）。
 */
import { clamp, smoothstep, softClamp } from '../math';
import type { Point } from '../hit/hitTest';

export interface HeadGeometry {
  /** 头部中心（窗口局部逻辑 px） */
  readonly center: Point;
  /** 头部半径，用作死区（REQ-F1-006） */
  readonly radius: number;
}

export interface LookTarget {
  readonly headYaw: number;
  readonly headPitch: number;
  readonly headRoll: number;
  readonly eyeX: number;
  /** 屏幕方向：负值朝上 */
  readonly eyeY: number;
  readonly bodyLean: number;
}

export interface LookConfig {
  /** 达到约 70% 转角的距离 */
  readonly attentionRadius: number;
  /** 眼球饱和距离 */
  readonly eyeRadius: number;
  /** 歪头耦合系数 */
  readonly rollCoupling: number;
  /** 低头下限（猫低头幅度有限） */
  readonly minPitch: number;
  /** 身体跟随系数 */
  readonly bodyFactor: number;
}

export const DEFAULT_LOOK: LookConfig = {
  attentionRadius: 450,
  eyeRadius: 160,
  rollCoupling: 0.35,
  minPitch: -0.6,
  bodyFactor: 0.3,
};

export function lookAtTarget(
  cursor: Point,
  head: HeadGeometry,
  cfg: LookConfig = DEFAULT_LOOK,
): LookTarget {
  const dx = cursor.x - head.center.x;
  const dy = cursor.y - head.center.y;
  const dist = Math.hypot(dx, dy);
  const s = smoothstep(head.radius * 0.5, head.radius * 1.5, dist);

  const headYaw = softClamp(dx / cfg.attentionRadius) * s;
  const headPitch = clamp(softClamp(-dy / cfg.attentionRadius) * s, cfg.minPitch, 1);
  const headRoll = clamp(-cfg.rollCoupling * headYaw * headPitch, -1, 1);

  return {
    headYaw,
    headPitch,
    headRoll,
    eyeX: softClamp(dx / cfg.eyeRadius),
    eyeY: softClamp(dy / cfg.eyeRadius),
    bodyLean: cfg.bodyFactor * headYaw,
  };
}
