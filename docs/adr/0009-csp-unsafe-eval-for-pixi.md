# ADR-0009: CSP 的 script-src 放开 'unsafe-eval'，供 Pixi v8 生成着色器同步代码

- 状态：Accepted（2026-12-01 补充后续说明，见文末）
- 日期：2026-11-30
- 决策者：Claude（实现），需求方（macOS 实机验证）
- 关联需求：REQ-SHELL-001（透明窗口显示煤煤）、宪章 II（隐私与安全）；TASKS-001 T001-27、T001-28

## 背景

正式版的 CSP 原来是 `default-src 'self'`，不允许 `eval`。Pixi v8 初始化渲染器时会检查能否 `eval`（它用 `new Function` 生成着色器 uniform 同步代码），不能就抛错，所以正式版窗口一片透明（T001-27）。`tauri dev` 走 Vite 服务器，不受这个 CSP 约束，所以开发时没有暴露。

第一次修复引入了 Pixi 官方的 `pixi.js/unsafe-eval`（用静态函数代替生成的代码）。在 Windows（WebView2）上正常，但在需求方的 macOS（WebKit）上只画得出第一帧（「闪一下就不见」）。诊断（T001-28）确认了：

- 窗口可见、位置正确，前端 60 fps 在渲染，页面可见，无 WebGL 上下文丢失；
- DOM 元素能显示，不透明画布的白底能显示，所以系统合成层正常；
- 场景树可见、透明度 1、边界和参数都正常；
- **但让 Pixi 把场景单独渲染一遍（`extract`），结果也是全透明**。

结论：问题在 Pixi 的渲染过程本身。时间线也吻合：引入静态替代品之前是「完全不显示」，引入之后才变成「第一帧之后不显示」。

## 决策

1. CSP 改为 `default-src 'self'; script-src 'self' 'unsafe-eval'; …`：**只对脚本**放开 `eval`，其余指令不变。
2. 不再默认引入 `pixi.js/unsafe-eval`。保留诊断开关 `MEIMEI_DIAG=polyfill`，可以动态加载它，对照验证因果。
3. 回归测试 `src/app/csp.spec.ts`：`script-src` 必须恰好是 `'self' 'unsafe-eval'`；CSP 里除本地 IPC 外不能有任何远程来源；入口不能静态引入静态替代品。

## 安全评估

| 风险 | 本项目的情况 |
| --- | --- |
| `eval` 让注入的字符串变成代码 | 不加载任何远程页面或脚本（`script-src 'self'`）；不渲染用户提供的 HTML；按键内容不进入 DOM（只有物理键名，用于键帽文字，通过 Pixi Text 绘制） |
| 远程资源 | CSP 只允许本地 IPC（`connect-src ipc: http://ipc.localhost`），没有任何网络来源 |
| 分发范围 | 只自己用（Q-6），不上架 |

结论：放开脚本 `eval` 的实际攻击面很小，换来的是正确的渲染。

## 备选方案

| 方案 | 未选原因 |
| --- | --- |
| 继续用 `pixi.js/unsafe-eval` | macOS WebKit 上只画第一帧 |
| 修改 Pixi 或给它打补丁 | 维护成本高，升级时容易丢 |
| 换渲染库 | 代价远大于收益 |
| 只在 macOS 放开 | Tauri 的 CSP 是统一配置；分平台维护两份更容易出错 |

## 后果

- ✅ 两个平台都用 Pixi 原生的代码生成路径，和开发模式一致（开发模式本来就不受 CSP 约束）。
- ⚠️ 如果以后加载外部内容，必须重新评估本 ADR。
- 🔁 **重新评估条件**：Pixi 修复了静态替代品在 WebKit 上的问题（可以用 `MEIMEI_DIAG=polyfill` 验证），就恢复为不允许 `eval`。

## 后续说明（2026-12-01）

继续排查后查明，macOS 上 A 套不显示的**真正原因是贴图加载方式**：部件 PNG 通过 `tauri://` 自定义协议按文件 URL 加载时，WebKit 把它当作跨源图片，上传到 GPU 后全透明。占位形象是矢量图形，不受影响；所谓「闪一下」是 A 套加载完成前先显示的占位形象。修复后部件 PNG 一律以 data URL 内嵌（T001-28）。

因此本 ADR 背景中「静态替代品只画得出第一帧」的推断**不成立**。但放开 `script-src 'unsafe-eval'` 本身仍然成立：Pixi v8 原生路径需要 eval，而第一个问题（T001-27，没有 eval 时 Pixi 初始化直接抛错）是确实存在的。是否改回「CSP 不放开 eval + 静态替代品」，可以用诊断开关 `MEIMEI_DIAG=polyfill` 在 macOS 上验证：如果它也能正常显示 A 套，就可以恢复更严格的 CSP。

