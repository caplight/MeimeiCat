# TASKS-002 · F1 看向与拨鼠标

> 前置：Phase 0 spike 通过（T001-06）；可以先用占位美术开发（T006-05）。

- [x] T002-01 [P] 阻尼器 `damperStep`（`src/domain/motion/damper.ts`）：属性测试覆盖收敛、不过冲、与帧率无关、输出有限；fast-check 找到并修复了极小半衰期产生 NaN 的问题
- [ ] T002-02 [P] `softClamp` / `smoothstep` 工具函数和测试
- [ ] T002-03 `lookAtTarget`：先写 AC-F1-001-a/b、AC-F1-006-a 的表驱动测试再实现
- [ ] T002-04 分层弹簧组合：先写 AC-F1-002-a 的测试（FakeClock）再实现
- [ ] T002-05 `MousePadController` 绝对映射加跨屏平滑：先写 AC-F1-003-a 的测试再实现
- [ ] T002-06 `AttentionModel`：先写 AC-F1-004-a 的测试（FakeClock + SeededRng）再实现
- [ ] T002-07 Rust `CursorPoller`：trait 加去重测试，接入 Channel
- [ ] T002-08 Rust → TS 契约：`PointerSample` 和 `DisplayInfo` 的类型生成，CI 校验
- [ ] T002-09 接入帧循环和 ParamMixer（LookAt、MousePad 两层）
- [ ] T002-10 回放测试：`replay/look-around.json`（光标绕煤煤转一圈）的快照
- [ ] T002-11 人工验收：Windows 多显示器 / 不同 DPI；macOS Retina（👤 需求方）
