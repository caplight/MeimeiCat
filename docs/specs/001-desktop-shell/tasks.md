# TASKS-001 · 桌面外壳

> 约定：`[P]` 表示可以与同组其他任务并行；每个实现任务都**先写失败的测试**。任务完成时更新 [traceability](../../traceability.md)。

## Phase 0 · 技术 spike（ADR-0002 退出条件，产出 spike 报告 `docs/research/06-phase0-spike.md`）

- [x] T001-01 搭一个最小 Tauri 2 窗口：透明、无边框、置顶、不进任务栏，用 Pixi 画一个占位猫形状（Windows ✅）
- [x] T001-02 验证点击穿透切换：轮询光标，命中多边形时可交互，否则穿透；快速来回 1000 次不崩溃（Windows ✅：0 失败；同时修复了 Alt-Tab 样式被 tao 覆盖的问题）
- [x] T001-03 验证不抢焦点：Tauri 原生 `focusable: false` → Windows 样式含 `NOACTIVATE` ✅；macOS 走同一个配置，等 M2 实测（不需要 `tauri-nspanel`，除非实测失败）
- [ ] T001-04 验证 macOS `cursor_position` 的坐标原点、多显示器和 Retina 换算（等 👤 M5）
- [ ] T001-05 用 CI 产出 macOS arm64 包（`test-build.yml` ✅）→ 👤 需求方按 [install-macos](../../guide/install-macos.md) 的 M1–M7 验证
- [x] T001-06 写 spike 报告 [06-phase0-spike](../../research/06-phase0-spike.md)；Windows 结论：ADR-0002 维持，macOS 结果回来后标记 Validated

## Phase 1 · 实现

- [ ] T001-10 Settings：模型、严格解析、默认值、损坏备份、原子写入（Rust，TDD）· REQ-SHELL-006/021
- [ ] T001-11 [P] `constrain_to_work_area` 加 proptest · REQ-SHELL-005
- [ ] T001-12 [P] `scale_keep_bottom_center` · REQ-SHELL-014
- [ ] T001-13 [P] `menu_model` 加快照测试 · REQ-SHELL-012..018
- [ ] T001-14 托盘适配：图标、点击行为、菜单事件 → SettingsCommand · REQ-SHELL-010/011
- [ ] T001-15 置顶开关端到端打通（菜单 → 设置 → 窗口 → 持久化） · REQ-SHELL-012
- [ ] T001-16 显示/隐藏与带到最前 · REQ-SHELL-013
- [ ] T001-17 `ClickThroughPolicy`（Vitest）加窗口命令 · REQ-SHELL-002
- [ ] T001-18 拖拽：结束时吸附并保存 · REQ-SHELL-005/006
- [ ] T001-19 单实例 · REQ-SHELL-020
- [ ] T001-20 退出顺序 · REQ-SHELL-022
- [ ] T001-21 [P] 开机自启 · REQ-SHELL-017
- [ ] T001-22 macOS：Spaces、全屏、隐藏 Dock 图标 · REQ-SHELL-004/007
- [ ] T001-23 DPI 变化与跨屏 · REQ-SHELL-008
- [ ] T001-25 「形象」子菜单：就绪列表上报、`SetSkin`、回退规则（Rust 单测 + `menu_model` 快照）· REQ-SHELL-019
- [ ] T001-24 人工验收：Windows（Claude 自测）和 macOS（👤 需求方），记录写入 checklist
