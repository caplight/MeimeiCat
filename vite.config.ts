import { defineConfig } from 'vite';

// Tauri 开发服务器约定：固定端口、不清屏、不监听 src-tauri
// https://v2.tauri.app/start/frontend/vite/
const host = process.env['TAURI_DEV_HOST'];

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host ?? false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    // 不监听 src-tauri 和测试产物：否则跑覆盖率时开发中的桌宠会被整页重载
    watch: { ignored: ['**/src-tauri/**', '**/coverage/**'] },
  },
  build: {
    target: ['es2022', 'chrome105', 'safari15'],
  },
});
