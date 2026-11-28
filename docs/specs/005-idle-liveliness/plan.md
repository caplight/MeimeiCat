# PLAN-005 · 待机灵动与状态机：技术方案

| 项 | 内容 |
| --- | --- |
| 对应 | [spec](spec.md)；共享架构见 [PLAN-000](../000-product/plan.md) |

## 1. PetStateMachine

```
             ┌──────────── 任何输入 ────────────┐
             ▼                                 │
  Idle ⇄ Tracking ⇄ Typing        Drowsy ──T_sleep──► Sleeping
   │  (光标动)  (按键)              ▲                     │ 输入
   │                              T_drowsy 无输入        ▼
   └────────────────────────────────┘             Waking（1.5 s）→ Tracking
  并行修饰：Petting（从 Tracking/Typing/Idle 进入，PetEnd 时返回原状态）
  全局：Dragged（按下并拖动）、Hidden（托盘隐藏）优先级最高
```

- 用纯 reducer 实现：`step(state, events, now) → { state, effects }`。不引入 XState 依赖（宪章 IX：简单优先），状态和转移都写成表，方便测试。
- `effects` 是声明式的：`playClip('yawn')`、`spawn('heart')`、`setFrameCap(30)`，由 app 层执行。

## 2. IdleController

| 行为 | 实现 |
| --- | --- |
| 眨眼 | 下次眨眼时间 ~ `clamp(Exp(mean = 3.5 s), 2, 6)`；`eyeOpen` 曲线：0.06 s 闭眼 → 0.04 s 保持 → 0.08 s 睁开；10% 概率 0.15 s 后再眨一次 |
| 呼吸 | `breath = 0.5 + 0.5·sin(2π·0.25·t)`；渲染器把它映射到身体的 scaleY（±1.2%）和头部的 y 偏移 |
| 微噪声 | simplex noise（种子来自 Rng），给 `headYaw/Pitch` 加 ±0.03、给 `tailSwing` 加 ±0.2 的加法扰动，去除机械感 |
| 尾巴 | `tailSwing` 目标 = 0.6·sin(2π·0.18·t) + noise；Typing 时频率 ×1.5，Petting 时尾巴高举慢摇（交给渲染器的弹簧链） |
| 小动作 | 动作池 `[earTwitch, lickLips, yawn]`，间隔 `uniform(8, 40) s`，不连续重复；用 `mouthOpen`、`earL/R` 的关键帧曲线（JSON clip）实现 |

## 3. Clip 格式（小动作和醒来）

```jsonc
{ "id": "yawn", "duration": 1.6,
  "tracks": { "mouthOpen": [[0,0],[0.5,1],[1.2,1],[1.6,0]], "eyeOpenL": [[0,1],[0.4,0.2],[1.3,0.2],[1.6,1]] } }
```

按 override 层，以权重 1 播放，前后各 0.15 s 淡入淡出。Clip 只是参数曲线，与形象无关，所以四套形象共用，放在 `assets/pet/clips/`，并做 schema 校验。

## 4. 测试

| 测试 | 类型 |
| --- | --- |
| 状态转移表：每条边都有用例；非法事件被忽略 | Vitest 表驱动 |
| 眨眼统计 | SeededRng + FakeClock 模拟 10 分钟（AC-IDLE-001-a） |
| 呼吸不覆盖看向 | ParamMixer 单元测试（AC-IDLE-002-a） |
| 入睡与醒来 | FakeClock（AC-IDLE-005-a） |
| 帧率上限 | 状态到帧率映射的单元测试（AC-IDLE-008-a）；实际 CPU 占用由 SPEC-007 的性能脚本测量 |
| Clip schema 校验 | Vitest 加 JSON schema |
