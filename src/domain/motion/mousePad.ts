/**
 * 迷你鼠标（T002-05 · REQ-F1-003 · PLAN-002 §3）。
 * A-2 绝对映射：光标在「当前显示器」上的位置 → 鼠标垫上的位置，所以两者总是同向移动且不会漂移。
 */
import { clamp } from '../math';
import type { Point } from '../hit/hitTest';

export interface DisplayRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 返回 [−1, 1]²；y 朝上为正（与 PetParams.mouseY 一致） */
export function mapToPad(cursor: Point, display: DisplayRect): Point {
  if (display.width <= 0 || display.height <= 0) return { x: 0, y: 0 };
  const u = (cursor.x - display.x) / display.width;
  const v = (cursor.y - display.y) / display.height;
  return { x: clamp(2 * u - 1, -1, 1), y: clamp(1 - 2 * v, -1, 1) };
}
