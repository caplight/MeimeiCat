import { describe, expect, it } from 'vitest';
import { glyphFor, isModifier, KEY_CODES, labelOf, zoneOf } from './keymap';

// T003-01/02 · REQ-F2-001/002/004/011/014 · PLAN-003 §2.2

describe('KeyMap 完整性', () => {
  it('词表里的每个键都有分区和非空标签（两个平台）', () => {
    for (const code of KEY_CODES) {
      expect(['left', 'right', 'space']).toContain(zoneOf(code));
      expect(labelOf(code, 'windows').length).toBeGreaterThan(0);
      expect(labelOf(code, 'macos').length).toBeGreaterThan(0);
    }
  });

  it('词表覆盖 26 个字母、10 个数字、F1–F24 和小键盘数字', () => {
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') expect(KEY_CODES).toContain(`Key${c}`);
    for (let i = 0; i <= 9; i++) {
      expect(KEY_CODES).toContain(`Digit${i}`);
      expect(KEY_CODES).toContain(`Numpad${i}`);
    }
    for (let i = 1; i <= 24; i++) expect(KEY_CODES).toContain(`F${i}`);
  });
});

describe('zoneOf（按 US 物理布局分左右）', () => {
  it.each([
    'KeyQ',
    'KeyT',
    'KeyA',
    'KeyG',
    'KeyZ',
    'KeyB',
    'Digit1',
    'Digit5',
    'Backquote',
    'Tab',
    'CapsLock',
    'ShiftLeft',
    'ControlLeft',
    'AltLeft',
    'MetaLeft',
    'Escape',
    'F1',
    'F6',
  ])('%s 在左半区', (code) => expect(zoneOf(code)).toBe('left'));

  it.each([
    'KeyY',
    'KeyP',
    'KeyH',
    'KeyL',
    'KeyN',
    'KeyM',
    'Digit6',
    'Digit0',
    'Enter',
    'Backspace',
    'ShiftRight',
    'ArrowUp',
    'Numpad5',
    'F7',
    'F12',
  ])('%s 在右半区', (code) => expect(zoneOf(code)).toBe('right'));

  it('空格单独成区（左右爪交替）', () => expect(zoneOf('Space')).toBe('space'));

  it('不认识的键归右半区（爪子照样会敲）', () => expect(zoneOf('Unknown')).toBe('right'));
});

describe('labelOf（REQ-F2-011：物理键帽标签）', () => {
  it.each([
    ['KeyA', 'A'],
    ['Digit7', '7'],
    ['Enter', '⏎'],
    ['Backspace', '⌫'],
    ['Space', '␣'],
    ['Tab', '⇥'],
    ['ShiftLeft', '⇧'],
    ['ControlRight', '⌃'],
    ['Escape', 'Esc'],
    ['ArrowLeft', '←'],
    ['F11', 'F11'],
    ['Minus', '-'],
    ['Slash', '/'],
    ['Numpad3', '3'],
  ])('%s → %s', (code, label) => expect(labelOf(code, 'windows')).toBe(label));

  it('Alt 和 Meta 的标签随平台变化', () => {
    expect(labelOf('AltLeft', 'macos')).toBe('⌥');
    expect(labelOf('AltLeft', 'windows')).toBe('Alt');
    expect(labelOf('MetaLeft', 'macos')).toBe('⌘');
    expect(labelOf('MetaLeft', 'windows')).toBe('⊞');
  });

  it('不认识的键显示「?」', () => expect(labelOf('Unknown', 'windows')).toBe('?'));
});

describe('isModifier', () => {
  it('左右 Shift / Ctrl / Alt / Meta 都是修饰键，其他不是', () => {
    for (const c of [
      'ShiftLeft',
      'ShiftRight',
      'ControlLeft',
      'ControlRight',
      'AltLeft',
      'AltRight',
      'MetaLeft',
      'MetaRight',
    ]) {
      expect(isModifier(c)).toBe(true);
    }
    for (const c of ['KeyA', 'Space', 'CapsLock', 'Enter']) expect(isModifier(c)).toBe(false);
  });
});

describe('glyphFor（REQ-F2-010/014：浮出什么）', () => {
  const none = new Set<string>();

  it('普通键直接浮出键帽标签', () => {
    expect(glyphFor('KeyF', none, 'windows')).toBe('F');
  });

  it('单独按修饰键不浮出，避免刷屏', () => {
    expect(glyphFor('ControlLeft', none, 'windows')).toBeNull();
    expect(glyphFor('ShiftRight', new Set(['ControlLeft']), 'windows')).toBeNull();
  });

  it('AC：按住 Ctrl 再按 C → 一个组合标签「⌃C」', () => {
    expect(glyphFor('KeyC', new Set(['ControlLeft']), 'windows')).toBe('⌃C');
  });

  it('多个修饰键按 ⌃⌥⇧⌘ 顺序排列（macOS 惯例）', () => {
    expect(glyphFor('KeyZ', new Set(['MetaLeft', 'ShiftLeft']), 'macos')).toBe('⇧⌘Z');
    expect(glyphFor('KeyT', new Set(['ShiftLeft', 'ControlRight', 'AltLeft']), 'macos')).toBe(
      '⌃⌥⇧T',
    );
  });

  it('只按住 Shift 时浮出的仍是键帽本身（Shift+A 不算快捷键）', () => {
    expect(glyphFor('KeyA', new Set(['ShiftLeft']), 'windows')).toBe('A');
  });

  it('Windows 上 Alt 组合显示为 Alt+', () => {
    expect(glyphFor('F4', new Set(['AltLeft']), 'windows')).toBe('Alt+F4');
  });
});

describe('key-codes.json 契约', () => {
  it('词表中没有重复键名', () => {
    expect(new Set(KEY_CODES).size).toBe(KEY_CODES.length);
  });
});
