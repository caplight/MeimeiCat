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

- [x] T001-10 Settings：模型、严格解析、默认值、损坏备份、原子写入（Rust，TDD，9 项测试）· REQ-SHELL-006/021
- [x] T001-11 [P] `placement::constrain` 加 proptest（总在工作区内、幂等）· REQ-SHELL-005
- [x] T001-12 [P] `placement::keep_bottom_center`（AC-SHELL-014-a）· REQ-SHELL-014
- [x] T001-13 [P] `menu::menu_model` / `command_for` / `apply_to_settings`（10 项测试）· REQ-SHELL-012..018
- [x] T001-14 托盘适配 `shell.rs`：图标、Windows 左键切换显示、菜单事件 → MenuCommand · REQ-SHELL-010/011（待 👤 人工验收）
- [x] T001-15 置顶开关端到端打通（菜单 → 设置 → 窗口 → 持久化） · REQ-SHELL-012（待 👤 人工验收）
- [x] T001-16 显示/隐藏与带到最前；隐藏时状态机进入 hidden 并停止渲染 · REQ-SHELL-013（待 👤 人工验收）
- [x] T001-17 `ClickThroughPolicy`（Vitest）加窗口命令 · REQ-SHELL-002
- [x] T001-18 拖拽：停止 500 ms 后吸附进工作区并保存；启动时恢复，首次放在主屏右下角（Windows 实测位置正确）· REQ-SHELL-005/006
- [x] T001-19 单实例（`tauri-plugin-single-instance`，再次启动时显示已有实例）· REQ-SHELL-020
- [ ] T001-20 退出顺序 · REQ-SHELL-022 — 🟨 目前是「保存设置 → 退出」；F2 输入监听接入后补齐完整顺序
- [ ] T001-21 [P] 开机自启 · REQ-SHELL-017
- [ ] T001-22 macOS：Spaces、全屏、隐藏 Dock 图标 · REQ-SHELL-004/007
- [ ] T001-23 DPI 变化与跨屏 · REQ-SHELL-008
- [x] T001-25 「形象」子菜单：就绪列表上报、`SetSkin`、回退规则 · REQ-SHELL-019 — `src/rig/skinRegistry.ts`（回退到占位形象）；Rust 菜单列出占位形象和 A 套（制作中），`skins_match_bundled_skin_json` 保证与 `assets/pet/skins/*/skin.json` 一致；加载失败回退占位形象。切换时的交叉淡化（ADR-0008 §5）未做，目前直接替换
- [x] T001-27 正式版窗口一片透明（需求方在 macOS 正式包上「看不到煤煤」，2026-11-29；Windows 正式版同样复现）：Pixi v8 渲染器初始化需要 `unsafe-eval`，而 CSP 不允许 → 入口最先引入 `pixi.js/unsafe-eval`；回归测试 `src/app/csp.spec.ts`。另加诊断日志 `src-tauri/src/diagnostics.rs`：启动时记录窗口几何和显示器信息，正式版前端异常也写入日志（不含按键）
- [x] T001-28 macOS 正式包「闪一下就不见」（2026-11-30，修复 T001-27 之后；启动日志显示窗口位置正常、前端无异常）→ 🟨 已加更细的诊断：Rust 启动后 1/3/10 s 记录窗口可见性和位置、记录焦点/缩放/关闭事件；前端前 30 s 每 2 s 记录页面可见性、渲染器、画布尺寸、帧率、状态（`src/app/heartbeat.ts`），并监听 WebGL 上下文丢失。2026-11-30 新日志：窗口一直可见、位置不变，前端 60 fps 在画（WebGL、页面可见、无上下文丢失）→ 程序在画但没上屏，是 macOS 合成层的问题。加诊断实验开关 `MEIMEI_DIAG`（dom/canvas/preserve/opaque/noclick/devtools，`src/app/diagFlags.ts`；正式版启用 tauri `devtools` 特性），步骤见 install-macos.md，等需求方逐个试。2026-11-30 实验结果：DOM 红块一直可见；Canvas 2D 同样只闪一下；opaque 时白底可见、随缩放变化，但煤煤不出现 → 合成层正常，是 Pixi 场景本身在最初几帧后画不出东西（与 WebGL、透明、点击穿透都无关）。在 Windows 测试页模拟显示器宽高为 0 的光标样本未复现。心跳日志加入场景边界、可见性、透明度、关键参数和前 3 个光标样本，等新日志。2026-11-30 场景日志：根节点边界约 277×244、可见、透明度 1、参数正常 → 场景数据没问题。再加诊断截图：第 2/10 秒分别把场景单独渲染（stage）和读回屏幕画布（canvas），统计不透明像素并存 PNG 到日志目录（`src/app/snapshot.ts`、`save_diag_png`）。Windows 验证：两者一致（约 10.5 万不透明像素）。macOS 截图：stage 和 canvas 都全透明 → Pixi 渲染本身为空；结合时间线（引入 `pixi.js/unsafe-eval` 后才从「完全不显示」变成「闪一下」），判断静态着色器同步在 WebKit 上有问题 → **ADR-0009**：CSP 的 script-src 放开 `'unsafe-eval'`，不再默认引入静态替代品（诊断开关 `polyfill` 可对照）。Windows 正式版验证正常。macOS 仍为空 → 需求方确认**占位形象能显示**，问题收窄到 A 套 PNG 贴图（场景截图为空）。加贴图探测（body 贴图解码后的像素统计）和实验开关 `nomip`（不生成 mipmap）、`bitmap`（createImageBitmap 解码）、`inline`（data URL 内嵌，不经 tauri:// 协议）；形象加载失败也写入日志。2026-12-01 需求方实验：**`inline` 能显示** → 根因：部件 PNG 经 `tauri://` 自定义协议按文件 URL 加载时，macOS WebKit 当作跨源图片，上传到 GPU 后全透明（占位形象是矢量图形，不受影响；「闪一下」是 A 套加载完成前先显示的占位形象）。修复：部件 PNG 一律以 data URL 内嵌（按形象懒加载的 chunk），回归测试 `csp.spec.ts`；`inline` 开关随之移除。ADR-0009 的 CSP 放开 eval 是在这个根因查明之前做的，见 ADR-0009 后续说明
- [ ] T001-29 启动初期帧率未受 60 fps 上限约束（Windows 正式版日志里 fps 82–164）：frameCap 只在状态切换时下发，初始状态没有设置 `maxFPS`
- [ ] T001-26 【待观察】WebGL 上下文丢失：2026-11-29 需求方重启电脑后启动的实例，在几次大的热重载后整块画布空白（重新启动后恢复）。原因未确认；已加开发错误浮层，复现后再决定是否监听 `webglcontextlost` 并自动重载
- [ ] T001-24 人工验收：Windows（Claude 自测）和 macOS（👤 需求方），记录写入 checklist
