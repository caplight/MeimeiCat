# 02 · 桌面宠物关键技术调研（Windows + macOS）

| 项 | 内容 |
| --- | --- |
| 状态 | 完成（v1） |
| 日期 | 2026-11-28 |
| 硬约束 | **必须同时支持 Windows 与 macOS**（需求方 2026-11-28 补充） |
| 关联 | [01-open-source-landscape](01-open-source-landscape.md) · [ADR-0002](../adr/0002-app-shell.md) |

---

## 1. 应用外壳选型对比

| 维度 | **Tauri 2** (Rust + 系统 WebView) | Electron | Unity | Godot 4 | 纯 Rust 原生（BongoCat v2） |
| --- | --- | --- | --- | --- | --- |
| 安装包 / 常驻内存 | 约 10–20 MB / 约 80–150 MB | 约 100 MB+ / 约 150–300 MB | 约 100 MB+ / 偏高 | 约 40–70 MB / 中 | 最小 |
| 渲染一致性 | ⚠️ Windows 用 WebView2 (Chromium)，macOS 用 WKWebView (Safari)，WebGL 行为有差异 | ✅ 两端都是 Chromium | ✅ | ✅ | 双平台各写一套 GPU 后端 |
| 2D Live2D | Cubism Web SDK / PixiJS 生态 | 同左 | 官方 Cubism SDK for Unity | 社区插件（GDCubism） | 自己封装 Core FFI |
| 3D | three.js / Babylon.js | 同左 | ✅ 最强 | ✅ | 自研 |
| 透明 + 点击穿透 | `transparent`；macOS 需开 `macOSPrivateApi`（会失去上架 Mac App Store 的资格）；`setIgnoreCursorEvents` 只能整窗切换 | `setIgnoreMouseEvents(true,{forward:true})`；文档明确「透明区域无法自然点击穿透」 | UniWindowController 等库 | ✅ `window_set_mouse_passthrough(多边形)` 原生支持 | `HTTRANSPARENT` / NSPanel |
| 全局键鼠 | Rust：`rdev` / 平台 API | `uiohook-napi`（原生模块，跟 Electron 版本重编译） | 需原生插件 | 需 GDExtension | 平台 API |
| 测试工具链 | Vitest + cargo test；WebDriver E2E **不支持 macOS** | Vitest；Playwright 可驱动 Electron（三平台） | Unity Test Framework | GUT / gdUnit4 | cargo test |
| 规模化验证 | BongoCat v1 | 大量桌面应用 | uDesktopMascot | 较少 | BongoCat v2（Windows 渲染尚未实机完成） |

**结论（提案）**：首选 **Tauri 2 + TypeScript + PixiJS**，渲染层留抽象接口，后续可以换成 three.js 做 3D。理由如下：

1. 桌宠全天常驻，体积和内存占用很重要。
2. 全局输入、窗口控制这类系统代码放在 Rust，强类型、易测试。
3. BongoCat v1 已在双平台大规模验证过这条路线。

主要风险是两端 WebView 不一致、macOS 上无法跑 WebDriver E2E。对策：CI 在双平台跑渲染 smoke 测试，另配 macOS 人工验收清单。
备选是 **Electron**：渲染一致、Playwright 能在 macOS 上做 E2E，代价是体积和内存。详见 [ADR-0002](../adr/0002-app-shell.md)。

---

## 2. 透明置顶窗口与点击穿透

### 2.1 需求拆解

- 窗口比猫大，要留出飘爱心、飘字符的空间。透明区域的点击必须**穿透到下面的应用**。
- 猫身上要能接收交互：拖拽移动、右键菜单，以及可能的「单击摸头」。
- **不能抢焦点**。点猫或摸猫时，用户正在打字的应用不能失去焦点，否则打字会中断。Windows 上对应 `WS_EX_NOACTIVATE`；macOS 上用不会成为 key window 的 `NSPanel`。Tauri 是否有对应选项需要做 spike 验证。
- 不出现在任务栏 / Alt-Tab（Windows `WS_EX_TOOLWINDOW` / `skipTaskbar`），不出现在 Dock（macOS `ActivationPolicy::Accessory`）。
- macOS 上要在所有桌面空间 (Spaces) 和全屏应用之上可见（`NSWindowCollectionBehavior` 的 `canJoinAllSpaces` + `fullScreenAuxiliary`）。

### 2.2 通行解法：轮询光标 + 命中测试 + 切换穿透

```
Rust CursorPoller（60–120 Hz，不需要任何权限）
  └─ 光标在屏幕上的坐标 ─► 域层 hitTest(cursor, petHitShape(在屏幕坐标下))
        ├─ 命中猫身 → setIgnoreCursorEvents(false)   // 可拖拽、可点击
        └─ 未命中   → setIgnoreCursorEvents(true)    // 点击穿透
     （切换要加状态去重和约 50 ms 防抖：WindowPet 遇到过切得太快导致崩溃）
```

- 命中形状有三种做法，按精度从低到高：
  1. 椭圆或多边形近似。最便宜，能满足 MVP。
  2. Live2D `HitAreas` 网格。
  3. 读取渲染结果的 alpha 掩码。精确，但每帧要 GPU 回读，代价高，不推荐。
- **关键设计**：F3「摸头」的判定同样使用这条全局光标流，**不依赖 DOM 的 `mouseenter`/`mousemove`**。原因是在穿透状态下窗口收不到任何鼠标事件。

### 2.3 平台注意点

| 平台 | 注意点 |
| --- | --- |
| Windows | 无边框窗口默认带阴影，需要关闭（`shadow:false`）；要处理 Per-Monitor DPI v2；窗口要放在工作区内，避开任务栏 |
| macOS | 透明窗口要开 `macOSPrivateApi`；已有反馈称打包后透明失效，**一定要在打包后的 release 版本上验证**；Cocoa 坐标原点在左下，CG 坐标原点在左上，需要统一换算；Retina 下要换算 backingScaleFactor |

---

## 3. 全局键盘 / 鼠标监听

### 3.1 能力与权限矩阵

| 能力 | Windows | macOS |
| --- | --- | --- |
| 读光标位置（F1/F3） | `GetCursorPos`，无需权限 | `NSEvent.mouseLocation` / `CGEventCreate`，**无需权限** |
| 监听全局按键（F2） | ① `SetWindowsHookEx(WH_KEYBOARD_LL)`，需要消息循环；② Raw Input + `RIDEV_INPUTSINK`，后台也能收到，不阻塞输入链 | listen-only `CGEventTap`，需要**「输入监控」(Input Monitoring) 权限**：`CGPreflightListenEventAccess` 查询，`CGRequestListenEventAccess` 请求。用 `NSEvent` 全局监听按键则需要「辅助功能」权限，不推荐 |
| 收不到输入的情况 | 前台是**以管理员身份运行**的窗口（UIPI 限制）；UAC 安全桌面；锁屏 | **Secure Event Input** 开启时（密码框、终端的「安全键盘输入」）收不到按键。这对隐私是好事 |
| 坑 | LL hook 的回调必须很快返回，超时会被系统**静默移除**（Win7+）；杀毒软件可能把「键盘钩子」当成键盘记录器 | TCC 授权绑定代码签名，ad-hoc 签名每次重新构建都会让授权失效（开发时很痛苦）；tap 可能因超时被禁用（`kCGEventTapDisabledByTimeout`），需要重新启用；按下状态要定期用 `CGEventSourceKeyState` 校正 |

### 3.2 库选择

| 库 | 平台 | 说明 |
| --- | --- | --- |
| `rdev`（Rust） | Win / mac / Linux | BongoCat v1 使用的是 `kunkunsh/rdev` fork；上游维护不活跃 |
| 平台 API 直写（`windows-rs`、`objc2`） | 各自 | BongoCat v2 的最终选择，可控性最高 |
| `uiohook-napi` / libuiohook | Win / mac / Linux | Electron 路线的常用库；原生模块需要跟随 Electron 版本 |
| `device_query` | Win / mac / Linux | 轮询式，不是事件式，容易漏掉快速按键 |

**提案**：定义 `GlobalInputSource` trait（接口），起步用 `rdev` fork 实现；如果遇到可靠性问题，再替换成平台原生实现，接口保持不变。BongoCat 走的就是这条路。

### 3.3 隐私与信任（必须写进规格）

- 按键**只在内存里处理**：不落盘、不写日志、不联网。日志只记录事件类型和计数，不记录键值。
- macOS：只申请「输入监控」，不申请「辅助功能」；只在用户主动点击时请求授权，不在启动时反复弹窗（参考 BongoCat ADR-0024）。
- 没有授权时**优雅降级**：F1/F3 仍然可用，只是 F2 不可用，界面提示一键去授权。
- Windows：建议做代码签名，减少杀软误报和 SmartScreen 警告；检测到前台是管理员窗口时，在界面上说明为什么收不到按键。

---

## 4. 看向鼠标与灵动感的算法

### 4.1 看向（F1）

```
H = 猫头中心的屏幕坐标（窗口位置 + 模型锚点 × 缩放，跟随拖拽和缩放更新）
d = Cursor − H
dir = d / |d|,   strength = smoothstep(0, R_attention, |d|)        // 光标离得越远，转得越足
yaw   = clamp(dir.x · strength) · YAW_MAX        → ParamAngleX
pitch = clamp(−dir.y · strength) · PITCH_MAX     → ParamAngleY
roll  = k · yaw · pitch                           → ParamAngleZ   // 歪头耦合，更自然
eyes  = clamp(d / R_eye)                          → ParamEyeBallX/Y（比头更早到达极限）
```

- **头和爪子用不同的映射**：头用「相对猫头的方向」才能真正看向光标；爪下的小鼠标用「光标在整块屏幕上的绝对位置」映射到鼠标垫范围（和 BongoCat 一样），这样手感才像真的在操控。
- **分层延迟（overlapping action）**：眼睛约 60 ms 到位，头约 150 ms，身体约 400 ms。每一层用**临界阻尼弹簧**（Unity `SmoothDamp` 同类算法，与帧率无关），比单一指数平滑更有「肉感」。
- **注意力模型**：光标静止超过 N 秒后，逐渐失去兴趣，开始随机张望或回到正中；光标快速移动时竖起耳朵，追得更紧。

### 4.2 待机灵动层（Idle）

| 行为 | 做法 |
| --- | --- |
| 眨眼 | 间隔服从泊松分布（均值约 3.5 s），约 10% 概率连眨两下 |
| 呼吸 | 约 0.25 Hz，**加法叠加**到 Angle 和 Body 参数上，不能覆盖鼠标驱动的值（BongoCat v2 的经验） |
| 尾巴、毛发 | Live2D physics（摆动、惯性），或 simplex noise 驱动，避免纯正弦的机械感 |
| 随机小动作 | 耳朵抖动（8–20 s 一次）、舔爪、打哈欠、伸懒腰 |
| 困倦和睡觉 | 长时间无输入后逐级进入「打盹 → 睡觉」，有输入时伸懒腰醒来。**睡姿可以直接参考煤煤的照片**（吊床团睡、侧躺） |

### 4.3 状态机

推荐用分层状态机（statechart）管理 `Idle / Tracking / Typing / Petting / Drowsy / Sleeping / Dragged`。可以用 XState v5 或手写 reducer，二者都是纯函数，适合 TDD，最终选择用 ADR 定。状态机只输出「意图」（目标参数、要播放的动作、粒子事件），不直接操作渲染器。

---

## 5. 打字与字符浮出（F2）

- **左右爪分配**：按物理键位分区。键盘左半区（`` ` ``、1–5、Q–T、A–G、Z–B、左修饰键）用左爪，右半区用右爪；空格交替使用两只爪；回车用右爪「重击」。
- **同步**：爪子在 key down 时按下、key up 时抬起。**忽略长按自动重复**：维护一个已按下键的集合，同一个键重复收到 key down 不再触发。打字速度（EMA）驱动专注表情、耳朵朝前等强度。
- **浮出的字符**：显示**键帽标签**（`A`、`⏎`、`⌫`、`␣`、`⇧`…），从迷你键盘的位置生成。粒子随机向上漂移，有轻微重力，寿命 600–900 ms，出现时缩放回弹（0.6→1.1→1.0），在寿命最后 40% 淡出。
- **性能**：用对象池，同时最多约 24 个；高频打字时合并或抽样。
- **中文输入法的限制**：全局钩子拿到的是**物理按键**，所以用拼音打字时浮出的是字母，不是上屏的汉字。要拿到上屏的汉字，必须接入 TSF（Windows）或 IMK（macOS）这类文本服务，侵入性和难度都很高，**不建议做**。
- **隐私**：浮出的字符会把输入内容显示在屏幕上，比如密码。需要的保护措施（Q-4 已确认，见 [clarifications](../clarifications.md) 和 [SPEC-003](../specs/003-typing-and-glyphs/spec.md)）：
  - 提供「隐私模式」，只显示 ✦、♪ 之类的符号；
  - macOS 在 Secure Input 下天然收不到按键；
  - Windows 无法可靠检测密码框（只能用侵入性的 UIAutomation），所以只能靠手动开关或应用黑名单。

---

## 6. 摸头与蹭（F3）

```
状态: Outside ─进入头部命中区─► Hovering ─轨迹长度≥L 或 往复≥2 次（1 s 窗口内）─► Petting
                  ▲                                                        │
                  └───── 离开命中区并超过 300 ms 宽限期 ◄────────────────────┘
       在头部命中区内单击 → Boop（轻点，一次性的小反应）
```

- **蹭的动作**：头往光标方向倾（AngleX/AngleZ 偏向光标，摆动相位跟随光标往复），眯眼（开心的 ^ ^ 表情），耳朵微微后压，可选呼噜声。
- **爱心**：在 Petting 状态下，每 400–700 ms 从头顶冒出一颗，同时最多 5 颗，带冷却时间，上浮时左右摇摆、淡出。
- **升级反应**：连续摸超过约 5 s，煤煤会翻肚皮（**照片里就有她翻肚的样子**），提供额外的惊喜。
- 判定完全基于全局光标流和头部命中区（随头部转动更新），**与窗口是否穿透无关**。

---

## 7. 性能预算（提案，写入非功能需求）

| 指标 | 目标 |
| --- | --- |
| 空闲时 CPU | < 1–2%（无输入时降到 15–30 fps；只剩呼吸时可以更低） |
| 活跃时帧率 | 60 fps，帧率上限可配置 |
| 常驻内存 | < 200 MB（Tauri 路线） |
| 输入到动作的延迟 | < 50 ms |
| 鼠标事件洪泛 | 1000 Hz 鼠标下，在 Rust 侧合并成每帧取最新值，**不要把每个事件都发给 WebView**。BongoCat v1 逐个转发，有不必要的开销 |

---

## 8. 来源

- Electron 自定义窗口交互：<https://electronjs.org/docs/latest/tutorial/custom-window-interactions>；点击穿透长期 issue：<https://www.github.com/electron/electron/issues/1335>；`@loomhq/electron-click-through-workaround`：<https://npmjs.com/package/@loomhq/electron-click-through-workaround>；点击穿透调研笔记：<https://tangled.org/burrito.space/peek/blob/main/notes/click-through-research.md>
- Tauri 透明窗口打包后失效：<https://github.com/tauri-apps/tauri/issues/11461>、<https://github.com/tauri-apps/tauri/issues/13415>、<https://github.com/tauri-apps/tauri/issues/9250>；`tauri-plugin-polygon` 光标命中切换穿透：<https://docs.rs/crate/tauri-plugin-polygon/latest/source/src/grab.rs>；CodeWalkers 点击穿透逻辑：<https://deepwiki.com/you-want/CodeWalkers/2.1.1-window-and-click-through-logic>
- Apple 开发者论坛 Input Monitoring：<https://developer.apple.com/forums/thread/828052?page=1>、<https://developer.apple.com/forums/thread/811443>；撤销权限时 tap 的问题：<https://developer.apple.com/forums/thread/844416>；NSWindow ignoresMouseEvents：<https://developer.apple.com/documentation/appkit/nswindow/ignoresmouseevents.md>
- 键盘 tap 被安全工具识别：Objective-See ReiKey <https://objective-see.org/products/reikey.html>、Splunk 检测规则 <https://research.splunk.com/endpoint/2a371608-331d-4034-ae2c-21dda8f1d0ec>
- iohook / libuiohook 家族：<https://www.npmjs.com/package/iohook>、<https://socket.dev/npm/package/electron-uiohook>
- BongoCat 源码与设计文档（见 [01](01-open-source-landscape.md) 的来源）
- Unity 窗口库 UniWinApi：<https://awesome.ecosyste.ms/projects/github.com%2Fkirurobo%2Funiwinapi>
