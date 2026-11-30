/**
 * 诊断截图（T001-28）：判断「Pixi 有没有把煤煤画进画布」。纯函数部分。
 */
export interface OpaqueStats {
  readonly opaque: number;
  readonly total: number;
  /** 不透明像素的外接框 [x0, y0, x1, y1)；没有时为 null */
  readonly box: readonly [number, number, number, number] | null;
}

/** alpha ≥ 16 视为不透明 */
export function opaqueStats(rgba: ArrayLike<number>, width: number, height: number): OpaqueStats {
  let opaque = 0;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((rgba[(y * width + x) * 4 + 3] ?? 0) < 16) continue;
      opaque += 1;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  return { opaque, total: width * height, box: opaque ? [x0, y0, x1 + 1, y1 + 1] : null };
}

export function decodeDataUrl(url: string): string | null {
  const m = /^data:image\/png;base64,(.+)$/.exec(url);
  return m ? m[1]! : null;
}
