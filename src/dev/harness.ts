/**
 * 开发模拟环境（仅开发用，不进入生产构建）：在普通浏览器里运行桌宠，
 * 用 @tauri-apps/api/mocks 模拟窗口和 IPC，把浏览器的鼠标和键盘事件转换成 Rust 会推送的样本。
 * 打开方式：pnpm dev 后访问 http://localhost:1420/dev/harness.html（加 ?skin=a-soft 预览 A 套）
 */
import { emit } from '@tauri-apps/api/event';
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';

mockWindows('main');

// ?skin=a-soft 可直接预览某套形象
const skin = new URLSearchParams(location.search).get('skin') ?? 'placeholder';
let scale = 1;
mockIPC(
  (cmd) => {
    if (cmd === 'get_settings') {
      return { scale, visible: true, alwaysOnTop: true, privacyMode: false, skin };
    }
    return null; // set_click_through、startDragging 等在模拟环境里忽略
  },
  { shouldMockEvents: true },
);

const { startPet } = await import('../app/pet');
const root = document.querySelector<HTMLDivElement>('#app');
if (root) await startPet(root);

// 把页面坐标当作「物理 px 的虚拟桌面」：窗口位于 #app 的左上角，缩放 1，显示器即视口
const rect = () => root?.getBoundingClientRect() ?? new DOMRect();
window.addEventListener('mousemove', (e) => {
  const r = rect();
  void emit('pointer', {
    x: e.clientX,
    y: e.clientY,
    windowX: r.left,
    windowY: r.top,
    scaleFactor: 1,
    displayX: 0,
    displayY: 0,
    displayWidth: window.innerWidth,
    displayHeight: window.innerHeight,
  });
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Digit1' || e.code === 'Digit2') {
    scale = e.code === 'Digit1' ? 1 : 0.5;
    void emit('settings-changed', {
      scale,
      visible: true,
      alwaysOnTop: true,
      privacyMode: false,
      skin,
    });
  }
  void emit('key', { code: e.code, down: true });
});
window.addEventListener('keyup', (e) => void emit('key', { code: e.code, down: false }));
