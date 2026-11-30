/**
 * rig 渲染器（ADR-0005 PixiRigRenderer、T006-25）：读取 assets/pet/skins/<id>/ 的 rig.json + parts.json + 部件 PNG，
 * 每帧用 evaluateRig 把 PetParams 变成各部件的变换。不含任何行为逻辑。
 *
 * 场景树：root = scene（按用户缩放比例缩放）+ fx（粒子）
 *   scene → canvas（母版坐标 → 逻辑 px：view.scale + offset）→ 每个部件一个节点（位于轴心，子部件嵌套在父部件里）
 *   节点里的 Sprite 摆在「部件矩形左上角 − 轴心」处，所以旋转、缩放都绕轴心进行。
 */
import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import type { HitShape, Point } from '../domain/hit/hitTest';
import type { HeadGeometry } from '../domain/motion/lookAt';
import { DEFAULT_PARAMS, type PetParams } from '../domain/params';
import type { Particle } from '../domain/particles/particles';
import {
  evaluateRig,
  parseRig,
  rigAnchors,
  rigHitShapes,
  type PartTransform,
  type PartsDoc,
  type Rig,
  type RigDoc,
} from '../rig/rig';
import { FxLayer } from './fxLayer';
import type { PetRenderer } from './petRenderer';

// CSP（tauri.conf.json）只允许 img-src 'self'，不允许 blob Worker 和对资源的 fetch：
// 让 Pixi 用 <img> 加载贴图，而不是在 Worker 里 fetch + createImageBitmap
Assets.setPreferences({ preferWorkers: false, preferCreateImageBitmap: false });

const docs = import.meta.glob<unknown>('../../assets/pet/skins/*/*.json', {
  eager: true,
  import: 'default',
});
const pngs = import.meta.glob<string>('../../assets/pet/skins/*/parts/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
// 诊断开关 inline（T001-28）：贴图以 data URL 内嵌（按需加载的独立 chunk），不经过 tauri:// 自定义协议
const inlinePngs = import.meta.glob<string>('../../assets/pet/skins/*/parts/*.png', {
  query: '?inline',
  import: 'default',
});

/** 打包进来的形象目录（skin.json 原始内容），供 SkinRegistry 使用 */
export function bundledSkins(): unknown[] {
  return Object.entries(docs)
    .filter(([path]) => path.endsWith('/skin.json'))
    .map(([, doc]) => doc);
}

interface Node {
  readonly node: Container;
  readonly base: Point;
}

export class RigRenderer implements PetRenderer {
  readonly root = new Container();
  private readonly scene = new Container();
  private readonly canvas = new Container();
  private readonly fx = new FxLayer();
  private readonly nodes = new Map<string, Node>();
  private transforms: Map<string, PartTransform>;
  private scale = 1;

  private constructor(
    private readonly rig: Rig,
    textures: Map<string, Texture>,
  ) {
    const { scale, offsetX, offsetY } = rig.view;
    this.canvas.scale.set(scale);
    this.canvas.position.set(offsetX, offsetY);
    for (const part of rig.parts) {
      const parent = part.parent === null ? null : this.nodes.get(part.parent)!;
      const parentPivot =
        part.parent === null ? [0, 0] : rig.parts.find((p) => p.id === part.parent)!.pivot;
      const node = new Container();
      const base = { x: part.pivot[0] - parentPivot[0]!, y: part.pivot[1] - parentPivot[1]! };
      node.position.set(base.x, base.y);
      const sprite = new Sprite(textures.get(part.id)!);
      sprite.position.set(part.rect.x - part.pivot[0], part.rect.y - part.pivot[1]);
      node.addChild(sprite);
      (parent?.node ?? this.canvas).addChild(node);
      this.nodes.set(part.id, { node, base });
    }
    this.scene.addChild(this.canvas);
    this.root.addChild(this.scene, this.fx.root);
    this.transforms = evaluateRig(rig, DEFAULT_PARAMS);
  }

  /** 加载一套形象；找不到或数据不合法时抛错（调用方回退到占位形象） */
  static async load(
    skinId: string,
    opts: { mipmaps?: boolean; inline?: boolean } = {},
  ): Promise<RigRenderer> {
    const mipmaps = opts.mipmaps ?? true;
    const dir = `../../assets/pet/skins/${skinId}`;
    const rigDoc = docs[`${dir}/rig.json`] as RigDoc | undefined;
    const partsDoc = docs[`${dir}/parts.json`] as PartsDoc | undefined;
    if (!rigDoc || !partsDoc) throw new Error(`没有打包形象 ${skinId}`);
    const rig = parseRig(rigDoc, partsDoc);
    const textures = new Map<string, Texture>();
    await Promise.all(
      rig.parts.map(async (part) => {
        const key = `${dir}/${part.file}`;
        const url = opts.inline ? await inlinePngs[key]?.() : pngs[key];
        if (!url) throw new Error(`形象 ${skinId} 缺少 ${part.file}`);
        const tex = await Assets.load<Texture>(url);
        // 母版按约 0.4 倍缩小显示：开 mipmap，缩小时不闪烁、不起锯齿（诊断开关 nomip 可关闭，T001-28）
        tex.source.scaleMode = 'linear';
        if (mipmaps) {
          tex.source.autoGenerateMipmaps = true;
          tex.source.updateMipmaps();
        }
        textures.set(part.id, tex);
      }),
    );
    return new RigRenderer(rig, textures);
  }

  /** 诊断（T001-28）：某个部件贴图的原始图像资源和尺寸 */
  textureInfo(
    id: string,
  ): { resource: unknown; width: number; height: number; mipmaps: boolean } | null {
    const sprite = this.nodes.get(id)?.node.children[0] as Sprite | undefined;
    if (!sprite) return null;
    const src = sprite.texture.source;
    return {
      resource: src.resource,
      width: src.pixelWidth,
      height: src.pixelHeight,
      mipmaps: src.autoGenerateMipmaps,
    };
  }

  setScale(s: number): void {
    this.scale = s;
    this.scene.scale.set(s);
  }

  apply(p: PetParams, particles: ReadonlyArray<Particle> = [], now = 0): void {
    this.transforms = evaluateRig(this.rig, p);
    for (const [id, { node, base }] of this.nodes) {
      const t = this.transforms.get(id)!;
      node.position.set(base.x + t.x, base.y + t.y);
      node.rotation = t.rotation;
      node.scale.set(t.scaleX, t.scaleY);
      node.alpha = t.alpha;
      node.visible = t.alpha > 0.002;
    }
    this.fx.draw(particles, now, this.scale);
  }

  headGeometry(): HeadGeometry {
    return rigAnchors(this.rig, this.transforms, this.scale).head;
  }

  keyboardAnchor(): Point {
    return rigAnchors(this.rig, this.transforms, this.scale).keyboard;
  }

  hitShapes(): HitShape[] {
    return rigHitShapes(this.rig, this.transforms, this.scale);
  }

  destroy(): void {
    this.fx.destroy();
    this.root.destroy({ children: true });
  }
}
