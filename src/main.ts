// 应用入口：装配并启动桌宠（app 层）。Phase 0 的 spike 结论见 docs/research/06-phase0-spike.md。
// 必须最先引入：Pixi v8 默认用 new Function 生成着色器同步代码，而正式版的 CSP 不允许 unsafe-eval，
// 不引入这个模块，渲染器初始化就会抛错、窗口一片透明（T001-27，macOS 上「看不到煤煤」）
import 'pixi.js/unsafe-eval';
import { invoke } from '@tauri-apps/api/core';
import { startPet } from './app/pet';

// 未捕获的错误：正式版写进诊断日志（Rust 端 diagnostics.rs）；开发构建还画在页面上（桌宠 WebView 里看不到控制台）
function showDevError(message: string): void {
  void invoke('log_frontend_error', { message }).catch(() => undefined);
  if (!import.meta.env.DEV) return;
  let box = document.querySelector<HTMLPreElement>('#dev-error');
  if (!box) {
    box = document.createElement('pre');
    box.id = 'dev-error';
    box.style.cssText =
      'position:fixed;left:0;bottom:0;margin:0;max-width:100%;max-height:60%;overflow:auto;' +
      'font:11px/1.3 monospace;color:#fff;background:rgba(180,0,0,.85);padding:4px;white-space:pre-wrap;z-index:9';
    document.body.appendChild(box);
  }
  box.textContent = `${box.textContent ?? ''}${message}\n`;
}
window.addEventListener('error', (e) =>
  showDevError(`error: ${e.message} @ ${e.filename}:${e.lineno}`),
);
window.addEventListener('unhandledrejection', (e) =>
  showDevError(
    `rejection: ${e.reason instanceof Error ? (e.reason.stack ?? e.reason.message) : String(e.reason)}`,
  ),
);

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  startPet(root).catch((err: unknown) =>
    showDevError(`startPet: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`),
  );
}
