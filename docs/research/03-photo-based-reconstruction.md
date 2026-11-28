# 03 · 用煤煤照片还原形象：方案、流程与限制

| 项 | 内容 |
| --- | --- |
| 状态 | 完成（v1） |
| 日期 | 2026-11-28 |
| 关联 | [04-3d-generation-pipeline](04-3d-generation-pipeline.md) · [ADR-0003](../adr/0003-pet-visual-route.md) |
| 后续 | 2026-11-28 需求方确认采用 Q 版 2D，并要求「尽量 AI 生成」。因此本文 §3 第 ⑤ 步的绑定工具改为**自研分层绑定**（[ADR-0005](../adr/0005-self-built-layered-rig.md)），完整流水线见 [SPEC-006](../specs/006-art-assets/plan.md)。素材已补充，最新清单见 [05-reference-media](05-reference-media.md) |

---

## 1. 现有素材盘点（第 1 轮，6 张照片 + 1 段视频；最新清单见 05）

| 文件 | 尺寸 | 内容 | 可用于 |
| --- | --- | --- | --- |
| `2153f7fa…jpg` | 4032×3024（EXIF 旋转后为竖图） | 草地上**正面坐姿**，双眼清晰，戴灰色胸背带 | ⭐ 正脸、配色、眼睛的主参考 |
| `f4c3fb37…jpg` | 5712×4284（EXIF 旋转后为竖图） | 站在石头上，**侧身抬头**，戴胸背带 | ⭐ 侧面轮廓、体型、尾巴 |
| `0c26f35c…jpg` | 4284×5712 | 黄昏草地上**朝镜头走来**，猫在画面里很小 | 步态、正面全身 |
| `193c422d…jpg` | 1080×1920 | 木地板上**俯拍翻肚**，四肢伸展 | 翻肚动作（F3 升级反应）、腹部白毛 |
| `8b0c9a67…jpg` | 4032×3024（EXIF 旋转后为竖图） | 在吊床里**团着睡**，眯眼 | 睡姿、闭眼表情 |
| `adabb9da…jpg` | 4032×3024 | 地上**侧躺睡觉**，逗猫棒入镜 | 睡姿、慵懒姿态 |
| `47e31b07…_raw.mp4` | 544×960，30 fps，8.2 s，HEVC | 手持跟拍**草地上行走**，戴胸背带，有运动模糊 | 步态和尾巴摆动参考；分辨率低，不适合做重建 |

### 1.1 煤煤的「身份特征」（形象还原的验收要点）

后续风格化以后，只要保住下面这些特征，就能「一眼认出是煤煤」：

1. **蓝色眼睛**，杏仁形，眼神温和；
2. 布偶猫**重点色**：脸部面具、耳朵、尾巴是灰蓝或丁香色，身体浅一些，带暖灰调；
3. **白色下巴和胸前白围兜**，四只**白手套**（白爪）；
4. 长毛、**蓬松大尾巴**，颈部有一圈毛领；
5. 圆脸，脸颊毛蓬；
6. 性格线索：爱翻肚皮、团起来睡、外出时好奇抬头张望。

> 胸背带不是她的身份特征。所有生成环节都要**去掉胸背带**。

---

## 2. 可选方案

### 方案 A：写实「2.5D 照片木偶」（直接切照片 + 网格变形）

流程：正面照 → 抠图 → 拆层（头、耳、眼、身体、尾巴、前爪）→ 用 AI 补全被遮挡的部分 → 在 Live2D/Rive 里做网格变形绑定。

| 能做到 | 做不到或代价高 |
| --- | --- |
| 小角度转头（大约 ±15–20°），眼球跟随，眨眼（眼皮层要另外绘制或生成） | 转头超过约 20° 时，看不见的那一侧需要「脑补」，会明显拉伸变形 |
| 写实感强，像「真的煤煤」 | **猫不会打字**，「爪子按键盘」「爪子拨鼠标」这类姿势照片里都没有，只能生成或手绘 |
|  | 每张照片的光照都不同（夕阳、室内、阴天），**不同姿势拼在一起会不协调** |
|  | 胸背带挡住了胸口和颈部，要靠 inpainting 修补 |
|  | 长毛边缘抠图很难：透明窗口叠在任意壁纸上，毛边容易出现光晕或锯齿 |
|  | 写实的猫做出拟人的「打字」动作，容易落入恐怖谷 |

### 方案 B：写实「预渲染帧」（AI 图生视频 → 抽帧）

流程：照片 → 图生视频模型（如可灵、Wan、Seedance、Veo）生成眨眼、甩尾、蹭头等短片 → 逐帧抠图 → 精灵序列。
「看向鼠标」用 **LivePortrait 的 animals 模式**（专门针对猫狗微调过）**预先离线生成**一个头部朝向网格，例如 7×5 个 yaw/pitch 组合的帧图集，运行时在相邻帧之间做插值或交叉淡化。

| 优点 | 限制 |
| --- | --- |
| 最写实，毛发细节好 | **做不到真正连续跟随鼠标**，只能用离散网格近似，网格越密，资源越大 |
| 不需要学绑骨 | 生成视频时**身份会漂移**：花纹、眼睛颜色可能变；动作幅度越大越容易崩，所以只适合眨眼、甩尾这类小动作 |
|  | LivePortrait animals 模式依赖的 **X-Pose 只允许非商业科研用途**；动物模式**不支持 macOS**，生成要在 Windows/Linux + NVIDIA GPU 上离线完成（本机 RTX 4060 Ti 可以跑） |
|  | 「打字」「拨鼠标」这类姿势生成成功率很低 |
|  | 每一帧都要抠图，长毛边缘问题同方案 A |

### 方案 C（**推荐**）：照片 → 风格化（Q 版或插画）形象 → 分层 2D 绑定

流程：照片 → 用 AI 生成**保留身份特征**的风格化设定图（正面、侧面、表情、关键姿势，**去掉胸背带**）→ 拆层 → 在 Live2D Cubism 或 Rive 里绑定参数。

| 优点 | 代价 |
| --- | --- |
| 风格统一：所有姿势都出自同一套设定，不会出现光照不一致 | 不是「照片级」，而是「一眼认出是煤煤」的卡通形象 |
| 打字、拨鼠标、蹭头、翻肚这些姿势都可以**画出来** | 绑骨需要学 Cubism/Rive，或者约稿画师 |
| 参数化驱动，**连续跟随鼠标**，转头角度可以更大（±30°） | 想用 AI 自动拆层和自动绑定，工具还很早期（见 §4） |
| 桌宠显示尺寸只有约 200–350 px，照片细节本来就看不清，辨识度主要靠 §1.1 的特征 |  |
| 与 BongoCat 生态相同（Live2D），可以参考成熟的实现 |  |

---

## 3. 推荐流程（方案 C）详细步骤

```
① 参考整理    选出正面、侧面、睡姿、翻肚四张照片，标注身份特征（§1.1）
      │
② 风格探索    用图像模型（GPT-Image / Gemini 图像 / Flux Kontext 等支持参考图的模型）
      │       生成 3–5 种风格候选 → 需求方选定
      │       ⚠ 想让各姿势保持一致，可以选：
      │         (a) 每次都附同一张定稿设定图作为参考；或
      │         (b) 用 15–30 张煤煤照片训练 LoRA（目前只有 6 张照片，**不够**）
      │
③ 设定图定稿  正面中立坐姿（桌前，面前有迷你键盘和鼠标）+ 表情表（睁眼、闭眼、开心 ^ ^、困）
      │       + 关键姿势：按键（左/右爪）、蹭头、翻肚、睡觉
      │
④ 拆层       头、左右耳、眼白/虹膜/高光/上下眼皮（左右各一套）、口鼻、脸颊毛、颈毛领、身体、
      │       左右前爪、尾巴，以及道具（键盘、鼠标）。被遮挡的部分要补画
      │       工具：Photoshop/Krita 手工拆分；或用 See-through 这类分层分解服务先粗拆，再手修
      │
⑤ 绑定       Cubism Editor（或 Rive）：
      │       参数 ParamAngleX/Y/Z、ParamEyeBallX/Y、ParamEyeLOpen/ROpen、ParamBodyAngleX、
      │       ParamBreath、PawL/PawR（按下）、PawMouseX/Y（拨鼠标）、EarTwitch、Happy；
      │       physics：尾巴、耳朵、毛领；HitAreas：Head、Body
      │
⑥ 动作       motion：idle、打哈欠、舔爪、伸懒腰、翻肚、入睡、醒来
      │
⑦ 交付与测试  模型文件进仓库 assets/，作为测试 fixture：参数清单契约测试（模型必须包含规格要求的参数和 HitArea）
```

### 3.1 关于「全自动」的现实预期

- 截至调研时，**没有成熟工具能把一张真实照片直接变成成品 Live2D `.moc3`**。
- iki（MIT，自带 AI 自动绑定，导出开放的 JSON 格式，而且有 Claude Code 插件）、Rev2D、imagelive2d（依赖 See-through 服务）、Stretchy Studio 都**很早期**。arXiv 论文 Bunraku 能把单张插画转成 Live2D，但没有确认代码开源。
- 现实做法是：**AI 负责约 60–70%**（风格化、设定图、粗拆层），**人工负责约 30–40%**（修层、绑定、调参数）。iki 值得在实现前做一次 1–2 天的 spike 评估。

---

## 4. 许可证与成本

| 项 | 说明 |
| --- | --- |
| Live2D Cubism SDK | 开发期免费。发布时，**个人和年营收低于 1000 万日元的小规模主体豁免**，**但「可扩展应用」（Expandable Application，例如允许用户导入任意模型）不在豁免内**。只放煤煤一个模型不属于可扩展应用。Cubism Core 是专有二进制，必须按官方原样分发；Framework 用的是 Live2D Open Software License，不是 MIT。CI 不能代替人勾选下载协议去自动下载 SDK |
| Cubism Editor | 有免费版（功能和数量有限制）和付费 PRO 版。具体限制以官网为准 |
| Rive | 运行时 MIT 开源；编辑器是 SaaS，按套餐收费，导出限制需要核实 |
| AI 生成 | 商用权益取决于所用服务的条款；LivePortrait 动物模式依赖的 X-Pose 只限非商业用途 |
| 约稿 | 国内平台（如米画师）可以约 Live2D 模型师，价格和工期差异大，需要单独询价 |

---

## 5. 结论

- **只用照片做写实还原**能做出「像」的效果，但存在三条硬限制：猫的关键交互姿势（打字、拨鼠标）照片里不存在；做不到连续跟随鼠标；光照和胸背带导致不同姿势之间不一致。所以**不建议作为主方案**。
- **推荐方案 C**：用照片做身份参考，风格化以后再分层绑定。验收标准是 §1.1 的身份特征清单。
- 写实路线（方案 B）可以作为**后期彩蛋**或研究性 spike，不进 MVP。
- **建议补充素材**：15–30 张不戴胸背带、光线均匀的照片（正脸特写、左右侧面、背面、坐姿、趴姿），再加几段短视频（舔爪、蹭人、伸懒腰、甩尾），用于 LoRA 训练和动作参考。

---

## 6. 来源

- iki：<https://github.com/zeikar/iki>、<https://zeikar.dev/projects/iki/>
- Rev2D：<https://github.com/RevStudio/Rev2D>
- imagelive2d：<https://github.com/giantiensinh/imagelive2d>
- MintoAI AutoRig：<https://github.com/MintoAI-Labs/AutoRig>
- Bunraku（arXiv）：<https://arxiv.org/pdf/2607.27348>
- Stretchy Studio 报道：<https://theneuralfeed.com/article/free-open-source-tool-to-instantly-rig-and-animate-your-illustrations-also-with-/keDvmX9L>
- LivePortrait：<https://huggingface.co/KwaiVGI/LivePortrait>、<https://raw.githubusercontent.com/KlingTeam/LivePortrait/main/readme.md>
- Live2D SDK 许可：<https://www.live2d.com/en/sdk/license/>、帮助中心 <https://help.live2d.com/en/?p=2172>
- Live2D 专有软件许可协议：<https://live2d.com/eula/live2d-proprietary-software-license-agreement_en.html>
- AI 精灵表与图生视频流程（厂商博客，结论未经独立验证）：<https://www.seeles.ai/resources/blogs/how-to-create-sprite-sheets-with-ai>、<https://www.capcut.com/create/pet-photo-to-video>、<https://pypi.org/project/sprite-animator/0.2.0/>
- Rive 与 Spine 对比（厂商页面）：<https://rive.app/rive-vs-spine>
