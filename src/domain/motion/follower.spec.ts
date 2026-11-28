import { describe, expect, it } from 'vitest';
import { followValues, initialFollow, stepFollow } from './follower';
import type { LookTarget } from './lookAt';

// T002-04 · REQ-F1-002 · PLAN-002 §2：眼 0.025 s、头 0.07 s、身体 0.18 s 的分层弹簧

const target: LookTarget = {
  headYaw: 0.8,
  headPitch: 0.4,
  headRoll: -0.1,
  eyeX: 0.9,
  eyeY: -0.5,
  bodyLean: 0.24,
};

function runFor(seconds: number, fps = 60) {
  let s = initialFollow();
  const n = Math.round(seconds * fps);
  for (let i = 0; i < n; i++) s = stepFollow(s, target, 1 / fps);
  return s;
}

describe('stepFollow', () => {
  it('AC-F1-002-a 100 ms 时眼睛已到 80% 以上，而头还不到 80%', () => {
    const s = runFor(0.1);
    expect(s.eyeX.x / target.eyeX).toBeGreaterThan(0.8);
    expect(s.headYaw.x / target.headYaw).toBeLessThan(0.8);
  });

  it('AC-F1-002-a 400 ms 时头已到 95% 以上', () => {
    const s = runFor(0.4);
    expect(s.headYaw.x / target.headYaw).toBeGreaterThan(0.95);
  });

  it('身体最慢：100 ms 时身体的完成度低于头', () => {
    const s = runFor(0.1);
    expect(s.bodyLean.x / target.bodyLean).toBeLessThan(s.headYaw.x / target.headYaw);
  });

  it('followValues 取出各层当前值；初始全为 0', () => {
    expect(followValues(initialFollow())).toEqual({
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      eyeX: 0,
      eyeY: 0,
      bodyLean: 0,
    });
    const s = runFor(1);
    expect(followValues(s).headYaw).toBe(s.headYaw.x);
  });

  it('与帧率无关：30 fps 与 120 fps 跑 0.3 s 的结果一致', () => {
    const a = runFor(0.3, 30);
    const b = runFor(0.3, 120);
    expect(a.headYaw.x).toBeCloseTo(b.headYaw.x, 6);
    expect(a.eyeY.x).toBeCloseTo(b.eyeY.x, 6);
  });
});
