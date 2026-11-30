import { describe, expect, it } from 'vitest';
import { decodeDataUrl, opaqueStats } from './snapshot';

describe('诊断截图（T001-28）', () => {
  it('T001-28 统计不透明像素和它们的外接框', () => {
    const w = 4;
    const h = 3;
    const px = new Uint8ClampedArray(w * h * 4);
    const set = (x: number, y: number, a: number) => (px[(y * w + x) * 4 + 3] = a);
    set(1, 1, 255);
    set(2, 2, 40);
    set(3, 0, 5); // 太透明，不算
    expect(opaqueStats(px, w, h)).toEqual({ opaque: 2, total: 12, box: [1, 1, 3, 3] });
  });

  it('T001-28 全透明时外接框为 null', () => {
    expect(opaqueStats(new Uint8ClampedArray(16), 2, 2)).toEqual({
      opaque: 0,
      total: 4,
      box: null,
    });
  });

  it('T001-28 dataURL 去掉前缀，只留 base64', () => {
    expect(decodeDataUrl('data:image/png;base64,QUJD')).toBe('QUJD');
    expect(decodeDataUrl('oops')).toBeNull();
  });
});
