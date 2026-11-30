/**
 * T001-27/28 回归测试（ADR-0009）：
 * - pixi.js/unsafe-eval 的静态着色器同步在 macOS WebKit 上只画得出第一帧（「闪一下就不见」），
 *   所以不再默认引入，改为 CSP 只对脚本放开 'unsafe-eval'；
 * - CSP 仍然不允许任何远程来源。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const csp = (
  JSON.parse(readFileSync(join(ROOT, 'src-tauri/tauri.conf.json'), 'utf-8')) as {
    app: { security: { csp: string } };
  }
).app.security.csp;
const directive = (name: string) =>
  csp
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `)) ?? '';

describe('CSP 与 Pixi（ADR-0009）', () => {
  it("T001-28 script-src 只放开 'unsafe-eval'，仍然只允许本地脚本", () => {
    expect(directive('script-src')).toBe("script-src 'self' 'unsafe-eval'");
  });

  it('T001-28 不允许任何远程来源（只有本地 IPC）', () => {
    const remote = csp.match(/https?:\/\/[^\s;]+/g) ?? [];
    expect(remote).toEqual(['http://ipc.localhost']);
  });

  it('T001-28 入口不再静态引入 pixi.js/unsafe-eval（只在诊断开关 polyfill 下动态加载）', () => {
    const main = readFileSync(join(ROOT, 'src/main.ts'), 'utf-8');
    expect(main).not.toMatch(/^import 'pixi\.js\/unsafe-eval'/m);
  });
});

describe('形象贴图加载方式（T001-28）', () => {
  it('T001-28 部件 PNG 以 data URL 内嵌加载，不经 tauri:// 自定义协议（macOS WebKit 会把它当跨源，上传 GPU 后全透明）', () => {
    const src = readFileSync(join(ROOT, 'src/renderer/rigRenderer.ts'), 'utf-8');
    expect(src).toContain("query: '?inline'");
    expect(src).not.toContain("query: '?url'");
  });
});
