# PLAN-007 · 构建与发布：技术方案

| 项 | 内容 |
| --- | --- |
| 对应 | [spec](spec.md)；ADR-0006 |

## 1. 工具链

| 项 | 选择 |
| --- | --- |
| 包管理 | pnpm（版本写在 `package.json` 的 `packageManager` 字段） |
| Node | 22 LTS（`.nvmrc`） |
| Rust | stable，固定在 `rust-toolchain.toml`；包含 `rustfmt` 和 `clippy` 组件；targets 为 `x86_64-pc-windows-msvc`、`aarch64-apple-darwin` |
| 前端 | Vite + TypeScript（strict）+ Vitest + fast-check + ESLint + Prettier |
| 打包 | Tauri 2 bundler（通过 `tauri-apps/tauri-action`） |

**本机开发环境**（Windows）：当前机器还**没有安装 Rust**（2026-11-28 检测）。需要 rustup、Visual Studio C++ Build Tools 和 WebView2（Win11 自带）。由 Claude 在实现阶段征得同意后安装（T007-01）。

## 2. CI 工作流（`.github/workflows/`）

仓库是公开的，GitHub Actions 标准 runner 不限分钟数。

| 文件 | 触发 | Job |
| --- | --- | --- |
| `ci.yml` | push、pull_request | `checks`（ubuntu）：格式、ESLint、tsc、Vitest、覆盖率门禁、版本一致性、隐私检查 → `rust`（矩阵 windows-latest / macos-latest）：fmt、clippy `-D warnings`、`cargo test`、类型生成并 diff → `build`（矩阵）：`tauri build --no-bundle` 冒烟 |
| `test-build.yml` | workflow_dispatch（输入：分支） | 矩阵出包 → `actions/upload-artifact`（保留 14 天） |
| `release.yml` | push tag `v*.*.*` | `tauri-action` 矩阵出包 → 生成 `SHA256SUMS.txt` → Release 草稿 |

缓存：`Swatinem/rust-cache`、pnpm store。

## 3. 打包配置要点（`tauri.conf.json`）

```jsonc
{
  "identifier": "com.caplight.meimeicat",
  "app": { "macOSPrivateApi": true, "security": { "csp": "default-src 'self'; img-src 'self' data:; connect-src ipc: http://ipc.localhost" } },
  "bundle": {
    "targets": ["nsis", "dmg"],
    "windows": { "nsis": { "installMode": "currentUser" }, "webviewInstallMode": { "type": "downloadBootstrapper" } },
    "macOS": { "signingIdentity": "-", "minimumSystemVersion": "12.0" }
  }
}
```

- macOS 不显示 Dock 图标：在运行时设置 `ActivationPolicy::Accessory`，并在 Info.plist 里设 `LSUIElement = true`，双保险。
- 产物命名：`MeimeiCat_<ver>_x64-setup.exe`、`MeimeiCat_<ver>_aarch64.dmg`。

## 4. macOS 首次运行（写进 `docs/guide/install-macos.md`）

1. 打开 dmg，把 `MeimeiCat.app` 拖进「应用程序」。
2. 浏览器下载的文件带有隔离属性，ad-hoc 签名的应用会被 Gatekeeper 拦截，可能提示「已损坏」或「无法验证开发者」。在终端执行一次：
   ```
   xattr -dr com.apple.quarantine /Applications/MeimeiCat.app
   ```
   或者先尝试打开一次，再到「系统设置 → 隐私与安全性」底部点「仍要打开」。
3. 启动后，菜单栏出现煤煤图标 → 点击「授予输入监控权限…」→ 在系统设置里打开开关。
4. **每次更新到新版本后**：ad-hoc 签名会变，输入监控的授权会失效。到「系统设置 → 隐私与安全性 → 输入监控」里删掉旧条目（−），再重新授权。ADR-0006 记录了以后如何消除这一步。

## 5. Windows 首次运行（`docs/guide/install-windows.md`）

- SmartScreen 提示「Windows 已保护你的电脑」时，点「更多信息 → 仍要运行」。
- Windows 11 的托盘图标可能被收进「^」溢出区，可以拖到任务栏上常驻显示。

## 6. 隐私检查脚本（`tools/ci/privacy-check.*`）

- `cargo tree` 和 `pnpm ls` 的结果对照白名单，禁止 `reqwest`、`tauri-plugin-http` 之类的网络依赖（构建期工具除外）。
- 检查 `tauri.conf.json` 的 CSP 里没有外部域名。
- grep `src-tauri/src/input/**`，禁止把键值写入 log 宏。

## 7. 性能采样（Should，`tools/perf/sample`）

启动打包后的应用，脚本驱动「空闲 10 分钟」和「回放打字加摸头 2 分钟」两段，用 sysinfo 每秒采样进程的 CPU 和内存，输出 Markdown 报告与 NFR-PERF-001 比对。
