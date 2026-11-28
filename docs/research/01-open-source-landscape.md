# 01 · 开源桌面宠物项目调研

| 项 | 内容 |
| --- | --- |
| 状态 | 完成（v1） |
| 日期 | 2026-11-28 |
| 方法 | 对 BongoCat、VPet、WindowPet 三个仓库做浅克隆并阅读源码与设计文档；其余项目只看了搜索结果和 README，表中标为「未深读」 |
| 关联 | [00-summary](00-summary.md) · [02-core-techniques](02-core-techniques.md) |

---

## 1. 总览

| 项目 | 技术栈 | 平台 | 形象 / 动画资产 | 全局输入 | 与本项目的关系 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| **BongoCat v2**（ayangweb/BongoCat，v2.4.1，2026-10） | Rust 2024 单体应用；设置界面用 GPUI；宠物窗口是原生 overlay（Windows 上 D3D11/DirectComposition，macOS 上 NSPanel+Metal）；通过窄 FFI 调用官方 Live2D Cubism Core | Win10 1903+ / macOS 12+ | Live2D `.moc3` 模型，每个按键对应一张键位图 | Windows：Raw Input，必要时用 `WH_KEYBOARD_LL` 补充；macOS：listen-only `CGEventTap` | **和需求最接近**：猫的眼睛和爪子跟随鼠标，按下任意按键都会触发对应动作 | Apache-2.0 |
| **BongoCat v1**（同仓库 `pre-refactor-tauri` 分支） | Tauri 2 + Vue 3 + Pinia + PixiJS 8 + `easy-live2d`；Rust 侧用 `rdev`（kunkunsh fork）、`gilrs`、`tauri-plugin-macos-permissions` | Win / macOS / Linux(X11) | 同上 | `rdev::listen` → Tauri event → WebView | **Web 技术路线的成熟参照**，大规模用户验证过 | MIT |
| **VPet**（LorisYounger/VPet） | C# .NET 8 + WPF | 仅 Windows | PNG 帧序列，帧时长直接写在文件名里，例如 `摸头_0_250.png` | 不监听全局键盘，只处理窗口内鼠标 | **「摸头」交互的经典实现**：在配置里定义 `touchhead` / `touchbody` 矩形区域 | Apache-2.0 |
| **WindowPet**（SeakMengs/WindowPet） | Tauri v1 + React + Phaser 3 精灵表 | Win / macOS / Linux | Sprite sheet | 无键盘监听 | **点击穿透的参考实现**：轮询光标位置，判断是否落在宠物上，再切换 `setIgnoreCursorEvents` | MIT |
| Shimeji-ee | Java | 以 Windows 为主，有跨平台 fork | 精灵帧，行为写在 XML 脚本里（例如沿窗口边缘爬行） | 无 | 行为脚本化、桌面环境交互的思路可借鉴 | BSD / zlib |
| Oneko / mmar/Cat | 多种实现 | 多为单平台 | 像素帧 | 只用到光标位置 | 猫追鼠标的经典玩法 | 各异 |
| uDesktopMascot | Unity | Win10/11 / macOS | VRM / GLB / FBX 3D 模型 | — | **3D 桌宠参考** | Apache-2.0（据报道） |
| Kika、DeskCat、quochuydev/cat、QimoBar、CodeWalkers | Electron 或 Tauri 2 | 各异 | 精灵或 Live2D | 部分有 | 未深读，只说明 Electron/Tauri 方案很普遍 | 各异 |

> 键盘可视化工具 KeyCastr（macOS）和 Carnac（Windows）会把按下的键帽显示在屏幕上，可以作为 F2「字符浮出」的交互参照。BongoCat 本身没有字符浮出效果。

---

## 2. 三个目标功能在开源项目里怎么实现

### 2.1 F1：头/眼看向鼠标，爪子跟着拨鼠标（BongoCat v1 源码）

数据流：

```
rdev::listen (Rust, 全局)
  └─ EventType::MouseMove{x,y} ─► app_handle.emit("device-changed")
        └─ WebView: useDevice.ts
             ├─ latestCursorPoint = 新坐标
             └─ Pixi Ticker 每帧：
                  alpha = 1 - 0.75^(deltaMS / 16.67)      // 与帧率无关的指数阻尼
                  smoothed += (target - smoothed) * alpha
                  距离 < 0.5px 时直接吸附到目标，停止插值
                  └─ handleMouseMove(smoothed)
                       ├─ 找到光标所在的显示器 (getCursorMonitor)
                       └─ 按光标在该显示器上的相对位置，写入参数：
                          ParamMouseX/Y (爪子按着的鼠标)、ParamAngleX/Y/Z (头)、
                          ParamEyeBallX/Y (眼球)，并按模型参数范围 clamp
```

可借鉴：

- **平滑方式**：用 `1 - d^(dt/16.67)` 做帧率无关的指数阻尼，避免 120Hz 和 60Hz 屏幕上手感不一致。
- **吸附阈值**：差距小于 0.5px 时停止插值，避免无限趋近带来的 CPU 空耗。
- **参数驱动**：同一个光标位置同时驱动头、眼和爪，靠模型参数名约定解耦。

和本项目的差异（需要改进）：

- BongoCat 按「光标在整块屏幕上的相对位置」算角度，不是「光标相对猫头的方向」。猫在屏幕左下角时，光标在它右边，它的头却可能朝左。本项目要做「真正看向光标」，需要以**猫头在屏幕上的位置**为原点计算方向，见 [02 §4](02-core-techniques.md#4-看向鼠标与灵动感的算法)。
- macOS 上只对坐标乘了 `scaleFactor`，多显示器、混合 DPI 的边界情况需要单独测试。

### 2.2 F1/F2 的参数叠加顺序（BongoCat v2 设计文档）

BongoCat v2 的 `technical-design.md` §11.1 规定了每帧参数的叠加顺序：

```
Core 默认值 → motion → expression → 产品输入(鼠标/按键) → 自动眨眼/呼吸(加法叠加) → physics3 → Core update
```

关键经验：**呼吸要用加法叠加**（`current + value * 0.5`），不能把参数插值到呼吸目标值，否则会削弱鼠标驱动的角度。physics 放在产品输入之后，尾巴和毛发的物理才能对头部转动做出反应。

### 2.3 F2：打字（BongoCat）

- 按键先做**归一化**：左右修饰键合并（`ShiftLeft` 归为 `Shift`），模型不支持的 F13–F24 回退成 `Fn`。
- 模型参数 `CatParamLeftHandDown` / `CatParamRightHandDown` 控制左右爪落下。v2 还为每个按键准备了键位图，并用一系列 ADR（0038–0042、0049、0050）统一键名词表。
- Windows 上部分按键收不到 release 事件，所以有 `autoReleaseDelay` 自动抬起；CapsLock 是锁存键，需要单独定时抬起。
- **没有字符浮出**，这部分要自己设计，见 [02 §5](02-core-techniques.md#5-打字与字符浮出f2)。

### 2.4 F3：摸头（VPet）

- 宠物配置文件 `vup.lps` 里写了矩形触摸区，例如 `touchhead:|px#159:|py#16:|sw#189:|sh#178:|`，`touchbody` 同理。
- 鼠标落在区域内会触发 `DisplayTouchHead()`，播放 `Touch_Head` 动画。动画分 A（开始）/ B（循环）/ C（结束）三段，每段还按心情状态（Nomal / ill / Happy）有不同变体。
- 帧动画就是一个文件夹的 PNG，文件名格式是 `名称_帧序号_毫秒.png`。这种做法简单、对美术友好，但**做不到连续跟随鼠标**，只能播放固定动画。
- Live2D 模型的通行做法是在 `model3.json` 里声明 `HitAreas`（如 `Head`、`Body`），运行时做命中测试，效果等价于 VPet 的矩形区域，但跟随网格变形更精确。

---

## 3. 各项目都会遇到的工程问题

| 问题 | BongoCat v1 (Tauri) | BongoCat v2 (Rust 原生) | WindowPet (Tauri) | VPet (WPF) |
| --- | --- | --- | --- | --- |
| 透明置顶窗口 | Tauri `transparent` + `macOSPrivateApi` | Win32 + DirectComposition；macOS 用 NSPanel | Tauri `transparent` | WPF `AllowsTransparency` |
| 透明区域点击穿透 | 整窗切换 `setIgnoreCursorEvents`，并提供「悬停隐藏」 | 穿透模式下 `WM_NCHITTEST` 返回 `HTTRANSPARENT` | 轮询光标、命中宠物时关闭穿透，切换有 50ms 防抖（切得太快会崩溃） | WPF 按像素命中 |
| 全局键鼠 | `rdev` | Raw Input / CGEventTap，并定期用 `CGEventSourceKeyState` 校正按下状态 | 无 | 无 |
| macOS 权限 | `tauri-plugin-macos-permissions` | 只申请「输入监控」，不申请「辅助功能」(ADR-0024) | — | — |
| Windows 管理员窗口 | 非管理员时提示 | 检测 `TokenElevation` 并提示：提权窗口在前台时，未提权进程收不到输入 | — | — |
| 多显示器 / DPI | macOS 乘 scaleFactor | 按屏幕边界约束 overlay 位置 (ADR-0045) | — | — |

---

## 4. 可以借鉴什么，不照搬什么

**借鉴：**

1. **BongoCat v2 的工程纪律**和本项目的规格驱动、测试驱动目标高度一致：76+ 篇 ADR、`AGENTS.md` 工作约定、强类型 `Command` / `InputEvent` / `RenderSnapshot`、可注入的单调时钟（不用墙上时间驱动动画）、明确的 shutdown 顺序、平台差异只放在 adapter 里。
2. **BongoCat v1 的 Web 渲染路线**：在 Tauri WebView 里用 PixiJS 渲染 Live2D，Rust 侧负责全局输入。这条路线已有大规模用户验证，适合首个版本。
3. **VPet 的分段动画（开始/循环/结束）和触摸区**模型，用来设计 F3。
4. **WindowPet 的穿透切换防抖**。

**不照搬：**

1. BongoCat v2 的纯 Rust 原生渲染器（双平台各写一套 D3D11/Metal 后端，还要自己实现 Live2D motion/physics 求值）。工作量非常大，他们的 Windows 渲染器到文档撰写时仍未完成实机验证（见 ADR-0003），不适合作为第一个版本。
2. VPet 的纯帧序列方案。它没法连续跟随鼠标，也只支持 Windows。

---

## 5. 来源

- BongoCat：<https://github.com/ayangweb/BongoCat>（本地浅克隆阅读：`Cargo.toml`、`AGENTS.md`、`docs/technical-design.md`、`docs/adr/0001|0003|0024`、`docs/cubism/cubism-sdk-source-and-license.md`；`pre-refactor-tauri` 分支的 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/src/core/device.rs`、`src/composables/useDevice.ts`、`src/composables/useModel.ts`）
- Bongo-Cat-Mver（BongoCat 的上游参考）：<https://github.com/MMmmmoko/Bongo-Cat-Mver>
- VPet：<https://github.com/LorisYounger/VPet>（本地阅读 `VPet-Simulator.Core/Display/Main.xaml.cs`、`Graph/GraphCore.cs`、`mod/0000_core/pet/vup.lps`）；Steam：<https://store.steampowered.com/app/1920960/VPet_Simulator/>
- WindowPet：<https://github.com/SeakMengs/WindowPet>（本地阅读 `src/scenes/manager.ts`、`src/PhaserWrapper.tsx`）
- Shimeji-ee：<https://github.com/gil/shimeji-ee>、<https://github.com/LavenderSnek/ShimejiEE-cross-platform>
- Oneko：<https://github.com/Sky-creates/Oneko>；mmar/Cat：<https://github.com/mmar/Cat>
- uDesktopMascot 报道：<https://forest.watch.impress.co.jp/docs/news/2045900.html>
- Kika：<https://github.com/MAX-786/kika>；DeskCat：<https://github.com/ppxinyue/DeskCat>；quochuydev/cat：<https://github.com/quochuydev/cat>；QimoBar：<https://github.com/Picrew/QimoBar>
- Bongo Cat Wayland 介绍：<https://dev.to/githubopensource/bongo-cat-takes-over-your-wayland-desktop-a-delightful-open-source-project-29m0>
