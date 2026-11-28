# 06 · Phase 0 技术验证报告（ADR-0002 退出条件）

| 项 | 内容 |
| --- | --- |
| 状态 | **Windows 全部通过**（含人工确认）；macOS 等待 👤 实机测试（T001-05） |
| 日期 | 2026-11-29 |
| 环境 | Windows 11 Pro 22631，系统缩放 125%；Tauri 2.13.0 / tao 0.38.0；WebView2；Rust 1.100.1 |
| 代码 | 分支 `feat/m0-scaffold`：`src/app/spike.ts`、`src-tauri/src/{cursor,window}.rs`、`src-tauri/src/platform/windows.rs` |
| 方法 | `pnpm tauri dev` 实机运行。用只读脚本 `tools/dev/inspect-window.ps1` 读取窗口扩展样式，并按物理像素截图；stress 模式由 `VITE_SPIKE_STRESS=1` 开启 |

## 1. 结论一览

| # | ADR-0002 退出条件 | Windows | macOS |
| --- | --- | --- | --- |
| 1 | 透明置顶窗口稳定显示 | ✅ 截图确认猫以外区域透明（能看到后面的窗口）；扩展样式含 `TOPMOST` | ⏳ M1 |
| 2 | 命中切换穿透，快速切换 1000 次不崩溃 | ✅ 离开猫时 `TRANSPARENT` 生效、悬停时撤销（实机 23 次自然切换，0 错误）；stress：1000 次切换 3.7 s，**0 失败**，进程存活 | ⏳ M2、M3 |
| 3 | 不抢焦点 | ✅ 启动后窗口不在前台；样式含 `NOACTIVATE`（Tauri 原生 `focusable: false`）；👤 实测：在记事本打字时点击、拖动猫，文字仍然进入记事本 | ⏳ M2 |
| 4 | rdev 全局按键 | ⏸ 推迟到 M2 的 F2（T003-09）。不阻塞 M1：F1 和 F3 只依赖光标轮询，而光标轮询已验证 | ⏸ |
| 5 | 60 fps、空闲 CPU < 2% | 🟨 占位猫渲染流畅；CPU 的量化采样等 T007-10 | ⏳ |

**结论**：Tauri 2 路线在 Windows 上成立，ADR-0002 **维持 Accepted**。macOS 结果回来后，再标记为 Validated。

## 2. 关键发现

### 2.1 Alt-Tab：tao 会不断改回窗口样式（已解决）

- 现象：`skipTaskbar: true` 只通过 `ITaskbarList::DeleteTab` 隐藏任务栏按钮，窗口仍然带 `WS_EX_APPWINDOW`，**会出现在 Alt-Tab 里**，违反 REQ-SHELL-004。
- 根因：tao 的 `WindowFlags::to_window_styles()` 在每次窗口状态变化（包括切换穿透）时，都会重算扩展样式，并用 `SetWindowLongW` 覆盖，所以只在启动时改一次样式是不够的。
- 方案：在 `platform/windows.rs` 里加纯函数 `tool_window_ex_style`（3 个单元测试），并且**所有窗口操作都走 Rust 命令** `set_click_through`，在 tao 之后重新应用 `TOOLWINDOW` 并去掉 `APPWINDOW`。这也符合 PLAN-001 的 WindowController 设计。
- 验证：1000 次切换以后，样式仍然是 `TOPMOST | TOOLWINDOW | NOACTIVATE`。
- 后续约束：**以后新增的窗口操作（置顶开关、显示/隐藏等）也必须经过 `window.rs`**，并在操作后调用 `apply_platform_fixes`。

### 2.2 点击穿透的切换节奏

`ClickThroughPolicy` 的规则：立即可交互、80 ms 后才恢复穿透、任意两次切换间隔 ≥ 50 ms。实机正常使用时没有抖动。stress 模式故意绕过策略、直接连续切换 1000 次，也没有出现 WindowPet 报告过的崩溃（Tauri 2 / tao 0.38）。

### 2.3 坐标与 DPI

光标是物理 px，窗口位置也是物理 px，`toLocal` 除以 `scaleFactor`，在 125% 缩放下瞳孔朝向正确。

注意：开发脚本必须先调用 `SetProcessDPIAware`，否则 `GetWindowRect` 返回的坐标会被虚拟化，截图会截错区域。

### 2.4 开发环境

- `pnpm tauri dev` 被强制结束后，Vite 的 node 进程可能仍然占着 1420 端口，需要按端口清理。
- Windows PowerShell 5.1 读取 UTF-8 脚本时需要 BOM。

## 3. 人工确认（👤 需求方，2026-11-29）

| 项 | Windows | macOS（👤） |
| --- | --- | --- |
| 在记事本里打字时去点、去拖猫，文字仍然进入记事本 | ✅ | M2 |
| 点击透明区域时，点击落到下层窗口 | ✅ | M3 |
| 拖动猫身移动窗口 | ✅ 窗口从 (128,128) 移到 (871,313)，拖动后样式仍然正确 | M4 |
| 瞳孔与迷你鼠标跟随光标 | ✅ | M5 |
| Alt-Tab 和任务栏里看不到煤煤 | ✅ 没有任何条目 | M7（Dock、⌘+Tab） |

> 备注：Claude 桌面应用的内置浏览器面板会直接打开磁盘上的 `index.html`，显示为空白页。这是因为没有经过 Vite 构建，也没有 Tauri 运行时，属于预期现象，不是缺陷。

macOS 的测试步骤见 [install-macos](../guide/install-macos.md)。

## 4. 对规格的影响

- PLAN-001 §8 的平台差异表补充：Windows 隐藏 Alt-Tab 要靠「每次窗口操作后重新应用样式」。
- ADR-0002：不需要回退到 Electron。
