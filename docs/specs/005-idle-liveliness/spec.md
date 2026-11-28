# SPEC-005 · 待机灵动层与状态机

| 项 | 内容 |
| --- | --- |
| 状态 | Approved |
| 关联 | US-6；[plan](plan.md) · [tasks](tasks.md) |
| 参考素材 | 团着睡 `6da81564`、`8b0c9a67`；侧躺 `adabb9da`；舔零食视频 `b04bc3ee`（舔嘴、低头） |

## 1. 需求

| ID | 需求（EARS） | 优先级 |
| --- | --- | --- |
| REQ-IDLE-001 | 系统应让煤煤随机眨眼，平均间隔约 3.5 s（2–6 s），约 10% 的概率连眨两下；一次眨眼持续 120–180 ms。 | Must |
| REQ-IDLE-002 | 系统应让煤煤持续呼吸（约 0.25 Hz），用加法叠加，不得覆盖其他层驱动的姿态。 | Must |
| REQ-IDLE-003 | 系统应让尾巴持续慢摆，带有二次运动（弹簧跟随）；在打字或被摸时，摆动节奏应有所变化。 | Must |
| REQ-IDLE-004 | 在 Tracking 或 Idle 状态下，系统应以随机间隔（8–40 s）播放小动作：耳朵抖动、舔嘴、打哈欠，同一个动作不连续出现两次。 | Should |
| REQ-IDLE-005 | 当连续 `T_drowsy`（默认 3 min）没有任何键鼠输入时，煤煤应进入 Drowsy 状态（眼睛半睁、偶尔点头）；连续 `T_sleep`（默认 8 min）没有输入时，应切换到睡觉姿态。 | Should |
| REQ-IDLE-006 | 在 Sleeping 状态下收到任何键鼠输入时，煤煤应伸懒腰或揉眼，1.5 s 内回到桌前姿态。 | Should |
| REQ-IDLE-007 | 系统应提供 `PetStateMachine`，统一管理 Idle、Tracking、Typing、Petting、Drowsy、Sleeping、Dragged、Hidden 之间的转换，任何时刻只有一个主状态。 | Must |
| REQ-IDLE-008 | 系统应按 PLAN-000 §3 自适应帧率，满足 NFR-PERF-001。 | Must |

## 2. 验收场景

```gherkin
Scenario: AC-IDLE-001-a 眨眼统计
  Given SeededRng(42)，模拟 10 分钟
  Then  眨眼次数在 140–220 之间，相邻两次眨眼间隔都不小于 1.5 s

Scenario: AC-IDLE-002-a 呼吸不覆盖看向
  Given LookAt 输出 headYaw = 0.6
  When  叠加呼吸层
  Then  headYaw 的时间平均值仍为 0.6 ± 0.02

Scenario: AC-IDLE-005-a 入睡与醒来
  Given 无输入
  When  经过 8 min
  Then  pose = sleep
  When  鼠标移动
  Then  1.5 s 内回到 pose = desk

Scenario: AC-IDLE-008-a 空闲降帧
  Given 无输入 5 s，没有粒子，弹簧都已静止
  Then  帧率上限为 30
```

## 3. 不在范围内

- 昼夜节律、饥饿等养成数值；随机走动。
