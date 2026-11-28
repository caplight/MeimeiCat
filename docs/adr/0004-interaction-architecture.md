# ADR-0004: 交互架构：全局输入流 + 纯函数域层 + 薄平台适配层

- 状态：**Accepted**
- 日期：2026-11-28
- 关联：SPEC-002/003/004/005、NFR-TEST-001、NFR-PORT-001；细化见 [PLAN-000](../specs/000-product/plan.md)

## 背景

三个核心交互都依赖**全局**输入：

- F1 要读窗口外的光标位置；
- F2 要监听其他应用里的键盘输入；
- F3 在点击穿透状态下，窗口收不到 DOM 事件。

同时项目要求 TDD，而平台 API 很难做单元测试。

## 决策

| 层 | 职责 |
| --- | --- |
| **Rust 适配层（薄）** | CursorPoller、KeyboardSource、WindowController、SettingsService、托盘、权限。平台差异只放在 `platform/{windows,macos}.rs` |
| **TS 域层（纯函数，无 IO）** | InputNormalizer、PetStateMachine、各控制器（LookAt、MousePad、Typing、Petting、Idle）、ParamMixer、StrokeDetector、ParticleSystem、HitTester、ClickThroughPolicy。依赖通过端口注入：Clock（单调时钟）、Rng（可设种子）、Renderer、WindowPort |
| **渲染适配层** | `PixiRigRenderer`（ADR-0005）只消费不可变的 RenderIntent，并提供 `hitShapes()` 和 `anchors()` |

规则：

- 所有交互判定（看向、命中、抚摸手势、穿透切换）**都基于同一条全局光标流**，不依赖 DOM 鼠标事件。
- 鼠标在 Rust 侧去重，每帧合并；键盘只传物理键码和按下/抬起标志，**不传字符文本**。
- 域层只输出声明式的 effects（播放 clip、生成粒子、设置帧率），由 app 层执行。

## 后果

- ✅ 绝大部分行为可以用 Vitest + FakeClock + SeededRng 做确定性测试，也可以做属性测试和回放测试。
- ✅ 换渲染器或换输入库，域层都不受影响。
- ⚠️ 要维护 Rust↔TS 事件契约 → 代码生成加 CI 校验。
