// 应用装配入口（app 层）。当前运行 Phase 0 技术验证（T001-01..04）。
import { startSpike } from './app/spike';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  void startSpike(root);
}
