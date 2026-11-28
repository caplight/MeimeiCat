# PLAN-001 · 桌面外壳：技术方案

| 项 | 内容 |
| --- | --- |
| 对应 | [spec](spec.md) · ADR-0002（Tauri 2）、ADR-0004（分层架构） |
| 状态 | Approved，带 Phase 0 spike 标记的项要先验证 |

## 1. 组件

```
src-tauri/src/
  main.rs / lib.rs        应用装配（插件、窗口、托盘、事件转发）
  settings/               Settings 模型、严格解析、原子写入、损坏备份（纯 Rust，可单元测试）
  tray/                   menu_model(settings, status) -> MenuSpec（纯函数）+ Tauri 托盘适配
  window/                 WindowController trait：set_click_through / set_always_on_top /
                          set_position / set_scale / show / hide / bring_to_front
  platform/{windows,macos}.rs   不抢焦点、Spaces、权限查询等平台细节（cfg 隔离）
  input/                  见 PLAN-002/003（光标轮询、全局键盘）
src/
  domain/hit/             HitTester：点是否命中 hitShapes；ClickThroughPolicy（去抖）
  app/shell.ts            订阅 Rust 事件，调用命令
```

## 2. 窗口配置（Tauri 2）

| 配置 | 值 | 说明 |
| --- | --- | --- |
| `transparent` | true | macOS 还需要 `app.macOSPrivateApi: true` |
| `decorations` / `shadow` | false / false | Windows 上无边框窗口默认带阴影 |
| `alwaysOnTop` | 来自设置（默认 true） | REQ-SHELL-012 |
| `skipTaskbar` | true | REQ-SHELL-004 |
| `focus` / `focusable` | false | 不抢焦点。⚠ spike：在 Windows 上补设 `WS_EX_NOACTIVATE`；macOS 上评估 `tauri-nspanel`（把窗口转成非激活的 NSPanel） |
| `visibleOnAllWorkspaces` | true（macOS） | REQ-SHELL-007；macOS 还要设 `ActivationPolicy::Accessory`，隐藏 Dock 图标 |
| `resizable` | false | 尺寸由缩放设置决定 |

窗口逻辑尺寸 = 场景基准尺寸（暂定 360×300 逻辑 px，最终以 SPEC-006 为准）× 缩放比例，四周各留飘浮边距。

## 3. 点击穿透（REQ-SHELL-002）

- **由 TS 决定，Rust 执行**：TS 域层每帧拿到光标位置（PLAN-002），已知 `hitShapes`（煤煤的身体、头、爪和道具多边形，都是窗口局部坐标），算出 `wantInteractive`。
- `ClickThroughPolicy`：状态变化时才发命令；从「可交互」切到「穿透」要延迟 80 ms（防抖，避免在边缘抖动），反方向立即切换。连续两次调用至少间隔 50 ms（参考 WindowPet 的崩溃经验）。
- 坐标换算：`local = (cursorPhysical − windowPhysicalPos) / scaleFactor`。⚠ spike：核对 macOS 上 `cursor_position` 的坐标原点和多显示器表现。

## 4. 拖拽与位置（REQ-SHELL-005/006）

- 在可交互区域按下鼠标后，TS 调用 `startDragging()`，由系统原生处理拖拽。
- Rust 监听窗口移动事件，静止 500 ms 后执行 `constrain_to_work_area()`（纯函数：输入窗口矩形和所有显示器的工作区，输出修正后的位置），然后保存设置。
- 位置按「显示器名称 + 相对该显示器工作区的偏移」保存；恢复时显示器不存在就回退到主显示器右下角。

## 5. 托盘（REQ-SHELL-010..018）

- 「形象」子菜单的选项来自 TS 侧 `SkinRegistry` 在启动时上报给 Rust 的就绪形象列表（id、名称、顺序）。菜单选择 → `SettingsCommand::SetSkin(id)` → 广播 → 渲染器切换（ADR-0008）。
- `menu_model(settings, status, skins) -> MenuSpec` 是纯函数，单元测试断言菜单项、勾选状态和文案；适配层把 `MenuSpec` 转成 Tauri `Menu`、`CheckMenuItem`、`Submenu`。
- 菜单事件 → `SettingsCommand`（强类型枚举）→ Settings 唯一写入者 → 保存 → 向 WebView 广播 `settings-changed` → 重建菜单。
- 图标：Windows 用 `icons/tray.ico`（16/20/24/32 px 多尺寸），macOS 用 `icons/tray@2x.png`（36 px；单色模板图还是彩色由 SPEC-006 决定）。
- 点击行为：Windows 上左键切换显示、右键弹菜单；macOS 上左右键都弹菜单（`show_menu_on_left_click` 只在 macOS 开启）。

## 6. 设置（REQ-SHELL-006/021）

```jsonc
// <app_config_dir>/settings.json
// Windows：%APPDATA%\com.caplight.meimeicat\settings.json（几百字节的配置文件，不是缓存）
// macOS：~/Library/Application Support/com.caplight.meimeicat/settings.json
{
  "schema_version": 1,
  "window": { "x": 1936, "y": 856 },   // 物理 px；启动时经 placement::constrain 校正
  "scale": 1.0,
  "always_on_top": true,
  "privacy_mode": false,
  "autostart": false,
  "visible": true,
  "skin": "b-cel"           // REQ-SHELL-019；不存在或未就绪时回退（ADR-0008）
}
```

- 严格解析：`schema_version` 不是 1 就拒绝（参考 BongoCat 的做法）。失败时把原文件改名为 `settings.json.corrupt-<ts>`，再写入默认设置。
- 原子写入：先写临时文件，再 rename。写入去抖 300 ms。
- 只有 Rust 侧的 `SettingsService` 是唯一写入者；TS 只读快照，变更通过命令请求。

## 7. 插件

| 插件 | 用途 |
| --- | --- |
| `tauri-plugin-single-instance` | REQ-SHELL-020 |
| `tauri-plugin-autostart` | REQ-SHELL-017 |
| `tauri-plugin-log` | 只记录事件类型和错误码，**不记录键值**（宪章 II） |

## 8. 平台差异汇总

| 项 | Windows | macOS |
| --- | --- | --- |
| 不抢焦点 | Tauri `focusable: false` → `WS_EX_NOACTIVATE`（spike ✅） | 同一配置 → 窗口不成为 key window（待 macOS 实测） |
| 不进 Alt-Tab | tao 每次状态变化都会重算样式并带回 `WS_EX_APPWINDOW` → **每次窗口操作后**由 `window.rs` 重新应用 `TOOLWINDOW`（spike 发现，见 research/06） | 不适用（Dock 和 ⌘+Tab 见 REQ-SHELL-004） |
| 托盘点击 | 左键切换显示，右键弹菜单 | 左右键都弹菜单 |
| 所有桌面 | 不适用 | `canJoinAllSpaces` + `fullScreenAuxiliary` |
| 权限状态行 | 「键盘：正常」；前台是管理员窗口时显示「键盘：不可用」（Should，见 PLAN-003） | 用 `CGPreflightListenEventAccess` 查询 |

## 9. 测试

| 对象 | 类型 | 示例 |
| --- | --- | --- |
| `Settings::parse` / 默认值 / 损坏备份 | Rust 单元测试（tempdir） | AC-SHELL-021-a |
| `constrain_to_work_area` | Rust 单元测试 + proptest（输出矩形总在某个工作区内） | REQ-SHELL-005 |
| `menu_model` | Rust 单元测试（快照） | REQ-SHELL-012..018 |
| `scale_keep_bottom_center` | TS/Rust 单元测试 | AC-SHELL-014-a |
| `ClickThroughPolicy` | Vitest + 假时钟 | 去抖、最小间隔 |
| 穿透、焦点、置顶、托盘的实机行为 | 人工验收（[checklist](../../process/manual-acceptance-checklist.md)） | AC-SHELL-002-a、003-a、012-a |
