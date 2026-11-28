# 00 · 调研总结与路线建议

| 项 | 内容 |
| --- | --- |
| 日期 | 2026-11-28 |
| 范围 | 开源桌宠项目和技术栈、三个核心交互的实现方式、用照片还原形象的可行性、3D 自动生成路线 |
| 硬约束 | 同时支持 **Windows + macOS**；全程规格驱动和测试驱动；调研结论必须写成文档 |

---

## 1. 结论速览

1. **最接近需求的开源项目是 [BongoCat](https://github.com/ayangweb/BongoCat)**：Live2D 猫的眼睛和爪子跟随鼠标，每次按键触发对应动作，支持双平台。
   - v1 用 **Tauri 2 + Vue + PixiJS + Live2D Web + rdev**；
   - v2（2026）重写为纯 Rust 加原生 D3D11/Metal 渲染。
   - 它的 ADR 和工程纪律可以直接借鉴。详见 [01](01-open-source-landscape.md)。
2. **「摸头」的经典实现在 [VPet](https://github.com/LorisYounger/VPet)**：矩形触摸区，加上「开始 / 循环 / 结束」三段帧动画。
3. **用照片做写实还原受限很大**：
   - 打字、拨鼠标这类姿势照片里不存在；
   - 照片帧做不到连续跟随鼠标；
   - 几张照片的光照各不相同，还有胸背带遮挡；
   - 长毛边缘很难抠干净。

   推荐的做法是：**以照片为身份参考，先生成风格化形象，再分层做 2D 绑定**，验收标准是「身份特征清单」。详见 [03](03-photo-based-reconstruction.md)。
4. **3D 自动生成可行，但动画是最大缺口**。走、跑可以用预设，打字、蹭头、翻肚都得手工 K 帧。本机 8 GB 显存跑不动 TRELLIS.2 和 Hunyuan3D 2.1 的完整流程，要用云端服务。建议 3D 作为**第二阶段**，现在只在架构上留好接口，可以做一个限时 spike。详见 [04](04-3d-generation-pipeline.md)。

## 2. 路线（2026-11-28 经需求方确认，见 [clarifications](../clarifications.md)）

> 第 1 轮澄清之后有一处调整：需求方要求「尽量用 AI 生成」，所以绑定方式从「Live2D 优先」改为**自研分层参数绑定**（[ADR-0005](../adr/0005-self-built-layered-rig.md)），Live2D 和 iki 降为后备。

| 维度 | 决定 | 后备 | 依据 |
| --- | --- | --- | --- |
| 应用外壳 | Tauri 2（Rust + TS） | Electron | [ADR-0002](../adr/0002-app-shell.md) |
| 形象 | 照片 → Q 版 → 自研分层绑定（rig.json） | Live2D / iki；第二阶段做 3D | [ADR-0003](../adr/0003-pet-visual-route.md)、[ADR-0005](../adr/0005-self-built-layered-rig.md) |
| 打包 | CI 双平台出包；macOS arm64 用 ad-hoc 签名 | 自签名证书（固定签名身份） | [ADR-0006](../adr/0006-packaging-and-signing.md) |
| 交互架构 | 全局光标和键盘流 → 纯函数域层 → 渲染适配层 | — | [ADR-0004](../adr/0004-interaction-architecture.md) |
| 流程 | EARS 需求 + ADR + 追踪矩阵；Vitest、cargo test、fast-check；双平台 CI | Spec Kit / OpenSpec | [ADR-0001](../adr/0001-spec-and-test-driven-workflow.md)、[engineering-practices](../process/engineering-practices.md) |

## 3. 三个功能的实现要点

| 功能 | 要点 |
| --- | --- |
| **F1** 看向鼠标 + 拨鼠标 | Rust 以 60–120 Hz 轮询全局光标（两个平台都不需要权限）。头和眼的朝向按**相对猫头中心**计算；迷你鼠标用光标在屏幕上的**绝对位置**映射。眼、头、身体分层延迟，用临界阻尼弹簧平滑，呼吸用加法叠加 |
| **F2** 打字 + 字符浮出 | 全局键盘监听：macOS 需要「输入监控」权限；Windows 上管理员窗口在前台时收不到按键。按键位分配左右爪，忽略长按自动重复，用对象池管理浮出的键帽粒子。中文输入法下只能显示拼音字母。需要隐私模式 |
| **F3** 摸头 + 蹭 + 爱心 | 用全局光标流加头部命中区识别「抚摸」手势（轨迹长度或往复次数），**不依赖窗口事件**，所以点击穿透时也有效。蹭的动作是眯眼加头朝光标往复摆动，爱心有冷却；连续摸久了会翻肚皮（煤煤本来就爱翻肚） |

## 4. 主要风险

| 风险 | 缓解 |
| --- | --- |
| macOS 输入监控权限绑定代码签名，开发构建每次重新构建权限都会失效 | 开发构建也用稳定的签名证书；未授权时优雅降级 |
| Windows 和 macOS 的 WebView 渲染不一致；macOS 上没有 WebDriver E2E | 双平台 CI 加人工验收清单；Phase 0 spike 先验证 |
| 透明窗口的点击穿透只能整窗切换 | 轮询命中加去抖切换（参考 WindowPet）；在打包版上验证 |
| 杀毒软件把键盘钩子误报为键盘记录器 | 代码签名、离线运行、开源、写明隐私声明 |
| 美术资产是关键路径 | 尽早决定由谁制作（Q-3），补充照片素材（Q-10） |
| Live2D 许可（「可扩展应用」不在豁免内） | 不做导入第三方模型的功能 |

## 5. 下一步

见 [docs/README 的路线图](../README.md#路线图里程碑)：M0 脚手架、CI 和 Phase 0 spike → M1 状态机、F1、外壳 → M2 F3、F2 → M3 待机和正式美术 → M4 发布。美术流水线（[SPEC-006](../specs/006-art-assets/spec.md)）和代码并行推进。

## 6. 文档索引

| 文档 | 内容 |
| --- | --- |
| [01-open-source-landscape](01-open-source-landscape.md) | 开源项目对比，以及三个功能在源码里的实现方式 |
| [02-core-techniques](02-core-techniques.md) | 外壳选型、透明穿透、全局输入和权限、看向和灵动算法、性能预算 |
| [03-photo-based-reconstruction](03-photo-based-reconstruction.md) | 素材盘点、身份特征、三种照片方案和限制、推荐流程、许可证 |
| [04-3d-generation-pipeline](04-3d-generation-pipeline.md) | 3D 流程、工具和显存、动画缺口、与 2D 的对比 |
| [05-reference-media](05-reference-media.md) | 煤煤的照片和视频清单（20 张照片、3 段视频）及用途 |
| [文档中心](../README.md) | 宪章、规格、ADR、追踪矩阵的总入口 |
