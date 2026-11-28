/**
 * 分层跟随（T002-04 · REQ-F1-002 · PLAN-002 §2）：
 * 眼最快、头其次、身体最慢，形成「眼睛先看过去、头再转过去」的生物感（overlapping action）。
 */
import { damperStep, type DamperState } from './damper';
import type { LookTarget } from './lookAt';

type Key = keyof LookTarget;
export type FollowState = Readonly<Record<Key, DamperState>>;

/** 半衰期（秒） */
export const FOLLOW_HALFLIFE: Readonly<Record<Key, number>> = {
  eyeX: 0.025,
  eyeY: 0.025,
  headYaw: 0.07,
  headPitch: 0.07,
  headRoll: 0.07,
  bodyLean: 0.18,
};

const KEYS = Object.keys(FOLLOW_HALFLIFE) as Key[];

export function initialFollow(): FollowState {
  return Object.fromEntries(KEYS.map((k) => [k, { x: 0, v: 0 }])) as Record<Key, DamperState>;
}

export function stepFollow(state: FollowState, target: LookTarget, dt: number): FollowState {
  return Object.fromEntries(
    KEYS.map((k) => [k, damperStep(state[k], target[k], FOLLOW_HALFLIFE[k], dt)]),
  ) as Record<Key, DamperState>;
}

/** 取出当前值（交给 ParamMixer 的 LookAt 图层） */
export function followValues(state: FollowState): LookTarget {
  return Object.fromEntries(KEYS.map((k) => [k, state[k].x])) as unknown as LookTarget;
}
