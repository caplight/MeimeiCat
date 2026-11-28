# SPEC-007 · 构建、打包与发布

| 项 | 内容 |
| --- | --- |
| 状态 | Approved |
| 关联 | US-8；[plan](plan.md) · [tasks](tasks.md)；ADR-0006；澄清记录 Q-6（只自用）、Q-7（Apple Silicon，在 Windows 上开发，需求方自测 macOS） |

## 1. 需求

### 1.1 持续集成

| ID | 需求（EARS） | 优先级 |
| --- | --- | --- |
| REQ-REL-001 | 每次 push 或 PR 时，CI 应执行格式检查、lint、类型检查、单元测试和契约测试，并在 **Windows x64 和 macOS arm64** 上编译 Rust 和前端。任何一步失败，CI 都应标红。 | Must |
| REQ-REL-002 | CI 应检查代码生成的 Rust↔TS 类型文件是最新的（重新生成后 `git diff` 为空）。 | Must |
| REQ-REL-003 | CI 应执行隐私检查：没有网络相关插件或依赖（白名单之外）；CSP 禁止外部连接；输入模块里没有记录键值的语句。 | Must |
| REQ-REL-004 | CI 应检查 `package.json`、`Cargo.toml` 和 `tauri.conf.json` 三处的版本号一致。 | Must |

### 1.2 打包

| ID | 需求（EARS） | 优先级 |
| --- | --- | --- |
| REQ-REL-010 | 推送 `v*.*.*` 标签时，系统应自动构建，并创建 GitHub Release **草稿**，包含：Windows x64 NSIS 安装包（`.exe`）、macOS arm64 `.dmg`，以及 `SHA256SUMS.txt`。 | Must |
| REQ-REL-011 | 系统应支持手动触发「测试构建」（`workflow_dispatch`）：针对任意分支，产出同样的安装包作为 Actions 产物，不创建 Release，方便需求方在 Mac 上测试。 | Must |
| REQ-REL-012 | Windows 安装包应**按当前用户安装、不需要管理员权限**；如果系统缺少 WebView2，安装时自动引导下载。 | Must |
| REQ-REL-013 | macOS 包只面向 `aarch64-apple-darwin`，最低系统 12.0，使用 **ad-hoc 签名**；应用不显示 Dock 图标；Bundle ID 固定为 `com.caplight.meimeicat`。 | Must |
| REQ-REL-014 | 仓库应提供 macOS 和 Windows 的**安装与首次运行指南**，说明如何绕过 Gatekeeper 和 SmartScreen、如何授权输入监控，以及更新后如何重新授权。 | Must |
| REQ-REL-015 | 构建必须可复现：锁定 Rust 工具链（`rust-toolchain.toml`）、Node 版本和包管理器版本，提交 lockfile。 | Must |
| REQ-REL-016 | 每次发布都应更新 `CHANGELOG.md`（Keep a Changelog 格式），版本号遵循 SemVer（MVP 期间是 0.x）。 | Must |

### 1.3 质量关卡

| ID | 需求（EARS） | 优先级 |
| --- | --- | --- |
| REQ-REL-020 | 正式发布前，需求方必须在 Apple Silicon Mac 上完成 [人工验收清单](../../process/manual-acceptance-checklist.md) 的 macOS 部分；结果记录在 `docs/process/acceptance-records/`。 | Must |
| REQ-REL-021 | 应提供性能采样脚本，在 Windows 上测量空闲 10 分钟和活跃 2 分钟的 CPU 和内存，输出报告与 NFR-PERF-001 比对。 | Should |

## 2. 验收场景

```gherkin
Scenario: AC-REL-010-a 打标签出包
  When  推送标签 v0.1.0
  Then  约 30 分钟内出现 Release 草稿，内含 *_x64-setup.exe、*_aarch64.dmg、SHA256SUMS.txt
  And   校验和与文件一致

Scenario: AC-REL-011-a 测试构建
  When  在 Actions 页面对分支 feat/x 手动运行 "test-build"
  Then  产物里有 macOS dmg 和 Windows exe，不创建 Release

Scenario: AC-REL-013-a macOS 首次运行
  Given 需求方在 Apple Silicon Mac 上下载了 dmg
  When  按安装指南执行
  Then  煤煤出现在桌面上，菜单栏出现托盘图标，Dock 里没有图标
```

## 3. 不在范围内

- Apple Developer ID 签名和公证、Windows 代码签名证书（只自用，ADR-0006）。
- 自动更新、Mac App Store、Microsoft Store、Intel Mac、Linux。
