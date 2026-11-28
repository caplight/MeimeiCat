import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  DEFAULT_TIMING,
  frameCapFor,
  initialState,
  MODES,
  step,
  type Mode,
  type PetEvent,
  type PetState,
} from './petState';

// T005-01 · REQ-IDLE-007 · PLAN-005 §1

const T = DEFAULT_TIMING;
const MIN = 60_000;

function stateIn(mode: Mode, now = 0, extra: Partial<PetState> = {}): PetState {
  // 处于 typing 的状态必然刚按过键，否则计时器会立刻把它转回 tracking
  const lastKeyAt = mode === 'typing' ? now : -Infinity;
  return { ...initialState(now), mode, lastKeyAt, ...extra };
}

function go(s: PetState, events: PetEvent[], now: number) {
  return step(s, events, now);
}

describe('事件驱动的转移', () => {
  it.each<[Mode, PetEvent['type'], Mode]>([
    ['idle', 'pointerMoved', 'tracking'],
    ['idle', 'keyDown', 'typing'],
    ['tracking', 'pointerMoved', 'tracking'],
    ['tracking', 'keyDown', 'typing'],
    ['typing', 'pointerMoved', 'typing'], // 动鼠标不打断打字
    ['typing', 'keyDown', 'typing'],
    ['idle', 'petStart', 'petting'],
    ['tracking', 'petStart', 'petting'],
    ['typing', 'petStart', 'petting'],
    ['drowsy', 'pointerMoved', 'tracking'],
    ['drowsy', 'keyDown', 'typing'],
    ['drowsy', 'petStart', 'petting'],
    ['sleeping', 'pointerMoved', 'waking'],
    ['sleeping', 'keyDown', 'waking'],
    ['sleeping', 'petStart', 'waking'], // REQ-F3-006：先被摸醒
    ['tracking', 'dragStart', 'dragged'],
    ['sleeping', 'dragStart', 'dragged'],
    ['dragged', 'dragEnd', 'tracking'],
    ['tracking', 'hide', 'hidden'],
    ['petting', 'hide', 'hidden'],
    ['hidden', 'show', 'tracking'],
  ])('%s + %s → %s', (from, ev, to) => {
    expect(go(stateIn(from), [{ type: ev }], 10).state.mode).toBe(to);
  });

  it('隐藏状态下只有 show 能离开', () => {
    for (const ev of [
      'pointerMoved',
      'keyDown',
      'petStart',
      'petEnd',
      'dragStart',
      'dragEnd',
    ] as const) {
      expect(go(stateIn('hidden'), [{ type: ev }], 10).state.mode).toBe('hidden');
    }
  });

  it('petEnd 回到进入抚摸前的状态（REQ-F3-004）', () => {
    let s = go(stateIn('typing'), [{ type: 'petStart' }], 10).state;
    expect(s.mode).toBe('petting');
    s = go(s, [{ type: 'petEnd' }], 20).state;
    expect(s.mode).toBe('typing');
  });

  it('不在 petting 时收到 petEnd 被忽略', () => {
    expect(go(stateIn('tracking'), [{ type: 'petEnd' }], 10).state.mode).toBe('tracking');
  });
});

describe('计时驱动的转移', () => {
  it('打字停止 2 s 后回到 tracking', () => {
    let s = go(stateIn('idle'), [{ type: 'keyDown' }], 0).state;
    expect(go(s, [], T.typingHoldMs - 1).state.mode).toBe('typing');
    s = go(s, [], T.typingHoldMs).state;
    expect(s.mode).toBe('tracking');
  });

  it('无输入 8 s 后 tracking → idle', () => {
    const s = go(stateIn('idle'), [{ type: 'pointerMoved' }], 0).state;
    expect(go(s, [], T.idleAfterMs - 1).state.mode).toBe('tracking');
    expect(go(s, [], T.idleAfterMs).state.mode).toBe('idle');
  });

  it('AC-IDLE-005-a 无输入 3 分钟困倦、8 分钟入睡；有输入后 1.5 s 内醒来回到 tracking', () => {
    let s = initialState(0);
    for (let t = 0; t <= 8 * MIN; t += 1000) {
      s = go(s, [], t).state;
      if (t === 3 * MIN) expect(s.mode).toBe('drowsy');
    }
    expect(s.mode).toBe('sleeping');

    const wakeAt = 8 * MIN + 500;
    s = go(s, [{ type: 'pointerMoved' }], wakeAt).state;
    expect(s.mode).toBe('waking');
    expect(go(s, [], wakeAt + T.wakeMs - 1).state.mode).toBe('waking');
    expect(go(s, [], wakeAt + T.wakeMs).state.mode).toBe('tracking');
  });

  it('petting、dragged、hidden 不会因为无输入而转入 idle 或睡眠', () => {
    for (const mode of ['petting', 'dragged', 'hidden'] as const) {
      expect(go(stateIn(mode), [], 30 * MIN).state.mode).toBe(mode);
    }
  });
});

describe('effects', () => {
  it('状态变化时发出 modeChanged；帧率上限变化时发出 frameCap（AC-IDLE-008-a）', () => {
    const r = go(stateIn('tracking'), [], T.idleAfterMs);
    expect(r.state.mode).toBe('idle');
    expect(r.effects).toEqual([
      { type: 'modeChanged', from: 'tracking', to: 'idle' },
      { type: 'frameCap', fps: 30 },
    ]);
  });

  it('状态不变时不发任何 effect', () => {
    expect(go(stateIn('tracking'), [{ type: 'pointerMoved' }], 10).effects).toEqual([]);
  });

  it('帧率上限：活跃 60、空闲和困倦 30、睡觉 15、隐藏 0', () => {
    expect(frameCapFor('tracking')).toBe(60);
    expect(frameCapFor('typing')).toBe(60);
    expect(frameCapFor('petting')).toBe(60);
    expect(frameCapFor('dragged')).toBe(60);
    expect(frameCapFor('waking')).toBe(60);
    expect(frameCapFor('idle')).toBe(30);
    expect(frameCapFor('drowsy')).toBe(30);
    expect(frameCapFor('sleeping')).toBe(15);
    expect(frameCapFor('hidden')).toBe(0);
  });
});

describe('属性', () => {
  const event = fc.constantFrom<PetEvent>(
    { type: 'pointerMoved' },
    { type: 'keyDown' },
    { type: 'petStart' },
    { type: 'petEnd' },
    { type: 'dragStart' },
    { type: 'dragEnd' },
    { type: 'hide' },
    { type: 'show' },
  );

  it('任意事件和时间序列下：状态合法；frameCap effect 与新状态一致；since 不晚于 now', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(fc.array(event, { maxLength: 3 }), fc.integer({ min: 0, max: 5 * MIN })),
          {
            maxLength: 60,
          },
        ),
        (steps) => {
          let s = initialState(0);
          let now = 0;
          for (const [events, dt] of steps) {
            now += dt;
            const r = step(s, events, now);
            expect(MODES).toContain(r.state.mode);
            expect(r.state.since).toBeLessThanOrEqual(now);
            for (const e of r.effects) {
              if (e.type === 'frameCap') expect(e.fps).toBe(frameCapFor(r.state.mode));
            }
            s = r.state;
          }
        },
      ),
    );
  });
});
