# PLAN-003 · F2 技术方案

| 项 | 内容 |
| --- | --- |
| 对应 | [spec](spec.md)；共享架构见 [PLAN-000](../000-product/plan.md)；调研见 [02 §3、§5](../../research/02-core-techniques.md#3-全局键盘--鼠标监听) |

## 1. 全局键盘来源（Rust：`KeyboardSource` trait）

```rust
trait KeyboardSource {
    fn start(&self, sink: Sender<RawKey>) -> Result<(), InputError>;
    fn stop(&self);
    fn status(&self) -> InputStatus;
}
struct RawKey { code: KeyCode /* 物理键，平台无关枚举 */, down: bool, t: Instant }
```

| 实现 | 说明 |
| --- | --- |
| `RdevSource` | 起步实现，用 `rdev` 的维护 fork（BongoCat v1 用的是 kunkunsh/rdev）。macOS 底层是 listen-only CGEventTap，Windows 底层是 LL hook |
| `FakeKeyboardSource` | 测试用 |
| 平台原生实现（后备） | 如果 `rdev` 不可靠：Windows 改用 Raw Input + `RIDEV_INPUTSINK`，macOS 改用 objc2 直写 CGEventTap（BongoCat v2 的路线） |

- **回调线程不做任何处理**，只把事件推进无锁队列（LL hook 超时会被系统静默移除）。
- `KeyCode` 映射到平台无关的物理键枚举（命名参照 W3C UI Events 的 `KeyboardEvent.code`，例如 `KeyA`、`Space`、`ShiftLeft`）。Rust 和 TS 共享这套类型，由代码生成。
- **不传字符文本**：`rdev` 的 `Event.name` 字段（字符）在 adapter 里直接丢弃，并用单元测试保证（REQ-F2-020）。
- **权限**：macOS 上启动时只用 `CGPreflightListenEventAccess` 查询；用户在托盘里点击后，才调用 `CGRequestListenEventAccess` 并打开设置页（REQ-F2-022）。授权变化后，每 2 s 轮询一次 preflight，最长 60 s；变为已授权就重建 tap；如果 rdev 无法在进程内重建，就提示用户重启。
- **看门狗**（REQ-F2-024）：macOS 收到 `kCGEventTapDisabledByTimeout` 后重新启用；Windows 上每 5 s 检查一次 hook 线程是否存活。
- **Windows 管理员窗口检测**（REQ-F2-023，Should）：每 2 s 用 `GetForegroundWindow` → 拿到进程 → 查询 `TokenElevation`；当前进程未提权而前台进程已提权时，状态为 `unavailable / elevated_foreground`。

## 2. 域层（TS）

### 2.1 InputNormalizer

- 维护 `pressed: Set<KeyCode>`：`down` 时如果键已在集合里，就判定为自动重复并丢弃（REQ-F2-005）。
- 抬起保护：一个键按下超过 1.5 s 还没收到抬起事件，就合成一个抬起事件。

### 2.2 KeyMap（纯数据 + 函数）

- `zoneOf(code): 'left' | 'right' | 'space'`。按 US 物理布局分列：
  - 左半区：`` ` `` 1–5、Q–T、A–G、Z–B、Tab、CapsLock、ShiftLeft、ControlLeft、AltLeft、MetaLeft、Escape、F1–F6；
  - 右半区：其余键，包括小键盘和方向键。
- `labelOf(code, modifiers): string`

| 键 | 标签 | 键 | 标签 |
| --- | --- | --- | --- |
| `KeyA`… | `A`… | `Digit1`… | `1`… |
| `Enter` | `⏎` | `Backspace` | `⌫` |
| `Space` | `␣` | `Tab` | `⇥` |
| `Shift*` | `⇧` | `Control*` | `⌃` |
| `Alt*` | `⌥`（Windows 上显示 `Alt`） | `Meta*` | `⌘`（Windows 上显示 `⊞`） |
| `Escape` | `Esc` | 方向键 | `← ↑ → ↓` |
| 标点 | US 布局下的字符 | 其他 | 键名缩写 |

- 组合键（REQ-F2-014）：修饰键按下时，再按主键只生成一个组合标签（如 `⌃C`）；单独按修饰键时不浮出，以免刷屏。

### 2.3 TypingController

| 输出 | 规则 |
| --- | --- |
| `pawL` / `pawR` | down 时以 0.012 s 半衰期冲到 1，up 时以 0.04 s 半衰期回落，产生「按下快、抬起慢」的节奏 |
| `pawRToKeyboard` | 右半区或空格分到右爪时 → 1（0.06 s）；光标移动或 600 ms 内没有右半区按键时 → 0（0.12 s） |
| 空格 | 交给最近没敲过的爪 |
| 打字速度 | 1 s 窗口 EMA 计算 keys/s，映射到 `focus` 0..1，驱动耳朵朝前和微表情 |

### 2.4 Glyph 粒子（ParticleSystem）

| 属性 | 值 |
| --- | --- |
| 出生点 | `renderer.anchors().keyboard` + 水平随机 ±20 px |
| 初速度 | 向上 60–90 px/s，水平随机 ±15 px/s，轻微负重力（加速上升） |
| 寿命 | 700–900 ms |
| 缩放 | 0.6 → 1.1（前 120 ms，easeOutBack）→ 1.0 |
| 透明度 | 寿命最后 40% 线性淡出 |
| 池 | 固定容量 24；满了就让最老的粒子立刻进入淡出（REQ-F2-012） |
| 隐私模式 | `labelOf` 结果替换为 `Rng.pick(['✦','♪','❀','✧','♡'])` |

## 3. 测试

| 测试 | 类型 |
| --- | --- |
| 自动重复过滤、抬起保护 | Vitest + FakeClock（AC-F2-005-a） |
| `zoneOf` / `labelOf` 覆盖全部 `KeyCode` | Vitest 表驱动 + 完整性测试（每个枚举值都有分区和标签） |
| 双爪逻辑 | Vitest（AC-F2-001-a、002-a） |
| 粒子上限 | fast-check：任意按键序列下，活跃粒子数都不超过 24（AC-F2-012-a） |
| 隐私模式 | Vitest：任何输入的输出都不含 `[A-Za-z0-9]`（AC-F2-013-a） |
| adapter 丢弃字符文本 | Rust 单元测试：`RawKey` 结构没有文本字段；转换函数不读取 `name` |
| 日志隐私 | CI 静态检查：`src-tauri/src/input/**` 中不得出现把键值写入 log 宏的写法 |
| 权限降级 | 人工验收（macOS，👤 需求方）AC-F2-021-a |
