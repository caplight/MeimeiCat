# PLAN-000 · 整体技术方案（跨功能共享）

| 项 | 内容 |
| --- | --- |
| 状态 | Approved |
| 依据 | ADR-0002（Tauri 2）、ADR-0004（交互架构）、ADR-0005（自研分层绑定） |
| 用途 | 各功能 plan 共用的架构、**PetParams 契约**、帧循环、事件契约；各功能 plan 只写自己的增量 |

---

## 1. 架构

```
┌──────────────────────── Rust（src-tauri，平台适配层：薄）────────────────────────┐
│ CursorPoller   KeyboardSource(trait)   WindowController   SettingsService      │
│ TrayAdapter    PermissionProbe         platform/{windows,macos}.rs (cfg 隔离)    │
└───────┬──────────────────────────────▲─────────────────────────────────────────┘
        │ Channel<PointerSample>        │ Commands（强类型，代码生成 TS 绑定）
        │ Channel<KeyEvent>             │ setClickThrough / startDrag / ...
        │ Event<SettingsSnapshot|InputStatus|WindowInfo>
┌───────▼──────────────────────────────┴───────── TS（src/）────────────────────────┐
│ app/         帧循环、Rust 桥接、依赖装配                                              │
│ domain/      纯函数 / 无 IO：                                                         │
│   input/       InputNormalizer、KeyMap（键位分区与键帽标签）                            │
│   state/       PetStateMachine                                                     │
│   motion/      Springs、LookAtController、MousePadController、TypingController、     │
│                PettingController、IdleController、ParamMixer                         │
│   gesture/     StrokeDetector                                                      │
│   particles/   ParticleSystem（hearts、glyphs）                                     │
│   hit/         HitTester、ClickThroughPolicy                                       │
│   ports/       Clock、Rng、Renderer、WindowPort 接口                                │
│ renderer/    PixiRigRenderer（ADR-0005）：只消费 RenderIntent                          │
└──────────────────────────────────────────────────────────────────────────────────┘
```

依赖方向：`app → domain ← renderer`；`domain` 不 import Pixi、Tauri 或任何 IO。

## 2. 帧循环（每帧，TS 侧）

```
t = clock.now()（单调时钟）；dt = clamp(t − t_prev, 0, 50ms)
1. 取出输入队列 → InputNormalizer → DomainEvent[]
2. PetStateMachine.step(events, t) → PetState（Idle/Tracking/Typing/Petting/Drowsy/Sleeping/Dragged/Hidden）
3. 各控制器计算图层贡献：LookAt、MousePad、Typing、Petting、Idle
4. ParamMixer.compose(layers) → PetParams（见 §4 的叠加规则）
5. ParticleSystem.step(dt, spawnRequests) → Particle[]
6. RenderIntent = { params, pose, particles } → renderer.apply(intent)
7. hitShapes = renderer.hitShapes() → HitTester(cursor) → ClickThroughPolicy → WindowPort（只在状态变化时调用）
```

所有动画公式都与帧率无关（用指数衰减和精确阻尼器），dt 被钳制，避免卡顿后跳变。

## 3. 自适应帧率（NFR-PERF-001）

| 条件 | 帧率上限 |
| --- | --- |
| 有输入，或有活跃的弹簧、粒子 | 60 |
| Idle（只剩呼吸、眨眼） | 30 |
| Sleeping | 15 |
| Hidden 或被完全遮挡 | 0（暂停渲染，状态机照常运行） |

`PointerSample` 在 Rust 侧去重（光标不动就不发）；鼠标事件按帧合并，每帧只取最新值。

## 4. PetParams 契约（域层 ↔ 渲染器 ↔ 美术）

**这是三方的唯一接口**。美术资产（SPEC-006）必须能表现每一个参数；契约测试校验 `rig.json` 覆盖了全部参数。

| 参数 | 范围 | 默认 | 含义 | 主要驱动方 |
| --- | --- | --- | --- | --- |
| `headYaw` | −1..1 | 0 | 左右转头（−1 = 看向画面左侧） | LookAt、Petting |
| `headPitch` | −1..1 | 0 | 抬头（+）/ 低头（−） | LookAt |
| `headRoll` | −1..1 | 0 | 歪头 | LookAt、Petting |
| `eyeX` / `eyeY` | −1..1 | 0 | 眼球位置 | LookAt |
| `eyeOpenL` / `eyeOpenR` | 0..1 | 1 | 睁眼程度 | Idle（眨眼）、State |
| `eyeHappy` | 0..1 | 0 | 开心眯眼（^ ^） | Petting |
| `earL` / `earR` | −1..1 | 0 | 耳朵：+ 竖起或抖动，− 后压 | Idle、Petting |
| `bodyLean` | −1..1 | 0 | 身体左右倾 | LookAt（慢层） |
| `breath` | 0..1 | 0 | 呼吸（**加法**） | Idle |
| `pawL` | 0..1 | 0 | 左爪按下程度 | Typing |
| `pawR` | 0..1 | 0 | 右爪按下程度（在键盘上时） | Typing |
| `pawRToKeyboard` | 0..1 | 0 | 右爪从鼠标（0）移到键盘（1）的过渡 | Typing |
| `mouseX` / `mouseY` | −1..1 | 0 | 迷你鼠标在鼠标垫上的位置；`pawRToKeyboard = 0` 时右爪跟着它 | MousePad |
| `tailSwing` | −1..1 | 0 | 尾巴摆动目标（渲染器在此基础上做二次运动） | Idle、State |
| `mouthOpen` | 0..1 | 0 | 张嘴（打哈欠） | Idle |
| `pose` | `desk` \| `sleep` | `desk` | 姿态（`poseBlend` 交叉淡化） | State |

## 5. ParamMixer 叠加规则

```
final = base(默认值)
      → override 层，按权重依次 lerp：LookAt → MousePad → Typing → Petting(w_pet) → State（如 Sleeping）
      → additive 层，求和后再 clamp：Idle.breath、Idle.microNoise、Petting.rubOscillation
      → clamp 到 §4 的范围
```

经验来自 BongoCat v2：**呼吸和微动必须是加法**，不能覆盖 LookAt；Petting 用权重 `w_pet`（进出时有 200 ms 缓动）覆盖 LookAt 的 `headYaw` 和 `headRoll`。

## 6. 事件与命令契约（Rust ↔ TS）

```ts
// Rust → TS（Channel / Event；类型由 tauri-specta 或 ts-rs 生成，CI 校验是否最新）
type PointerSample = { x: number; y: number; displayId: string; t: number }  // 物理 px，虚拟桌面坐标
type KeyEvent      = { code: KeyCode; down: boolean; t: number }             // 物理键码，不含字符文本
type InputStatus   = { keyboard: 'ok' | 'not_granted' | 'unavailable'; reason?: 'elevated_foreground' }
type WindowInfo    = { x: number; y: number; scaleFactor: number; display: DisplayInfo }
type DisplayInfo   = { id: string; bounds: Rect; workArea: Rect; scaleFactor: number }
type SettingsSnapshot = { alwaysOnTop: boolean; privacyMode: boolean; scale: number; autostart: boolean; visible: boolean }
// TS → Rust（Command）
setClickThrough(on: boolean) · startDrag() · requestInputPermission() · applySettings(cmd: SettingsCommand)
```

## 7. 目录结构（代码阶段落地）

```
src/            domain/ renderer/ app/        （TS strict）
src-tauri/      src/{settings,tray,window,input,platform}/   （Rust 2024）
assets/pet/skins/<skinId>/   skin.json + rig.json + 分层 PNG + atlas + PROVENANCE（SPEC-006 产出，ADR-0008）
tests/          replay/（录制的输入序列 JSON + 期望快照）、visual/
```

## 8. 测试架构

- **替身**：`FakeClock`、`SeededRng`、`FakeKeyboardSource`、`FakeWindowController`、`RecordingRenderer`（记录每帧的 RenderIntent）。
- **回放测试**：`tests/replay/*.json` 是带时间戳的输入序列，例如「抚摸 3 秒后打字」。驱动完整的域层后，断言 PetState 轨迹和关键帧 PetParams（快照）。
- **属性测试**（fast-check）：PetParams 永远在范围内；弹簧对任意 dt 序列都收敛；HitTester 对多边形内的点必然命中。
- **契约测试**：**每一个 skin** 的 `rig.json` 都覆盖全部 PetParams（参数化测试，按 skin 遍历）；Rust 和 TS 生成的类型一致。

## 9. 多形象（Skin，ADR-0008）

- `SkinRegistry`（域层，纯函数）：输入是构建时打包的 skin 清单，输出就绪列表（按 `order` 排序）和回退规则。
- 域层与 skin **无关**。渲染器切换 skin 后，重新提供 `hitShapes()` 和 `anchors()`；看向、命中、粒子出生点在下一帧自动使用新值。
- 切换流程：`settings-changed(skin)` → 渲染器预加载新 atlas → 交叉淡化 250 ms → 释放旧纹理。预加载失败时保持旧形象，并记录错误码。
