/**
 * PetStateMachine（纯 reducer）。T005-01 · REQ-IDLE-007 · PLAN-005 §1
 *
 *   Idle ⇄ Tracking ⇄ Typing ──（无输入）──► Drowsy ──► Sleeping ──（输入）──► Waking ──► Tracking
 *   Petting：从 Idle / Tracking / Typing / Drowsy 进入，PetEnd 时回到进入前的状态
 *   Dragged、Hidden：全局最高优先级
 *
 * 只输出声明式 effects，由 app 层执行（ADR-0004）。
 */

export const MODES = [
  'idle',
  'tracking',
  'typing',
  'petting',
  'drowsy',
  'sleeping',
  'waking',
  'dragged',
  'hidden',
] as const;
export type Mode = (typeof MODES)[number];

/** Petting 结束后可以回到的状态 */
type ResumeMode = 'idle' | 'tracking' | 'typing';

export type PetEvent =
  | { readonly type: 'pointerMoved' }
  | { readonly type: 'keyDown' }
  | { readonly type: 'petStart' }
  | { readonly type: 'petEnd' }
  | { readonly type: 'dragStart' }
  | { readonly type: 'dragEnd' }
  | { readonly type: 'hide' }
  | { readonly type: 'show' };

export interface PetState {
  readonly mode: Mode;
  /** 进入当前状态的时刻（单调时钟 ms） */
  readonly since: number;
  readonly lastInputAt: number;
  readonly lastKeyAt: number;
  readonly resumeMode: ResumeMode;
}

export type Effect =
  | { readonly type: 'modeChanged'; readonly from: Mode; readonly to: Mode }
  | { readonly type: 'frameCap'; readonly fps: number };

export interface Timing {
  /** 无输入多久从 tracking 变为 idle（REQ-F1-004 的 T_lookIdle） */
  readonly idleAfterMs: number;
  /** 最后一次按键后多久结束 typing（REQ-F2-006） */
  readonly typingHoldMs: number;
  /** REQ-IDLE-005 T_drowsy */
  readonly drowsyAfterMs: number;
  /** REQ-IDLE-005 T_sleep */
  readonly sleepAfterMs: number;
  /** REQ-IDLE-006 醒来过程 */
  readonly wakeMs: number;
}

export const DEFAULT_TIMING: Timing = {
  idleAfterMs: 8_000,
  typingHoldMs: 2_000,
  drowsyAfterMs: 3 * 60_000,
  sleepAfterMs: 8 * 60_000,
  wakeMs: 1_500,
};

const FRAME_CAP: Record<Mode, number> = {
  tracking: 60,
  typing: 60,
  petting: 60,
  dragged: 60,
  waking: 60,
  idle: 30,
  drowsy: 30,
  sleeping: 15,
  hidden: 0,
};

/** PLAN-000 §3 自适应帧率 */
export function frameCapFor(mode: Mode): number {
  return FRAME_CAP[mode];
}

export function initialState(now: number): PetState {
  return { mode: 'idle', since: now, lastInputAt: now, lastKeyAt: -Infinity, resumeMode: 'idle' };
}

function enter(s: PetState, mode: Mode, now: number): PetState {
  return s.mode === mode ? s : { ...s, mode, since: now };
}

function onEvent(s: PetState, e: PetEvent, now: number): PetState {
  if (s.mode === 'hidden') return e.type === 'show' ? enter(s, 'tracking', now) : s;

  switch (e.type) {
    case 'hide':
      return enter(s, 'hidden', now);
    case 'show':
      return s;
    case 'dragStart':
      return enter(s, 'dragged', now);
    case 'dragEnd':
      return s.mode === 'dragged' ? enter({ ...s, lastInputAt: now }, 'tracking', now) : s;
  }

  if (s.mode === 'dragged') return s;

  switch (e.type) {
    case 'pointerMoved': {
      const t = { ...s, lastInputAt: now };
      if (s.mode === 'sleeping') return enter(t, 'waking', now);
      if (s.mode === 'idle' || s.mode === 'drowsy') return enter(t, 'tracking', now);
      return t;
    }
    case 'keyDown': {
      const t = { ...s, lastInputAt: now, lastKeyAt: now };
      if (s.mode === 'sleeping') return enter(t, 'waking', now);
      if (s.mode === 'idle' || s.mode === 'drowsy' || s.mode === 'tracking')
        return enter(t, 'typing', now);
      return t;
    }
    case 'petStart': {
      const t = { ...s, lastInputAt: now };
      if (s.mode === 'sleeping') return enter(t, 'waking', now);
      if (s.mode === 'waking' || s.mode === 'petting') return t;
      const resumeMode: ResumeMode = s.mode === 'typing' || s.mode === 'idle' ? s.mode : 'tracking';
      return enter({ ...t, resumeMode }, 'petting', now);
    }
    case 'petEnd':
      return s.mode === 'petting' ? enter({ ...s, lastInputAt: now }, s.resumeMode, now) : s;
  }
}

function onTime(s: PetState, now: number, t: Timing): PetState {
  const quiet = now - s.lastInputAt;
  switch (s.mode) {
    case 'typing':
      return now - s.lastKeyAt >= t.typingHoldMs ? enter(s, 'tracking', now) : s;
    case 'tracking':
      return quiet >= t.idleAfterMs ? onTime(enter(s, 'idle', now), now, t) : s;
    case 'idle':
      return quiet >= t.drowsyAfterMs ? onTime(enter(s, 'drowsy', now), now, t) : s;
    case 'drowsy':
      return quiet >= t.sleepAfterMs ? enter(s, 'sleeping', now) : s;
    case 'waking':
      return now - s.since >= t.wakeMs ? enter(s, 'tracking', now) : s;
    default:
      return s;
  }
}

export function step(
  state: PetState,
  events: ReadonlyArray<PetEvent>,
  now: number,
  timing: Timing = DEFAULT_TIMING,
): { state: PetState; effects: Effect[] } {
  let s = state;
  for (const e of events) s = onEvent(s, e, now);
  s = onTime(s, now, timing);

  const effects: Effect[] = [];
  if (s.mode !== state.mode) {
    effects.push({ type: 'modeChanged', from: state.mode, to: s.mode });
    if (frameCapFor(s.mode) !== frameCapFor(state.mode)) {
      effects.push({ type: 'frameCap', fps: frameCapFor(s.mode) });
    }
  }
  return { state: s, effects };
}
