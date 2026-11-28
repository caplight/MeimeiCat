/**
 * 精确临界阻尼器（critically damped spring，解析解）。
 *
 * 与帧率无关：一步走 dt 与拆成多步走完全等价，因此 60 Hz / 120 Hz 屏手感一致（宪章 VIII）。
 * 参数用「半衰期」表达：越小越跟手。参考 Daniel Holden《Spring-It-On》。
 *
 * T002-01 · PLAN-002 §2
 */

export interface DamperState {
  /** 当前值 */
  readonly x: number;
  /** 当前速度（单位/秒） */
  readonly v: number;
}

const LN2_X4 = 4 * Math.LN2;
/** 小于该半衰期视为立即吸附：避免极小值导致 y→∞、0·∞ = NaN（fast-check 反例：halflife = 5e-324） */
const MIN_HALFLIFE = 1e-6;

/**
 * 把状态向目标推进 dt 秒。
 *
 * @param halflife 半衰期（秒）；< 1 µs（含 ≤ 0）表示立即吸附到目标
 * @param dt 时间步长（秒）；应由调用方钳制到合理范围（PLAN-000 §2）
 */
export function damperStep(
  state: DamperState,
  goal: number,
  halflife: number,
  dt: number,
): DamperState {
  if (!(halflife >= MIN_HALFLIFE)) return { x: goal, v: 0 };
  if (dt <= 0) return state;

  const y = LN2_X4 / halflife / 2;
  const j0 = state.x - goal;
  const j1 = state.v + j0 * y;
  const eydt = Math.exp(-y * dt);

  return {
    x: eydt * (j0 + j1 * dt) + goal,
    v: eydt * (state.v - j1 * y * dt),
  };
}
