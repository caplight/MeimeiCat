import { describe, expect, it } from 'vitest';
import { InputNormalizer } from './normalizer';

// T003-03 · REQ-F2-005 · PLAN-003 §2.1

describe('InputNormalizer', () => {
  it('按下和抬起各产生一个事件', () => {
    const n = new InputNormalizer();
    expect(n.push({ code: 'KeyA', down: true }, 0)).toEqual([{ type: 'down', code: 'KeyA' }]);
    expect(n.push({ code: 'KeyA', down: false }, 50)).toEqual([{ type: 'up', code: 'KeyA' }]);
  });

  it('AC-F2-005-a 长按产生的自动重复 key down 被丢弃', () => {
    const n = new InputNormalizer();
    const out = [n.push({ code: 'KeyA', down: true }, 0)];
    for (let i = 1; i <= 30; i++) out.push(n.push({ code: 'KeyA', down: true }, 500 + i * 33));
    out.push(n.push({ code: 'KeyA', down: false }, 2000));
    expect(out.flat()).toEqual([
      { type: 'down', code: 'KeyA' },
      { type: 'up', code: 'KeyA' },
    ]);
  });

  it('没按下过的键收到抬起时忽略（例如程序启动前就按着）', () => {
    const n = new InputNormalizer();
    expect(n.push({ code: 'KeyB', down: false }, 0)).toEqual([]);
  });

  it('抬起保护：按下超过 1.5 s 没有抬起事件时，tick 合成一个抬起', () => {
    const n = new InputNormalizer();
    n.push({ code: 'KeyQ', down: true }, 0);
    expect(n.tick(1_499)).toEqual([]);
    expect(n.tick(1_500)).toEqual([{ type: 'up', code: 'KeyQ' }]);
    expect(n.tick(3_000)).toEqual([]);
    // 之后真实的抬起事件被忽略，不会再产生第二个 up
    expect(n.push({ code: 'KeyQ', down: false }, 3_100)).toEqual([]);
  });

  it('修饰键不受抬起保护（长按 Ctrl 很常见），并记录在 held 中', () => {
    const n = new InputNormalizer();
    n.push({ code: 'ControlLeft', down: true }, 0);
    expect(n.tick(5_000)).toEqual([]);
    expect(n.held().has('ControlLeft')).toBe(true);
    n.push({ code: 'ControlLeft', down: false }, 5_100);
    expect(n.held().has('ControlLeft')).toBe(false);
  });

  it('reset 时为所有按着的键合成抬起（例如输入服务停止）', () => {
    const n = new InputNormalizer();
    n.push({ code: 'KeyA', down: true }, 0);
    n.push({ code: 'ShiftLeft', down: true }, 0);
    expect(n.reset()).toEqual([
      { type: 'up', code: 'KeyA' },
      { type: 'up', code: 'ShiftLeft' },
    ]);
    expect(n.held().size).toBe(0);
  });
});
