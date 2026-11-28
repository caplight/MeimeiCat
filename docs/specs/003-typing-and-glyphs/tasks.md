# TASKS-003 · F2 打字与键帽浮出

> 前置：T001-06（spike）、T002-01（阻尼器）。

- [ ] T003-01 定义 `KeyCode` 枚举（Rust 为准，代码生成 TS），并写完整性测试
- [ ] T003-02 [P] `KeyMap.zoneOf` / `labelOf`：先写表驱动测试和完整性测试，再实现
- [ ] T003-03 [P] `InputNormalizer`：先写自动重复过滤和抬起保护的测试（AC-F2-005-a），再实现
- [ ] T003-04 `TypingController` 双爪逻辑：先写 AC-F2-001-a、002-a 的测试，再实现
- [ ] T003-05 空格交替、打字速度 EMA：先写测试，再实现
- [ ] T003-06 `ParticleSystem`（glyph）：先写 fast-check 上限测试（AC-F2-012-a），再实现
- [ ] T003-07 隐私模式替换：先写 AC-F2-013-a 的测试，再实现
- [ ] T003-08 Rust `KeyboardSource` trait 加 `FakeKeyboardSource`，以及「丢弃字符文本」的测试
- [ ] T003-09 `RdevSource` 接入：回调只入队；看门狗（REQ-F2-024）
- [ ] T003-10 macOS 权限：preflight 查询、用户触发的请求、轮询重建（REQ-F2-021/022）
- [ ] T003-11 [P] Windows 管理员前台检测（REQ-F2-023，Should）
- [ ] T003-12 CI 静态检查：禁止记录键值
- [ ] T003-13 回放测试：`replay/typing-burst.json` 的快照
- [ ] T003-14 人工验收：Windows（Claude 自测，含管理员窗口场景）；macOS 授权流程（👤 需求方）
