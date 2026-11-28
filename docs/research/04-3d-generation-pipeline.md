# 04 · 3D 自动生成煤煤：流程、工具与限制

| 项 | 内容 |
| --- | --- |
| 状态 | 完成（v1） |
| 日期 | 2026-11-28 |
| 本机条件 | NVIDIA RTX 4060 Ti **8 GB 显存**（已用 `nvidia-smi` 确认）；Python 3.12、Node 22 |
| 关联 | [03-photo-based-reconstruction](03-photo-based-reconstruction.md) · [ADR-0003](../adr/0003-pet-visual-route.md) |

---

## 1. 3D 带来什么，代价是什么

| 3D 的收益 | 3D 的代价 |
| --- | --- |
| 头和眼看向任意方向，用骨骼 look-at **程序化实现**，不需要逐角度绘制 | 四足动物的动画**没有 Mixamo 这样的现成动作库**，「敲键盘」「蹭头」「翻肚」都得手工 K 帧 |
| 光照统一，换角度不会穿帮 | AI 生成的长毛常是「黏土感」；真实毛发要用 shell/fin 着色器，GPU 开销大 |
| 一套模型可以产出任意姿势 | 自动绑骨对四足动物、尾巴、耳朵的效果不稳定，**要在 Blender 里返工** |
| 将来可以扩展到 AR、多角度展示 | 透明置顶窗口里常驻跑 3D，GPU 和电量占用比 2D 高 |

---

## 2. 推荐流程

```
① 多视图参考   照片 → 风格化（或写实）煤煤，**去胸背带**，用「绑骨友好」的姿势：
      │        四腿直立、尾巴伸直、嘴闭、眼睁 → 正面/侧面/背面/3/4 视图
      │
② 图生 3D      见 §3 工具对比（本机 8 GB 显存有限，建议用云端服务）
      │
③ Blender 清理  减面到约 8k–30k 三角面；修 UV；**眼球拆成独立网格**（方便 look-at），
      │        或者用 UV 偏移；去掉烘焙进贴图的光照；贴图 1–2K
      │
④ 自动绑骨      UniRig（本地，MIT）/ Tripo 绑骨（云端）/ Blender Rigify 四足模板（半手工）
      │        骨骼命名按规格：spine 链、neck、head、ear_L/R、tail 链（6–8 节）、四条腿
      │        之后修权重
      │
⑤ 动画         云端预设：走、跑、待机（有限）
      │        Blender 手工 K 帧：打字（坐姿、左右爪交替）、蹭、翻肚、睡觉
      │        运行时程序化：look-at（head/neck 骨骼 + 弹簧）、呼吸、尾巴和耳朵用 spring bone
      │        眨眼和表情用 morph target（blendshape）
      │
⑥ 导出         glTF 2.0 / GLB（多个动画 clip + morph targets），用 meshopt/Draco 压网格，用 KTX2 压贴图
      │        ⚠ VRM 规范要求人形骨骼，**不适用于猫**；spring bone 可以借鉴它的思路自己实现
      │
⑦ 运行时       three.js（运行在 Tauri WebView 里，WebGL2）：AnimationMixer 播 clip，叠加层做程序化 look-at；
               透明画布（alpha + premultipliedAlpha）；卡通或描边着色可以掩盖毛发短板；限制帧率
               命中测试：头部碰撞球投影到屏幕 → 交给同一套域层命中逻辑
```

---

## 3. 图生 3D 工具对比

| 工具 | 类型 | 许可证 | 显存 / 平台 | 备注 |
| --- | --- | --- | --- | --- |
| **TRELLIS.2**（Microsoft，4B） | 开源 | MIT | 512³ 分辨率至少约 16 GB，常见说法是推荐 24 GB+，官方环境是 Linux；社区有 ComfyUI 版和 GGUF 低显存版 | 输出带 PBR 贴图的 GLB；有论文指出它在复杂输入上鲁棒性不足 |
| **Hunyuan3D 2.1**（腾讯） | 开源 | Tencent Hunyuan Community License（**不覆盖欧盟、英国、韩国**，还有其他条件） | 只生成形状约 10 GB；带贴图的完整流程约 29 GB；`2mini` 只生成形状约 6 GB | 最新版 2.5/3.0 据报道没有完全开源 |
| Tripo / Meshy / Rodin | 商业云服务 | 按套餐，商用权益看条款 | 无需本地 GPU | 一站式完成生成、重拓扑和自动绑骨；据称 Tripo 自 2026-02 起支持四足动物绑骨 |
| UniRig（VAST，SIGGRAPH 2025） | 开源绑骨 | MIT | 本地，需要较大显存 | 支持四足动物和尾巴；输入 glb/obj/fbx |

**本机建议**：8 GB 显存跑不了 TRELLIS.2 和 Hunyuan3D 2.1 的完整流程，本地最多跑 Hunyuan3D-2mini 生成形状，或者 TRELLIS.2 的 GGUF 低分辨率版本。**做 3D spike 时建议直接用云端服务**（Tripo、Meshy 或 Hugging Face Spaces），先验证效果再决定是否投入。

> 这些显存数字来自二手资料和社区报告，相互之间有出入。正式使用前请核对官方仓库和模型卡。

---

## 4. 动画是 3D 路线的最大缺口

| 动作 | 来源 |
| --- | --- |
| 看向鼠标 | ✅ 运行时程序化（head/neck 骨骼加角度限制，再加临界阻尼弹簧） |
| 呼吸、尾巴、耳朵 | ✅ 运行时程序化（spring bone 或 noise） |
| 眨眼、开心眯眼 | ✅ 用 morph target，需要在建模阶段做好 |
| 走、跑、待机 | 🟡 云端四足预设，质量参差 |
| **打字（坐在桌前，左右爪交替按键）** | ❌ 必须手工 K 帧，大约需要「左爪按、右爪按、双爪」3–5 个短 clip，运行时混合 |
| **蹭头** | 🟡 程序化（头部朝光标方向往复摆动），再配合一个短 clip |
| 翻肚、睡觉、伸懒腰 | ❌ 手工 K 帧 |
| AI 文本生成四足动作 | 研究阶段，不能用于生产 |

---

## 5. 从视频神经重建（不推荐）

BANMo（CVPR 2022）、Animal Avatars（ECCV 2024）、4D-Animal 这类方法能从多段日常视频重建可动画的猫，但存在三个问题：

1. 需要**很多段**多角度视频，现有的这 1 段 8 s 手持视频远远不够；
2. 输出是神经场或高斯表示，难以在 WebView 里低开销地实时渲染；
3. 工程化程度低。

所以只作为了解，不进入路线图。

---

## 6. 2D 方案 C 与 3D 方案对比

| 维度 | 2D 分层绑定（方案 C） | 3D 风格化 |
| --- | --- | --- |
| 资产制作 | 中高（拆层 + 绑定是手工活） | 模型生成中等；**动画高** |
| 运行时复杂度 | 中 | 中高（着色、透明抗锯齿、GPU 预算） |
| 「灵动」上限 | 高（Live2D 物理效果很成熟） | 高（程序化动画自由度大） |
| 辨识度（像不像煤煤） | 高 | 风格化时高；写实时毛发显得假，辨识度反而下降 |
| 常驻开销 | 低 | 中 |
| 可参考的开源项目 | BongoCat（同类玩法） | uDesktopMascot（人形 VRM，不是四足） |

**结论**：3D 作为**第二阶段**的选项。现在先在架构上留好 `PetRenderer` 抽象（见 [ADR-0003](../adr/0003-pet-visual-route.md)），可以并行做一个「云端生成 + UniRig + three.js」的限时 spike（建议 2–3 天）验证可行性，不阻塞 MVP。

---

## 7. 来源

- 图生 3D 对比（多为厂商或博客，未经独立验证）：<https://app.cinevva.com/guides/ai-3d-model-generators>、<https://www.vitalify.asia/en/blog/ai-image-to-3d-generators-comparison>、<https://the3dai.com/best-image-to-3d-ai>、<https://builderai.tools/blog/single-image-to-3d-model-pipeline-2026>、<https://www.pixazo.ai/blog/best-open-source-3d-model-generation-apis>
- TRELLIS.2：<https://app.cinevva.com/news/2026-03-20-trellis-2-microsoft-open-source-3d>、<https://github.com/visualbruno/ComfyUI-Trellis2>、<https://huggingface.co/ChrisColeTech/TRELLIS.2-4B-GGUF>、<https://www.codesota.com/news/trellis-2-3d-generation>
- Hunyuan3D：<https://github.com/Tencent/Hunyuan3D-2>、<https://raw.githubusercontent.com/Tencent-Hunyuan/Hunyuan3D-2.1/main/README.md>、<https://codersera.com/blog/set-up-hunyuan3d-2-on-windows-a-step-by-step-guide/>、<https://deepwiki.com/Tencent/Hunyuan3D-2/2-getting-started>
- 论文：AssetGen <https://arxiv.org/pdf/2605.26137>、BTC3D <https://arxiv.org/pdf/2609.39709>
- UniRig：<https://arxiv.org/html/2504.12451v1>；动物绑骨工具对比：<https://afk.ai/best-auto-riggers-for-animals>、<https://app.cinevva.com/guides/ai-asset-generators-games>、<https://app.cinevva.com/guides/automatic-rigging-explained>
- BANMo：<https://banmo-www.github.io>、<https://arxiv.org/abs/2112.12761v3>；Animal Avatars：<https://arxiv.org/abs/2403.17103>；4D-Animal：<https://arxiv.org/html/2507.10437v1>
- uDesktopMascot：<https://forest.watch.impress.co.jp/docs/news/2045900.html>
