/**
 * 特效层（REQ-F3-004 爱心、REQ-F2-010 键帽）：所有形象共用，坐标是窗口局部逻辑 px（已含缩放）。
 * 键帽文字用 Text 对象池（按粒子 id 复用），避免每帧创建对象。
 */
import { Container, Graphics, Text } from 'pixi.js';
import { glyphVisual, heartVisual, type Particle } from '../domain/particles/particles';

const HEART_TINTS = [0xff6b9a, 0xff8fb1, 0xf25c84];
const HEART_SIZE = 11;
const OUTLINE = 0x5b6175;

export class FxLayer {
  readonly root = new Container();
  private readonly shapes = new Graphics();
  private readonly glyphTexts = new Map<number, Text>();

  constructor() {
    this.root.addChild(this.shapes);
  }

  draw(particles: ReadonlyArray<Particle>, now: number, scale: number): void {
    this.shapes.clear();
    this.drawHearts(particles, now, scale);
    this.drawGlyphs(particles, now, scale);
  }

  /** 爱心：两个圆加一个三角，按粒子的缩放和透明度绘制 */
  private drawHearts(particles: ReadonlyArray<Particle>, now: number, scale: number): void {
    for (const p of particles) {
      if (p.kind !== 'heart') continue;
      const v = heartVisual(p, now);
      const r = HEART_SIZE * v.scale * scale;
      if (r <= 0.1 || v.alpha <= 0) continue;
      const color = HEART_TINTS[p.tint % HEART_TINTS.length]!;
      this.shapes
        .circle(v.x - r * 0.5, v.y - r * 0.2, r * 0.58)
        .circle(v.x + r * 0.5, v.y - r * 0.2, r * 0.58)
        .poly([v.x - r * 1.05, v.y + r * 0.05, v.x + r * 1.05, v.y + r * 0.05, v.x, v.y + r * 1.1])
        .fill({ color, alpha: v.alpha });
    }
  }

  /** 键帽：圆角底 + 文字 */
  private drawGlyphs(particles: ReadonlyArray<Particle>, now: number, scale: number): void {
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
        this.root.addChild(text);
      }
      const k = v.scale * scale;
      const w = Math.max(24, text.width / (text.scale.x || 1) + 12) * k;
      const h = 24 * k;
      this.shapes
        .roundRect(v.x - w / 2, v.y - h / 2, w, h, 6 * k)
        .fill({ color: 0xffffff, alpha: 0.92 * v.alpha })
        .stroke({ width: 1.5 * k, color: OUTLINE, alpha: v.alpha });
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

  destroy(): void {
    this.root.destroy({ children: true });
    this.glyphTexts.clear();
  }
}
