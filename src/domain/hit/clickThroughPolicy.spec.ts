import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ClickThroughPolicy } from './clickThroughPolicy';

// T001-17 · REQ-SHELL-002 · PLAN-001 §3
// 规则：可交互 → 立即切换；切到穿透要持续想要 80 ms；任意两次命令间隔 ≥ 50 ms；状态不变不发命令

describe('ClickThroughPolicy', () => {
  it('初始为穿透；第一次想要穿透时不发命令', () => {
    const p = new ClickThroughPolicy();
    expect(p.clickThrough).toBe(true);
    expect(p.update(false, 0)).toBeNull();
  });

  it('命中煤煤时立即关闭穿透', () => {
    const p = new ClickThroughPolicy();
    expect(p.update(true, 1000)).toBe(false);
    expect(p.clickThrough).toBe(false);
  });

  it('离开后需持续 80 ms 才恢复穿透（边缘抖动不切换）', () => {
    const p = new ClickThroughPolicy();
    p.update(true, 1000);
    expect(p.update(false, 1100)).toBeNull(); // 开始计时
    expect(p.update(false, 1170)).toBeNull(); // 70 ms
    expect(p.update(true, 1175)).toBeNull(); // 回到煤煤上：计时作废，状态本就是可交互
    expect(p.update(false, 1200)).toBeNull(); // 重新计时
    expect(p.update(false, 1279)).toBeNull(); // 79 ms
    expect(p.update(false, 1280)).toBe(true); // 80 ms → 穿透
  });

  it('两次命令之间至少间隔 50 ms（WindowPet 的崩溃经验）', () => {
    const p = new ClickThroughPolicy({ leaveDelayMs: 0, minIntervalMs: 50 });
    expect(p.update(true, 1000)).toBe(false);
    expect(p.update(false, 1010)).toBeNull(); // 被最小间隔挡住
    expect(p.update(false, 1049)).toBeNull();
    expect(p.update(false, 1050)).toBe(true);
    expect(p.update(true, 1060)).toBeNull(); // 再次被挡
    expect(p.update(true, 1100)).toBe(false);
  });

  it('属性：任意输入序列下，相邻命令间隔 ≥ 50 ms，且命令总是与当前状态不同', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 40 })), { maxLength: 300 }),
        (steps) => {
          const p = new ClickThroughPolicy();
          let t = 1000;
          let lastCmdAt = -Infinity;
          let state = p.clickThrough;
          for (const [want, dt] of steps) {
            t += dt;
            const cmd = p.update(want, t);
            if (cmd !== null) {
              expect(t - lastCmdAt).toBeGreaterThanOrEqual(50);
              expect(cmd).not.toBe(state);
              lastCmdAt = t;
              state = cmd;
            }
            expect(p.clickThrough).toBe(state);
          }
        },
      ),
    );
  });

  it('属性：持续想要可交互时最终一定变为可交互；持续离开时最终一定变为穿透', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 1, max: 16 }), (want, dt) => {
        const p = new ClickThroughPolicy();
        let t = 0;
        for (let i = 0; i < 100; i++) p.update(want, (t += dt));
        expect(p.clickThrough).toBe(!want);
      }),
    );
  });
});
