// 应用入口：装配并启动桌宠（app 层）。Phase 0 的 spike 结论见 docs/research/06-phase0-spike.md。
// Pixi v8 用 new Function 生成着色器同步代码，所以 CSP 的 script-src 放开了 'unsafe-eval'（ADR-0009）。
// 不用 pixi.js/unsafe-eval 静态替代：它在 macOS WebKit 上只画得出第一帧（T001-28）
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
