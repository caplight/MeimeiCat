// 应用装配入口（app 层）。Phase 0 spike（T001-01）会在这里接入 Pixi 渲染与 Rust 事件。
const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  root.textContent = '煤煤桌宠 · M0 脚手架';
}
