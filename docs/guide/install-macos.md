# macOS 安装与测试指南（Apple Silicon）

> 对应 REQ-REL-014、ADR-0006。应用使用 ad-hoc 签名、未经公证，所以第一次打开需要手动放行。

## 1. 下载测试包

1. 打开 <https://github.com/caplight/MeimeiCat/actions/workflows/test-build.yml>（需要登录 GitHub）。
2. 点最新一次成功（绿色 ✓）的运行 → 页面底部 **Artifacts** → 下载 `MeimeiCat-macOS-<提交号>`。
3. 解压得到 `MeimeiCat_<版本>_aarch64.dmg`。

## 2. 安装

1. 双击 dmg，把 **MeimeiCat** 拖进「应用程序」。
2. 打开「终端」，执行一次（去掉浏览器下载带来的隔离属性，否则会提示「已损坏」或「无法验证开发者」）：
   ```
   xattr -dr com.apple.quarantine /Applications/MeimeiCat.app
   ```
   不想用终端：先双击打开一次 → 系统拦截后，到「系统设置 → 隐私与安全性」底部点 **仍要打开**。
3. 从「应用程序」打开 MeimeiCat。

## 3. Phase 0 验证清单（当前测试包）

当前测试包是**技术验证版**：画面是几何形状的占位猫，左上角有一行调试信息。请逐项试一下，把结果（✅/❌ + 截图）发给我：

| # | 操作 | 预期 |
| --- | --- | --- |
| M1 | 启动后看桌面 | 占位猫出现在屏幕左上区域；**猫以外的区域是透明的**（能看到后面的窗口和桌面） |
| M2 | 打开「备忘录」，点进去开始打字，然后把鼠标移到猫身上 | 左上角调试信息由「穿透: 是」变为「穿透: 否」；继续打字，**文字仍然进入备忘录**（没有被抢焦点） |
| M3 | 在猫旁边的透明区域点击 | 点击落到后面的窗口上 |
| M4 | 按住猫身拖动 | 窗口跟着移动 |
| M5 | 鼠标绕着猫转 | 蓝色瞳孔跟着鼠标转 |
| M6 | 切到其他桌面空间（三指左右滑），或者打开一个全屏应用 | 记录猫是否仍然可见（目前未专门处理，只用于摸底） |
| M7 | 看程序坞（Dock）和 ⌘+Tab | 记录是否出现 MeimeiCat 图标（目前未专门隐藏，只用于摸底） |

退出：现在还没有托盘菜单，请用「活动监视器」结束 MeimeiCat，或在终端执行 `pkill -f MeimeiCat.app`。

## 4. 以后每次更新

ad-hoc 签名在每次构建后都会变化。等到有键盘功能（F2）以后，更新到新版本就需要到「系统设置 → 隐私与安全性 → 输入监控」里删掉旧的 MeimeiCat，再重新授权（ADR-0006）。

## 出问题时：诊断日志

煤煤会把启动信息（窗口位置和大小、显示器工作区、缩放）和前端异常写到：

```
~/Library/Logs/com.caplight.meimeicat/meimei.log
```

日志里**不记录任何按键**。遇到「看不到煤煤」之类的问题，把这个文件发给 Claude 即可：

```bash
open ~/Library/Logs/com.caplight.meimeicat/
```

> 2026-11-29 修复：0.1.0 早期的测试包在 macOS（以及 Windows 正式版）上窗口一片透明，原因是 Pixi 需要 `unsafe-eval` 而 CSP 不允许（T001-27）。请使用该日期之后 `art/a-soft` 或 `main` 分支的测试包。

## 排查「程序在画、屏幕上看不到」：诊断实验开关（T001-28）

用环境变量 `MEIMEI_DIAG` 从终端启动（可以用逗号组合多个开关），每次试完退出煤煤再试下一个：

```bash
pkill -f MeimeiCat.app
MEIMEI_DIAG=dom /Applications/MeimeiCat.app/Contents/MacOS/MeimeiCat
```

| 开关 | 作用 | 看到什么说明什么 |
| --- | --- | --- |
| `dom` | 左上角画一个红色方块「DOM 可见」（不经过 WebGL） | 红块能看到 → 网页能上屏，问题在 WebGL 画布；也看不到 → 整个网页都没上屏 |
| `canvas` | Pixi 改用 Canvas 2D 渲染 | 能看到煤煤 → WebGL 合成的问题 |
| `preserve` | WebGL 保留绘图缓冲 | 能看到 → WebKit 提前取画布纹理的问题 |
| `opaque` | 画布用不透明白底 | 能看到白底 → 透明合成的问题 |
| `noclick` | 不开启点击穿透 | 能看到 → 和「忽略鼠标事件」有关 |
| `devtools` | 打开网页检查器 | 需要时用 |
| `polyfill` | 改用 `pixi.js/unsafe-eval` 静态着色器同步（ADR-0009 对照实验） | 加上它煤煤又消失 → 确认是静态替代品的问题 |
| `nomip` | 形象贴图不生成 mipmap | 加上它 A 套能显示 → mipmap 的问题 |
| `bitmap` | 贴图改用 createImageBitmap 解码 | 加上它能显示 → 图片解码方式的问题 |
| `inline` | 贴图内嵌为 data URL，不经 tauri:// 协议加载 | 加上它能显示 → 自定义协议的问题 |

可执行文件的名字以 `ls /Applications/MeimeiCat.app/Contents/MacOS/` 为准。每次的结果和日志里的「诊断开关」一行一起发给 Claude。

