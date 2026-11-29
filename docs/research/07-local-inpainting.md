# 07 · 本地局部重绘管线（S2 变体与拆层底图）

| 项 | 内容 |
| --- | --- |
| 日期 | 2026-11-29 |
| 关联 | SPEC-006 plan S2/S3；TASKS-006 T006-21、T006-23；clarifications 第 4 轮 N-7 |
| 代码 | `tools/art/inpaint_core.py`（纯函数，有单元测试）、`tools/art/inpaint.py`（调用模型） |
| 配方 | `art/recipes/<skinId>-s2.json` |

## 1. 为什么要本地局部重绘

S2 需要以母版为底，做 11 张变体：4 种表情、3 种爪子、4 张拆层底图。用 ChatGPT 网页端做这些图有两个问题：

1. **每次都重画整张图**：即使提示词写了「其他不变」，猫的轮廓、毛发和道具位置也会有几像素到几十像素的漂移，后面要逐张对齐，还会残留细微差异，拼层时容易出现接缝。
2. **全靠手动**：上传、粘贴、下载、改名都要需求方来做，没法批量换种子，也不方便留下来源记录（REQ-ART-008）。

这些变体本质上都是「只改一小块」。用**遮罩局部重绘**，遮罩以外的像素和母版**逐字节相同**，天然对齐。

## 2. 方案对比

| 方案 | 一致性 | 成本 | 自动化 | 结论 |
| --- | --- | --- | --- | --- |
| ChatGPT 网页端 | 画风最稳，但整张漂移 | 无额外费用 | 手动 | 用于需要整体改动的图（M1 留边去光晕） |
| OpenAI 图像 API（带遮罩编辑） | 好 | 按张计费，要 API Key | 可脚本化 | 备选；需求方需开通 Key |
| **本地 SDXL 局部重绘**（diffusers） | 遮罩外完全不变；遮罩内画风靠上下文延续 | 免费，离线 | 可脚本化、可复现 | **采用**（需求方 2026-11-29 同意） |
| 本地 ComfyUI | 同上 | 免费 | 以图形界面为主，脚本化要走 API | 不采用：多一层服务，不利于测试和记录来源 |

Claude 本身不能生成位图，Anthropic 也没有图像生成模型；Claude 负责提示词、遮罩配方、脚本和后处理。

## 3. 选型

| 组件 | 选择 | 许可 | 说明 |
| --- | --- | --- | --- |
| 推理库 | Hugging Face `diffusers` | Apache-2.0 | 纯 Python 脚本调用，参数全部可记录 |
| 模型 | `diffusers/stable-diffusion-xl-1.0-inpainting-0.1`（fp16） | CreativeML Open RAIL++-M | SDXL 专用局部重绘模型，约 7 GB |
| VAE | `madebyollin/sdxl-vae-fp16-fix` | MIT | 避免 SDXL 原版 VAE 在 fp16 下出现 NaN（黑图） |
| 显存策略 | `enable_model_cpu_offload()` | — | 4060 Ti 8 GB 够用：各组件按需搬上 GPU |

## 4. 算法（`inpaint_core.py`）

1. **掩码**：配方里用矩形、椭圆、多边形描述要改的区域（可以做减法），坐标是母版像素。
2. **外扩**：交给模型的区域 = 掩码外扩 2×羽化半径；拼回用的羽化掩码在掩码内为 1，外扩区内平滑过渡，外扩区外严格为 0。
3. **裁剪放大**：只裁出掩码附近（外扩 `pad`，最短边不少于 `minSide`），缩放到约 1 MP 再交给 SDXL。眼睛这类小部件因此能得到更多细节，也更快。
4. **透明通道**：先把 RGBA 母版铺到纯色背景（默认 `#00B140`）上再生成。拼回时有两种模式：
   - `keep`：透明度沿用母版，用于表情、爪子这类在不透明区域内的改动；
   - `key`：在掩码内按与背景色的距离抠出透明度，并去掉背景色污染，用于去掉头、去掉爪子这类会露出透明区域的改动。
5. **拼回**：缩回原尺寸后按羽化掩码混合。单元测试保证掩码外的像素逐字节不变。

每个候选都附带一个 JSON（模型、提示词、种子、步数、遮罩、裁剪框、日期），S4 汇总成 `PROVENANCE.md`。

## 5. 本机环境

| 项 | 位置 |
| --- | --- |
| Python 虚拟环境 | `G:\ArtTools\venv`（Python 3.12，PyTorch CUDA 12.8 版） |
| 模型缓存 `HF_HOME` | `G:\RustCache\huggingface`（脚本默认值，可用环境变量覆盖） |
| pip 缓存 | `G:\RustCache\pip` |
| 依赖清单 | `tools/art/requirements.txt` |

安装（首次）：

```powershell
$env:HTTPS_PROXY = 'http://127.0.0.1:7890'; $env:PIP_CACHE_DIR = 'G:\RustCache\pip'
G:\python312\python.exe -m venv G:\ArtTools\venv
G:\ArtTools\venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cu128
G:\ArtTools\venv\Scripts\python.exe -m pip install -r tools/art/requirements.txt
```

使用：

```powershell
G:\ArtTools\venv\Scripts\python.exe tools/art/inpaint.py art/recipes/a-soft-s2.json --dry-run   # 先看掩码
G:\ArtTools\venv\Scripts\python.exe tools/art/inpaint.py art/recipes/a-soft-s2.json --only E1    # 生成候选
G:\ArtTools\venv\Scripts\python.exe -m pytest tools/art/tests -q                                # 单元测试
```

## 6. 工作流

1. 👤 用 ChatGPT 做 M1（留边、去光晕），放到 `art/inbox/a-soft/a-master.png`。
2. 🤖 用 `clean_master.py` 清理母版；在配方里画遮罩和草图引导，`--dry-run` 检查位置。
3. 🤖 每个变体跑 6–8 个种子（可用 `--strength` 和 `--tag` 扫参），看 `_sheet*.jpg` 挑最好的；不满意就调引导、强度、遮罩再跑。
4. 🤖 把选中的候选复制成正式文件名放进 `art/inbox/a-soft/`，来源 JSON 一起复制为 `<名字>.provenance.json`。
5. 👤 Gate 2 身份清单签字。

## 7. 限制和预案

- **画风延续靠上下文**：SDXL 没见过这套画风，只能从遮罩周围的像素推断。小区域（眼睛、嘴）效果最好；大区域（整只爪子换位置、去掉整个头）风险更高。
- **大改动的预案**：先用 ChatGPT 网页端生成大改动的版本，再用本管线只取需要的那一块，按遮罩拼回母版。这样既保留 ChatGPT 的画风，又保证其余像素不变。
- `key` 模式的透明度是估算的，S4 还会统一做去边和三背景检查（REQ-ART-005）。

## 8. 试跑记录（2026-11-29，A 套表情 E1–E4）

| 发现 | 处理 |
| --- | --- |
| 只用遮罩加提示词「闭眼」，4 个种子全部画回睁眼：模型认定猫脸上该有眼睛 | 加**草图引导**（`guides`）：先抹掉原来的眼睛，再画一条闭眼线，用较低的强度让模型把引导「画成」这套画风 |
| 用单一平均色抹掉眼睛，会留下一块平涂的椭圆 | `patch` 改用 OpenCV Telea 从周围向内扩散填充 |
| 强度 ≥ 0.7 时又会把眼睛画回来；≤ 0.35 时毛发纹理太少 | 表情类用 **0.5**；每个变体跑 6–8 个种子再挑选（一张约 10 秒） |
| 母版眼睛高光是透明的小洞（ChatGPT 抠背景时误抠），生成时漏进了铺底的绿色 | 新增 `tools/art/clean_master.py`：补上主体内部的封闭小洞，变体都以 `a-master-clean.png` 为底图 |
| 半睁眼：向内扩散填充会把下半部分的蓝色带上来 | 新增 `fill` 引导：上眼皮直接填眼周的颜色（取自母版），效果最好 |
| 抹掉区域的毛发比周围略平滑 | 原尺寸放大能看出来；按桌面实际显示比例（约 40%）看不出来，交给 Gate 2 判断 |

**结论**：小区域的表情变体，用「草图引导 + 中等强度 + 多种子挑选」可以稳定产出；遮罩以外的像素与母版逐字节相同（已用脚本核对改动范围只在眼睛和嘴附近）。爪子和拆层底图改动更大，按 §7 的预案处理。

### 第 2 轮（需求方反馈：闭眼和眯眼「太用力」）

需求方提供了两张真实闭眼照片（`photos&videos/closed-eyes.jpg`、`closed-eyes2.jpg`，只在本地）。照片里的特征：

- 闭眼只是一条**短而细的缝**，藏在灰色面罩的毛里；没有睫毛、眼线，也看不出眼眶轮廓。
- 缝是斜的：靠鼻子的内眼角低，外眼角高。安静闭眼时缝接近直线，略向下弯；被摸时缝微微上拱，脸颊毛被挤起来。

据此调整：

| 项 | 第 1 版 | 第 2 版 |
| --- | --- | --- |
| 闭眼线 | 和眼睛一样宽的 ∪ 弧，深色 `#4A3A40`、4 px，模型常加睫毛 | 约七成眼宽的斜缝，浅一些的 `#6E5C5E`、3 px；负面提示词排除睫毛、眼线、眼眶 |
| 眯眼（E2） | 明显的 ^ ^ 弧 | 和 E1 同样的细缝，只是微微上拱 |
| 抹眼范围 | 刚好盖住眼睛 | 扩大到包住原来的深色眼线，扩散填充只取到毛色，不再留下「眼眶」 |
| 填充纹理 | 无 | `patch` 加轻微噪点（`noise: 6`），模型更容易延续毛发质感 |
| 强度 | 0.5 | 0.45（E1、E2）；E4 因为要画张开的嘴，保持 0.55 |

E4 打哈欠的眼睛也换成同样的闭眼缝。
