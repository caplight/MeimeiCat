/**
 * 粒子系统（T004-05 · REQ-F3-003 · PLAN-004 §3）。只存「出生参数」，外观由纯函数按时间计算，
 * 因此结果完全由时间和种子决定，便于测试与回放。F2 的键帽浮出（SPEC-003）会复用同一套机制。
 */
import type { Point } from '../hit/hitTest';
import type { Rng } from '../ports/rng';

export type ParticleKind = 'heart';

export interface Particle {
  readonly id: number;
  readonly kind: ParticleKind;
  readonly born: number;
  /** 寿命（ms） */
  readonly life: number;
  readonly x0: number;
  readonly y0: number;
  /** 上升速度（px/s） */
  readonly vy: number;
  readonly phase: number;
  /** 色调序号（渲染器决定具体颜色，SPEC-006 提供 2–3 种爱心色调） */
  readonly tint: number;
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
      vy: rng.uniform(HEART.riseMin, HEART.riseMax),
      phase: rng.uniform(0, 2 * Math.PI),
      tint: Math.floor(rng.next() * HEART.tints),
    });
  }

  /** 移除寿命已尽的粒子 */
  prune(now: number): void {
    this.items = this.items.filter((p) => now - p.born < p.life);
  }

  active(): ReadonlyArray<Particle> {
    return this.items;
  }

  count(kind: ParticleKind): number {
    return this.items.reduce((n, p) => (p.kind === kind ? n + 1 : n), 0);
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

export function heartVisual(p: Particle, now: number): Visual {
  const ageMs = Math.max(0, now - p.born);
  const age = ageMs / 1000;
  const k = ageMs / p.life;
  return {
    x: p.x0 + HEART.swayPx * Math.sin(2 * Math.PI * HEART.swayHz * age + p.phase),
    y: p.y0 - p.vy * age,
    scale: ageMs >= HEART.popMs ? 1 : easeOutBack(ageMs / HEART.popMs),
    alpha: k <= HEART.fadeFrom ? 1 : Math.max(0, (1 - k) / (1 - HEART.fadeFrom)),
  };
}
