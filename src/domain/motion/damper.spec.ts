import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { damperStep, type DamperState } from './damper';

// T002-01 · PLAN-002 §2：精确临界阻尼器（与帧率无关），F1/F2/F3 的所有平滑都基于它

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function run(state: DamperState, goal: number, halflife: number, dts: number[]): DamperState {
  return dts.reduce((s, dt) => damperStep(s, goal, halflife, dt), state);
}

describe('damperStep', () => {
  it('已在目标且静止时保持不动', () => {
    const s = damperStep({ x: 0.5, v: 0 }, 0.5, 0.1, 1 / 60);
    expect(s.x).toBeCloseTo(0.5, 12);
    expect(s.v).toBeCloseTo(0, 12);
  });

  it('dt = 0 时状态不变', () => {
    const s = damperStep({ x: 0.2, v: 1.5 }, 1, 0.1, 0);
    expect(s).toEqual({ x: 0.2, v: 1.5 });
  });

  it('半衰期 ≤ 0 时直接吸附到目标', () => {
    expect(damperStep({ x: 0, v: 3 }, 1, 0, 1 / 60)).toEqual({ x: 1, v: 0 });
    expect(damperStep({ x: 0, v: 3 }, 1, -1, 1 / 60)).toEqual({ x: 1, v: 0 });
  });

  it('半衰期极小（< 1 µs）时视为立即吸附，不产生 NaN', () => {
    expect(damperStep({ x: 0, v: 0 }, 1, 5e-324, 5e-324)).toEqual({ x: 1, v: 0 });
  });

  it('经过 10 个半衰期后误差小于 1%', () => {
    const s = run({ x: 0, v: 0 }, 1, 0.07, Array<number>(42).fill(1 / 60)); // ≈ 0.7 s
    expect(Math.abs(1 - s.x)).toBeLessThan(0.01);
  });

  it('属性：与帧率无关——一步 dt 与拆成 n 步的结果一致', () => {
    fc.assert(
      fc.property(
        finite(-10, 10),
        finite(-50, 50),
        finite(-10, 10),
        finite(0.01, 1),
        finite(0.001, 0.2),
        fc.integer({ min: 2, max: 12 }),
        (x, v, goal, halflife, dt, n) => {
          const once = damperStep({ x, v }, goal, halflife, dt);
          const split = run({ x, v }, goal, halflife, Array<number>(n).fill(dt / n));
          expect(split.x).toBeCloseTo(once.x, 6);
          expect(split.v).toBeCloseTo(once.v, 5);
        },
      ),
    );
  });

  it('属性：从静止出发时单调逼近目标，不过冲', () => {
    fc.assert(
      fc.property(
        finite(-10, 10),
        finite(-10, 10),
        finite(0.01, 1),
        fc.array(finite(0.0001, 0.05), { minLength: 1, maxLength: 200 }),
        (x0, goal, halflife, dts) => {
          let s: DamperState = { x: x0, v: 0 };
          let prevDist = Math.abs(goal - x0);
          for (const dt of dts) {
            s = damperStep(s, goal, halflife, dt);
            const dist = Math.abs(goal - s.x);
            expect(dist).toBeLessThanOrEqual(prevDist + 1e-9);
            // 不越过目标：与初始偏差同号或为 0
            expect((goal - s.x) * (goal - x0)).toBeGreaterThanOrEqual(-1e-9);
            prevDist = dist;
          }
        },
      ),
    );
  });

  it('属性：输出总是有限值（任意有限输入）', () => {
    fc.assert(
      fc.property(
        finite(-1e3, 1e3),
        finite(-1e3, 1e3),
        finite(-1e3, 1e3),
        finite(-1, 5),
        finite(0, 0.05),
        (x, v, goal, halflife, dt) => {
          const s = damperStep({ x, v }, goal, halflife, dt);
          expect(Number.isFinite(s.x)).toBe(true);
          expect(Number.isFinite(s.v)).toBe(true);
        },
      ),
    );
  });
});
