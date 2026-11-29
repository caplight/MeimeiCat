# PROVENANCE · A 套「软萌厚涂」（`a-soft`）

REQ-ART-008：每个 AI 生成的资产都记录来源。详细参数（提示词、种子、遮罩、强度）在本地 `art/inbox/a-soft/*.provenance.json`，流程见 `docs/research/07-local-inpainting.md`。

## 参考与母版

| 资产 | 工具 / 模型 | 输入 | 日期 | 后处理 |
| --- | --- | --- | --- | --- |
| 风格候选 A-1 | ChatGPT（GPT-Image，网页端） | `art/prompts/01-style.md` 的 A 套提示词；参考板（煤煤的照片拼图，只在本地） | 2026-11-28 | — |
| 母版 `a-master.png` | ChatGPT 网页端 | A-1 + `art/prompts/02-a-soft-s2.md` 的 M1（缩小留边、去光晕） | 2026-11-29 | `tools/art/clean_master.py`：补眼睛高光被误抠的透明洞 |

## 部件（`parts/`）

| 部件 | 来源 | 做法 |
| --- | --- | --- |
| `tail`、`ear_l`、`ear_r`、`paw_l`、`paw_r` | 母版 | SAM 2.1（`facebook/sam2.1-hiera-large`，Apache-2.0）分割后抠出 |
| `body` | 母版 | 去掉头、前爪、尾巴；头后面纯色加噪点；爪子留下的洞从胸前拷贝真实的毛，SDXL 局部重绘（`diffusers/stable-diffusion-xl-1.0-inpainting-0.1`，CreativeML Open RAIL++-M）强度 0.3 融合 |
| `head` | 母版 | 去掉两只耳朵，耳根扩散填充（OpenCV Telea），不调模型 |
| `face_closed`、`face_happy`、`face_half`、`face_yawn` | 母版 + SDXL 局部重绘 | 草图引导（闭眼缝、上眼皮、张嘴）+ 强度 0.45–0.55，多种子挑选；闭眼和眯眼按需求方提供的真实闭眼照片修改过一次（clarifications N-8）。只取眼睛（和嘴）周围的羽化区域 |
| `props` | 母版 + SDXL 局部重绘 | 拿掉猫；键帽从右边三格外拷贝；桌沿上沿拟合补全；SDXL 强度 0.45；抹掉模型加的鼠标线；去掉铺底绿色的渗边；鼠标下的垫子只用扩散填充 |
| `mouse` | ChatGPT 网页端（需求方生成的「右爪悬空」图） | `tools/art/align.py` 对齐到母版（SIFT + RANSAC，残差约 1.5 px），SAM 抠出 |
| `paw_l_up`、`paw_r_up`、`paw_r_down` | ChatGPT 网页端（需求方按 P1–P3 提示词生成） | 对齐后 SAM 分割；右爪连同前腿取出，与身体交界羽化（`tools/art/pose_layers.py`）。`paw_l_up` 暂未在 rig 中使用 |

导出：`tools/art/export_skin.py`（裁到不透明区域，`parts.json` 记录位置）。所有模型都在本机 RTX 4060 Ti 上离线运行；生成过程中没有上传任何照片。
