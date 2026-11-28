import type { Point } from '../hit/hitTest';

/** Rust → TS 的光标样本（物理 px，虚拟桌面坐标；与 src-tauri/src/cursor.rs 对应） */
export interface PointerSample {
  readonly x: number;
  readonly y: number;
  readonly windowX: number;
  readonly windowY: number;
  readonly scaleFactor: number;
}

/** 转为窗口局部逻辑 px（PLAN-001 §3） */
export function toLocal(s: PointerSample): Point {
  const scale = s.scaleFactor > 0 ? s.scaleFactor : 1;
  return { x: (s.x - s.windowX) / scale, y: (s.y - s.windowY) / scale };
}
