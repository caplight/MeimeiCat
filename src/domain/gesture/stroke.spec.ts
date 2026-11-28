import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { StrokeDetector, type StrokeResult } from './stroke';
import { backAndForth, jitter, still, straightLine, type Sample } from './trajectories';

// T004-02 · REQ-F3-001/004/005 · PLAN-004 §1

const HEAD = { x: 240, y: 175 };
const R = 85;

type Opts = { buttonsDown?: boolean; scale?: number; inside?: (s: Sample) => boolean };

function feed(d: StrokeDetector, samples: Sample[], opts: Opts = {}): StrokeResult[] {
  const inside = opts.inside ?? ((s: Sample) => Math.hypot(s.x - HEAD.x, s.y - HEAD.y) <= R);
  return samples.map((s) =>
    d.update({
      now: s.t,
      cursor: { x: s.x, y: s.y },
      insideHead: inside(s),
      buttonsDown: opts.buttonsDown ?? false,
      scale: opts.scale ?? 1,
    }),
  );
}

const events = (rs: StrokeResult[]) => rs.map((r) => r.event).filter((e) => e !== null);

describe('StrokeDetector', () => {
  it('AC-F3-001-a 1 s 内在头上左右往复 3 次（每次 40 px）→ 进入抚摸', () => {
    const d = new StrokeDetector();
    const rs = feed(d, backAndForth(HEAD.x, HEAD.y, 20, 333, 1000));
    expect(events(rs)).toEqual(['petStart']);
    expect(rs.at(-1)?.state).toBe('stroking');
  });

  it('AC-F3-001-b 直线划过头部（没有方向反转）不触发', () => {
    const d = new StrokeDetector();
    const rs = feed(d, straightLine({ x: 100, y: 175 }, { x: 380, y: 175 }, 600));
    expect(events(rs)).toEqual([]);
  });

  it('AC-F3-001-c 按住鼠标键来回移动是拖拽，不是抚摸', () => {
    const d = new StrokeDetector();
    const rs = feed(d, backAndForth(HEAD.x, HEAD.y, 20, 333, 1000), { buttonsDown: true });
    expect(events(rs)).toEqual([]);
  });

  it('小于 4 px 的抖动不算往复', () => {
    const d = new StrokeDetector();
    expect(events(feed(d, jitter(HEAD.x, HEAD.y, 1.5, 2000)))).toEqual([]);
  });

  it('只往返一次（反转 1 次）不够', () => {
    const d = new StrokeDetector();
    const rs = feed(d, backAndForth(HEAD.x, HEAD.y, 30, 1600, 900));
    expect(events(rs)).toEqual([]);
  });

  it('在头部以外来回晃不触发', () => {
    const d = new StrokeDetector();
    expect(events(feed(d, backAndForth(HEAD.x + 300, HEAD.y, 20, 333, 1000)))).toEqual([]);
  });

  it('AC-F3-004-a 停止移动超过 400 ms 后结束抚摸', () => {
    const d = new StrokeDetector();
    const stroke = backAndForth(HEAD.x, HEAD.y, 20, 333, 1000);
    feed(d, stroke);
    const last = stroke.at(-1)!;
    const rs = feed(d, still(last.x, last.y, 600, last.t + 16));
    const endAt = rs.findIndex((r) => r.event === 'petEnd');
    expect(endAt).toBeGreaterThan(0);
    const endTime = last.t + 16 + endAt * (1000 / 60);
    expect(endTime - last.t).toBeGreaterThanOrEqual(400);
    expect(endTime - last.t).toBeLessThan(450);
  });

  it('AC-F3-004-a 移出头部后结束抚摸', () => {
    const d = new StrokeDetector();
    const stroke = backAndForth(HEAD.x, HEAD.y, 20, 333, 1000);
    feed(d, stroke);
    const last = stroke.at(-1)!;
    const away = straightLine({ x: last.x, y: last.y }, { x: 700, y: 175 }, 200, last.t + 16);
    const tail = still(700, 175, 600, last.t + 232);
    expect(events(feed(d, [...away, ...tail]))).toEqual(['petEnd']);
  });

  it('抚摸中短暂滑出头部（≤ 150 ms）不中断', () => {
    const d = new StrokeDetector();
    const stroke = backAndForth(HEAD.x, HEAD.y, 20, 333, 3000);
    // 第 1.5 s 起有 100 ms 被判为「不在头上」
    const rs = feed(d, stroke, {
      inside: (s) => !(s.t >= 1500 && s.t < 1600),
    });
    expect(events(rs)).toEqual(['petStart']);
  });

  it('缩放到 50% 时所需轨迹长度随之变短（同样的手势按比例缩小也能触发）', () => {
    const d = new StrokeDetector();
    const small = backAndForth(HEAD.x, HEAD.y, 10, 333, 1000);
    expect(events(feed(d, small, { scale: 0.5 }))).toEqual(['petStart']);
  });

  it('按下鼠标键会立即结束正在进行的抚摸', () => {
    const d = new StrokeDetector();
    const stroke = backAndForth(HEAD.x, HEAD.y, 20, 333, 1000);
    feed(d, stroke);
    const last = stroke.at(-1)!;
    const rs = feed(d, still(last.x, last.y, 50, last.t + 16), { buttonsDown: true });
    expect(events(rs)).toEqual(['petEnd']);
  });

  it('属性：任意轨迹下 petStart 与 petEnd 交替出现（成对，不重复）', () => {
    const point = fc.record({
      dx: fc.integer({ min: -30, max: 30 }),
      dy: fc.integer({ min: -30, max: 30 }),
      dt: fc.integer({ min: 1, max: 200 }),
      down: fc.boolean(),
    });
    fc.assert(
      fc.property(fc.array(point, { maxLength: 300 }), (steps) => {
        const d = new StrokeDetector();
        let x = HEAD.x;
        let y = HEAD.y;
        let t = 0;
        let expected: 'petStart' | 'petEnd' = 'petStart';
        for (const s of steps) {
          x = Math.max(0, Math.min(480, x + s.dx));
          y = Math.max(0, Math.min(400, y + s.dy));
          t += s.dt;
          const r = d.update({
            now: t,
            cursor: { x, y },
            insideHead: Math.hypot(x - HEAD.x, y - HEAD.y) <= R,
            buttonsDown: s.down,
            scale: 1,
          });
          if (r.event !== null) {
            expect(r.event).toBe(expected);
            expected = expected === 'petStart' ? 'petEnd' : 'petStart';
          }
        }
      }),
    );
  });
});
