/**
 * 占位渲染器（T006-05 前的过渡）：用几何图形画一只桌前趴着的猫，只消费 PetParams 与粒子（ADR-0004/0005）。
 * 正式美术完成后由 PixiRigRenderer（rig.json）替换；接口保持一致。
 *
 * 2.5D 视差：头部整体位移 + 五官额外位移（五官「更靠前」），从而形成转头的立体感。
 * 图层：root（不缩放）= scene（按缩放比例缩放的猫和道具）+ fx（粒子，坐标已是窗口局部逻辑 px）。
 */
import { Container, Graphics } from 'pixi.js';
import { scaleShape, type HitShape } from '../domain/hit/hitTest';
import type { HeadGeometry } from '../domain/motion/lookAt';
import type { PetParams } from '../domain/params';
import { heartVisual, type Particle } from '../domain/particles/particles';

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
const HEART_TINTS = [0xff6b9a, 0xff8fb1, 0xf25c84];

/** 视差与幅度（逻辑 px / 弧度）——占位用，正式值写在 rig.json */
const RIG = {
  headShiftX: 14,
  headShiftY: 10,
  faceParallaxX: 9,
  faceParallaxY: 6,
  earParallaxX: -3,
  earRad: 0.45,
  headRollRad: 0.18,
  bodyShiftX: 6,
  irisX: 6,
  irisY: 5,
  mouseRangeX: 26,
  mouseRangeY: 8,
  heartSize: 11,
} as const;

const HEAD_CENTER = { x: 240, y: 175 };
const HEAD_RADIUS = 85;
const EYES = [
  { x: -35, y: -5 },
  { x: 35, y: -5 },
];
const MOUSE_HOME = { x: 352, y: 356 };

function ear(points: number[], pivot: { x: number; y: number }): Graphics {
  const g = new Graphics()
    .poly(points.map((v, i) => v - (i % 2 === 0 ? pivot.x : pivot.y)))
    .fill(C.point)
    .stroke({ width: 3, color: C.outline });
  g.position.set(pivot.x, pivot.y);
  return g;
}

export class PlaceholderRenderer {
  readonly root = new Container();
  private readonly scene = new Container();
  private readonly fx = new Graphics();
  private readonly body = new Container();
  private readonly head = new Container();
  private readonly earL = ear([-80, -40, -58, -113, -18, -63], { x: -49, y: -52 });
  private readonly earR = ear([18, -63, 58, -113, 80, -40], { x: 49, y: -52 });
  private readonly face = new Container();
  private readonly eyes = new Graphics();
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
    const skull = new Graphics()
      .ellipse(0, 0, 90, 80)
      .fill(C.body)
      .stroke({ width: 3, color: C.outline });
    const faceBase = new Graphics()
      .ellipse(0, 7, 58, 42)
      .fill({ color: C.mask, alpha: 0.7 })
      .poly([-7, 20, 7, 20, 0, 29])
      .fill(0x4b5563);
    this.face.addChild(faceBase, this.eyes);
    this.head.addChild(this.earL, this.earR, skull, this.face);

    this.scene.addChild(this.body, props, leftPaw, this.mouse, this.head);
    this.root.addChild(this.scene, this.fx);
  }

  /** REQ-SHELL-014：形象按比例缩放；几何查询结果同步缩放到窗口局部坐标 */
  setScale(s: number): void {
    this.scale = s;
    this.scene.scale.set(s);
  }

  apply(p: PetParams, particles: ReadonlyArray<Particle> = [], now = 0): void {
    this.params = p;
    const hx = p.headYaw * RIG.headShiftX + p.bodyLean * RIG.bodyShiftX;
    const hy = -p.headPitch * RIG.headShiftY;
    this.head.position.set(HEAD_CENTER.x + hx, HEAD_CENTER.y + hy);
    this.head.rotation = p.headRoll * RIG.headRollRad;
    this.face.position.set(p.headYaw * RIG.faceParallaxX, -p.headPitch * RIG.faceParallaxY);
    // 耳朵：负值后压（左耳逆时针、右耳顺时针向外倒）
    this.earL.position.x = -49 + p.headYaw * RIG.earParallaxX;
    this.earR.position.x = 49 + p.headYaw * RIG.earParallaxX;
    this.earL.rotation = p.earL * RIG.earRad;
    this.earR.rotation = -p.earR * RIG.earRad;
    this.body.position.set(p.bodyLean * RIG.bodyShiftX, 0);

    this.drawEyes(p);
    this.drawMouse(p);
    this.drawHearts(particles, now);
  }

  private drawEyes(p: PetParams): void {
    this.eyes.clear();
    for (const e of EYES) {
      if (p.eyeHappy > 0.5) {
        // 开心眯眼 ^ ^
        this.eyes
          .moveTo(e.x - 13, e.y + 4)
          .quadraticCurveTo(e.x, e.y - 12, e.x + 13, e.y + 4)
          .stroke({ width: 4, color: C.outline, cap: 'round' });
        continue;
      }
      const x = e.x + p.eyeX * RIG.irisX;
      const y = e.y + p.eyeY * RIG.irisY;
      this.eyes
        .ellipse(e.x, e.y, 17, 15)
        .fill(0xffffff)
        .stroke({ width: 2, color: C.outline })
        .circle(x, y, 9)
        .fill(C.iris)
        .circle(x, y, 4)
        .fill(0x111111);
    }
  }

  private drawMouse(p: PetParams): void {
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

  /** 爱心：两个圆加一个三角，按粒子的缩放和透明度绘制 */
  private drawHearts(particles: ReadonlyArray<Particle>, now: number): void {
    this.fx.clear();
    for (const p of particles) {
      const v = heartVisual(p, now);
      const r = RIG.heartSize * v.scale * this.scale;
      if (r <= 0.1 || v.alpha <= 0) continue;
      const color = HEART_TINTS[p.tint % HEART_TINTS.length]!;
      this.fx
        .circle(v.x - r * 0.5, v.y - r * 0.2, r * 0.58)
        .circle(v.x + r * 0.5, v.y - r * 0.2, r * 0.58)
        .poly([v.x - r * 1.05, v.y + r * 0.05, v.x + r * 1.05, v.y + r * 0.05, v.x, v.y + r * 1.1])
        .fill({ color, alpha: v.alpha });
    }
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
