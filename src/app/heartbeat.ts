/**
 * 诊断心跳（T001-28）：启动后前 30 秒定时把运行状态写进诊断日志（Rust diagnostics.rs），
 * 用来排查 macOS 上「闪一下就不见」这类只在正式包里出现的问题。只记录白名单字段，**不含按键**。
 */
export interface Heartbeat {
  readonly t: number;
  readonly visibility: string;
  readonly focused: boolean;
  readonly renderer: string;
  readonly canvas: readonly [number, number];
  readonly css: readonly [number, number];
  readonly dpr: number;
  readonly tickerStarted: boolean;
  readonly fps: number;
  readonly frames: number;
  readonly mode: string;
  readonly skin: string;
  readonly clickThrough: boolean;
  readonly contextLost: boolean;
}

/** 0.5 s，然后 2 s、4 s … 30 s */
export const HEARTBEAT_SCHEDULE_MS: ReadonlyArray<number> = [
  500,
  ...Array.from({ length: 15 }, (_, i) => (i + 1) * 2000),
];

export function formatHeartbeat(h: Heartbeat): string {
  return [
    `t=${(h.t / 1000).toFixed(1)}s`,
    `页面=${h.visibility}`,
    `焦点=${h.focused}`,
    `渲染器=${h.renderer}`,
    `画布=${h.canvas[0]}×${h.canvas[1]}`,
    `CSS=${h.css[0]}×${h.css[1]}`,
    `dpr=${h.dpr}`,
    `ticker=${h.tickerStarted}`,
    `fps=${Math.round(h.fps)}`,
    `帧=${h.frames}`,
    `状态=${h.mode}`,
    `形象=${h.skin}`,
    `穿透=${h.clickThrough}`,
    `上下文丢失=${h.contextLost}`,
  ].join(' ');
}
