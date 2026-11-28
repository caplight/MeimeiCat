# CLAUDE.md · AI 协作约定

本仓库是「煤煤桌宠」（Windows + macOS 桌面宠物）。所有约定的事实来源都在 `docs/`，本文件只列出 AI 动手前必须遵守的规则。

## 动手之前

1. 先读 `docs/constitution.md`（宪章），以及本次任务相关的 `docs/specs/NNN-*/spec.md`、`plan.md`、`tasks.md` 和 ADR。
2. 需求不清楚，或者和规格冲突时：**先问需求方**，把问答追加到 `docs/clarifications.md`，再改规格。不要自行猜测后直接改代码。
3. 用中文和需求方沟通，文档也用中文写。

## 写代码时

- **TDD**：先写失败的测试（测试名包含验收 ID，如 `AC-F3-001-a`），再实现，然后重构。
- **分层**：行为逻辑只能放在 `src/domain/`（纯函数，不 import `pixi.js` 或 `@tauri-apps/*`）；平台代码只能放在 `src-tauri/src/platform/`。
- **隐私红线**：按键内容不落盘、不写日志、不联网；不新增网络依赖；`photos&videos/` 和密钥永远不能进入 git。
- 两个平台都要考虑：每个改动都要想清楚 Windows 和 macOS 下的行为。macOS 只能由需求方实机测试，需要时给出测试步骤。

## 完成时

- 更新 `docs/traceability.md` 和对应 `tasks.md` 的勾选。
- 新的调研结论写进 `docs/research/`；新的架构决策写 ADR（`docs/adr/0000-template.md`）。
- 提交信息用 Conventional Commits。在最终报告里列出：改了什么、跑了哪些验证、哪些没验证、需要需求方做什么。

## 常用信息

- 需求方主要在 Windows 上开发，macOS 用的是 Apple Silicon；macOS 安装包由 CI 构建。
- 本机显卡是 RTX 4060 Ti（8 GB 显存），可以跑 BiRefNet、SAM 2 这类本地美术脚本。
- **C 盘空间很紧张**：不要往 C 盘装软件或写缓存。Rust 装在 `G:\Rust`（`RUSTUP_HOME`、`CARGO_HOME`），缓存和安装包放在 `G:\RustCache`，详见 PLAN-007 §1.1。npm cache、npm 全局目录、pnpm store 也都已经在 `G:\RustCache\` 下面。新引入的工具如果有缓存，也要配置到 G 盘。
- **网络代理 `http://127.0.0.1:7890`**：所有联网操作都要走这个代理，否则请求可能失败。已配置的有：本仓库的 git（`http.proxy`）、cargo（`G:\Rust\cargo\config.toml`）、npm 和 pnpm（`proxy` / `https-proxy`）。其他命令（如 rustup、curl、脚本里的下载）运行前设置 `HTTPS_PROXY`。
- AI 图像服务用 ChatGPT 网页端（A-5）：Claude 写提示词，需求方生成后把图放进 `art/inbox/`。
