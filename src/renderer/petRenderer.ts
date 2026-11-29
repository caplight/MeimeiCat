/**
 * 渲染器端口（ADR-0004/0005）：占位形象和 rig 形象都实现它，app 层可以在运行时切换。
 * 只消费 PetParams 与粒子，只产出几何查询结果（窗口局部逻辑 px）。不含任何行为逻辑。
 */
import type { Container } from 'pixi.js';
import type { HitShape, Point } from '../domain/hit/hitTest';
import type { HeadGeometry } from '../domain/motion/lookAt';
import type { PetParams } from '../domain/params';
import type { Particle } from '../domain/particles/particles';

export interface PetRenderer {
  readonly root: Container;
  setScale(scale: number): void;
  apply(params: PetParams, particles?: ReadonlyArray<Particle>, now?: number): void;
  headGeometry(): HeadGeometry;
  keyboardAnchor(): Point;
  hitShapes(): HitShape[];
  destroy(): void;
}
