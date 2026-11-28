/**
 * PetParams：域层 ↔ 渲染器 ↔ 美术的唯一契约（PLAN-000 §4、ADR-0008）。
 * 所有数值都是归一化的，由渲染器（rig.json）映射为具体的位移和旋转。
 */
import { clamp } from './math';

export const PARAM_RANGES = {
  headYaw: [-1, 1],
  headPitch: [-1, 1],
  headRoll: [-1, 1],
  eyeX: [-1, 1],
  eyeY: [-1, 1],
  eyeOpenL: [0, 1],
  eyeOpenR: [0, 1],
  eyeHappy: [0, 1],
  earL: [-1, 1],
  earR: [-1, 1],
  bodyLean: [-1, 1],
  breath: [0, 1],
  pawL: [0, 1],
  pawR: [0, 1],
  pawRToKeyboard: [0, 1],
  mouseX: [-1, 1],
  mouseY: [-1, 1],
  tailSwing: [-1, 1],
  mouthOpen: [0, 1],
} as const satisfies Record<string, readonly [number, number]>;

export type ParamName = keyof typeof PARAM_RANGES;
export type PetParams = Record<ParamName, number>;

export const PARAM_NAMES = Object.keys(PARAM_RANGES) as ReadonlyArray<ParamName>;

export const DEFAULT_PARAMS: Readonly<PetParams> = Object.freeze({
  ...(Object.fromEntries(PARAM_NAMES.map((n) => [n, 0])) as PetParams),
  eyeOpenL: 1,
  eyeOpenR: 1,
});

/** 钳到契约范围；NaN 回退为默认值 */
export function clampParams(p: Readonly<PetParams>): PetParams {
  const out = {} as PetParams;
  for (const name of PARAM_NAMES) {
    const [lo, hi] = PARAM_RANGES[name];
    const v = p[name];
    out[name] = Number.isNaN(v) ? DEFAULT_PARAMS[name] : clamp(v, lo, hi);
  }
  return out;
}
