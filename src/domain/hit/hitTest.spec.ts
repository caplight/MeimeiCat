import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { hitAny, pointInShape, type HitShape } from './hitTest';

// T001-17 · PLAN-001 §3：命中形状（窗口局部逻辑 px）

const ellipse: HitShape = { kind: 'ellipse', cx: 100, cy: 80, rx: 50, ry: 30 };
const square: HitShape = {
  kind: 'polygon',
  points: [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ],
};
const concave: HitShape = {
  // 「凹」字形：中间缺口不算命中
  kind: 'polygon',
  points: [
    [0, 0],
    [30, 0],
    [30, 30],
    [20, 30],
    [20, 10],
    [10, 10],
    [10, 30],
    [0, 30],
  ],
};

describe('pointInShape', () => {
  it.each([
    [100, 80, true],
    [149, 80, true],
    [151, 80, false],
    [100, 109, true],
    [100, 111, false],
    [140, 105, false], // 外接矩形内、椭圆外
  ])('椭圆：(%d, %d) → %s', (x, y, expected) => {
    expect(pointInShape(ellipse, { x, y })).toBe(expected);
  });

  it.each([
    [5, 5, true],
    [-1, 5, false],
    [11, 5, false],
    [5, 11, false],
  ])('多边形：(%d, %d) → %s', (x, y, expected) => {
    expect(pointInShape(square, { x, y })).toBe(expected);
  });

  it('凹多边形：缺口内不算命中，两侧算命中', () => {
    expect(pointInShape(concave, { x: 15, y: 20 })).toBe(false);
    expect(pointInShape(concave, { x: 5, y: 20 })).toBe(true);
    expect(pointInShape(concave, { x: 25, y: 20 })).toBe(true);
  });

  it('属性：椭圆内的点必然命中，外接矩形外的点必然不命中', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.99, noNaN: true }),
        fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
        (r, a) => {
          const p = { x: 100 + r * 50 * Math.cos(a), y: 80 + r * 30 * Math.sin(a) };
          expect(pointInShape(ellipse, p)).toBe(true);
        },
      ),
    );
    fc.assert(
      fc.property(fc.double({ min: 151, max: 1e4, noNaN: true }), (x) => {
        expect(pointInShape(ellipse, { x, y: 80 })).toBe(false);
      }),
    );
  });

  it('半径为 0 的退化椭圆永远不命中', () => {
    expect(pointInShape({ kind: 'ellipse', cx: 0, cy: 0, rx: 0, ry: 10 }, { x: 0, y: 0 })).toBe(
      false,
    );
  });

  it('少于 3 个点的多边形永远不命中', () => {
    expect(
      pointInShape(
        {
          kind: 'polygon',
          points: [
            [0, 0],
            [10, 10],
          ],
        },
        { x: 5, y: 5 },
      ),
    ).toBe(false);
  });
});

describe('hitAny', () => {
  it('命中任意一个形状即为 true；空列表为 false', () => {
    expect(hitAny([square, ellipse], { x: 100, y: 80 })).toBe(true);
    expect(hitAny([square, ellipse], { x: 300, y: 300 })).toBe(false);
    expect(hitAny([], { x: 0, y: 0 })).toBe(false);
  });
});
