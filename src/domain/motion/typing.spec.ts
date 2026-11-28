import { describe, expect, it } from 'vitest';
import { TypingController, type TypingOutput } from './typing';
import type { KeyEvent } from '../input/normalizer';

// T003-04/05 · REQ-F2-001..004/006 · PLAN-003 §2.3

const FRAME = 1000 / 60;

function run(
  c: TypingController,
  fromMs: number,
  toMs: number,
  script: Record<number, KeyEvent[]> = {},
  cursorMovedAt: number[] = [],
): TypingOutput[] {
  const out: TypingOutput[] = [];
  for (let i = 0, t = fromMs; t <= toMs; i++, t = fromMs + i * FRAME) {
    const frame = Math.round(t);
    const events = Object.entries(script)
      .filter(([k]) => Number(k) <= frame && Number(k) > frame - FRAME)
      .flatMap(([, v]) => v);
    const moved = cursorMovedAt.some((m) => m <= frame && m > frame - FRAME);
    out.push(c.update({ now: t, dt: FRAME / 1000, events, cursorMoved: moved }));
  }
  return out;
}

const down = (code: string): KeyEvent => ({ type: 'down', code });
const up = (code: string): KeyEvent => ({ type: 'up', code });

describe('TypingController', () => {
  it('AC-F2-001-a 左半区按键：40 ms 内左爪落下到 0.8 以上；抬起后回到 0.2 以下', () => {
    const c = new TypingController();
    const out = run(c, 0, 400, { 0: [down('KeyF')], 100: [up('KeyF')] });
    expect(out[Math.floor(40 / FRAME)]!.values.pawL).toBeGreaterThan(0.8);
    expect(out.at(-1)!.values.pawL).toBeLessThan(0.2);
    expect(out.every((o) => (o.values.pawR ?? 0) < 0.01)).toBe(true);
  });

  it('AC-F2-002-a 右半区按键：右爪从鼠标移到键盘按下；600 ms 内没有右半区按键时回到鼠标', () => {
    const c = new TypingController();
    const out = run(c, 0, 1_500, { 0: [down('KeyJ')], 80: [up('KeyJ')] });
    expect(out[Math.round(200 / FRAME)]!.values.pawRToKeyboard).toBeGreaterThan(0.9);
    expect(Math.max(...out.slice(0, 10).map((o) => o.values.pawR ?? 0))).toBeGreaterThan(0.8);
    expect(out.at(-1)!.values.pawRToKeyboard).toBeLessThan(0.1);
  });

  it('REQ-F2-003 光标一动，右爪立刻开始回到鼠标', () => {
    const c = new TypingController();
    const out = run(c, 0, 500, { 0: [down('KeyK')], 50: [up('KeyK')] }, [200]);
    const atMove = out[Math.round(200 / FRAME)]!.values.pawRToKeyboard ?? 0;
    const later = out[Math.round(450 / FRAME)]!.values.pawRToKeyboard ?? 0;
    expect(later).toBeLessThan(atMove);
    expect(later).toBeLessThan(0.3);
  });

  it('REQ-F2-004 空格交给最近没敲过的那只爪', () => {
    const c = new TypingController();
    // 先用左爪敲 F，再敲空格 → 应由右爪敲
    const out = run(c, 0, 300, {
      0: [down('KeyF')],
      30: [up('KeyF')],
      100: [down('Space')],
      150: [up('Space')],
    });
    const during = out[Math.round(130 / FRAME)]!.values;
    expect(during.pawR).toBeGreaterThan(during.pawL ?? 0);
  });

  it('第一次按空格（两只爪都没敲过）由左爪敲，下一次空格换右爪', () => {
    const c = new TypingController();
    const out = run(c, 0, 400, {
      0: [down('Space')],
      60: [up('Space')],
      200: [down('Space')],
      260: [up('Space')],
    });
    const first = out[Math.round(40 / FRAME)]!.values;
    const second = out[Math.round(240 / FRAME)]!.values;
    expect(first.pawL).toBeGreaterThan(first.pawR ?? 0);
    expect(second.pawR).toBeGreaterThan(second.pawL ?? 0);
  });

  it('两只爪可以同时按住（左右半区各一个键）', () => {
    const c = new TypingController();
    const out = run(c, 0, 200, { 0: [down('KeyA'), down('KeyL')] });
    expect(out.at(-1)!.values.pawL).toBeGreaterThan(0.9);
    expect(out.at(-1)!.values.pawR).toBeGreaterThan(0.9);
  });

  it('REQ-F2-006 打字越快越专注；停止 2 s 后恢复常态', () => {
    const c = new TypingController();
    const script: Record<number, KeyEvent[]> = {};
    for (let t = 0; t < 2_000; t += 125) script[t] = [down('KeyE'), up('KeyE')]; // 8 键/秒
    const out = run(c, 0, 4_500, script);
    expect(out[Math.round(1_900 / FRAME)]!.focus).toBeGreaterThan(0.6);
    expect(out.at(-1)!.focus).toBeLessThan(0.1);
  });
});
