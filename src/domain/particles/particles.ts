/**
 * 粒子系统：爱心（T004-05 · REQ-F3-003）与键帽（T003-06/07 · REQ-F2-010/012/013）。
 * 只存「出生参数」，外观由纯函数按时间计算，因此结果完全由时间和种子决定，便于测试与回放。
 */
import type { Point } from '../hit/hitTest';
import type { Rng } from '../ports/rng';

export type ParticleKind = 'heart' | 'glyph';

export interface Particle {
  readonly id: number;
  readonly kind: ParticleKind;
  readonly born: number;
  /** 寿命（ms） */
  readonly life: number;
  readonly x0: number;
  readonly y0: number;
  /** 水平速度（px/s） */
  readonly vx: number;
  /** 上升速度（px/s） */
  readonly vy: number;
  readonly phase: number;
  /** 色调序号（渲染器决定具体颜色） */
  readonly tint: number;
  /** 键帽文字（kind = 'glyph'） */
  readonly label?: string;
  /** 因超出上限被提前淡出的时刻 */
  readonly retiredAt?: number;
}

export const HEART = {
  spreadX: 15,
  riseMin: 40,
  riseMax: 60,
  lifeMin: 1_100,
  lifeMax: 1_400,
  swayHz: 1.2,
  swayPx: 8,
  popMs: 180,
  fadeFrom: 0.65,
  tints: 3,
} as const;

export const GLYPH = {
  spreadX: 20,
  riseMin: 60,
  riseMax: 90,
  vxMax: 15,
  /** 向上的加速度（px/s²）：负重力，越飘越快 */
  lift: 40,
  lifeMin: 700,
  lifeMax: 900,
  popMs: 120,
  startScale: 0.6,
  fadeFrom: 0.6,
  /** REQ-F2-012 同时存在的上限 */
  max: 24,
  retireMs: 120,
} as const;

/** REQ-F2-013 隐私模式下用于替换键帽的装饰符号 */
export const PRIVACY_SYMBOLS: ReadonlyArray<string> = ['✦', '♪', '❀', '✧', '♡'];

export class ParticleSystem {
  private items: Particle[] = [];
  private nextId = 1;

  spawnHeart(now: number, at: Point, rng: Rng): void {
    this.items.push({
      id: this.nextId++,
      kind: 'heart',
      born: now,
      life: rng.uniform(HEART.lifeMin, HEART.lifeMax),
      x0: at.x + rng.uniform(-HEART.spreadX, HEART.spreadX),
      y0: at.y,
      vx: 0,
      vy: rng.uniform(HEART.riseMin, HEART.riseMax),
      phase: rng.uniform(0, 2 * Math.PI),
      tint: Math.floor(rng.next() * HEART.tints),
    });
  }

  /** 超出上限时，最早的那个立即进入快速淡出（REQ-F2-012） */
  spawnGlyph(now: number, at: Point, label: string, rng: Rng): void {
    if (this.count('glyph') >= GLYPH.max) {
      const oldest = this.items.find((p) => p.kind === 'glyph' && p.retiredAt === undefined);
      if (oldest) {
        this.items = this.items.map((p) => (p === oldest ? { ...p, retiredAt: now } : p));
      }
    }
    this.items.push({
      id: this.nextId++,
      kind: 'glyph',
      born: now,
      life: rng.uniform(GLYPH.lifeMin, GLYPH.lifeMax),
      x0: at.x + rng.uniform(-GLYPH.spreadX, GLYPH.spreadX),
      y0: at.y,
      vx: rng.uniform(-GLYPH.vxMax, GLYPH.vxMax),
      vy: rng.uniform(GLYPH.riseMin, GLYPH.riseMax),
      phase: 0,
      tint: 0,
      label,
    });
  }

  /** 移除寿命已尽或淡出完成的粒子 */
  prune(now: number): void {
    this.items = this.items.filter(
      (p) =>
        now - p.born < p.life && (p.retiredAt === undefined || now - p.retiredAt < GLYPH.retireMs),
    );
  }

  /** 全部粒子（包括正在快速淡出的），供渲染 */
  active(): ReadonlyArray<Particle> {
    return this.items;
  }

  /** 正在因超限而快速淡出的粒子 */
  retiring(): ReadonlyArray<Particle> {
    return this.items.filter((p) => p.retiredAt !== undefined);
  }

  /** 计数不含正在淡出的粒子 */
  count(kind: ParticleKind): number {
    return this.items.reduce(
      (n, p) => (p.kind === kind && p.retiredAt === undefined ? n + 1 : n),
      0,
    );
  }
}

/** easeOutBack，c1 = 2.2 时峰值约 1.15 */
function easeOutBack(t: number): number {
  const c1 = 2.2;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

export interface Visual {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly alpha: number;
}

function fade(ageMs: number, life: number, fadeFrom: number): number {
  const k = ageMs / life;
  return k <= fadeFrom ? 1 : Math.max(0, (1 - k) / (1 - fadeFrom));
}

export function heartVisual(p: Particle, now: number): Visual {
  const ageMs = Math.max(0, now - p.born);
  const age = ageMs / 1000;
  return {
    x: p.x0 + HEART.swayPx * Math.sin(2 * Math.PI * HEART.swayHz * age + p.phase),
    y: p.y0 - p.vy * age,
    scale: ageMs >= HEART.popMs ? 1 : easeOutBack(ageMs / HEART.popMs),
    alpha: fade(ageMs, p.life, HEART.fadeFrom),
  };
}

export function glyphVisual(p: Particle, now: number): Visual {
  const ageMs = Math.max(0, now - p.born);
  const age = ageMs / 1000;
  const retire =
    p.retiredAt === undefined ? 1 : Math.max(0, 1 - (now - p.retiredAt) / GLYPH.retireMs);
  const pop = ageMs >= GLYPH.popMs ? 1 : easeOutBack(ageMs / GLYPH.popMs);
  return {
    x: p.x0 + p.vx * age,
    y: p.y0 - (p.vy * age + 0.5 * GLYPH.lift * age * age),
    scale: GLYPH.startScale + (1 - GLYPH.startScale) * pop,
    alpha: fade(ageMs, p.life, GLYPH.fadeFrom) * retire,
  };
}
