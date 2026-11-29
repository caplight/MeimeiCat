# TASKS-005 · 待机灵动与状态机

- [x] T005-01 `PetStateMachine` 转移表：每条边一个测试 + 属性测试（`src/domain/state/petState.ts`）
- [x] T005-02 [P] `ParamMixer`（override 和 additive 两类层）：AC-IDLE-002-a（`src/domain/motion/mixer.ts`）
- [x] T005-03 [P] 眨眼调度 `idle/blink.ts`：AC-IDLE-001-a（10 分钟统计）、10% 连眨
- [x] T005-04 [P] `idle/idleMotion.ts`：呼吸、平滑噪声微动（`idle/noise.ts`）、尾巴相位积分（打字 ×1.5、睡觉幅度小）、困倦半睁和点头
- [x] T005-05 Clip 格式、严格校验 `parseClip`、分段线性采样、`ClipPlayer`（0.15 s 淡入淡出）；内置 clip `assets/pet/clips/{yawn,earTwitch,lickLips}.json` 有契约测试
- [x] T005-06 `IdleActionScheduler`：8–40 s、只在 idle/tracking、不连续重复；醒来时打哈欠（REQ-IDLE-006）
- [x] T005-07 Drowsy、Sleeping、Waking：AC-IDLE-005-a（状态机内实现；睡姿美术待 SPEC-006）
- [x] T005-08 自适应帧率：AC-IDLE-008-a（状态机 frameCap effect）+ `app/pet.ts` 接入（帧率上限 0 时停止 ticker）
- [ ] T005-09 回放测试：`replay/idle-10min.json` 的快照（加速时钟）
