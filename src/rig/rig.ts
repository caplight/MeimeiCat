/**
 * rig.json 的解析与求值（ADR-0005、ADR-0008、T006-25）。纯函数，不依赖 Pixi。
 *
 * 坐标：rig 里的锚点、轴心、命中形状都是**母版画布坐标**（美术原图的像素）。
 * view 把母版坐标换算成 100% 缩放下的窗口局部逻辑 px：logical = master × scale + offset。
 *
 * 绑定：每条把一个 PetParam 分段线性映射到某个部件的一个通道。同一部件同一通道的多条绑定：
 *   x / y / rotation（度）相加；scaleX / scaleY 按「相对 1 的偏移量」相加；alpha 相乘。
 */
import type { HitShape, Point } from '../domain/hit/hitTest';
import type { HeadGeometry } from '../domain/motion/lookAt';
import { PARAM_NAMES, type ParamName, type PetParams } from '../domain/params';

export const CHANNELS = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'alpha'] as const;
export type Channel = (typeof CHANNELS)[number];
export type MapPoints = ReadonlyArray<readonly [number, number]>;

export interface PartsDoc {
  readonly schema_version: 1;
  readonly canvas: { readonly width: number; readonly height: number };
  readonly parts: Readonly<
    Record<string, { file: string; x: number; y: number; w: number; h: number }>
  >;
}

export interface RigDoc {
  schema_version: 1;
  view: { scale: number; offsetX: number; offsetY: number };
  parts: Array<{ id: string; parent?: string; pivot: [number, number] }>;
  bindings: Array<{
    param: ParamName;
    part: string;
    channel: Channel;
    map: Array<[number, number]>;
  }>;
  /** 没有绑定的参数及原因（例如这套美术没有单独的虹膜层，所以不绑定 eyeX） */
  unboundParams: Record<string, string>;
  hitShapes: Array<
    | { ellipse: [number, number, number, number]; follows?: string }
    | { polygon: Array<[number, number]>; follows?: string }
  >;
  anchors: {
    headCenter: [number, number];
    headRadius: number;
    keyboard: [number, number];
    headFollows?: string;
  };
  notes?: string;
}

export interface RigPart {
  readonly id: string;
  readonly file: string;
  readonly parent: string | null;
  readonly pivot: readonly [number, number];
  readonly rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

export interface Rig {
  readonly view: RigDoc['view'];
  readonly canvas: PartsDoc['canvas'];
  readonly parts: ReadonlyArray<RigPart>;
  readonly bindings: ReadonlyArray<{
    param: ParamName;
    part: string;
    channel: Channel;
    map: MapPoints;
  }>;
  readonly unbound: ReadonlyArray<ParamName>;
  readonly hitShapes: RigDoc['hitShapes'];
  readonly anchors: RigDoc['anchors'];
}

export interface PartTransform {
  readonly x: number;
  readonly y: number;
  /** 弧度 */
  readonly rotation: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly alpha: number;
}

const fail = (msg: string): never => {
  throw new Error(`rig.json：${msg}`);
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function sampleMap(map: MapPoints, v: number): number {
  const first = map[0]!;
  const last = map[map.length - 1]!;
  if (v <= first[0]) return first[1];
  if (v >= last[0]) return last[1];
  for (let i = 1; i < map.length; i++) {
    const [x1, y1] = map[i]!;
    if (v <= x1) {
      const [x0, y0] = map[i - 1]!;
      return y0 + ((y1 - y0) * (v - x0)) / (x1 - x0);
    }
  }
  return last[1];
}

/** 严格解析：任何不一致都抛错，契约测试据此对每套形象把关 */
export function parseRig(doc: RigDoc, partsDoc: PartsDoc): Rig {
  if (doc.schema_version !== 1 || partsDoc.schema_version !== 1) fail('schema_version 必须是 1');
  const { scale, offsetX, offsetY } = doc.view;
  if (!isNum(scale) || scale <= 0 || !isNum(offsetX) || !isNum(offsetY)) fail('view 无效');

  const parts: RigPart[] = [];
  const seen = new Set<string>();
  for (const p of doc.parts) {
    const rect = partsDoc.parts[p.id];
    if (!rect) fail(`部件 ${p.id} 不在 parts.json 里`);
    if (seen.has(p.id)) fail(`部件 ${p.id} 重复`);
    if (p.parent !== undefined && !seen.has(p.parent))
      fail(`部件 ${p.id} 的父部件 ${p.parent} 必须定义在它前面`);
    if (!p.pivot.every(isNum)) fail(`部件 ${p.id} 的 pivot 无效`);
    seen.add(p.id);
    parts.push({
      id: p.id,
      file: rect!.file,
      parent: p.parent ?? null,
      pivot: p.pivot,
      rect: { x: rect!.x, y: rect!.y, w: rect!.w, h: rect!.h },
    });
  }

  const bound = new Set<ParamName>();
  for (const b of doc.bindings) {
    if (!PARAM_NAMES.includes(b.param)) fail(`未知参数 ${b.param}`);
    if (!seen.has(b.part)) fail(`绑定引用了未定义的部件 ${b.part}`);
    if (!CHANNELS.includes(b.channel)) fail(`未知通道 ${b.channel}`);
    if (b.map.length === 0 || !b.map.every((pt) => pt.length === 2 && pt.every(isNum))) {
      fail(`${b.part}.${b.channel} 的 map 无效`);
    }
    for (let i = 1; i < b.map.length; i++) {
      if (b.map[i]![0] <= b.map[i - 1]![0]) fail(`${b.part}.${b.channel} 的 map 输入必须严格递增`);
    }
    bound.add(b.param);
  }

  const unbound: ParamName[] = [];
  for (const name of PARAM_NAMES) {
    if (bound.has(name)) continue;
    const reason = doc.unboundParams[name];
    if (reason !== undefined && reason.trim() === '') fail(`参数 ${name} 没有绑定，必须写明原因`);
    unbound.push(name);
  }

  for (const s of doc.hitShapes) {
    if (s.follows !== undefined && !seen.has(s.follows))
      fail(`命中形状跟随了未定义的部件 ${s.follows}`);
  }
  const a = doc.anchors;
  if (a.headFollows !== undefined && !seen.has(a.headFollows))
    fail(`锚点跟随了未定义的部件 ${a.headFollows}`);

  return {
    view: doc.view,
    canvas: partsDoc.canvas,
    parts,
    bindings: doc.bindings,
    unbound,
    hitShapes: doc.hitShapes,
    anchors: a,
  };
}

const IDENTITY: PartTransform = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1 };

/** 每个部件相对自身轴心的局部变换（不含父部件） */
export function evaluateRig(rig: Rig, params: Readonly<PetParams>): Map<string, PartTransform> {
  const acc = new Map<
    string,
    { x: number; y: number; rotation: number; scaleX: number; scaleY: number; alpha: number }
  >();
  for (const p of rig.parts) acc.set(p.id, { ...IDENTITY });
  for (const b of rig.bindings) {
    const t = acc.get(b.part)!;
    const v = sampleMap(b.map, params[b.param]);
    switch (b.channel) {
      case 'rotation':
        t.rotation += (v * Math.PI) / 180;
        break;
      case 'scaleX':
      case 'scaleY':
        t[b.channel] += v - 1;
        break;
      case 'alpha':
        t.alpha *= v;
        break;
      default:
        t[b.channel] += v;
    }
  }
  for (const t of acc.values()) t.alpha = Math.min(1, Math.max(0, t.alpha));
  return acc;
}

/** 部件连同所有父部件的累计位移（母版 px；命中形状和锚点只跟随位移，忽略旋转和缩放） */
function offsetOf(rig: Rig, t: Map<string, PartTransform>, id: string | undefined): Point {
  let x = 0;
  let y = 0;
  let cur = id === undefined ? undefined : rig.parts.find((p) => p.id === id);
  while (cur) {
    const tr = t.get(cur.id) ?? IDENTITY;
    x += tr.x;
    y += tr.y;
    const parent = cur.parent;
    cur = parent === null ? undefined : rig.parts.find((p) => p.id === parent);
  }
  return { x, y };
}

export function rigHitShapes(
  rig: Rig,
  t: Map<string, PartTransform>,
  userScale: number,
): HitShape[] {
  const k = rig.view.scale * userScale;
  const ox = rig.view.offsetX * userScale;
  const oy = rig.view.offsetY * userScale;
  return rig.hitShapes.map((s) => {
    const d = offsetOf(rig, t, s.follows);
    if ('ellipse' in s) {
      const [cx, cy, rx, ry] = s.ellipse;
      return {
        kind: 'ellipse',
        cx: (cx + d.x) * k + ox,
        cy: (cy + d.y) * k + oy,
        rx: rx * k,
        ry: ry * k,
      };
    }
    return {
      kind: 'polygon',
      points: s.polygon.map(([x, y]) => [(x + d.x) * k + ox, (y + d.y) * k + oy] as const),
    };
  });
}

export function rigAnchors(
  rig: Rig,
  t: Map<string, PartTransform>,
  userScale: number,
): { head: HeadGeometry; keyboard: Point } {
  const k = rig.view.scale * userScale;
  const ox = rig.view.offsetX * userScale;
  const oy = rig.view.offsetY * userScale;
  const a = rig.anchors;
  const d = offsetOf(rig, t, a.headFollows ?? 'head');
  return {
    head: {
      center: { x: (a.headCenter[0] + d.x) * k + ox, y: (a.headCenter[1] + d.y) * k + oy },
      radius: a.headRadius * k,
    },
    keyboard: { x: a.keyboard[0] * k + ox, y: a.keyboard[1] * k + oy },
  };
}
