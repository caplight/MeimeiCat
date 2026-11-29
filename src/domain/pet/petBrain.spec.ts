import { describe, expect, it } from 'vitest';
import { PetBrain } from './petBrain';
import { SeededRng } from '../ports/rng';
import type { PointerSample } from '../input/pointer';

// T002-09 · PLAN-000 §2：每帧「输入 → 状态机 → 各控制器 → ParamMixer → PetParams」的集成测试

const head = { center: { x: 240, y: 175 }, radius: 85 };
const display = { displayX: 0, displayY: 0, displayWidth: 1920, displayHeight: 1080 };

/** 窗口在 (100, 100)、缩放 1：局部坐标 = 物理坐标 − 100 */
function sample(localX: number, localY: number): PointerSample {
  return {
    x: localX + 100,
    y: localY + 100,
    windowX: 100,
    windowY: 100,
    scaleFactor: 1,
    ...display,
  };
}

function run(brain: PetBrain, from: number, to: number, pointer: PointerSample | null, fps = 60) {
  let last = brain.tick(from, { pointer });
  for (let t = from + 1000 / fps; t <= to; t += 1000 / fps) last = brain.tick(t, { pointer });
  return last;
}

describe('PetBrain', () => {
  it('光标在猫头右侧时，0.5 s 后头和眼都看向右边，状态为 tracking', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    brain.tick(0, { pointer: sample(240, 175) });
    const r = run(brain, 16, 500, sample(800, 175));
    expect(r.mode).toBe('tracking');
    expect(r.params.headYaw).toBeGreaterThan(0.3);
    expect(r.params.eyeX).toBeGreaterThan(0.5);
  });

  it('迷你鼠标按显示器绝对映射：光标在屏幕右半边时 mouseX > 0', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const r = run(brain, 0, 300, sample(1600, 400)); // 物理 x = 1700（屏幕右侧）
    expect(r.params.mouseX).toBeGreaterThan(0.5);
  });

  it('没有显示器信息时迷你鼠标保持不动', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const s = { ...sample(1600, 400), displayWidth: 0, displayHeight: 0 };
    expect(run(brain, 0, 300, s).params.mouseX).toBe(0);
  });

  it('光标静止 8 s：状态机进入 idle 并发出 30 fps 的帧率上限', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    brain.tick(0, { pointer: sample(800, 175) });
    let sawCap = false;
    for (let t = 16; t <= 8_100; t += 16) {
      const r = brain.tick(t, { pointer: sample(800, 175) });
      if (r.effects.some((e) => e.type === 'frameCap' && e.fps === 30)) sawCap = true;
    }
    expect(brain.mode).toBe('idle');
    expect(sawCap).toBe(true);
  });

  it('REQ-F1-007 睡着后停止跟随，头逐渐回正', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    brain.tick(0, { pointer: sample(800, 175) });
    run(brain, 16, 1_000, sample(800, 175)); // 先看向右边
    const r = run(brain, 1_016, 9 * 60_000, sample(800, 175), 10); // 无输入 9 分钟
    expect(r.mode).toBe('sleeping');
    expect(Math.abs(r.params.headYaw)).toBeLessThan(0.05);
  });

  it('输出的参数总在契约范围内（极端光标位置）', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const r = run(brain, 0, 500, sample(-1e6, 1e6));
    expect(r.params.headYaw).toBeGreaterThanOrEqual(-1);
    expect(r.params.headPitch).toBeGreaterThanOrEqual(-1);
    expect(r.params.mouseX).toBeGreaterThanOrEqual(-1);
  });

  it('没有光标样本时也能运行（Rust 还没推送第一帧）', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const r = run(brain, 0, 200, null);
    // 只剩待机微动（PLAN-005 §2：±0.03），没有看向任何方向
    expect(Math.abs(r.params.headYaw)).toBeLessThanOrEqual(0.03);
    expect(r.mode).toBe('idle');
  });
});

describe('PetBrain · F3 摸头', () => {
  /** 在头上左右往复（幅度 20 px、周期 333 ms） */
  function stroke(brain: PetBrain, fromMs: number, toMs: number, buttonsDown = false) {
    const outs = [];
    for (let t = fromMs; t <= toMs; t += 1000 / 60) {
      const x = head.center.x + 20 * Math.sin((2 * Math.PI * t) / 333);
      outs.push(brain.tick(t, { pointer: sample(x, head.center.y), buttonsDown }));
    }
    return outs;
  }

  it('AC-F3-001-a / AC-F3-005-a 在头上来回抚摸 → petting：眯眼，700 ms 内冒出第一颗爱心', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    const outs = stroke(brain, 0, 1500);
    const startIdx = outs.findIndex((o) => o.mode === 'petting');
    expect(startIdx).toBeGreaterThan(0);
    const afterStart = outs.slice(startIdx);
    expect(afterStart[Math.round(300 / (1000 / 60))]!.params.eyeHappy).toBeGreaterThan(0.8);
    const firstHeart = afterStart.findIndex((o) => o.particles.length > 0);
    expect(firstHeart).toBeGreaterThanOrEqual(0);
    expect(firstHeart * (1000 / 60)).toBeLessThanOrEqual(700);
  });

  it('爱心从头顶上方生成', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    const last = stroke(brain, 0, 2000).at(-1)!;
    expect(last.particles.length).toBeGreaterThan(0);
    for (const p of last.particles) expect(p.y0).toBeLessThan(head.center.y - head.radius * 0.5);
  });

  it('AC-F3-001-c 按住鼠标键来回移动不会进入 petting', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    expect(stroke(brain, 0, 1500, true).some((o) => o.mode === 'petting')).toBe(false);
  });

  it('REQ-F3-004 停止抚摸后回到 tracking，眯眼消退', () => {
    const brain = new PetBrain(new SeededRng(2), () => head);
    stroke(brain, 0, 1500);
    const still = run(brain, 1517, 2500, sample(head.center.x, head.center.y));
    expect(still.mode).toBe('tracking');
    expect(still.params.eyeHappy).toBeLessThan(0.2);
  });
});

describe('PetBrain · F2 打字', () => {
  const keyboard = { x: 220, y: 350 };
  const FRAME = 1000 / 60;
  type Keys = Record<number, { code: string; down: boolean }[]>;

  function typeScript(
    brain: PetBrain,
    toMs: number,
    keys: Keys,
    privacy = false,
    events = {} as Record<number, { type: 'hide' }[]>,
  ) {
    const outs = [];
    for (let i = 0, t = 0; t <= toMs; i++, t = i * FRAME) {
      const frame = Math.round(t);
      const pick = <T>(m: Record<number, T[]>) =>
        Object.entries(m)
          .filter(([k]) => Number(k) <= frame && Number(k) > frame - FRAME)
          .flatMap(([, v]) => v);
      outs.push(
        brain.tick(t, {
          pointer: sample(240, 175),
          keys: pick(keys),
          privacy,
          events: pick(events),
        }),
      );
    }
    return outs;
  }

  const brainWithKeyboard = () =>
    new PetBrain(
      new SeededRng(4),
      () => head,
      () => keyboard,
    );
  const glyphs = (outs: ReturnType<typeof typeScript>) => [
    ...new Map(
      outs
        .flatMap((o) => o.particles)
        .filter((p) => p.kind === 'glyph')
        .map((p) => [p.id, p]),
    ).values(),
  ];

  it('AC-F2-001-a 按下 F → typing、左爪落下、从键盘上方浮出「F」', () => {
    const outs = typeScript(brainWithKeyboard(), 300, {
      0: [{ code: 'KeyF', down: true }],
      100: [{ code: 'KeyF', down: false }],
    });
    expect(outs[3]!.mode).toBe('typing');
    expect(outs[3]!.params.pawL).toBeGreaterThan(0.8);
    const g = glyphs(outs);
    expect(g.map((p) => p.label)).toEqual(['F']);
    expect(Math.abs(g[0]!.y0 - keyboard.y)).toBeLessThan(1);
  });

  it('AC-F2-005-a 长按（30 次自动重复）只浮出一个字符', () => {
    const keys: Keys = { 0: [{ code: 'KeyA', down: true }] };
    for (let i = 1; i <= 30; i++) keys[300 + i * 33] = [{ code: 'KeyA', down: true }];
    keys[1400] = [{ code: 'KeyA', down: false }];
    expect(glyphs(typeScript(brainWithKeyboard(), 1500, keys)).map((p) => p.label)).toEqual(['A']);
  });

  it('REQ-F2-014 Ctrl+C 只浮出一个「⌃C」', () => {
    const outs = typeScript(brainWithKeyboard(), 300, {
      0: [{ code: 'ControlLeft', down: true }],
      50: [{ code: 'KeyC', down: true }],
      100: [
        { code: 'KeyC', down: false },
        { code: 'ControlLeft', down: false },
      ],
    });
    expect(glyphs(outs).map((p) => p.label)).toEqual(['⌃C']);
  });

  it('AC-F2-013-a 隐私模式：浮出的都是装饰符号，没有字母和数字', () => {
    const keys: Keys = {};
    ['KeyP', 'KeyA', 'KeyS', 'KeyS', 'Digit1'].forEach((code, i) => {
      keys[i * 80] = [{ code, down: true }];
      keys[i * 80 + 40] = [{ code, down: false }];
    });
    const labels = glyphs(typeScript(brainWithKeyboard(), 600, keys, true)).map(
      (p) => p.label ?? '',
    );
    expect(labels).toHaveLength(5);
    for (const l of labels) expect(l).not.toMatch(/[A-Za-z0-9]/);
  });

  it('隐藏时继续处理按键，但不产生浮出字符', () => {
    const outs = typeScript(
      brainWithKeyboard(),
      400,
      { 100: [{ code: 'KeyF', down: true }], 150: [{ code: 'KeyF', down: false }] },
      false,
      { 0: [{ type: 'hide' }] },
    );
    expect(outs.at(-1)!.mode).toBe('hidden');
    expect(glyphs(outs)).toHaveLength(0);
  });
});

describe('PetBrain · 默认键盘锚点', () => {
  it('没有提供键盘锚点时，键帽从头部下方（前爪附近）浮出', () => {
    const brain = new PetBrain(new SeededRng(1), () => head);
    const out = brain.tick(0, { pointer: sample(240, 175), keys: [{ code: 'KeyQ', down: true }] });
    const glyph = out.particles.find((p) => p.kind === 'glyph')!;
    expect(glyph.label).toBe('Q');
    expect(glyph.y0).toBeGreaterThan(head.center.y + head.radius);
  });
});

describe('PetBrain · 待机灵动（SPEC-005）', () => {
  it('REQ-IDLE-001 10 s 内会眨眼（眼睛开度降到 0.2 以下），但大部分时间睁着', () => {
    const brain = new PetBrain(new SeededRng(3), () => head);
    const opens: number[] = [];
    for (let t = 0; t <= 10_000; t += 1000 / 60) {
      opens.push(brain.tick(t, { pointer: sample(600, 175) }).params.eyeOpenL);
    }
    expect(Math.min(...opens)).toBeLessThan(0.2);
    expect(opens.filter((v) => v > 0.95).length / opens.length).toBeGreaterThan(0.85);
  });

  it('REQ-IDLE-002 呼吸参数持续起伏', () => {
    const brain = new PetBrain(new SeededRng(3), () => head);
    const breath: number[] = [];
    for (let t = 0; t <= 5_000; t += 1000 / 60)
      breath.push(brain.tick(t, { pointer: null }).params.breath);
    expect(Math.max(...breath) - Math.min(...breath)).toBeGreaterThan(0.8);
  });

  it('REQ-IDLE-005 睡着后闭眼', () => {
    const brain = new PetBrain(new SeededRng(3), () => head);
    const r = run(brain, 0, 9 * 60_000, sample(600, 175), 10);
    expect(r.mode).toBe('sleeping');
    expect(r.params.eyeOpenL).toBe(0);
    expect(r.params.eyeOpenR).toBe(0);
  });

  it('REQ-IDLE-006 被叫醒时打一个哈欠（张嘴），1.5 s 后回到 tracking', () => {
    const brain = new PetBrain(new SeededRng(3), () => head);
    run(brain, 0, 9 * 60_000, sample(600, 175), 10);
    const wakeAt = 9 * 60_000 + 100;
    const outs = [];
    for (let t = wakeAt; t <= wakeAt + 1_700; t += 1000 / 60) {
      outs.push(brain.tick(t, { pointer: sample(610, 175) }));
    }
    expect(outs[0]!.mode).toBe('waking');
    expect(Math.max(...outs.map((o) => o.params.mouthOpen))).toBeGreaterThan(0.5);
    expect(outs.at(-1)!.mode).toBe('tracking');
  });
});
