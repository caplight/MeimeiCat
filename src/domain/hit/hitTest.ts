/**
 * 命中测试（窗口局部逻辑 px）。T001-17 · PLAN-001 §3
 * 命中形状由渲染器提供（`renderer.hitShapes()`），域层只做几何判断。
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type HitShape =
  | {
      readonly kind: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
    }
  | { readonly kind: 'polygon'; readonly points: ReadonlyArray<readonly [number, number]> };

export function pointInShape(shape: HitShape, p: Point): boolean {
  if (shape.kind === 'ellipse') {
    if (shape.rx <= 0 || shape.ry <= 0) return false;
    const dx = (p.x - shape.cx) / shape.rx;
    const dy = (p.y - shape.cy) / shape.ry;
    return dx * dx + dy * dy <= 1;
  }
  return pointInPolygon(shape.points, p);
}

/** 射线法（偶奇规则），支持凹多边形 */
function pointInPolygon(points: ReadonlyArray<readonly [number, number]>, p: Point): boolean {
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!;
    const [xj, yj] = points[j]!;
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function hitAny(shapes: ReadonlyArray<HitShape>, p: Point): boolean {
  return shapes.some((s) => pointInShape(s, p));
}

/** 按缩放比例缩放命中形状（REQ-SHELL-014：命中区随形象缩放） */
export function scaleShape(shape: HitShape, s: number): HitShape {
  if (shape.kind === 'ellipse') {
    return {
      kind: 'ellipse',
      cx: shape.cx * s,
      cy: shape.cy * s,
      rx: shape.rx * s,
      ry: shape.ry * s,
    };
  }
  return { kind: 'polygon', points: shape.points.map(([x, y]) => [x * s, y * s] as const) };
}
