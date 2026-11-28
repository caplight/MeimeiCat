import { describe, expect, it } from 'vitest';
import { PettingController, type PettingOutput } from './petting';
import { SeededRng } from '../ports/rng';

// T004-04/05 · REQ-F3-002/003/004 · PLAN-004 §2

const head = { center: { x: 240, y: 175 }, radius: 85 };
const FRAME = 1000 / 60;

function simulate(
  c: PettingController,
  fromMs: number,
  toMs: number,
  petting: boolean,
  cursorAt: (t: number) => { x: number; y: number },
  hearts: { alive: number[] } = { alive: [] },
): PettingOutput[] {
  const out: PettingOutput[] = [];
  for (let t = fromMs; t <= toMs; t += FRAME) {
    hearts.alive = hearts.alive.filter((born) => t - born < 1250);
    const o = c.update({
      now: t,
      dt: FRAME / 1000,
      petting,
      cursor: cursorAt(t),
      head,
      activeHearts: hearts.alive.length,
    });
    if (o.spawnHeart) hearts.alive.push(t);
    out.push(o);
  }
  return out;
}

const stroking = (t: number) => ({ x: 240 + 20 * Math.sin((2 * Math.PI * t) / 333), y: 175 });

describe('PettingController', () => {
  it('AC-F3-001-a 进入抚摸后 300 ms 内覆盖权重达到 0.8 以上（眯眼）', () => {
    const c = new PettingController(new SeededRng(1));
    const out = simulate(c, 0, 300, true, stroking);
    expect(out.at(-1)!.weight).toBeGreaterThan(0.8);
    expect(out.at(-1)!.values.eyeHappy).toBe(1);
  });

  it('AC-F3-004-a 结束后 300 ms 内权重降到 0.2 以下', () => {
    const c = new PettingController(new SeededRng(1));
    simulate(c, 0, 1000, true, stroking);
    const out = simulate(c, 1000 + FRAME, 1300, false, stroking);
    expect(out.at(-1)!.weight).toBeLessThan(0.2);
  });

  it('REQ-F3-002 头朝光标方向倾斜：光标在头右侧时 headRoll、headYaw > 0，耳朵后压', () => {
    const c = new PettingController(new SeededRng(1));
    const out = simulate(c, 0, 300, true, () => ({ x: 300, y: 175 }));
    const v = out.at(-1)!.values;
    expect(v.headRoll).toBeGreaterThan(0);
    expect(v.headYaw).toBeGreaterThan(0);
    expect(v.earL).toBeLessThan(0);
    expect(v.earR).toBeLessThan(0);
  });

  it('蹭的摆动随光标往复变化方向（加法层）', () => {
    const c = new PettingController(new SeededRng(1));
    const out = simulate(c, 0, 1000, true, stroking);
    const rub = out.slice(20).map((o) => o.additive.headRoll ?? 0);
    expect(Math.max(...rub)).toBeGreaterThan(0.02);
    expect(Math.min(...rub)).toBeLessThan(-0.02);
  });

  it('AC-F3-003-a 抚摸 5 s：共冒出 7–13 颗爱心，任何时刻不超过 5 颗；第一颗在 700 ms 内', () => {
    const c = new PettingController(new SeededRng(5));
    const hearts = { alive: [] as number[] };
    const out = simulate(c, 0, 5000, true, stroking, hearts);
    const spawnTimes = out.map((o, i) => (o.spawnHeart ? i * FRAME : -1)).filter((t) => t >= 0);
    expect(spawnTimes.length).toBeGreaterThanOrEqual(7);
    expect(spawnTimes.length).toBeLessThanOrEqual(13);
    expect(spawnTimes[0]).toBeLessThanOrEqual(700);
    expect(hearts.alive.length).toBeLessThanOrEqual(5);
  });

  it('已有 5 颗爱心时推迟生成', () => {
    const c = new PettingController(new SeededRng(5));
    const out = [] as PettingOutput[];
    for (let t = 0; t <= 2000; t += FRAME) {
      out.push(
        c.update({
          now: t,
          dt: FRAME / 1000,
          petting: true,
          cursor: stroking(t),
          head,
          activeHearts: 5,
        }),
      );
    }
    expect(out.some((o) => o.spawnHeart)).toBe(false);
  });

  it('REQ-F3-004 退出抚摸时冒出最后一颗爱心（仅一次）', () => {
    const c = new PettingController(new SeededRng(1));
    simulate(c, 0, 1000, true, stroking);
    const out = simulate(c, 1000 + FRAME, 2000, false, stroking);
    expect(out.filter((o) => o.spawnHeart)).toHaveLength(1);
    expect(out[0]!.spawnHeart).toBe(true);
  });

  it('从未被摸时不产生爱心，权重为 0', () => {
    const c = new PettingController(new SeededRng(1));
    const out = simulate(c, 0, 2000, false, stroking);
    expect(out.some((o) => o.spawnHeart)).toBe(false);
    expect(out.at(-1)!.weight).toBe(0);
  });

  it('没有光标时不倾斜也不摆动', () => {
    const c = new PettingController(new SeededRng(1));
    const o = c.update({ now: 0, dt: 0.016, petting: true, cursor: null, head, activeHearts: 0 });
    expect(o.values.headRoll).toBe(0);
    expect(o.additive.headRoll ?? 0).toBe(0);
  });
});
