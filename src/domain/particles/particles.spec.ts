import { describe, expect, it } from 'vitest';
import { heartVisual, ParticleSystem } from './particles';
import { SeededRng } from '../ports/rng';

// T004-05 · REQ-F3-003 · PLAN-004 §3：上升 40–60 px/s、摇摆 1.2 Hz ±8 px、寿命 1.1–1.4 s、
// 前 180 ms 缩放回弹（峰值约 1.15）、最后 35% 淡出

const at = { x: 240, y: 90 };

describe('ParticleSystem（爱心）', () => {
  it('生成的爱心参数在规格范围内', () => {
    const ps = new ParticleSystem();
    const rng = new SeededRng(3);
    for (let i = 0; i < 200; i++) ps.spawnHeart(i, at, rng);
    for (const p of ps.active()) {
      expect(p.vy).toBeGreaterThanOrEqual(40);
      expect(p.vy).toBeLessThanOrEqual(60);
      expect(p.life).toBeGreaterThanOrEqual(1100);
      expect(p.life).toBeLessThanOrEqual(1400);
      expect(Math.abs(p.x0 - at.x)).toBeLessThanOrEqual(15);
    }
  });

  it('prune 移除寿命已尽的粒子；count 按种类计数', () => {
    const ps = new ParticleSystem();
    const rng = new SeededRng(1);
    ps.spawnHeart(0, at, rng);
    ps.spawnHeart(1000, at, rng);
    expect(ps.count('heart')).toBe(2);
    ps.prune(1500); // 第一颗（≤ 1.4 s）已过期，第二颗还活着
    expect(ps.count('heart')).toBe(1);
    ps.prune(3000);
    expect(ps.count('heart')).toBe(0);
  });

  it('每个粒子有唯一 id（渲染器据此复用精灵）', () => {
    const ps = new ParticleSystem();
    const rng = new SeededRng(1);
    for (let i = 0; i < 10; i++) ps.spawnHeart(i, at, rng);
    expect(new Set(ps.active().map((p) => p.id)).size).toBe(10);
  });
});

describe('heartVisual', () => {
  const ps = new ParticleSystem();
  ps.spawnHeart(0, at, new SeededRng(7));
  const p = ps.active()[0]!;

  it('出生时缩放为 0、不透明；随后上升', () => {
    const v0 = heartVisual(p, 0);
    expect(v0.scale).toBeCloseTo(0, 5);
    expect(v0.alpha).toBe(1);
    expect(heartVisual(p, 500).y).toBeLessThan(v0.y);
  });

  it('前 180 ms 内回弹：峰值在 1.1–1.2 之间，之后为 1', () => {
    let peak = 0;
    for (let t = 0; t <= 180; t += 5) peak = Math.max(peak, heartVisual(p, t).scale);
    expect(peak).toBeGreaterThan(1.1);
    expect(peak).toBeLessThan(1.2);
    expect(heartVisual(p, 400).scale).toBe(1);
  });

  it('寿命最后 35% 淡出，到期时完全透明', () => {
    expect(heartVisual(p, p.life * 0.5).alpha).toBe(1);
    expect(heartVisual(p, p.life * 0.8).alpha).toBeLessThan(1);
    expect(heartVisual(p, p.life).alpha).toBeCloseTo(0, 5);
  });

  it('水平方向左右摇摆，幅度不超过 8 px', () => {
    const xs = Array.from({ length: 100 }, (_, i) => heartVisual(p, i * 12).x - p.x0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(8 + 1e-9);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-8 - 1e-9);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(8);
  });
});
