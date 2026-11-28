import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { lookAtTarget } from './lookAt';

// T002-03 · SPEC-002 · PLAN-002 §2

const head = { center: { x: 180, y: 120 }, radius: 80 };
const at = (dx: number, dy: number) => ({ x: head.center.x + dx, y: head.center.y + dy });

describe('lookAtTarget', () => {
  it('AC-F1-001-a 光标在右上方 (+400, −300) 时看向右上', () => {
    const t = lookAtTarget(at(400, -300), head);
    expect(t.headYaw).toBeGreaterThan(0.5);
    expect(t.headPitch).toBeGreaterThan(0.3);
    expect(t.eyeX).toBeGreaterThan(0);
    expect(t.eyeY).toBeLessThan(0); // 眼球 Y 使用屏幕方向：负值朝上
  });

  it('AC-F1-001-b 按「相对猫头」的方向看：光标在头左侧 300 px 时 headYaw < 0', () => {
    expect(lookAtTarget(at(-300, 0), head).headYaw).toBeLessThan(0);
  });

  it('光标在正下方时低头，但低头幅度不超过 0.6', () => {
    const t = lookAtTarget(at(0, 5000), head);
    expect(t.headPitch).toBeLessThan(0);
    expect(t.headPitch).toBeGreaterThanOrEqual(-0.6);
  });

  it('AC-F1-006-a 光标在头部中心 10 px 内左右各动 5 px 时 |ΔheadYaw| < 0.1', () => {
    const a = lookAtTarget(at(-5, 3), head);
    const b = lookAtTarget(at(5, 3), head);
    expect(Math.abs(a.headYaw - b.headYaw)).toBeLessThan(0.1);
  });

  it('歪头与转头、抬头耦合：右上歪头方向与左上相反', () => {
    const ur = lookAtTarget(at(300, -300), head).headRoll;
    const ul = lookAtTarget(at(-300, -300), head).headRoll;
    expect(Math.sign(ur)).toBe(-Math.sign(ul));
  });

  it('身体慢层的目标是转头的 0.3 倍', () => {
    const t = lookAtTarget(at(400, 0), head);
    expect(t.bodyLean).toBeCloseTo(0.3 * t.headYaw, 12);
  });

  it('属性：任意光标位置的输出都在 [−1, 1] 内', () => {
    const coord = fc.double({ min: -1e5, max: 1e5, noNaN: true });
    fc.assert(
      fc.property(coord, coord, (x, y) => {
        const t = lookAtTarget({ x, y }, head);
        for (const v of Object.values(t)) {
          expect(v).toBeGreaterThanOrEqual(-1);
          expect(v).toBeLessThanOrEqual(1);
        }
      }),
    );
  });

  it('属性：光标越往右，headYaw 越大（单调）', () => {
    fc.assert(
      fc.property(fc.double({ min: 100, max: 3000, noNaN: true }), (dx) => {
        expect(lookAtTarget(at(dx + 50, 0), head).headYaw).toBeGreaterThanOrEqual(
          lookAtTarget(at(dx, 0), head).headYaw - 1e-12,
        );
      }),
    );
  });
});
