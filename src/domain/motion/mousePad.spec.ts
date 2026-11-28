import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { mapToPad } from './mousePad';

// T002-05 · REQ-F1-003 · PLAN-002 §3（A-2 绝对映射）

const display = { x: 0, y: 0, width: 1920, height: 1080 };

describe('mapToPad', () => {
  it('屏幕中心 → (0, 0)；左上角 → (−1, +1)；右下角 → (+1, −1)（y 朝上为正）', () => {
    expect(mapToPad({ x: 960, y: 540 }, display)).toEqual({ x: 0, y: 0 });
    expect(mapToPad({ x: 0, y: 0 }, display)).toEqual({ x: -1, y: 1 });
    expect(mapToPad({ x: 1920, y: 1080 }, display)).toEqual({ x: 1, y: -1 });
  });

  it('AC-F1-003-a 光标向右上移动时，迷你鼠标也向右上移动', () => {
    const a = mapToPad({ x: 800, y: 600 }, display);
    const b = mapToPad({ x: 1000, y: 400 }, display);
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.y).toBeGreaterThan(a.y);
  });

  it('副屏（负坐标原点）也按该显示器自身的范围映射', () => {
    const left = { x: -2560, y: -200, width: 2560, height: 1440 };
    expect(mapToPad({ x: -1280, y: 520 }, left)).toEqual({ x: 0, y: 0 });
  });

  it('属性：输出总在 [−1, 1]；尺寸异常时返回 (0, 0)', () => {
    const c = fc.double({ min: -1e5, max: 1e5, noNaN: true });
    fc.assert(
      fc.property(c, c, (x, y) => {
        const p = mapToPad({ x, y }, display);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
      }),
    );
    expect(mapToPad({ x: 5, y: 5 }, { x: 0, y: 0, width: 0, height: 100 })).toEqual({ x: 0, y: 0 });
  });
});
