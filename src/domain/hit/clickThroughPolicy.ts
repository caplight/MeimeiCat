/**
 * 点击穿透切换策略（纯逻辑，时间由调用方传入单调时钟毫秒数）。
 * T001-17 · REQ-SHELL-002 · PLAN-001 §3
 *
 * - 想要可交互（命中煤煤）→ 立即关闭穿透；
 * - 想要穿透 → 需持续 `leaveDelayMs`，避免在轮廓边缘来回抖动；
 * - 任意两次命令间隔 ≥ `minIntervalMs`（切换过快会导致窗口崩溃，见 research/01 WindowPet）；
 * - 只有状态真正变化时才返回命令。
 */

export interface ClickThroughPolicyOptions {
  readonly leaveDelayMs: number;
  readonly minIntervalMs: number;
}

const DEFAULTS: ClickThroughPolicyOptions = { leaveDelayMs: 80, minIntervalMs: 50 };

export class ClickThroughPolicy {
  private readonly opts: ClickThroughPolicyOptions;
  private state = true; // 初始为穿透
  private lastCommandAt = -Infinity;
  private wantThroughSince: number | null = null;

  constructor(options: Partial<ClickThroughPolicyOptions> = {}) {
    this.opts = { ...DEFAULTS, ...options };
  }

  /** 当前是否处于穿透状态 */
  get clickThrough(): boolean {
    return this.state;
  }

  /**
   * @param wantInteractive 光标是否命中煤煤
   * @param nowMs 单调时钟（毫秒）
   * @returns 需要下发的新穿透状态；无需操作时返回 null
   */
  update(wantInteractive: boolean, nowMs: number): boolean | null {
    const desired = !wantInteractive;

    if (desired) {
      this.wantThroughSince ??= nowMs;
      if (!this.state && nowMs - this.wantThroughSince < this.opts.leaveDelayMs) return null;
    } else {
      this.wantThroughSince = null;
    }

    if (desired === this.state) return null;
    if (nowMs - this.lastCommandAt < this.opts.minIntervalMs) return null;

    this.state = desired;
    this.lastCommandAt = nowMs;
    return desired;
  }
}
