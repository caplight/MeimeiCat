# TASKS-005 · 待机灵动与状态机

- [x] T005-01 `PetStateMachine` 转移表：每条边一个测试 + 属性测试（`src/domain/state/petState.ts`）
- [x] T005-02 [P] `ParamMixer`（override 和 additive 两类层）：AC-IDLE-002-a（`src/domain/motion/mixer.ts`）
- [ ] T005-03 [P] 眨眼调度：先写 AC-IDLE-001-a 的统计测试，再实现
- [ ] T005-04 [P] 呼吸、微噪声、尾巴目标
- [ ] T005-05 Clip 格式、schema 和播放器（淡入淡出）
- [ ] T005-06 小动作调度（不连续重复）
- [x] T005-07 Drowsy、Sleeping、Waking：AC-IDLE-005-a（状态机内实现；睡姿美术待 SPEC-006）
- [ ] T005-08 自适应帧率：先写 AC-IDLE-008-a 的测试，再接入 Pixi Ticker
- [ ] T005-09 回放测试：`replay/idle-10min.json` 的快照（加速时钟）
