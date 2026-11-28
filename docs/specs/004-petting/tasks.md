# TASKS-004 · F3 摸头、蹭与爱心

> 前置：T002-01（阻尼器）、T001-17（HitTester 和穿透策略）。

- [x] T004-01 合成光标轨迹的测试工具：往复、直线、静止、抖动（`src/domain/gesture/trajectories.ts`）
- [x] T004-02 `StrokeDetector`：AC-F3-001-a/b/c、AC-F3-004-a，含滑出容错和缩放（12 项测试）
- [x] T004-03 [P] fast-check：petStart 和 petEnd 总是交替出现
- [x] T004-04 `PettingController` 的覆盖权重、朝光标倾斜、蹭的摆动（加法层）
- [x] T004-05 爱心粒子：AC-F3-003-a；`ParticleSystem` + `heartVisual`（回弹、摇摆、淡出）
- [x] T004-06 接入状态机和 PetBrain：Petting；睡觉时被摸先进入 waking（REQ-F3-006）；4 项集成测试
- [x] T004-07 AC-F3-005-a：判定只依赖全局光标流，PetBrain 集成测试中不涉及窗口状态
- [ ] T004-08 回放测试：`replay/petting.json` 的快照
- [ ] T004-09 [Could] BellyUp 子状态（等美术资产就绪）
- [ ] T004-10 人工验收和调手感：Windows（Claude）、macOS（👤 需求方）；参数调整记录到 plan
