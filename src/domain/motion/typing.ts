/**
 * 双爪打字（T003-04/05 · REQ-F2-001..004/006 · PLAN-003 §2.3）。
 * - 左半区键用左爪；右半区键用右爪（右爪先从迷你鼠标移到键盘）；空格交给最近没敲过的爪；
 * - 爪子「按下快、抬起慢」（半衰期 12 ms / 40 ms）；
 * - 右爪在 600 ms 内没有右半区按键，或光标移动时，回到迷你鼠标；
 * - 最近 1 s 的按键频率决定专注程度（6 键/秒为满）。
 */
import { clamp } from '../math';
import type { KeyEvent } from '../input/normalizer';
import { zoneOf } from '../input/keymap';
import { damperStep, type DamperState } from './damper';
import type { ParamValues } from './mixer';

export interface TypingConfig {
  readonly pressHalflife: number;
  readonly releaseHalflife: number;
  readonly toKeyboardHalflife: number;
  readonly toMouseHalflife: number;
  readonly pawReturnMs: number;
  readonly rateWindowMs: number;
  readonly fullFocusRate: number;
  readonly focusHalflife: number;
}

export const DEFAULT_TYPING: TypingConfig = {
  pressHalflife: 0.012,
  releaseHalflife: 0.04,
  toKeyboardHalflife: 0.06,
  toMouseHalflife: 0.12,
  pawReturnMs: 600,
  rateWindowMs: 1_000,
  fullFocusRate: 6,
  focusHalflife: 0.25,
};

export interface TypingInput {
  readonly now: number;
  /** 秒 */
  readonly dt: number;
  readonly events: ReadonlyArray<KeyEvent>;
  readonly cursorMoved: boolean;
}

export interface TypingOutput {
  readonly values: ParamValues;
  /** 0..1，打字越快越专注（耳朵朝前等神态） */
  readonly focus: number;
}

type Paw = 'L' | 'R';
const ZERO: DamperState = { x: 0, v: 0 };

export class TypingController {
  private readonly down = new Map<string, Paw>();
  private lastUsed: Record<Paw, number> = { L: -Infinity, R: -Infinity };
  private movedSinceRight = false;
  private keyTimes: number[] = [];
  private pawL = ZERO;
  private pawR = ZERO;
  private toKeyboard = ZERO;
  private focus = ZERO;

  constructor(private readonly cfg: TypingConfig = DEFAULT_TYPING) {}

  update(input: TypingInput): TypingOutput {
    const { now, dt } = input;
    for (const e of input.events) {
      if (e.type === 'up') {
        this.down.delete(e.code);
        continue;
      }
      const zone = zoneOf(e.code);
      const paw: Paw =
        zone === 'left'
          ? 'L'
          : zone === 'right'
            ? 'R'
            : this.lastUsed.L <= this.lastUsed.R
              ? 'L'
              : 'R';
      this.down.set(e.code, paw);
      this.lastUsed[paw] = now;
      if (paw === 'R') this.movedSinceRight = false;
      this.keyTimes.push(now);
    }
    if (input.cursorMoved) this.movedSinceRight = true;

    const held = (paw: Paw) => [...this.down.values()].includes(paw);
    const rightOnKeyboard =
      held('R') || (!this.movedSinceRight && now - this.lastUsed.R <= this.cfg.pawReturnMs);

    this.pawL = this.press(this.pawL, held('L') ? 1 : 0, dt);
    this.pawR = this.press(this.pawR, held('R') ? 1 : 0, dt);
    this.toKeyboard = damperStep(
      this.toKeyboard,
      rightOnKeyboard ? 1 : 0,
      rightOnKeyboard ? this.cfg.toKeyboardHalflife : this.cfg.toMouseHalflife,
      dt,
    );

    this.keyTimes = this.keyTimes.filter((t) => now - t < this.cfg.rateWindowMs);
    const focusTarget = clamp(this.keyTimes.length / this.cfg.fullFocusRate, 0, 1);
    this.focus = damperStep(this.focus, focusTarget, this.cfg.focusHalflife, dt);

    return {
      values: { pawL: this.pawL.x, pawR: this.pawR.x, pawRToKeyboard: this.toKeyboard.x },
      focus: clamp(this.focus.x, 0, 1),
    };
  }

  /** 按下快、抬起慢 */
  private press(s: DamperState, target: number, dt: number): DamperState {
    const halflife = target > s.x ? this.cfg.pressHalflife : this.cfg.releaseHalflife;
    return damperStep(s, target, halflife, dt);
  }
}
