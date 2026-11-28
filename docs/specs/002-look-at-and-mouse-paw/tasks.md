# TASKS-002 · F1 看向与拨鼠标

> 前置：Phase 0 spike 通过（T001-06）；可以先用占位美术开发（T006-05）。

- [x] T002-01 [P] 阻尼器 `damperStep`（`src/domain/motion/damper.ts`）：属性测试覆盖收敛、不过冲、与帧率无关、输出有限；fast-check 找到并修复了极小半衰期产生 NaN 的问题
- [x] T002-02 [P] `softClamp` / `smoothstep` 工具函数和测试（`src/domain/math.ts`；另修复 lerp 端点精度）
- [x] T002-03 `lookAtTarget`：先写 AC-F1-001-a/b、AC-F1-006-a 的表驱动测试再实现
- [x] T002-04 分层弹簧组合：先写 AC-F1-002-a 的测试再实现（`follower.ts`）
- [x] T002-05 `mapToPad` 绝对映射（`mousePad.ts`），平滑在 PetBrain 中；Rust 样本附带光标所在显示器的范围
- [x] T002-06 `AttentionModel`：先写 AC-F1-004-a 的测试（SeededRng）再实现
- [x] T002-07 Rust `CursorPoller`：去重测试（6 项）；目前用事件推送，改 Channel 留作性能优化
- [ ] T002-08 Rust → TS 契约：`PointerSample` 和 `DisplayInfo` 的类型生成，CI 校验
- [x] T002-09 接入帧循环和 ParamMixer：`PetBrain`（域层编排，7 项集成测试）+ `PlaceholderRenderer` + `app/pet.ts`
- [ ] T002-10 回放测试：`replay/look-around.json`（光标绕煤煤转一圈）的快照
- [ ] T002-11 人工验收：Windows 多显示器 / 不同 DPI；macOS Retina（👤 需求方）
