/**
 * 待机微动（T005-04 · REQ-IDLE-002/003/005 · PLAN-005 §2）：
 * - 呼吸（加法层，约 0.25 Hz；睡觉时更慢）；
 * - 头部微动（平滑噪声 ±0.03，加法层，去掉机械感）；
 * - 尾巴慢摆（相位积分，切换状态时不跳变；打字时 ×1.5 频率，睡觉时幅度很小）；
 * - 眼睛开度系数：困倦 0.45、睡觉 0、醒来时逐渐睁开；困倦时缓慢点头。
 */
import { clamp, smoothstep } from '../math';
import type { Rng } from '../ports/rng';
import type { Mode } from '../state/petState';
import { damperStep, type DamperState } from '../motion/damper';
import type { ParamValues } from '../motion/mixer';
import { makeNoise1D } from './noise';

export const IDLE = {
  breathHz: 0.25,
  sleepBreathHz: 0.18,
  microAmp: 0.03,
  microRate: 0.5,
  tailHz: 0.18,
  typingTailFactor: 1.5,
  tailAmp: 0.6,
  sleepTailAmp: 0.15,
  pettingTailAmp: 0.35,
  tailNoise: 0.2,
  drowsyEyes: 0.45,
  wakeMs: 1_500,
  nodHz: 0.12,
  nodDepth: 0.12,
} as const;

export interface IdleMotionInput {
  readonly now: number;
  readonly dt: number;
  readonly mode: Mode;
}

export interface IdleMotionOutput {
  readonly additive: ParamValues;
  readonly tailSwing: number;
  /** 乘到眨眼结果上的眼睛开度系数 */
  readonly eyeOpenScale: number;
}

export class IdleMotion {
  private readonly noiseYaw: (t: number) => number;
  private readonly noisePitch: (t: number) => number;
  private readonly noiseTail: (t: number) => number;
  private breathPhase = 0;
  private tailPhase = 0;
  private tailAmp: DamperState | null = null;
  private mode: Mode | null = null;
  private modeSince = 0;

  constructor(rng: Rng) {
    this.noiseYaw = makeNoise1D(rng);
    this.noisePitch = makeNoise1D(rng);
    this.noiseTail = makeNoise1D(rng);
  }

  update({ now, dt, mode }: IdleMotionInput): IdleMotionOutput {
    if (mode !== this.mode) {
      this.mode = mode;
      this.modeSince = now;
    }
    const t = now / 1000;
    const sleeping = mode === 'sleeping';
    const still = sleeping || mode === 'hidden';

    this.breathPhase += 2 * Math.PI * (sleeping ? IDLE.sleepBreathHz : IDLE.breathHz) * dt;
    const breath = 0.5 + 0.5 * Math.sin(this.breathPhase);

    const tailHz = IDLE.tailHz * (mode === 'typing' ? IDLE.typingTailFactor : 1);
    this.tailPhase += 2 * Math.PI * tailHz * dt;
    const ampTarget = sleeping
      ? IDLE.sleepTailAmp
      : mode === 'petting'
        ? IDLE.pettingTailAmp
        : IDLE.tailAmp;
    this.tailAmp = this.tailAmp
      ? damperStep(this.tailAmp, ampTarget, 0.3, dt)
      : { x: ampTarget, v: 0 };
    const tailNoise = (sleeping ? 0.25 : 1) * IDLE.tailNoise * this.noiseTail(t * 0.3);
    const tailSwing = clamp(this.tailAmp.x * Math.sin(this.tailPhase) + tailNoise, -1, 1);

    const additive: { -readonly [K in keyof ParamValues]: ParamValues[K] } = { breath };
    if (!still) {
      additive.headYaw = IDLE.microAmp * this.noiseYaw(t * IDLE.microRate);
      additive.headPitch = IDLE.microAmp * this.noisePitch(t * IDLE.microRate);
    }
    if (mode === 'drowsy') {
      const nod = 0.5 + 0.5 * Math.sin(2 * Math.PI * IDLE.nodHz * t);
      additive.headPitch = (additive.headPitch ?? 0) - IDLE.nodDepth * nod - 0.05;
    }

    return { additive, tailSwing, eyeOpenScale: this.eyeOpenScale(mode, now) };
  }

  private eyeOpenScale(mode: Mode, now: number): number {
    switch (mode) {
      case 'drowsy':
        return IDLE.drowsyEyes;
      case 'sleeping':
        return 0;
      case 'waking':
        return 0.3 + 0.7 * smoothstep(0, IDLE.wakeMs, now - this.modeSince);
      default:
        return 1;
    }
  }
}
