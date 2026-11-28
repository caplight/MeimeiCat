// 应用入口：装配并启动桌宠（app 层）。Phase 0 的 spike 结论见 docs/research/06-phase0-spike.md。
import { startPet } from './app/pet';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  void startPet(root);
}
