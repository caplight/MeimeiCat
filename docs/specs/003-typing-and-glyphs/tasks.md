# TASKS-003 · F2 打字与键帽浮出

> 前置：T001-06（spike）、T002-01（阻尼器）。

- [x] T003-01 键名词表：共享契约 `src/domain/input/key-codes.json`（W3C `KeyboardEvent.code`，119 个）；TS 完整性测试 + Rust 契约测试（每个可能发出的键名都在词表中）
- [x] T003-02 [P] `zoneOf` / `labelOf` / `glyphFor`（组合键 ⌃C、平台差异 ⌥/Alt）：60 项表驱动测试
- [x] T003-03 [P] `InputNormalizer`：自动重复过滤、抬起保护（修饰键除外）、reset
- [x] T003-04 `TypingController` 双爪逻辑：AC-F2-001-a、002-a，光标移动时右爪回鼠标
- [x] T003-05 空格交给最近没敲过的爪；最近 1 s 按键频率 → 专注（耳朵朝前）
- [x] T003-06 键帽粒子：AC-F2-012-a（fast-check：任意节奏下 ≤ 24），超限时最早的快速淡出
- [x] T003-07 隐私模式替换：AC-F2-013-a（PetBrain 集成测试）
- [x] T003-08 Rust `input/keyboard.rs`：键名映射 + `KeySample` 序列化只含 code/down（REQ-F2-020 测试）；映射是纯函数，未额外引入 trait
- [x] T003-09 rdev（kunkunsh fork，锁定提交）接入；macOS 上 `set_is_main_thread(false)`；启动失败 → 托盘显示「键盘：启动失败」。看门狗（自动重建）留待 macOS 实测后补充
- [x] T003-10 macOS 权限：`platform/macos.rs`（CGPreflight/RequestListenEventAccess FFI）；未授权不启动、不弹窗；托盘入口 → 请求 + 打开设置 + 每 2 s 轮询 60 s（待 👤 macOS 实测）
- [ ] T003-11 [P] Windows 管理员前台检测（REQ-F2-023，Should）
- [x] T003-12 CI 静态检查：禁止记录键值（`tools/ci/checks.ts` 扫描 `src-tauri/src/input/**`）
- [ ] T003-13 回放测试：`replay/typing-burst.json` 的快照
- [ ] T003-14 macOS 一按键就闪退（2026-11-30 需求方实机，已授予输入监控）：rdev 把事件源挂在主线程 run loop，回调本就在主线程；我们调用的 `set_is_main_thread(false)` 让它在主线程对主队列 `dispatch_sync`，libdispatch 判死锁终止进程 → 去掉该调用，并设置 `KEYBOARD_ONLY` 只监听键盘。⏳ 等 macOS 实机确认
- [ ] T003-14 人工验收：Windows（Claude 自测，含管理员窗口场景）；macOS 授权流程（👤 需求方）
