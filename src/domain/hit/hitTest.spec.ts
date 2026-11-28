import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { hitAny, pointInShape, scaleShape, type HitShape } from './hitTest';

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

describe('scaleShape（REQ-SHELL-014：缩放后命中区随之缩放）', () => {
  it('椭圆的中心和半径都按比例缩放', () => {
    expect(scaleShape(ellipse, 1.5)).toEqual({ kind: 'ellipse', cx: 150, cy: 120, rx: 75, ry: 45 });
  });

  it('多边形的每个顶点都按比例缩放', () => {
    expect(scaleShape(square, 2)).toEqual({
      kind: 'polygon',
      points: [
        [0, 0],
        [20, 0],
        [20, 20],
        [0, 20],
      ],
    });
  });

  it('属性：p 在原形状内 ⇔ p·s 在缩放后的形状内', () => {
    fc.assert(
      // 坐标取「整数 + 0.37」：避开恰好落在边界上的点
      // （fast-check 反例：y = −5e-324 乘 0.5 下溢成 −0，正好落在边上，属于浮点伪差）
      fc.property(
        fc.integer({ min: -50, max: 250 }).map((i) => i + 0.37),
        fc.integer({ min: -50, max: 200 }).map((i) => i + 0.37),
        fc.constantFrom(0.5, 0.75, 1, 1.25, 1.5, 2),
        (x, y, s) => {
          for (const shape of [ellipse, concave]) {
            expect(pointInShape(scaleShape(shape, s), { x: x * s, y: y * s })).toBe(
              pointInShape(shape, { x, y }),
            );
          }
        },
      ),
    );
  });
});

describe('hitAny', () => {
  it('命中任意一个形状即为 true；空列表为 false', () => {
    expect(hitAny([square, ellipse], { x: 100, y: 80 })).toBe(true);
    expect(hitAny([square, ellipse], { x: 300, y: 300 })).toBe(false);
    expect(hitAny([], { x: 0, y: 0 })).toBe(false);
  });
});
