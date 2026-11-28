import type { Point } from '../hit/hitTest';
import type { DisplayRect } from '../motion/mousePad';

/** Rust → TS 的光标样本（物理 px，虚拟桌面坐标；与 src-tauri/src/cursor.rs 对应） */
export interface PointerSample {
  readonly x: number;
  readonly y: number;
  readonly windowX: number;
  readonly windowY: number;
  readonly scaleFactor: number;
  /** 光标所在显示器（物理 px）；查询失败时宽高为 0 */
  readonly displayX: number;
  readonly displayY: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
}

/** 转为窗口局部逻辑 px（PLAN-001 §3） */
export function toLocal(s: PointerSample): Point {
  const scale = s.scaleFactor > 0 ? s.scaleFactor : 1;
  return { x: (s.x - s.windowX) / scale, y: (s.y - s.windowY) / scale };
}

/** 光标所在显示器的范围（物理 px） */
export function displayOf(s: PointerSample): DisplayRect {
  return { x: s.displayX, y: s.displayY, width: s.displayWidth, height: s.displayHeight };
}
