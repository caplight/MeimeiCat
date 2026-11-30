import { describe, expect, it } from 'vitest';
import { formatHeartbeat, HEARTBEAT_SCHEDULE_MS } from './heartbeat';

describe('诊断心跳（T001-28）', () => {
  it('T001-28 只输出白名单里的运行状态字段（不含按键）', () => {
    const line = formatHeartbeat({
      t: 2000,
      visibility: 'visible',
      focused: false,
      renderer: 'webgl',
      canvas: [960, 800],
      css: [480, 400],
      dpr: 2,
      tickerStarted: true,
      fps: 59.6,
      frames: 120,
      mode: 'idle',
      skin: 'a-soft',
      clickThrough: true,
      contextLost: false,
    });
    expect(line).toBe(
      't=2.0s 页面=visible 焦点=false 渲染器=webgl 画布=960×800 CSS=480×400 dpr=2 ticker=true fps=60 帧=120 状态=idle 形象=a-soft 穿透=true 上下文丢失=false',
    );
  });

  it('T001-28 前 30 秒每 2 秒一次，之后不再记录', () => {
    expect(HEARTBEAT_SCHEDULE_MS[0]).toBe(500);
    expect(HEARTBEAT_SCHEDULE_MS.at(-1)).toBe(30_000);
    expect(HEARTBEAT_SCHEDULE_MS.length).toBe(16);
  });
});
