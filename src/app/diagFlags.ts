/**
 * 诊断实验开关（T001-28）：排查 macOS 正式包「程序在画、屏幕上看不到」。
 * 由环境变量 MEIMEI_DIAG 传入（Rust 命令 get_diag_flags），平时为空，不影响正常使用。
 *   dom       在左上角画一个红色 DOM 方块（不经过 WebGL），判断网页内容能否上屏
 *   canvas    Pixi 改用 Canvas 2D 渲染器
 *   preserve  WebGL preserveDrawingBuffer = true
 *   opaque    画布不透明（白底）
 *   noclick   不开启点击穿透
 *   devtools  打开网页检查器（Rust 端处理）
 *   polyfill  改用 pixi.js/unsafe-eval 静态着色器同步（对照验证 T001-28，ADR-0009）
 *   nomip     形象贴图不生成 mipmap
 *   bitmap    贴图改用 createImageBitmap 解码
 *   inline    贴图以 data URL 内嵌，不经过 tauri:// 自定义协议
 */
export const DIAG_FLAGS = [
  'dom',
  'canvas',
  'preserve',
  'opaque',
  'noclick',
  'devtools',
  'polyfill',
  'nomip',
  'bitmap',
  'inline',
] as const;
export type DiagFlag = (typeof DIAG_FLAGS)[number];

export function parseDiagFlags(raw: unknown): ReadonlySet<DiagFlag> {
  if (typeof raw !== 'string') return new Set();
  const out = new Set<DiagFlag>();
  for (const part of raw.split(',')) {
    const f = part.trim().toLowerCase();
    if ((DIAG_FLAGS as ReadonlyArray<string>).includes(f)) out.add(f as DiagFlag);
  }
  return out;
}
