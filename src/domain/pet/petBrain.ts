/**
 * PetBrain：每帧的域层编排（PLAN-000 §2、T002-09）。
 *
 *   PointerSample → 是否移动 / 抚摸手势 → PetStateMachine → AttentionModel → lookAtTarget × 状态权重
 *   → 分层跟随 → MousePad → Petting（覆盖层 + 加法层 + 爱心）→ Typing（双爪 + 键帽）
 *   → 待机灵动（眨眼、呼吸、微动、尾巴、小动作 clip）→ ParamMixer → PetParams
 *
 * 纯逻辑：时间由调用方传入，随机数通过 Rng 注入，头部几何由渲染器提供（ADR-0004）。
 */
import { clamp } from '../math';
import type { Point } from '../hit/hitTest';
import { glyphFor, type Platform } from '../input/keymap';
import { InputNormalizer, type KeyEvent, type RawKey } from '../input/normalizer';
import { displayOf, toLocal, type PointerSample } from '../input/pointer';
import { StrokeDetector } from '../gesture/stroke';
import { AttentionModel } from '../motion/attention';
import { damperStep, type DamperState } from '../motion/damper';
import { followValues, initialFollow, stepFollow, type FollowState } from '../motion/follower';
import { lookAtTarget, type HeadGeometry, type LookTarget } from '../motion/lookAt';
import { composeParams } from '../motion/mixer';
import { mapToPad } from '../motion/mousePad';
import { PettingController } from '../motion/petting';
import { TypingController } from '../motion/typing';
import { BlinkScheduler } from '../idle/blink';
import { BUILTIN_CLIPS, ClipPlayer, IdleActionScheduler } from '../idle/clips';
import { IdleMotion } from '../idle/idleMotion';
import { ParticleSystem, PRIVACY_SYMBOLS, type Particle } from '../particles/particles';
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
  /** 鼠标键是否按下（按住移动是拖拽，不是抚摸：AC-F3-001-c） */
  readonly buttonsDown?: boolean;
  /** 当前缩放比例（抚摸手势的轨迹阈值随之缩放） */
  readonly scale?: number;
  /** 本帧收到的原始按键（只有物理键名和方向） */
  readonly keys?: ReadonlyArray<RawKey>;
  /** 隐私模式：浮出装饰符号而不是键帽（REQ-F2-013） */
  readonly privacy?: boolean;
  /** 决定 Alt / Meta 等键帽的写法 */
  readonly platform?: Platform;
}

export interface BrainOutput {
  readonly params: PetParams;
  readonly mode: Mode;
  readonly effects: ReadonlyArray<Effect>;
  /** 注意力从 wandering 回到 engaged 的那一帧（耳朵一抖） */
  readonly perk: boolean;
  /** 当前存活的粒子（爱心、键帽），坐标为窗口局部逻辑 px */
  readonly particles: ReadonlyArray<Particle>;
}

export class PetBrain {
  private state: PetState;
  private readonly attention: AttentionModel;
  private readonly stroke = new StrokeDetector();
  private readonly petting: PettingController;
  private readonly particles = new ParticleSystem();
  private readonly normalizer = new InputNormalizer();
  private readonly typing = new TypingController();
  private readonly blink: BlinkScheduler;
  private readonly idle: IdleMotion;
  private readonly clips = new ClipPlayer();
  private readonly idleActions: IdleActionScheduler;
  private follow: FollowState = initialFollow();
  private mouse: { x: DamperState; y: DamperState } = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
  private mouseTarget: Point = { x: 0, y: 0 };
  private lastLocal: Point | null = null;
  private lastNow: number | null = null;

  constructor(
    private readonly rng: Rng,
    private readonly headGeometry: () => HeadGeometry,
    /** 迷你键盘上方：键帽的出生点（窗口局部逻辑 px） */
    private readonly keyboardAnchor: () => Point = () => {
      const h = headGeometry();
      return { x: h.center.x - h.radius * 0.4, y: h.center.y + h.radius * 1.9 };
    },
  ) {
    this.state = initialState(0);
    this.attention = new AttentionModel(rng);
    this.petting = new PettingController(rng);
    this.blink = new BlinkScheduler(rng);
    this.idle = new IdleMotion(rng);
    this.idleActions = new IdleActionScheduler(rng, BUILTIN_CLIPS);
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
    let pointerMoved = false;
    if (local && (this.lastLocal === null || dist(local, this.lastLocal) >= MOVE_THRESHOLD_PX)) {
      events.push({ type: 'pointerMoved' });
      this.lastLocal = local;
      pointerMoved = true;
    }

    // 按键：规范化（去自动重复、抬起保护）→ 状态机事件 + 键帽文字
    const keyEvents: KeyEvent[] = [];
    const glyphLabels: string[] = [];
    for (const raw of input.keys ?? []) {
      for (const e of this.normalizer.push(raw, now)) {
        keyEvents.push(e);
        if (e.type !== 'down') continue;
        events.push({ type: 'keyDown' });
        const label = glyphFor(e.code, this.normalizer.held(), input.platform ?? 'windows');
        if (label !== null) glyphLabels.push(label);
      }
    }
    keyEvents.push(...this.normalizer.tick(now));

    const head = this.headGeometry();
    if (local) {
      const g = this.stroke.update({
        now,
        cursor: local,
        insideHead: dist(local, head.center) <= head.radius,
        buttonsDown: input.buttonsDown ?? false,
        scale: input.scale ?? 1,
      });
      if (g.event) events.push({ type: g.event });
    }

    const { state, effects } = step(this.state, events, now);
    this.state = state;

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

    const pet = this.petting.update({
      now,
      dt,
      petting: state.mode === 'petting',
      cursor: local,
      head,
      activeHearts: this.particles.count('heart'),
    });
    const typing = this.typing.update({ now, dt, events: keyEvents, cursorMoved: pointerMoved });

    this.particles.prune(now);
    if (state.mode !== 'hidden') {
      for (const label of glyphLabels) {
        const text = input.privacy ? this.rng.pick(PRIVACY_SYMBOLS) : label;
        this.particles.spawnGlyph(now, this.keyboardAnchor(), text, this.rng);
      }
    }
    if (pet.spawnHeart) {
      this.particles.spawnHeart(
        now,
        { x: head.center.x, y: head.center.y - head.radius },
        this.rng,
      );
    }

    // 待机灵动（SPEC-005）：被叫醒时打哈欠（REQ-IDLE-006）；空闲时随机小动作（REQ-IDLE-004）
    if (effects.some((e) => e.type === 'modeChanged' && e.to === 'waking')) {
      const yawn = BUILTIN_CLIPS.find((c) => c.id === 'yawn');
      if (yawn) this.clips.play(yawn, now);
    }
    const action = this.idleActions.update(now, state.mode);
    if (action && this.clips.playing === null) this.clips.play(action, now);
    const idle = this.idle.update({ now, dt, mode: state.mode });
    const eyeOpen = this.blink.update(now).eyeOpen * idle.eyeOpenScale;
    const clip = this.clips.update(now);

    const params = composeParams([
      {
        kind: 'override',
        weight: 1,
        values: { ...followValues(this.follow), mouseX: this.mouse.x.x, mouseY: this.mouse.y.x },
      },
      { kind: 'override', weight: 1, values: typing.values },
      {
        kind: 'override',
        weight: 1,
        values: { eyeOpenL: eyeOpen, eyeOpenR: eyeOpen, tailSwing: idle.tailSwing },
      },
      ...(clip ? [{ kind: 'override' as const, weight: clip.weight, values: clip.values }] : []),
      { kind: 'override', weight: pet.weight, values: pet.values },
      { kind: 'additive', values: pet.additive },
      { kind: 'additive', values: idle.additive },
      // 打字越快，耳朵越朝前（REQ-F2-006）
      { kind: 'additive', values: { earL: 0.25 * typing.focus, earR: 0.25 * typing.focus } },
    ]);

    return {
      params,
      mode: state.mode,
      effects,
      perk: att?.perk ?? false,
      particles: this.particles.active(),
    };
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
