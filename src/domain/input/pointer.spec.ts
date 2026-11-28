import { describe, expect, it } from 'vitest';
import { displayOf, toLocal, type PointerSample } from './pointer';

// PLAN-001 §3：local = (cursorPhysical − windowPhysicalPos) / scaleFactor

describe('toLocal', () => {
  const base: PointerSample = {
    x: 0,
    y: 0,
    windowX: 0,
    windowY: 0,
    scaleFactor: 1,
    displayX: 0,
    displayY: 0,
    displayWidth: 0,
    displayHeight: 0,
  };

  it('100% 缩放：直接相减', () => {
    expect(toLocal({ ...base, x: 350, y: 260, windowX: 300, windowY: 200 })).toEqual({
      x: 50,
      y: 60,
    });
  });

  it('150% 缩放：物理 px 换算成逻辑 px', () => {
    expect(
      toLocal({ ...base, x: 450, y: 300, windowX: 300, windowY: 150, scaleFactor: 1.5 }),
    ).toEqual({ x: 100, y: 100 });
  });

  it('光标在窗口左上方（多显示器负坐标）时得到负值', () => {
    expect(
      toLocal({ ...base, x: -1920, y: 0, windowX: -1800, windowY: 40, scaleFactor: 2 }),
    ).toEqual({
      x: -60,
      y: -20,
    });
  });

  it('缩放比例异常（≤ 0）时按 1 处理，不产生 Infinity', () => {
    expect(toLocal({ ...base, x: 10, y: 10, scaleFactor: 0 })).toEqual({ x: 10, y: 10 });
  });

  it('displayOf 取出光标所在显示器的范围', () => {
    expect(
      displayOf({ ...base, displayX: -1920, displayY: 0, displayWidth: 1920, displayHeight: 1080 }),
    ).toEqual({
      x: -1920,
      y: 0,
      width: 1920,
      height: 1080,
    });
  });
});
