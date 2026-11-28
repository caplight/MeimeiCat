# PLAN-002 · F1 技术方案

| 项 | 内容 |
| --- | --- |
| 对应 | [spec](spec.md)；共享架构见 [PLAN-000](../000-product/plan.md) |

## 1. 光标来源（Rust：CursorPoller）

- 用独立线程，默认 60 Hz（可配置到 120 Hz）读取光标位置。两个平台都**不需要权限**。优先用 Tauri 的 `cursor_position()`；spike（T001-04）如果发现 macOS 坐标有问题，再改用 `CGEventCreate` 和 `GetCursorPos` 直写。
- 光标位置与上次相同时不发送。光标所在显示器变化时，附带新的 `DisplayInfo`。
- 通过 `tauri::ipc::Channel<PointerSample>` 发给 TS，比全局 event 的开销更低。

## 2. 看向（LookAtController，纯函数 + 弹簧）

```
d     = cursorLocal − headCenterLocal           // 逻辑 px；headCenter 来自 renderer.anchors()
dist  = |d|
s     = smoothstep(R_dead·0.5, R_dead·1.5, dist) // 头部死区衰减（REQ-F1-006）
yawT  = softClamp(d.x / R_att) · s
pitchT= softClamp(−d.y / R_att) · s ，再钳到 [−0.6, 1]（低头幅度有限）
rollT = K_roll · yawT · pitchT
eyeT  = softClamp(d / R_eye)                    // 眼睛先到达极限
softClamp(x) = x / sqrt(1 + x²)                  // 平滑饱和，没有硬拐角
```

| 常量 | 默认值 | 说明 |
| --- | --- | --- |
| `R_att` | 450 px | 达到约 70% 转角的距离 |
| `R_eye` | 160 px | 眼球饱和距离 |
| `R_dead` | 头部半径（来自 hitShapes） | 死区 |
| `K_roll` | 0.35 | 歪头耦合 |

**分层弹簧**（精确临界阻尼器，与帧率无关，参考 Daniel Holden 的 *Spring-It-On* / Unity `SmoothDamp`）：

| 层 | 参数 | 半衰期 |
| --- | --- | --- |
| 眼 | `eyeX/eyeY` | 0.025 s |
| 头 | `headYaw/Pitch/Roll` | 0.07 s |
| 身体 | `bodyLean = 0.3 · headYaw` | 0.18 s |

## 3. 迷你鼠标（MousePadController，A-2 绝对映射）

```
u = (cursor.x − display.bounds.x) / display.bounds.w  → mouseX = 2u − 1
v = (cursor.y − display.bounds.y) / display.bounds.h  → mouseY = 1 − 2v   // 屏幕朝上为正
平滑：半衰期 0.03 s；跨显示器时目标会跳变，靠弹簧吸收（REQ-F1-005）
```

右爪的位置由渲染器根据 `mouseX/mouseY` 和 `pawRToKeyboard` 插值得出（见 ADR-0005 的绑定方式）。

## 4. 注意力（AttentionModel）

- 状态：`Engaged`（光标在动）→ 静止超过 `T_lookIdle` → `Wandering`（每 2–5 s 从种子 Rng 选一个张望点，或者回正）→ 光标一动立刻回到 `Engaged`，并发出 `perk` 事件（耳朵一抖）。
- 目标切换时，用 1.2 s 的缓动在新旧目标之间混合，避免硬切。

## 5. 与状态机的关系

| PetState | LookAt 权重 | MousePad |
| --- | --- | --- |
| Tracking / Typing | 1 | 跟随 |
| Petting | 0.3（交给 Petting 覆盖） | 跟随 |
| Dragged | 0（保持） | 冻结 |
| Sleeping / Hidden | 0 | 冻结 |

## 6. 测试

| 测试 | 类型 |
| --- | --- |
| `lookAtTarget` 的方向、死区、饱和 | Vitest 表驱动（AC-F1-001-a/b、006-a） |
| 任意光标位置的输出都在范围内 | fast-check |
| 阻尼器：任意 dt 序列都收敛，不过冲 | fast-check |
| 分层延迟的时间断言 | Vitest + FakeClock（AC-F1-002-a） |
| 绝对映射和跨屏 | Vitest（AC-F1-003-a） |
| AttentionModel | Vitest + FakeClock + SeededRng（AC-F1-004-a） |
| CursorPoller 去重 | Rust 单元测试（注入假光标源） |
