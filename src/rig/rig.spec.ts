import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, type PetParams } from '../domain/params';
import {
  evaluateRig,
  parseRig,
  rigAnchors,
  rigHitShapes,
  sampleMap,
  type PartsDoc,
  type RigDoc,
} from './rig';

const partsDoc: PartsDoc = {
  schema_version: 1,
  canvas: { width: 1000, height: 800 },
  parts: {
    body: { file: 'parts/body.png', x: 100, y: 300, w: 800, h: 400 },
    head: { file: 'parts/head.png', x: 300, y: 100, w: 400, h: 300 },
    ear: { file: 'parts/ear.png', x: 320, y: 60, w: 80, h: 80 },
    unused: { file: 'parts/unused.png', x: 0, y: 0, w: 1, h: 1 },
  },
};

function rigDoc(): RigDoc {
  return {
    schema_version: 1,
    view: { scale: 0.5, offsetX: 10, offsetY: 20 },
    parts: [
      { id: 'body', pivot: [500, 700] },
      { id: 'head', pivot: [500, 380] },
      { id: 'ear', parent: 'head', pivot: [360, 130] },
    ],
    bindings: [
      {
        param: 'headYaw',
        part: 'head',
        channel: 'x',
        map: [
          [-1, -20],
          [1, 20],
        ],
      },
      {
        param: 'bodyLean',
        part: 'head',
        channel: 'x',
        map: [
          [-1, -10],
          [1, 10],
        ],
      },
      {
        param: 'headRoll',
        part: 'head',
        channel: 'rotation',
        map: [
          [-1, -90],
          [1, 90],
        ],
      },
      {
        param: 'headYaw',
        part: 'head',
        channel: 'scaleX',
        map: [
          [-1, 0.9],
          [0, 1],
          [1, 0.9],
        ],
      },
      {
        param: 'eyeHappy',
        part: 'ear',
        channel: 'alpha',
        map: [
          [0, 1],
          [1, 0.5],
        ],
      },
      {
        param: 'mouthOpen',
        part: 'ear',
        channel: 'alpha',
        map: [
          [0, 1],
          [1, 0.5],
        ],
      },
      {
        param: 'breath',
        part: 'body',
        channel: 'scaleY',
        map: [
          [0, 0.98],
          [1, 1.02],
        ],
      },
    ],
    unboundParams: {},
    hitShapes: [
      { ellipse: [500, 250, 200, 150], follows: 'head' },
      {
        polygon: [
          [100, 300],
          [900, 300],
          [900, 700],
        ],
      },
    ],
    anchors: { headCenter: [500, 250], headRadius: 180, keyboard: [400, 650] },
  };
}

const params = (over: Partial<PetParams> = {}): PetParams => ({ ...DEFAULT_PARAMS, ...over });

describe('sampleMap（分段线性，两端钳住）', () => {
  it('T006-25 插值与钳位', () => {
    const m = [
      [-1, -20],
      [0, 0],
      [1, 10],
    ] as const;
    expect(sampleMap(m, -2)).toBe(-20);
    expect(sampleMap(m, -0.5)).toBe(-10);
    expect(sampleMap(m, 0.5)).toBe(5);
    expect(sampleMap(m, 3)).toBe(10);
  });
});

describe('parseRig（严格解析，ADR-0005）', () => {
  it('T006-25 合法的 rig 与部件清单可以解析，部件按 rig 顺序（由后到前）', () => {
    const rig = parseRig(rigDoc(), partsDoc);
    expect(rig.parts.map((p) => p.id)).toEqual(['body', 'head', 'ear']);
    expect(rig.parts[2]!.rect).toEqual({ x: 320, y: 60, w: 80, h: 80 });
  });

  it('T006-25 拒绝：引用不存在的部件、父部件定义在后、未知通道、未知参数、映射未排序', () => {
    const bad: Array<(d: RigDoc) => void> = [
      (d) => d.parts.push({ id: 'nope', pivot: [0, 0] }),
      (d) => (d.parts = [d.parts[2]!, d.parts[0]!, d.parts[1]!]),
      (d) =>
        d.bindings.push({ param: 'headYaw', part: 'head', channel: 'skewY' as 'x', map: [[0, 0]] }),
      (d) =>
        d.bindings.push({ param: 'nope' as 'headYaw', part: 'head', channel: 'x', map: [[0, 0]] }),
      (d) =>
        d.bindings.push({
          param: 'headYaw',
          part: 'head',
          channel: 'x',
          map: [
            [1, 0],
            [0, 1],
          ],
        }),
      (d) => d.bindings.push({ param: 'headYaw', part: 'ghost', channel: 'x', map: [[0, 0]] }),
    ];
    for (const mutate of bad) {
      const d = rigDoc();
      mutate(d);
      expect(() => parseRig(d, partsDoc)).toThrow();
    }
  });

  it('T006-25 每个 PetParam 必须被绑定，或在 unboundParams 里写明原因', () => {
    const d = rigDoc();
    const rig = parseRig(d, partsDoc);
    expect(rig.unbound).toContain('eyeX'); // 示例 rig 只绑定了少数参数
    d.unboundParams = { eyeX: '' };
    expect(() => parseRig(d, partsDoc)).toThrow(/原因/);
  });
});

describe('evaluateRig（参数 → 部件变换）', () => {
  const rig = parseRig(rigDoc(), partsDoc);

  it('T006-25 默认参数下没有位移、缩放为 1、透明度为 1', () => {
    const t = evaluateRig(rig, params());
    expect(t.get('head')).toEqual({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1 });
  });

  it('T006-25 同一通道多条绑定：位移相加、缩放按偏移量相加、透明度相乘；旋转换算成弧度', () => {
    const t = evaluateRig(
      rig,
      params({ headYaw: 1, bodyLean: 1, headRoll: 1, eyeHappy: 1, mouthOpen: 1 }),
    );
    const head = t.get('head')!;
    expect(head.x).toBe(30);
    expect(head.rotation).toBeCloseTo(Math.PI / 2);
    expect(head.scaleX).toBeCloseTo(0.9);
    expect(t.get('ear')!.alpha).toBeCloseTo(0.25);
  });
});

describe('命中形状与锚点（窗口局部逻辑 px）', () => {
  const rig = parseRig(rigDoc(), partsDoc);

  it('T006-25 母版坐标按 view 换算，再乘以缩放比例；follows 的形状跟随部件位移', () => {
    const t = evaluateRig(rig, params({ headYaw: 1 }));
    const [head, body] = rigHitShapes(rig, t, 2);
    expect(head).toEqual({
      kind: 'ellipse',
      cx: (520 * 0.5 + 10) * 2,
      cy: (250 * 0.5 + 20) * 2,
      rx: 200,
      ry: 150,
    });
    expect(body!.kind).toBe('polygon');
    const a = rigAnchors(rig, t, 1);
    expect(a.head.center).toEqual({ x: 520 * 0.5 + 10, y: 250 * 0.5 + 20 });
    expect(a.head.radius).toBe(90);
    expect(a.keyboard).toEqual({ x: 210, y: 345 });
  });
});
