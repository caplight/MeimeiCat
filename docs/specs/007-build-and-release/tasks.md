# TASKS-007 · 构建、打包与发布

- [x] T007-01 🤖 本机开发环境：rustup、MSVC、Windows SDK 已装到 G 盘（2026-11-28，见 plan §1.1）；pnpm 留到 T007-02 一起配置
- [ ] T007-02 🤖 脚手架：Tauri 2 + Vite + TS strict + Vitest + fast-check + ESLint/Prettier；`rust-toolchain.toml`、`.nvmrc`
- [ ] T007-03 🤖 `ci.yml`（checks / rust 矩阵 / build 冒烟）· REQ-REL-001/002
- [ ] T007-04 [P] 🤖 版本一致性脚本 · REQ-REL-004
- [ ] T007-05 [P] 🤖 隐私检查脚本和 CSP · REQ-REL-003
- [ ] T007-06 🤖 `test-build.yml` · REQ-REL-011
- [ ] T007-07 🤖 `release.yml` 和 SHA256SUMS · REQ-REL-010
- [ ] T007-08 🤖 安装指南 `docs/guide/install-macos.md`、`install-windows.md` · REQ-REL-014
- [ ] T007-09 👤 第一次 macOS 测试构建：按指南安装，跑验收清单（与 T001-05 合并）
- [ ] T007-10 [Should] 🤖 性能采样脚本 · REQ-REL-021
- [ ] T007-11 🤖 `CHANGELOG.md`；所有 Gate 通过后打 `v0.1.0` 标签 · REQ-REL-016/020
- [ ] T007-12 [可选] 稳定签名身份：🤖 生成自签名证书，👤 把它加到 GitHub Secrets，让输入监控授权在更新后依然保留（ADR-0006 升级路径）
