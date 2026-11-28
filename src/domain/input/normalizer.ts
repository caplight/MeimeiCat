/**
 * 输入规范化（T003-03 · REQ-F2-005 · PLAN-003 §2.1）。
 * - 丢弃长按产生的自动重复 key down；
 * - 忽略没按下过的键的抬起；
 * - 抬起保护：非修饰键按下 1.5 s 仍未抬起时合成一个抬起（Windows 偶发丢失 key up）。
 */
import { isModifier } from './keymap';

/** Rust → TS 的原始按键（只有物理键名和方向，没有字符文本：REQ-F2-020） */
export interface RawKey {
  readonly code: string;
  readonly down: boolean;
}

export interface KeyEvent {
  readonly type: 'down' | 'up';
  readonly code: string;
}

export const STUCK_KEY_MS = 1_500;

export class InputNormalizer {
  private readonly pressed = new Map<string, number>();

  push(raw: RawKey, now: number): KeyEvent[] {
    if (raw.down) {
      if (this.pressed.has(raw.code)) return []; // 自动重复
      this.pressed.set(raw.code, now);
      return [{ type: 'down', code: raw.code }];
    }
    if (!this.pressed.delete(raw.code)) return [];
    return [{ type: 'up', code: raw.code }];
  }

  tick(now: number): KeyEvent[] {
    const out: KeyEvent[] = [];
    for (const [code, at] of this.pressed) {
      if (!isModifier(code) && now - at >= STUCK_KEY_MS) {
        this.pressed.delete(code);
        out.push({ type: 'up', code });
      }
    }
    return out;
  }

  held(): ReadonlySet<string> {
    return new Set(this.pressed.keys());
  }

  reset(): KeyEvent[] {
    const out = [...this.pressed.keys()].map((code): KeyEvent => ({ type: 'up', code }));
    this.pressed.clear();
    return out;
  }
}
