# ADR-0002: 应用外壳选型：Tauri 2 + TypeScript + PixiJS

- 状态：**Accepted**（Q-8 需求方未提出异议，按推荐默认采纳；Phase 0 spike 通过后标记为 Validated）
- 日期：2026-11-28
- 关联需求：SPEC-001、NFR-PERF-001、NFR-PORT-001
- 调研依据：[02-core-techniques §1](../research/02-core-techniques.md#1-应用外壳选型对比)

## 背景

桌宠要在 Windows 和 macOS 上全天常驻，需要透明置顶窗口、透明区域点击穿透、全局键鼠监听和 2D 绑定动画。项目强调可测试性。需求方主要在 Windows 上开发。

## 决策

| 层 | 选择 |
| --- | --- |
| 外壳 | **Tauri 2**。Rust 负责窗口、托盘、全局输入、光标轮询、权限和设置；WebView 负责域逻辑和渲染 |
| 前端 | **TypeScript（strict）+ PixiJS v8**；绑定方式见 ADR-0005；渲染器放在 `Renderer` 端口后面 |
| Rust↔TS 类型 | 代码生成（`tauri-specta` 或 `ts-rs`，在 T002-08 里二选一），CI 校验是否最新 |
| 全局输入 | `KeyboardSource` trait，起步用 `rdev` fork 实现，必要时换成平台原生实现（PLAN-003） |

## 备选方案

| 方案 | 优点 | 缺点 |
| --- | --- | --- |
| Electron | 两端都是 Chromium；Playwright 能在 macOS 上做 E2E | 体积和内存大；原生输入模块要跟随 Electron 版本 |
| Godot 4 | 原生支持多边形鼠标穿透 | 全局键盘要自己写 GDExtension；需求方未必熟悉 |
| Unity | 3D 最强 | 很重，常驻开销大 |
| 纯 Rust 原生 | 性能最好 | 工作量极大 |

## 后果

- ✅ 体积小、内存低；系统代码是强类型 Rust，可以测试。
- ⚠️ Windows 用 WebView2，macOS 用 WKWebView，渲染可能不一致 → 双平台 CI 加 macOS 人工验收。
- ⚠️ macOS 透明窗口要开 `macOSPrivateApi`（放弃 Mac App Store，本项目不受影响）。
- ⚠️ `tauri-driver` 不支持 macOS → macOS 靠人工验收清单。

## Phase 0 退出条件（TASKS-001 的 T001-01..06）

在两个平台的**打包版**上验证：

1. 透明置顶窗口能稳定显示；
2. 命中切换点击穿透，快速切换 1000 次不崩溃；
3. 不抢焦点；
4. `rdev` 能在 macOS 授权后、以及 Windows 普通权限下收到按键；
5. PixiJS 占位绑定在两个平台上都能跑到 60 fps，空闲时 CPU 低于 2%。

任何一项无法解决，就回到本 ADR 重新评估 Electron。
