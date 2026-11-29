/**
 * 占位渲染器（T006-05 前的过渡）：用几何图形画一只桌前趴着的猫，只消费 PetParams 与粒子（ADR-0004/0005）。
 * 正式美术完成后由 PixiRigRenderer（rig.json）替换；接口保持一致。
 *
 * 2.5D 视差：头部整体位移 + 五官额外位移（五官「更靠前」），从而形成转头的立体感。
 * 图层：root（不缩放）= scene（按缩放比例缩放的猫和道具）+ fx（粒子，坐标已是窗口局部逻辑 px）。
 * 键帽文字用 Text 对象池（按粒子 id 复用），避免每帧创建对象。
 */
import { Container, Graphics, Text } from 'pixi.js';
import { scaleShape, type HitShape } from '../domain/hit/hitTest';
import type { HeadGeometry } from '../domain/motion/lookAt';
import type { PetParams } from '../domain/params';
import type { Point } from '../domain/hit/hitTest';
import { glyphVisual, heartVisual, type Particle } from '../domain/particles/particles';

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
  tailRad: 0.35,
  breathScale: 0.02,
  breathHeadPx: 2,
} as const;

const HEAD_CENTER = { x: 240, y: 175 };
const HEAD_RADIUS = 85;
const EYES = [
  { x: -35, y: -5 },
  { x: 35, y: -5 },
];
const MOUSE_HOME = { x: 352, y: 356 };
/** 迷你键盘：左爪悬停点、右爪在键盘上时的位置、键帽出生点（100% 缩放下） */
const KEYBOARD = {
  leftPaw: { x: 205, y: 322 },
  rightPaw: { x: 262, y: 322 },
  pressDepth: 14,
  anchor: { x: 220, y: 328 },
};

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
  private readonly fx = new Container();
  private readonly fxShapes = new Graphics();
  private readonly glyphTexts = new Map<number, Text>();
  private readonly leftPaw = new Graphics();
  private readonly body = new Container();
  private readonly head = new Container();
  private readonly earL = ear([-80, -40, -58, -113, -18, -63], { x: -49, y: -52 });
  private readonly earR = ear([18, -63, 58, -113, 80, -40], { x: 49, y: -52 });
  private readonly face = new Container();
  private readonly eyes = new Graphics();
  private readonly mouth = new Graphics();
  private readonly tail = new Graphics();
  private readonly torso = new Container();
  private readonly mouse = new Graphics();
  private params: PetParams | null = null;
  private scale = 1;

  constructor() {
    // 尾巴绕根部 (372, 315) 摆动（REQ-IDLE-003）
    this.tail
      .ellipse(388 - 372, 268 - 315, 30, 58)
      .fill(C.point)
      .stroke({ width: 3, color: C.outline });
    this.tail.position.set(372, 315);
    // 身体以底边 (240, 375) 为锚点，呼吸时纵向微缩放（REQ-IDLE-002）
    const torsoShape = new Graphics()
      .ellipse(0, 300 - 375, 150, 75)
      .fill(C.body)
      .stroke({ width: 3, color: C.outline });
    this.torso.addChild(torsoShape);
    this.torso.position.set(240, 375);
    this.body.addChild(this.tail, this.torso);

    const props = new Graphics()
      .roundRect(150, 332, 140, 36, 8)
      .fill(C.keyboard)
      .stroke({ width: 2, color: C.outline })
      .roundRect(305, 336, 95, 40, 10)
      .fill(C.pad);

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
    this.face.addChild(faceBase, this.mouth, this.eyes);
    this.head.addChild(this.earL, this.earR, skull, this.face);

    this.scene.addChild(this.body, props, this.leftPaw, this.mouse, this.head);
    this.fx.addChild(this.fxShapes);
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
    const breathe = p.breath - 0.5;
    this.head.position.set(HEAD_CENTER.x + hx, HEAD_CENTER.y + hy - breathe * RIG.breathHeadPx);
    this.head.rotation = p.headRoll * RIG.headRollRad;
    this.face.position.set(p.headYaw * RIG.faceParallaxX, -p.headPitch * RIG.faceParallaxY);
    // 耳朵：负值后压（左耳逆时针、右耳顺时针向外倒）
    this.earL.position.x = -49 + p.headYaw * RIG.earParallaxX;
    this.earR.position.x = 49 + p.headYaw * RIG.earParallaxX;
    this.earL.rotation = p.earL * RIG.earRad;
    this.earR.rotation = -p.earR * RIG.earRad;
    this.body.position.set(p.bodyLean * RIG.bodyShiftX, 0);
    this.torso.scale.y = 1 + breathe * RIG.breathScale;
    this.tail.rotation = p.tailSwing * RIG.tailRad;
    this.mouth.clear();
    if (p.mouthOpen > 0.05) {
      this.mouth.ellipse(0, 36, 7, 3 + 9 * p.mouthOpen).fill(0x8a3b4a);
    }

    this.drawEyes(p);
    this.drawPaws(p);
    this.fxShapes.clear();
    this.drawHearts(particles, now);
    this.drawGlyphs(particles, now);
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
      const open = e.x < 0 ? p.eyeOpenL : p.eyeOpenR;
      if (open < 0.15) {
        // 闭眼：一条下弯的弧线（眨眼、睡觉）
        this.eyes
          .moveTo(e.x - 14, e.y)
          .quadraticCurveTo(e.x, e.y + 6, e.x + 14, e.y)
          .stroke({ width: 3, color: C.outline, cap: 'round' });
        continue;
      }
      const ry = 15 * open;
      const x = e.x + p.eyeX * RIG.irisX;
      const y = e.y + p.eyeY * RIG.irisY * open;
      const r = Math.min(9, ry);
      this.eyes
        .ellipse(e.x, e.y, 17, ry)
        .fill(0xffffff)
        .stroke({ width: 2, color: C.outline })
        .circle(x, y, r)
        .fill(C.iris)
        .circle(x, y, Math.min(4, r * 0.45))
        .fill(0x111111);
    }
  }

  /** 左爪悬在键盘上方、按键时落下；右爪在迷你鼠标和键盘之间移动（REQ-F1-003、REQ-F2-001/002） */
  private drawPaws(p: PetParams): void {
    const lp = KEYBOARD.leftPaw;
    this.leftPaw
      .clear()
      .ellipse(lp.x, lp.y + p.pawL * KEYBOARD.pressDepth, 22, 14)
      .fill(C.paw)
      .stroke({ width: 2, color: C.outline });

    const mx = MOUSE_HOME.x + p.mouseX * RIG.mouseRangeX;
    const my = MOUSE_HOME.y - p.mouseY * RIG.mouseRangeY;
    const k = p.pawRToKeyboard;
    const kb = KEYBOARD.rightPaw;
    const px = (mx + 4) * (1 - k) + kb.x * k;
    const py = (my - 12) * (1 - k) + (kb.y + p.pawR * KEYBOARD.pressDepth) * k;
    this.mouse
      .clear()
      .ellipse(mx, my, 13, 17)
      .fill(0xf8f8f8)
      .stroke({ width: 2, color: C.outline })
      .ellipse(px, py, 20, 13)
      .fill(C.paw)
      .stroke({ width: 2, color: C.outline });
  }

  /** 爱心：两个圆加一个三角，按粒子的缩放和透明度绘制 */
  private drawHearts(particles: ReadonlyArray<Particle>, now: number): void {
    for (const p of particles) {
      if (p.kind !== 'heart') continue;
      const v = heartVisual(p, now);
      const r = RIG.heartSize * v.scale * this.scale;
      if (r <= 0.1 || v.alpha <= 0) continue;
      const color = HEART_TINTS[p.tint % HEART_TINTS.length]!;
      this.fxShapes
        .circle(v.x - r * 0.5, v.y - r * 0.2, r * 0.58)
        .circle(v.x + r * 0.5, v.y - r * 0.2, r * 0.58)
        .poly([v.x - r * 1.05, v.y + r * 0.05, v.x + r * 1.05, v.y + r * 0.05, v.x, v.y + r * 1.1])
        .fill({ color, alpha: v.alpha });
    }
  }

  /** 键帽：圆角底 + 文字（REQ-F2-010）；Text 按粒子 id 复用 */
  private drawGlyphs(particles: ReadonlyArray<Particle>, now: number): void {
    const alive = new Set<number>();
    for (const p of particles) {
      if (p.kind !== 'glyph') continue;
      alive.add(p.id);
      const v = glyphVisual(p, now);
      let text = this.glyphTexts.get(p.id);
      if (!text) {
        text = new Text({
          text: p.label ?? '',
          style: {
            fontSize: 15,
            fontWeight: '700',
            fill: 0x3d4356,
            fontFamily: 'system-ui, sans-serif',
          },
        });
        text.anchor.set(0.5);
        this.glyphTexts.set(p.id, text);
        this.fx.addChild(text);
      }
      const k = v.scale * this.scale;
      const w = Math.max(24, text.width / (text.scale.x || 1) + 12) * k;
      const h = 24 * k;
      this.fxShapes
        .roundRect(v.x - w / 2, v.y - h / 2, w, h, 6 * k)
        .fill({ color: 0xffffff, alpha: 0.92 * v.alpha })
        .stroke({ width: 1.5 * k, color: C.outline, alpha: v.alpha });
      text.position.set(v.x, v.y);
      text.scale.set(k);
      text.alpha = v.alpha;
    }
    for (const [id, text] of this.glyphTexts) {
      if (alive.has(id)) continue;
      text.destroy();
      this.glyphTexts.delete(id);
    }
  }

  /** 键帽出生点（窗口局部坐标） */
  keyboardAnchor(): Point {
    return { x: KEYBOARD.anchor.x * this.scale, y: KEYBOARD.anchor.y * this.scale };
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
