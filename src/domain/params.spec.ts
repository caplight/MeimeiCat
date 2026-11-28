import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { clampParams, DEFAULT_PARAMS, PARAM_NAMES, PARAM_RANGES, type PetParams } from './params';

// PLAN-000 §4：PetParams 契约（域层 ↔ 渲染器 ↔ 美术）

describe('PetParams 契约', () => {
  it('包含 PLAN-000 §4 规定的全部数值参数', () => {
    expect([...PARAM_NAMES].sort()).toEqual(
      [
        'headYaw',
        'headPitch',
        'headRoll',
        'eyeX',
        'eyeY',
        'eyeOpenL',
        'eyeOpenR',
        'eyeHappy',
        'earL',
        'earR',
        'bodyLean',
        'breath',
        'pawL',
        'pawR',
        'pawRToKeyboard',
        'mouseX',
        'mouseY',
        'tailSwing',
        'mouthOpen',
      ].sort(),
    );
  });

  it('默认值都在各自范围内，且睁眼默认为 1', () => {
    for (const name of PARAM_NAMES) {
      const [lo, hi] = PARAM_RANGES[name];
      expect(DEFAULT_PARAMS[name]).toBeGreaterThanOrEqual(lo);
      expect(DEFAULT_PARAMS[name]).toBeLessThanOrEqual(hi);
    }
    expect(DEFAULT_PARAMS.eyeOpenL).toBe(1);
    expect(DEFAULT_PARAMS.eyeOpenR).toBe(1);
  });

  it('属性：clampParams 的输出总在范围内；范围内的值保持不变', () => {
    const anyValue = fc.double({ min: -10, max: 10, noNaN: true });
    fc.assert(
      fc.property(
        fc.array(anyValue, { minLength: PARAM_NAMES.length, maxLength: PARAM_NAMES.length }),
        (vals) => {
          const p = Object.fromEntries(
            PARAM_NAMES.map((n, i) => [n, vals[i]]),
          ) as unknown as PetParams;
          const c = clampParams(p);
          for (const name of PARAM_NAMES) {
            const [lo, hi] = PARAM_RANGES[name];
            expect(c[name]).toBeGreaterThanOrEqual(lo);
            expect(c[name]).toBeLessThanOrEqual(hi);
            // 用 === 比较：-0 与 +0 数值相等（fast-check 反例）
            if (p[name] >= lo && p[name] <= hi) expect(c[name] === p[name]).toBe(true);
          }
        },
      ),
    );
  });

  it('NaN 被替换为默认值（防御渲染器收到非法值）', () => {
    const c = clampParams({ ...DEFAULT_PARAMS, headYaw: Number.NaN });
    expect(c.headYaw).toBe(DEFAULT_PARAMS.headYaw);
  });
});
