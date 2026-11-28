# PLAN-004 · F3 技术方案

| 项 | 内容 |
| --- | --- |
| 对应 | [spec](spec.md)；共享架构见 [PLAN-000](../000-product/plan.md) |

## 1. StrokeDetector（纯函数状态机）

输入：每帧的 `cursorLocal`、`insideHead`（来自 HitTester，内部带 150 ms 滑出容错）、`buttonsDown`、`now`。

```
Outside ──insideHead && !buttonsDown──► Hovering
Hovering：维护最近 1.2 s 的采样环形缓冲
          axis = 运动方差更大的那个轴（x 或 y）
          reversals = 沿 axis 的速度符号变化次数（忽略位移 < 4 px 的抖动）
          pathLen  = 窗口内的累计位移
          reversals ≥ 2 && pathLen ≥ L_stroke·scale ──► Stroking（发出 PetStart）
Stroking：光标有移动就刷新 lastMove；
          (!insideHead 持续超过 150 ms) || (now − lastMove > T_petGrace) ──► Outside（发出 PetEnd）
任何状态下 buttonsDown ──► Outside（交给拖拽处理）
```

## 2. PettingController

| 输出 | 规则 |
| --- | --- |
| 覆盖权重 `w_pet` | PetStart 时 0→1（200 ms，easeOut）；PetEnd 时 1→0（300 ms） |
| `eyeHappy` | 目标为 1；半衰期 0.06 s |
| `earL` / `earR` | 目标为 −0.4（后压） |
| `headRoll` / `headYaw` | **朝光标倾斜**：`lean = clamp((cursor.x − headCenter.x) / headRadius) · 0.5`；**蹭的摆动** = 光标沿 axis 速度的低通值 × 0.25，用加法叠加（rubOscillation） |
| `bodyLean` | 跟随头部，幅度减半 |
| 爱心生成 | `nextHeartAt = now + Rng.uniform(400, 700)`；活跃爱心达到 5 颗时推迟生成 |

## 3. 爱心粒子

| 属性 | 值 |
| --- | --- |
| 出生点 | `anchors().headTop` + 水平随机 ±15 px |
| 运动 | 上升 40–60 px/s；水平方向 `sin(t·2π·1.2 Hz)·8 px` 摇摆 |
| 寿命 | 1.1–1.4 s |
| 缩放 | 0→1.15→1（easeOutBack，前 180 ms） |
| 透明度 | 最后 35% 淡出 |
| 素材 | SPEC-006 的 `fx/heart.png`（Q 版爱心，2–3 种色调随机） |

## 4. 与状态机

- `PetStateMachine`：任何非 Hidden、非 Dragged 的状态，收到 PetStart 后都进入 Petting（Sleeping 例外，要先经过 WakingByPet，见 REQ-F3-006）；收到 PetEnd 后回到原状态（Tracking 或 Typing）。
- Petting 时间超过 `T_belly` 后进入 `BellyUp` 子状态（Could，依赖美术资产；没有资产时跳过）。

## 5. 测试

| 测试 | 类型 |
| --- | --- |
| StrokeDetector：往复触发、直线不触发、按键时不触发、150 ms 容错、宽限期 | Vitest 表驱动，用合成光标轨迹（AC-F3-001-a/b/c、004-a） |
| 任意随机轨迹下状态机都不会卡住（PetStart 和 PetEnd 成对出现） | fast-check |
| 爱心节奏和上限 | Vitest + FakeClock + SeededRng（AC-F3-003-a） |
| 覆盖权重与 LookAt 的混合 | Vitest（REQ-F3-008） |
| 穿透下仍有效 | 集成测试：HitTester + FakeWindowPort（穿透开启）+ 回放（AC-F3-005-a） |
| 手感 | 人工验收（双平台）：抚摸的灵敏度和爱心节奏符合预期 |
