/**
 * 占位渲染器（T006-05 前的过渡）：用几何图形画一只桌前趴着的猫，只消费 PetParams（ADR-0004/0005）。
 * 正式美术完成后由 PixiRigRenderer（rig.json）替换；接口保持一致。
 *
 * 2.5D 视差：头部整体位移 + 五官额外位移（五官「更靠前」），从而形成转头的立体感。
 */
import { Container, Graphics } from 'pixi.js';
import { scaleShape, type HitShape } from '../domain/hit/hitTest';
import type { HeadGeometry } from '../domain/motion/lookAt';
import type { PetParams } from '../domain/params';

const C = {
  body: 0xf1ebe4,
  point: 0x8b90a3,
  mask: 0xb6bac8,
  outline: 0x5b6175,
  iris: 0x4f86e8,
  keyboard: 0xe4e6eb,
  pad: 0x6b7aa1,
  paw: 0xfbf8f4,
};

/** 视差与幅度（逻辑 px / 弧度）——占位用，正式值写在 rig.json */
const RIG = {
  headShiftX: 14,
  headShiftY: 10,
  faceParallaxX: 9,
  faceParallaxY: 6,
  earParallaxX: -3,
  headRollRad: 0.18,
  bodyShiftX: 6,
  irisX: 6,
  irisY: 5,
  mouseRangeX: 26,
  mouseRangeY: 8,
} as const;

const HEAD_CENTER = { x: 240, y: 175 };
const HEAD_RADIUS = 85;
const EYES = [
  { x: -35, y: -5 },
  { x: 35, y: -5 },
];
const MOUSE_HOME = { x: 352, y: 356 };

export class PlaceholderRenderer {
  readonly root = new Container();
  private readonly body = new Container();
  private readonly head = new Container();
  private readonly ears = new Graphics();
  private readonly face = new Container();
  private readonly irises = new Graphics();
  private readonly mouse = new Graphics();
  private params: PetParams | null = null;
  private scale = 1;

  constructor() {
    const tail = new Graphics()
      .ellipse(388, 268, 30, 58)
      .fill(C.point)
      .stroke({ width: 3, color: C.outline });
    const torso = new Graphics()
      .ellipse(240, 300, 150, 75)
      .fill(C.body)
      .stroke({ width: 3, color: C.outline });
    this.body.addChild(tail, torso);

    const props = new Graphics()
      .roundRect(150, 332, 140, 36, 8)
      .fill(C.keyboard)
      .stroke({ width: 2, color: C.outline })
      .roundRect(305, 336, 95, 40, 10)
      .fill(C.pad);
    const leftPaw = new Graphics()
      .ellipse(205, 334, 22, 14)
      .fill(C.paw)
      .stroke({ width: 2, color: C.outline });

    // 头部坐标以头中心为原点，方便旋转
    this.head.position.set(HEAD_CENTER.x, HEAD_CENTER.y);
    this.ears
      .poly([-80, -40, -58, -113, -18, -63])
      .fill(C.point)
      .stroke({ width: 3, color: C.outline })
      .poly([18, -63, 58, -113, 80, -40])
      .fill(C.point)
      .stroke({ width: 3, color: C.outline });
    const skull = new Graphics()
      .ellipse(0, 0, 90, 80)
      .fill(C.body)
      .stroke({ width: 3, color: C.outline });
    const faceBase = new Graphics()
      .ellipse(0, 7, 58, 42)
      .fill({ color: C.mask, alpha: 0.7 })
      .poly([-7, 20, 7, 20, 0, 29])
      .fill(0x4b5563);
    for (const e of EYES)
      faceBase.ellipse(e.x, e.y, 17, 15).fill(0xffffff).stroke({ width: 2, color: C.outline });
    this.face.addChild(faceBase, this.irises);
    this.head.addChild(this.ears, skull, this.face);

    this.root.addChild(this.body, props, leftPaw, this.mouse, this.head);
  }

  /** REQ-SHELL-014：形象按比例缩放；几何查询结果同步缩放到窗口局部坐标 */
  setScale(s: number): void {
    this.scale = s;
    this.root.scale.set(s);
  }

  apply(p: PetParams): void {
    this.params = p;
    const hx = p.headYaw * RIG.headShiftX + p.bodyLean * RIG.bodyShiftX;
    const hy = -p.headPitch * RIG.headShiftY;
    this.head.position.set(HEAD_CENTER.x + hx, HEAD_CENTER.y + hy);
    this.head.rotation = p.headRoll * RIG.headRollRad;
    this.face.position.set(p.headYaw * RIG.faceParallaxX, -p.headPitch * RIG.faceParallaxY);
    this.ears.position.set(p.headYaw * RIG.earParallaxX, 0);
    this.body.position.set(p.bodyLean * RIG.bodyShiftX, 0);

    this.irises.clear();
    for (const e of EYES) {
      const x = e.x + p.eyeX * RIG.irisX;
      const y = e.y + p.eyeY * RIG.irisY;
      this.irises.circle(x, y, 9).fill(C.iris).circle(x, y, 4).fill(0x111111);
    }

    const mx = MOUSE_HOME.x + p.mouseX * RIG.mouseRangeX;
    const my = MOUSE_HOME.y - p.mouseY * RIG.mouseRangeY;
    this.mouse
      .clear()
      .ellipse(mx, my, 13, 17)
      .fill(0xf8f8f8)
      .stroke({ width: 2, color: C.outline })
      .ellipse(mx + 4, my - 12, 20, 13)
      .fill(C.paw)
      .stroke({ width: 2, color: C.outline });
  }

  /** 头部几何（窗口局部坐标），随转头移动 */
  headGeometry(): HeadGeometry {
    const p = this.params;
    const dx = p ? p.headYaw * RIG.headShiftX + p.bodyLean * RIG.bodyShiftX : 0;
    const dy = p ? -p.headPitch * RIG.headShiftY : 0;
    const k = this.scale;
    return {
      center: { x: (HEAD_CENTER.x + dx) * k, y: (HEAD_CENTER.y + dy) * k },
      radius: HEAD_RADIUS * k,
    };
  }

  hitShapes(): HitShape[] {
    return this.baseHitShapes().map((shape) => scaleShape(shape, this.scale));
  }

  /** 100% 缩放下的命中形状 */
  private baseHitShapes(): HitShape[] {
    const k = this.scale;
    const g = this.headGeometry();
    const center = { x: g.center.x / k, y: g.center.y / k };
    return [
      { kind: 'ellipse', cx: center.x, cy: center.y, rx: 90, ry: 80 },
      {
        kind: 'polygon',
        points: [
          [center.x - 80, center.y - 40],
          [center.x - 58, center.y - 113],
          [center.x + 58, center.y - 113],
          [center.x + 80, center.y - 40],
        ],
      },
      { kind: 'ellipse', cx: 240, cy: 300, rx: 150, ry: 75 },
      { kind: 'ellipse', cx: 388, cy: 268, rx: 30, ry: 58 },
      {
        kind: 'polygon',
        points: [
          [145, 325],
          [405, 325],
          [405, 380],
          [145, 380],
        ],
      },
    ];
  }
}
