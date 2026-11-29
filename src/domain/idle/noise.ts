/**
 * 一维平滑值噪声（PLAN-005 §2）：整数节点上放随机值，节点之间用 smoothstep 插值。
 * 输出 ∈ [−1, 1]、连续、由种子决定。用来给头部和尾巴加入「不机械」的微动。
 */
import { smoothstep } from '../math';
import type { Rng } from '../ports/rng';

const SIZE = 256;

export function makeNoise1D(rng: Rng): (t: number) => number {
  const knots = Array.from({ length: SIZE }, () => rng.uniform(-1, 1));
  const at = (i: number) => knots[((i % SIZE) + SIZE) % SIZE]!;
  return (t: number) => {
    const i = Math.floor(t);
    const a = at(i);
    const b = at(i + 1);
    return a + (b - a) * smoothstep(0, 1, t - i);
  };
}
