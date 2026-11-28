# SPEC-004 · F3 摸头、蹭与爱心

| 项 | 内容 |
| --- | --- |
| 状态 | Approved |
| 关联 | US-5；[plan](plan.md) · [tasks](tasks.md)；澄清记录 Q-5（**来回抚摸**触发） |
| 参考素材 | 蹭手 `c8d86282`；被摸时眯眼 `10fd1679`、`c651808a`；翻肚 `193c422d`、`1adb8b42`（见 [05-reference-media](../../research/05-reference-media.md)） |

## 1. 需求

| ID | 需求（EARS） | 优先级 |
| --- | --- | --- |
| REQ-F3-001 | 当光标**在没有按下鼠标键的情况下**，于头部命中区内形成「来回抚摸」手势时，煤煤应进入 Petting 状态。手势定义：1.2 s 内水平或竖直方向的**方向反转 ≥ 2 次**，且累计轨迹长度 ≥ `L_stroke`（默认 80 逻辑 px，随缩放比例变化）。 | Must |
| REQ-F3-002 | 在 Petting 状态期间，煤煤应眯眼（开心表情），耳朵微微后压，头部**朝光标方向**倾斜，并随光标往复做「蹭」的摆动。 | Must |
| REQ-F3-003 | 在 Petting 状态期间，系统应每隔 400–700 ms（随机）从头顶冒出一颗爱心，同时最多 5 颗。爱心上浮、左右摇摆、淡出。 | Must |
| REQ-F3-004 | 当光标离开头部命中区，或者停止移动超过 `T_petGrace`（默认 400 ms）时，煤煤应在 300 ms 内平滑退出 Petting 状态，并在退出时冒出最后一颗爱心。 | Must |
| REQ-F3-005 | 头部命中判定和手势识别必须基于全局光标流，**无论窗口当前是否处于点击穿透状态都要生效**。 | Must |
| REQ-F3-006 | 在 Sleeping 状态下抚摸时，煤煤应先半睁眼，持续抚摸 1 s 后再进入 Petting 状态（被摸醒）。 | Should |
| REQ-F3-007 | 连续处于 Petting 状态超过 `T_belly`（默认 6 s）时，煤煤可以翻肚皮（需要 SPEC-006 提供对应姿态）。 | Could |
| REQ-F3-008 | 在 Petting 状态期间，F1 的看向权重应降低到 0.3，F2 的打字仍然生效。 | Must |

## 2. 验收场景

```gherkin
Scenario: AC-F3-001-a 来回抚摸触发
  Given 煤煤处于 Tracking 状态，缩放为 100%
  When  光标在头部命中区内，于 1 s 内左右往复 3 次，每次移动 40 px
  Then  进入 Petting 状态，eyeHappy 在 300 ms 内达到 0.8 以上
  And   第一颗爱心在进入状态后 700 ms 内出现

Scenario: AC-F3-001-b 单纯路过不触发
  When  光标沿直线穿过头部命中区（无方向反转）
  Then  不进入 Petting 状态

Scenario: AC-F3-001-c 按住鼠标键是拖拽，不是抚摸
  When  按住左键在头部来回移动
  Then  不进入 Petting 状态（进入 Dragged 状态）

Scenario: AC-F3-003-a 爱心节奏与上限
  Given 处于 Petting 状态
  When  持续抚摸 5 s
  Then  共冒出 7–13 颗爱心，任何时刻都不超过 5 颗

Scenario: AC-F3-004-a 离开后退出
  Given 处于 Petting 状态
  When  光标移出头部命中区
  Then  400 ms 后开始退出，再过 300 ms 内 eyeHappy 降到 0.2 以下

Scenario: AC-F3-005-a 穿透状态下有效
  Given 窗口处于点击穿透状态
  When  执行 AC-F3-001-a 的手势
  Then  同样进入 Petting 状态
```

## 3. 边界情况

- 头部命中区跟随 `headYaw` 和 `headRoll` 一起移动，渲染器每帧更新 `hitShapes`。
- 抚摸过程中光标短暂滑出头部（不超过 150 ms）不算离开，保证容错。
- 缩放到 50% 时头部很小：`L_stroke` 按缩放比例变小，但不低于 40 物理 px。
- 抚摸时同时打字：两者同时生效（REQ-F3-008）。

## 4. 不在范围内

- 单击 boop、摸身体的反应、长按抱起（后续版本可以考虑）。
