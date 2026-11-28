import { describe, expect, it } from 'vitest';
import { AttentionModel } from './attention';
import { SeededRng } from '../ports/rng';

// T002-06 · REQ-F1-004 · PLAN-002 §4

const head = { x: 200, y: 150 };
const cursor = { x: 700, y: 400 };

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe('AttentionModel', () => {
  it('光标在动时，目标就是光标', () => {
    const m = new AttentionModel(new SeededRng(1));
    const r = m.update(0, cursor, head);
    expect(r.target).toEqual(cursor);
    expect(r.mode).toBe('engaged');
  });

  it('AC-F1-004-a 光标静止超过 8 s 后进入 wandering，目标逐渐偏离光标', () => {
    const m = new AttentionModel(new SeededRng(1));
    m.update(0, cursor, head);
    expect(m.update(7_999, cursor, head).mode).toBe('engaged');
    const r = m.update(8_000, cursor, head);
    expect(r.mode).toBe('wandering');
    // 过渡结束后，目标不再是光标
    const later = m.update(8_000 + 1_300, cursor, head);
    expect(dist(later.target, cursor)).toBeGreaterThan(50);
  });

  it('wandering 的目标切换是平滑的（1.2 s 内逐步过渡，不会一帧跳过去）', () => {
    const m = new AttentionModel(new SeededRng(1));
    m.update(0, cursor, head);
    const a = m.update(8_000, cursor, head).target;
    const b = m.update(8_016, cursor, head).target;
    expect(dist(a, b)).toBeLessThan(30);
  });

  it('AC-F1-004-a 光标移动 ≥ 1 px 时，一帧之内回到光标，并发出 perk', () => {
    const m = new AttentionModel(new SeededRng(1));
    m.update(0, cursor, head);
    m.update(9_000, cursor, head);
    const moved = { x: cursor.x + 1, y: cursor.y };
    const r = m.update(9_016, moved, head);
    expect(r.mode).toBe('engaged');
    expect(r.target).toEqual(moved);
    expect(r.perk).toBe(true);
    expect(m.update(9_032, moved, head).perk).toBe(false);
  });

  it('不足 1 px 的抖动不算移动', () => {
    const m = new AttentionModel(new SeededRng(1));
    m.update(0, cursor, head);
    m.update(5_000, { x: cursor.x + 0.4, y: cursor.y }, head);
    expect(m.update(8_000, cursor, head).mode).toBe('wandering');
  });

  it('wandering 时每 2–5 s 换一个张望点；张望点在头部附近 400 px 内', () => {
    const m = new AttentionModel(new SeededRng(5));
    m.update(0, cursor, head);
    const targets: { x: number; y: number }[] = [];
    for (let t = 8_000; t <= 40_000; t += 100) {
      const r = m.update(t, cursor, head);
      targets.push(r.target);
      expect(dist(r.target, head)).toBeLessThanOrEqual(Math.max(400, dist(cursor, head)) + 1e-6);
    }
    const distinct = new Set(targets.map((p) => `${p.x.toFixed(0)},${p.y.toFixed(0)}`));
    expect(distinct.size).toBeGreaterThan(5);
  });

  it('确定性：同一种子得到同一目标序列', () => {
    const run = () => {
      const m = new AttentionModel(new SeededRng(9));
      m.update(0, cursor, head);
      return [10_000, 15_000, 20_000].map((t) => m.update(t, cursor, head).target);
    };
    expect(run()).toEqual(run());
  });
});
