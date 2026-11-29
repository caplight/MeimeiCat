/**
 * 小动作 clip（T005-05/06 · REQ-IDLE-004/006 · PLAN-005 §3）。
 * clip 只是参数曲线，与形象无关，四套形象共用（ADR-0008），文件放在 assets/pet/clips/。
 */
import { clamp } from '../math';
import { PARAM_NAMES, PARAM_RANGES, type ParamName } from '../params';
import type { Rng } from '../ports/rng';
import type { Mode } from '../state/petState';
import type { ParamValues } from '../motion/mixer';
import earTwitch from '../../../assets/pet/clips/earTwitch.json';
import lickLips from '../../../assets/pet/clips/lickLips.json';
import yawn from '../../../assets/pet/clips/yawn.json';

export type Keyframe = readonly [time: number, value: number];

export interface Clip {
  readonly id: string;
  /** 秒 */
  readonly duration: number;
  readonly tracks: Partial<Record<ParamName, ReadonlyArray<Keyframe>>>;
}

const isParam = (k: string): k is ParamName => (PARAM_NAMES as ReadonlyArray<string>).includes(k);

/** 严格校验（T005-05）：失败时抛出说明原因的错误 */
export function parseClip(json: unknown): Clip {
  const o = json as { id?: unknown; duration?: unknown; tracks?: unknown };
  if (typeof o?.id !== 'string' || o.id === '') throw new Error('clip 缺少 id');
  if (typeof o.duration !== 'number' || !(o.duration > 0))
    throw new Error(`clip ${o.id}：时长必须为正`);
  if (typeof o.tracks !== 'object' || o.tracks === null)
    throw new Error(`clip ${o.id}：缺少 tracks`);
  const tracks: Partial<Record<ParamName, Keyframe[]>> = {};
  for (const [name, frames] of Object.entries(o.tracks)) {
    if (!isParam(name)) throw new Error(`clip ${o.id}：未知参数 ${name}`);
    if (!Array.isArray(frames) || frames.length === 0)
      throw new Error(`clip ${o.id}：${name} 没有关键帧`);
    const [lo, hi] = PARAM_RANGES[name];
    let prevT = -Infinity;
    tracks[name] = frames.map((f: unknown) => {
      if (!Array.isArray(f) || f.length !== 2 || f.some((x) => typeof x !== 'number')) {
        throw new Error(`clip ${o.id}：${name} 的关键帧格式应为 [时间, 数值]`);
      }
      const [t, v] = f as [number, number];
      if (t <= prevT) throw new Error(`clip ${o.id}：${name} 的关键帧时间必须递增`);
      if (t < 0 || t > (o.duration as number))
        throw new Error(`clip ${o.id}：${name} 的关键帧超出时长`);
      if (v < lo || v > hi) throw new Error(`clip ${o.id}：${name} 的数值超出 [${lo}, ${hi}]`);
      prevT = t;
      return [t, v] as const;
    });
  }
  return { id: o.id, duration: o.duration, tracks };
}

/** 内置 clip（启动时校验，资产错误会在测试里第一时间暴露） */
export const BUILTIN_CLIPS: ReadonlyArray<Clip> = [yawn, earTwitch, lickLips].map(parseClip);

function sampleTrack(frames: ReadonlyArray<Keyframe>, t: number): number {
  const first = frames[0]!;
  const last = frames[frames.length - 1]!;
  if (t <= first[0]) return first[1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < frames.length; i++) {
    const [t1, v1] = frames[i]!;
    if (t <= t1) {
      const [t0, v0] = frames[i - 1]!;
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return last[1];
}

/** 在时刻 t（秒）采样所有轨道（分段线性） */
export function sampleClip(clip: Clip, t: number): ParamValues {
  const out: Partial<Record<ParamName, number>> = {};
  for (const [name, frames] of Object.entries(clip.tracks) as [ParamName, Keyframe[]][]) {
    out[name] = sampleTrack(frames, t);
  }
  return out;
}

export const CLIP_FADE_S = 0.15;

/** 按 override 层播放，前后各 0.15 s 淡入淡出 */
export class ClipPlayer {
  private clip: Clip | null = null;
  private startAt = 0;

  get playing(): string | null {
    return this.clip?.id ?? null;
  }

  play(clip: Clip, now: number): void {
    this.clip = clip;
    this.startAt = now;
  }

  update(now: number): { weight: number; values: ParamValues } | null {
    if (!this.clip) return null;
    const t = (now - this.startAt) / 1000;
    if (t >= this.clip.duration) {
      this.clip = null;
      return null;
    }
    const weight = clamp(Math.min(t / CLIP_FADE_S, (this.clip.duration - t) / CLIP_FADE_S), 0, 1);
    return { weight, values: sampleClip(this.clip, t) };
  }
}

const ALLOWED: ReadonlySet<Mode> = new Set(['idle', 'tracking']);

/** 小动作调度（T005-06）：8–40 s 随机间隔，只在 idle / tracking 时播放，不连续重复同一个 */
export class IdleActionScheduler {
  private nextAt: number | null = null;
  private lastId: string | null = null;

  constructor(
    private readonly rng: Rng,
    private readonly clips: ReadonlyArray<Clip>,
    private readonly minMs = 8_000,
    private readonly maxMs = 40_000,
  ) {}

  update(now: number, mode: Mode): Clip | null {
    this.nextAt ??= now + this.rng.uniform(this.minMs, this.maxMs);
    if (now < this.nextAt) return null;
    if (!ALLOWED.has(mode)) {
      this.nextAt = now + 2_000; // 稍后再试
      return null;
    }
    const pool = this.clips.filter((c) => c.id !== this.lastId);
    const clip = this.rng.pick(pool.length > 0 ? pool : this.clips);
    this.lastId = clip.id;
    this.nextAt = now + this.rng.uniform(this.minMs, this.maxMs);
    return clip;
  }
}
