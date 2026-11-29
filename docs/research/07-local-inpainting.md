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
2. 🤖 在配方里画遮罩，`--dry-run` 检查遮罩位置。
3. 🤖 每个变体跑 4 个种子，看 `_sheet.jpg` 挑最好的；不满意就调提示词、强度、遮罩再跑。
4. 🤖 把选中的候选复制成正式文件名放进 `art/inbox/a-soft/`。
5. 👤 Gate 2 身份清单签字。

## 7. 限制和预案

- **画风延续靠上下文**：SDXL 没见过这套画风，只能从遮罩周围的像素推断。小区域（眼睛、嘴）效果最好；大区域（整只爪子换位置、去掉整个头）风险更高。
- **大改动的预案**：先用 ChatGPT 网页端生成大改动的版本，再用本管线只取需要的那一块，按遮罩拼回母版。这样既保留 ChatGPT 的画风，又保证其余像素不变。
- `key` 模式的透明度是估算的，S4 还会统一做去边和三背景检查（REQ-ART-005）。

## 8. 试跑记录

（待补：A-1 闭眼试跑结果）
