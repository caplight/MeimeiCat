import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CLIPS,
  ClipPlayer,
  IdleActionScheduler,
  parseClip,
  sampleClip,
  type Clip,
} from './clips';
import { SeededRng } from '../ports/rng';
import type { Mode } from '../state/petState';

// T005-05/06 · REQ-IDLE-004/006 · PLAN-005 §3

const yawnLike: Clip = {
  id: 'test',
  duration: 1.6,
  tracks: {
    mouthOpen: [
      [0, 0],
      [0.5, 1],
      [1.2, 1],
      [1.6, 0],
    ],
  },
};

describe('parseClip（T005-05：schema 校验）', () => {
  it('合法的 clip 原样解析', () => {
    expect(parseClip(yawnLike)).toEqual(yawnLike);
  });

  it.each([
    ['缺少 id', { duration: 1, tracks: {} }],
    ['时长不为正', { id: 'x', duration: 0, tracks: {} }],
    ['未知参数', { id: 'x', duration: 1, tracks: { wings: [[0, 0]] } }],
    [
      '关键帧时间不递增',
      {
        id: 'x',
        duration: 1,
        tracks: {
          mouthOpen: [
            [0.5, 0],
            [0.2, 1],
          ],
        },
      },
    ],
    [
      '关键帧超出时长',
      {
        id: 'x',
        duration: 1,
        tracks: {
          mouthOpen: [
            [0, 0],
            [1.5, 1],
          ],
        },
      },
    ],
    ['数值超出参数范围', { id: 'x', duration: 1, tracks: { mouthOpen: [[0, 2]] } }],
    ['关键帧格式错误', { id: 'x', duration: 1, tracks: { mouthOpen: [[0]] } }],
  ])('拒绝：%s', (_name, json) => {
    expect(() => parseClip(json)).toThrow();
  });

  it('契约：所有内置 clip（assets/pet/clips/*.json）都能通过校验', () => {
    expect(BUILTIN_CLIPS.map((c) => c.id).sort()).toEqual(['earTwitch', 'lickLips', 'yawn']);
  });
});

describe('sampleClip', () => {
  it('关键帧之间线性插值，两端外推为端点值', () => {
    expect(sampleClip(yawnLike, 0.25).mouthOpen).toBeCloseTo(0.5);
    expect(sampleClip(yawnLike, 0.8).mouthOpen).toBe(1);
    expect(sampleClip(yawnLike, -1).mouthOpen).toBe(0);
    expect(sampleClip(yawnLike, 9).mouthOpen).toBe(0);
  });
});

describe('ClipPlayer（前后 0.15 s 淡入淡出）', () => {
  it('播放期间返回带权重的覆盖层，结束后返回 null', () => {
    const p = new ClipPlayer();
    p.play(yawnLike, 1_000);
    expect(p.playing).toBe('test');
    expect(p.update(1_000)!.weight).toBe(0);
    expect(p.update(1_150)!.weight).toBeCloseTo(1, 5);
    const mid = p.update(1_800)!;
    expect(mid.weight).toBe(1);
    expect(mid.values.mouthOpen).toBe(1);
    expect(p.update(1_000 + 1_600 - 75)!.weight).toBeCloseTo(0.5, 5);
    expect(p.update(2_700)).toBeNull();
    expect(p.playing).toBeNull();
  });
});

describe('IdleActionScheduler（T005-06）', () => {
  function simulate(seed: number, modeAt: (t: number) => Mode, ms: number) {
    const s = new IdleActionScheduler(new SeededRng(seed), BUILTIN_CLIPS);
    const started: { t: number; id: string }[] = [];
    for (let t = 0; t <= ms; t += 100) {
      const clip = s.update(t, modeAt(t));
      if (clip) started.push({ t, id: clip.id });
    }
    return started;
  }

  it('REQ-IDLE-004 idle 10 分钟：间隔 8–40 s，同一个动作不连续出现', () => {
    const started = simulate(1, () => 'idle', 10 * 60_000);
    expect(started.length).toBeGreaterThanOrEqual(15);
    expect(started.length).toBeLessThanOrEqual(75);
    for (let i = 1; i < started.length; i++) {
      expect(started[i]!.id).not.toBe(started[i - 1]!.id);
      expect(started[i]!.t - started[i - 1]!.t).toBeGreaterThanOrEqual(8_000);
    }
  });

  it('打字、被摸、睡觉、隐藏时不播放小动作', () => {
    for (const mode of ['typing', 'petting', 'sleeping', 'hidden', 'dragged'] as const) {
      expect(simulate(2, () => mode, 5 * 60_000)).toEqual([]);
    }
  });
});
