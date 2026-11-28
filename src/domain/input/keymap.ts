/**
 * 键位词表、分区与键帽标签（T003-01/02 · REQ-F2-001/002/004/011/014 · PLAN-003 §2.2）。
 *
 * 键名采用 W3C UI Events `KeyboardEvent.code`（物理键位，与键盘布局和输入法无关）。
 * Rust 只发送这些键名和按下/抬起，**从不发送字符文本**（REQ-F2-020）。
 */

import keyCodes from './key-codes.json';

export type Platform = 'windows' | 'macos';
export type Zone = 'left' | 'right' | 'space';

const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);

const PUNCTUATION: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlBackslash: '\\',
};

const NAMED: Record<string, string> = {
  Enter: '⏎',
  Backspace: '⌫',
  Space: '␣',
  Tab: '⇥',
  CapsLock: '⇪',
  Escape: 'Esc',
  Delete: 'Del',
  Insert: 'Ins',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PrintScreen: 'PrtSc',
  ScrollLock: 'ScrLk',
  Pause: 'Pause',
  NumLock: 'Num',
  ContextMenu: '☰',
  NumpadEnter: '⏎',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  NumpadMultiply: '*',
  NumpadDivide: '/',
  NumpadDecimal: '.',
  NumpadEqual: '=',
  ShiftLeft: '⇧',
  ShiftRight: '⇧',
  ControlLeft: '⌃',
  ControlRight: '⌃',
};

const PLATFORM_LABELS: Record<Platform, Record<string, string>> = {
  macos: { AltLeft: '⌥', AltRight: '⌥', MetaLeft: '⌘', MetaRight: '⌘', Function: 'fn' },
  windows: { AltLeft: 'Alt', AltRight: 'Alt', MetaLeft: '⊞', MetaRight: '⊞', Function: 'Fn' },
};

/**
 * 词表：与 Rust 共享的契约文件 key-codes.json（src-tauri/src/input/keyboard.rs 的测试同样以它为准）。
 * Rust 只会发送其中的键名，或 "Unknown"。
 */
export const KEY_CODES: ReadonlyArray<string> = keyCodes.codes;

/** US 物理布局的左半区（PLAN-003 §2.2） */
const LEFT = new Set<string>([
  'Backquote',
  ...range(5, 1).map((i) => `Digit${i}`),
  ...'QWERTASDFGZXCVB'.split('').map((c) => `Key${c}`),
  'Tab',
  'CapsLock',
  'ShiftLeft',
  'ControlLeft',
  'AltLeft',
  'MetaLeft',
  'Escape',
  'Function',
  'IntlBackslash',
  ...range(6, 1).map((i) => `F${i}`),
]);

export function zoneOf(code: string): Zone {
  if (code === 'Space') return 'space';
  return LEFT.has(code) ? 'left' : 'right';
}

export function labelOf(code: string, platform: Platform): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return code.slice(6);
  if (/^F\d{1,2}$/.test(code)) return code;
  return PUNCTUATION[code] ?? NAMED[code] ?? PLATFORM_LABELS[platform][code] ?? '?';
}

const MODIFIER_ORDER = ['Control', 'Alt', 'Shift', 'Meta'] as const;

export function isModifier(code: string): boolean {
  return MODIFIER_ORDER.some((m) => code === `${m}Left` || code === `${m}Right`);
}

/**
 * 按下 `code` 时应浮出的文字；返回 null 表示不浮出。
 * - 单独的修饰键不浮出；
 * - 按住 Ctrl / Alt / Meta 时浮出组合标签（按 ⌃⌥⇧⌘ 排序）；只按住 Shift 不算组合。
 */
export function glyphFor(
  code: string,
  held: ReadonlySet<string>,
  platform: Platform,
): string | null {
  if (isModifier(code)) return null;
  const has = (m: string) => held.has(`${m}Left`) || held.has(`${m}Right`);
  const isCombo = has('Control') || has('Alt') || has('Meta');
  const key = labelOf(code, platform);
  if (!isCombo) return key;
  const prefix = MODIFIER_ORDER.filter(has)
    .map((m) => labelOf(`${m}Left`, platform))
    .map((l) => (l.length > 1 ? `${l}+` : l))
    .join('');
  return prefix + key;
}
