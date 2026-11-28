import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { composeParams, type ParamLayer } from './mixer';
import { DEFAULT_PARAMS, PARAM_NAMES, PARAM_RANGES } from '../params';

// T005-02 · PLAN-000 §5：base → override（按权重 lerp，按顺序）→ additive（求和）→ clamp

describe('composeParams', () => {
  it('没有图层时输出默认值', () => {
    expect(composeParams([])).toEqual(DEFAULT_PARAMS);
  });

  it('override 权重 1 直接替换，权重 0.5 取中点，权重被钳到 [0, 1]', () => {
    expect(composeParams([{ kind: 'override', weight: 1, values: { headYaw: 0.8 } }]).headYaw).toBe(
      0.8,
    );
    expect(
      composeParams([{ kind: 'override', weight: 0.5, values: { headYaw: 0.8 } }]).headYaw,
    ).toBeCloseTo(0.4);
    expect(composeParams([{ kind: 'override', weight: 7, values: { headYaw: 0.8 } }]).headYaw).toBe(
      0.8,
    );
    expect(
      composeParams([{ kind: 'override', weight: -1, values: { headYaw: 0.8 } }]).headYaw,
    ).toBe(0);
  });

  it('后面的 override 叠在前面之上（Petting 覆盖 LookAt）', () => {
    const p = composeParams([
      { kind: 'override', weight: 1, values: { headYaw: 0.6, headRoll: 0.2 } },
      { kind: 'override', weight: 1, values: { headRoll: -0.5 } },
    ]);
    expect(p.headYaw).toBe(0.6);
    expect(p.headRoll).toBe(-0.5);
  });

  it('additive 在所有 override 之后才叠加，与列表顺序无关', () => {
    const layers: ParamLayer[] = [
      { kind: 'additive', values: { headYaw: 0.1 } },
      { kind: 'override', weight: 1, values: { headYaw: 0.5 } },
    ];
    expect(composeParams(layers).headYaw).toBeCloseTo(0.6);
  });

  it('结果被钳到契约范围', () => {
    const p = composeParams([
      { kind: 'override', weight: 1, values: { headYaw: 0.9 } },
      { kind: 'additive', values: { headYaw: 0.5, eyeOpenL: 3 } },
    ]);
    expect(p.headYaw).toBe(1);
    expect(p.eyeOpenL).toBe(1);
  });

  it('AC-IDLE-002-a 零均值的加法微动不改变 LookAt 的时间平均值', () => {
    const N = 600; // 10 s × 60 fps
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const t = i / 60;
      const micro = 0.03 * Math.sin(2 * Math.PI * 0.25 * t);
      sum += composeParams([
        { kind: 'override', weight: 1, values: { headYaw: 0.6 } },
        { kind: 'additive', values: { headYaw: micro } },
      ]).headYaw;
    }
    expect(Math.abs(sum / N - 0.6)).toBeLessThan(0.02);
  });

  it('属性：任意图层组合下输出都在范围内', () => {
    const val = fc.double({ min: -5, max: 5, noNaN: true });
    const name = fc.constantFrom(...PARAM_NAMES);
    const layer: fc.Arbitrary<ParamLayer> = fc.oneof(
      fc.record({
        kind: fc.constant('override' as const),
        weight: fc.double({ min: -2, max: 2, noNaN: true }),
        values: fc.dictionary(name, val),
      }),
      fc.record({ kind: fc.constant('additive' as const), values: fc.dictionary(name, val) }),
    );
    fc.assert(
      fc.property(fc.array(layer, { maxLength: 8 }), (layers) => {
        const p = composeParams(layers);
        for (const n of PARAM_NAMES) {
          expect(p[n]).toBeGreaterThanOrEqual(PARAM_RANGES[n][0]);
          expect(p[n]).toBeLessThanOrEqual(PARAM_RANGES[n][1]);
        }
      }),
    );
  });
});
