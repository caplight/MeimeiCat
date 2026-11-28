import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { glyphVisual, GLYPH, PRIVACY_SYMBOLS, ParticleSystem } from './particles';
import { SeededRng } from '../ports/rng';

// T003-06/07 · REQ-F2-010/012/013 · PLAN-003 §2.4

const kb = { x: 220, y: 350 };

describe('键帽粒子', () => {
  it('生成参数在规格范围内：上升 60–90 px/s、水平 ±15 px/s、寿命 700–900 ms', () => {
    const ps = new ParticleSystem();
    const rng = new SeededRng(1);
    for (let i = 0; i < 100; i++) ps.spawnGlyph(i, kb, 'A', rng);
    for (const p of ps.active()) {
      expect(p.kind).toBe('glyph');
      expect(p.label).toBe('A');
      expect(p.vy).toBeGreaterThanOrEqual(60);
      expect(p.vy).toBeLessThanOrEqual(90);
      expect(Math.abs(p.vx)).toBeLessThanOrEqual(15);
      expect(p.life).toBeGreaterThanOrEqual(700);
      expect(p.life).toBeLessThanOrEqual(900);
    }
  });

  it('外观：0.6 起跳、前 120 ms 回弹超过 1、之后为 1；最后 40% 淡出；一直上升', () => {
    const ps = new ParticleSystem();
    ps.spawnGlyph(0, kb, 'K', new SeededRng(2));
    const p = ps.active()[0]!;
    expect(glyphVisual(p, 0).scale).toBeCloseTo(0.6, 5);
    let peak = 0;
    for (let t = 0; t <= GLYPH.popMs; t += 5) peak = Math.max(peak, glyphVisual(p, t).scale);
    expect(peak).toBeGreaterThan(1.05);
    expect(glyphVisual(p, 300).scale).toBe(1);
    expect(glyphVisual(p, p.life * 0.5).alpha).toBe(1);
    expect(glyphVisual(p, p.life).alpha).toBeCloseTo(0, 5);
    expect(glyphVisual(p, 400).y).toBeLessThan(glyphVisual(p, 100).y);
  });

  it('AC-F2-012-a 属性：任意按键节奏下，活跃键帽数都不超过 24', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 40 }), { maxLength: 400 }), (gaps) => {
        const ps = new ParticleSystem();
        const rng = new SeededRng(3);
        let t = 0;
        for (const g of gaps) {
          t += g;
          ps.prune(t);
          ps.spawnGlyph(t, kb, 'X', rng);
          expect(ps.count('glyph')).toBeLessThanOrEqual(GLYPH.max);
        }
      }),
    );
  });

  it('超过上限时，最早的那个立即进入快速淡出（而不是直接消失）', () => {
    const ps = new ParticleSystem();
    const rng = new SeededRng(4);
    for (let i = 0; i < GLYPH.max; i++) ps.spawnGlyph(i, kb, String(i), rng);
    const oldest = ps.active().find((p) => p.label === '0')!;
    ps.spawnGlyph(30, kb, 'new', rng);
    expect(ps.count('glyph')).toBe(GLYPH.max);
    const retired = ps.retiring().find((p) => p.id === oldest.id);
    expect(retired).toBeDefined();
    expect(glyphVisual(retired!, 30 + GLYPH.retireMs).alpha).toBeCloseTo(0, 5);
  });

  it('AC-F2-013-a 隐私模式：符号集中没有字母和数字', () => {
    for (const s of PRIVACY_SYMBOLS) expect(s).not.toMatch(/[A-Za-z0-9]/);
  });
});
