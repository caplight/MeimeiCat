/**
 * ParamMixer：把各控制器的图层合成为最终 PetParams（T005-02 · PLAN-000 §5）。
 *
 *   base → override 层（按权重 lerp，按列表顺序）→ additive 层（求和）→ clamp
 *
 * 经验来自 BongoCat v2：呼吸和微动必须是加法，不能覆盖 LookAt（research/01 §2.2）。
 */
import { clamp, lerp } from '../math';
import { clampParams, DEFAULT_PARAMS, type ParamName, type PetParams } from '../params';

export type ParamValues = Partial<Record<ParamName, number>>;

export type ParamLayer =
  | { readonly kind: 'override'; readonly weight: number; readonly values: ParamValues }
  | { readonly kind: 'additive'; readonly values: ParamValues };

export function composeParams(
  layers: ReadonlyArray<ParamLayer>,
  base: Readonly<PetParams> = DEFAULT_PARAMS,
): PetParams {
  const out: PetParams = { ...base };

  for (const layer of layers) {
    if (layer.kind !== 'override') continue;
    const w = clamp(layer.weight, 0, 1);
    for (const [name, v] of Object.entries(layer.values) as [ParamName, number][]) {
      out[name] = lerp(out[name], v, w);
    }
  }

  for (const layer of layers) {
    if (layer.kind !== 'additive') continue;
    for (const [name, v] of Object.entries(layer.values) as [ParamName, number][]) {
      out[name] += v;
    }
  }

  return clampParams(out);
}
