/**
 * T001-27 回归测试：正式版启用 CSP（不允许 unsafe-eval），Pixi v8 必须先引入 pixi.js/unsafe-eval，
 * 否则渲染器初始化抛错、窗口一片透明（macOS 正式包上「看不到煤煤」，Windows 正式版同样复现）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');

describe('CSP 与 Pixi', () => {
  it('T001-27 CSP 不放开 unsafe-eval', () => {
    const conf = JSON.parse(readFileSync(join(ROOT, 'src-tauri/tauri.conf.json'), 'utf-8')) as {
      app: { security: { csp: string } };
    };
    expect(conf.app.security.csp).not.toContain('unsafe-eval');
  });

  it('T001-27 入口的第一条 import 是 pixi.js/unsafe-eval', () => {
    const src = readFileSync(join(ROOT, 'src/main.ts'), 'utf-8');
    const firstImport = src.split('\n').find((l) => l.startsWith('import '));
    expect(firstImport).toBe("import 'pixi.js/unsafe-eval';");
  });
});
