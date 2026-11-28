# TASKS-007 · 构建、打包与发布

- [x] T007-01 🤖 本机开发环境：rustup、MSVC、Windows SDK 已装到 G 盘（2026-11-28，见 plan §1.1）；pnpm 留到 T007-02 一起配置
- [x] T007-02 🤖 脚手架：Tauri 2 + Vite 7 + TS 5.9 strict + Vitest 3 + fast-check 4 + ESLint 9/Prettier 3（域层禁止 import 平台和渲染库，禁止直接用 Date、performance、Math.random）；`rust-toolchain.toml`（1.100.1）、`.nvmrc`（22）；pnpm 10
- [ ] T007-03 🤖 `ci.yml`（checks / rust 矩阵 / build 冒烟）· REQ-REL-001/002 — 🟨 checks 和 Rust 矩阵（fmt、clippy、test）已写好；`tauri build --no-bundle` 冒烟和类型生成的 diff 校验待补
- [x] T007-04 [P] 🤖 版本一致性脚本 · REQ-REL-004（`tools/ci/checks.ts` 的 `checkVersions`，`pnpm ci:checks`）
- [x] T007-05 [P] 🤖 隐私检查脚本和 CSP · REQ-REL-003（`checkPrivacy`：Rust 和前端网络依赖黑名单、CSP 不含外部地址、输入模块不记录键值；CSP 已在 `tauri.conf.json` 中设置）
- [x] T007-06 🤖 `test-build.yml` · REQ-REL-011（push 到 main 或 feat/** 时，或手动触发；产物保留 14 天）
- [ ] T007-07 🤖 `release.yml` 和 SHA256SUMS · REQ-REL-010
- [ ] T007-08 🤖 安装指南 `docs/guide/install-macos.md`（✅ 初版，含 Phase 0 验证清单）、`install-windows.md` · REQ-REL-014
- [ ] T007-09 👤 第一次 macOS 测试构建：按指南安装，跑验收清单（与 T001-05 合并）
- [ ] T007-10 [Should] 🤖 性能采样脚本 · REQ-REL-021
- [ ] T007-11 🤖 `CHANGELOG.md`；所有 Gate 通过后打 `v0.1.0` 标签 · REQ-REL-016/020
- [ ] T007-12 [可选] 稳定签名身份：🤖 生成自签名证书，👤 把它加到 GitHub Secrets，让输入监控授权在更新后依然保留（ADR-0006 升级路径）
