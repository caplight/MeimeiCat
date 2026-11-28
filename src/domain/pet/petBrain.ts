/**
 * PetBrain：每帧的域层编排（PLAN-000 §2、T002-09）。
 *
 *   PointerSample → 是否移动 → PetStateMachine → AttentionModel → lookAtTarget × 状态权重
 *   → 分层跟随 → MousePad → ParamMixer → PetParams
 *
 * 纯逻辑：时间由调用方传入，随机数通过 Rng 注入，头部几何由渲染器提供（ADR-0004）。
 */
import { clamp } from '../math';
import type { Point } from '../hit/hitTest';
import { displayOf, toLocal, type PointerSample } from '../input/pointer';
import { AttentionModel } from '../motion/attention';
import { damperStep, type DamperState } from '../motion/damper';
import { followValues, initialFollow, stepFollow, type FollowState } from '../motion/follower';
import { lookAtTarget, type HeadGeometry, type LookTarget } from '../motion/lookAt';
import { composeParams } from '../motion/mixer';
import { mapToPad } from '../motion/mousePad';
import type { PetParams } from '../params';
import type { Rng } from '../ports/rng';
import {
  initialState,
  step,
  type Effect,
  type Mode,
  type PetEvent,
  type PetState,
} from '../state/petState';

/** 各状态下「看向光标」的强度（REQ-F1-007、REQ-F3-008）；dragged 时保持当前朝向 */
const LOOK_WEIGHT: Record<Exclude<Mode, 'dragged'>, number> = {
  tracking: 1,
  typing: 1,
  idle: 1,
  drowsy: 0.6,
  petting: 0.3,
  waking: 0.5,
  sleeping: 0,
  hidden: 0,
};

const MOUSE_HALFLIFE = 0.03;
const MAX_DT_MS = 50;
const MOVE_THRESHOLD_PX = 1;

export interface BrainInput {
  readonly pointer: PointerSample | null;
  /** 其他来源的事件（拖拽、隐藏、抚摸、按键……），由 app 层汇总 */
  readonly events?: ReadonlyArray<PetEvent>;
}

export interface BrainOutput {
  readonly params: PetParams;
  readonly mode: Mode;
  readonly effects: ReadonlyArray<Effect>;
  /** 注意力从 wandering 回到 engaged 的那一帧（耳朵一抖） */
  readonly perk: boolean;
}

export class PetBrain {
  private state: PetState;
  private readonly attention: AttentionModel;
  private follow: FollowState = initialFollow();
  private mouse: { x: DamperState; y: DamperState } = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
  private mouseTarget: Point = { x: 0, y: 0 };
  private lastLocal: Point | null = null;
  private lastNow: number | null = null;

  constructor(
    rng: Rng,
    private readonly headGeometry: () => HeadGeometry,
  ) {
    this.state = initialState(0);
    this.attention = new AttentionModel(rng);
  }

  get mode(): Mode {
    return this.state.mode;
  }

  tick(now: number, input: BrainInput): BrainOutput {
    if (this.lastNow === null) this.state = initialState(now);
    const dt = clamp(now - (this.lastNow ?? now), 0, MAX_DT_MS) / 1000;
    this.lastNow = now;

    const local = input.pointer ? toLocal(input.pointer) : null;
    const events: PetEvent[] = [...(input.events ?? [])];
    if (local && (this.lastLocal === null || dist(local, this.lastLocal) >= MOVE_THRESHOLD_PX)) {
      events.push({ type: 'pointerMoved' });
      this.lastLocal = local;
    }

    const { state, effects } = step(this.state, events, now);
    this.state = state;

    const head = this.headGeometry();
    const att = local ? this.attention.update(now, local, head.center) : null;

    if (state.mode !== 'dragged') {
      const w = LOOK_WEIGHT[state.mode];
      const target = att ? scaleLook(lookAtTarget(att.target, head), w) : scaleLook(NEUTRAL, 0);
      this.follow = stepFollow(this.follow, target, dt);
    }

    const padActive =
      state.mode !== 'dragged' && state.mode !== 'sleeping' && state.mode !== 'hidden';
    if (
      padActive &&
      input.pointer &&
      input.pointer.displayWidth > 0 &&
      input.pointer.displayHeight > 0
    ) {
      this.mouseTarget = mapToPad(input.pointer, displayOf(input.pointer));
    }
    this.mouse = {
      x: damperStep(this.mouse.x, this.mouseTarget.x, MOUSE_HALFLIFE, dt),
      y: damperStep(this.mouse.y, this.mouseTarget.y, MOUSE_HALFLIFE, dt),
    };

    const params = composeParams([
      {
        kind: 'override',
        weight: 1,
        values: { ...followValues(this.follow), mouseX: this.mouse.x.x, mouseY: this.mouse.y.x },
      },
    ]);

    return { params, mode: state.mode, effects, perk: att?.perk ?? false };
  }
}

const NEUTRAL: LookTarget = {
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  eyeX: 0,
  eyeY: 0,
  bodyLean: 0,
};

function scaleLook(t: LookTarget, w: number): LookTarget {
  return {
    headYaw: t.headYaw * w,
    headPitch: t.headPitch * w,
    headRoll: t.headRoll * w,
    eyeX: t.eyeX * w,
    eyeY: t.eyeY * w,
    bodyLean: t.bodyLean * w,
  };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
