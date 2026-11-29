# ADR-0005: 绑定技术：PixiJS 上的自研分层参数绑定（rig.json）

- 状态：**Accepted**
- 日期：2026-11-28
- 关联：Q-3（尽量用 AI 生成）、ADR-0003、SPEC-006、PLAN-000 §4（PetParams 契约）

## 背景

Q-3 的答复是「尽量用 AI 生成」。调研结论（research/03）：

1. Live2D、Spine、Rive 的绑定都要在各自编辑器里**手工完成**，需求方得学编辑器，或者约稿；
2. Live2D Cubism Core 是专有二进制：有许可边界，CI 不能自动下载；
3. AI 自动绑定工具（iki、Rev2D 等）还很早期。

本项目的场景是**固定**的（煤煤趴在桌前），需要的形变有限：小角度转头、眼球、眨眼和表情切换、爪子按下和移动、耳朵、尾巴、呼吸。

## 决策

在 PixiJS v8 上自研一个**分层参数绑定**（「2.5D 视差 + 局部网格变形」），用数据文件 `assets/pet/skins/<skinId>/rig.json` 描述（每套形象一份，共享同一个 schema 和 PetParams 契约，见 ADR-0008）：

```jsonc
{
  "schema_version": 1,
  "canvas": { "width": 1440, "height": 1200, "pixelRatio": 4 },
  "parts": [ { "id": "head", "file": "head_base.png", "parent": "body", "anchor": [720, 520], "z": 40 } ],
  "bindings": [
    { "param": "headYaw",  "part": "head",  "channel": "x",        "map": [[-1, -18], [0, 0], [1, 18]] },
    { "param": "headYaw",  "part": "eye_l", "channel": "x",        "map": [[-1, -26], [1, 26]] },
    { "param": "headYaw",  "part": "head",  "channel": "scaleX",   "map": [[-1, 0.96], [0, 1], [1, 0.96]] },
    { "param": "headRoll", "part": "head",  "channel": "rotation", "map": [[-1, -12], [1, 12]] },
    { "param": "eyeOpenL", "part": "eyelid_l", "channel": "frame", "frames": [[0, "closed"], [0.5, "half"], [0.9, "open"]] },
    { "param": "headYaw",  "part": "head",  "channel": "mesh",     "warp": "sphere", "amount": 0.08 }
  ],
  "physics": [ { "part": "tail", "type": "rope", "segments": 8, "stiffness": 0.35, "damping": 0.8, "driver": "tailSwing" } ],
  "hitShapes": { "head": { "ellipse": [720, 470, 210, 170], "follows": "head" } },
  "anchors": { "headCenter": [720, 470], "headTop": [720, 300], "keyboard": [560, 980], "mouse": [1060, 1010] }
}
```

| 设计点 | 说明 |
| --- | --- |
| 通道 | `x`、`y`、`rotation`、`scaleX`、`scaleY`、`skewX`、`alpha`、`frame`（变体切换，可交叉淡化）、`mesh`（网格形变：球面或自由形变） |
| `map` | 分段线性映射；同一个部件同一个通道上的多条绑定按**加法**合成 |
| 转头视差 | 五官、耳朵、脸颊毛按「深度」使用不同的位移系数，形成 2.5D 转头 |
| 渲染器 | `PixiRigRenderer` 只做三件事：读 `rig.json`、消费 RenderIntent、产出 `hitShapes()` 和 `anchors()`（已变换到窗口局部坐标）。**它不包含任何行为逻辑** |
| 工具 | 🤖 编写 rig viewer（每个参数一个滑块），用来调参和做 Gate 3 评审 |
| 契约测试 | 覆盖全部 PetParams；引用的文件都存在；锚点在画布内；用 JSON Schema 校验 |

## 备选方案

| 方案 | 未选原因 |
| --- | --- |
| Live2D Cubism | 绑定要在 Editor 里手工做（违背 Q-3）；Core 是专有二进制，有许可边界；不过它的形变质量最高 → 作为**后备** |
| Rive / Spine | 同样需要在编辑器里手工绑定；Spine 编辑器收费 |
| iki（AI 自动绑定，MIT） | 很早期，稳定性未知 → 作为后备评估对象 |
| 纯帧序列 | 不能连续看向光标 |

## 后果

- ✅ 全流程可以由 AI 加脚本加 Claude 完成，需求方只做审美判断；没有专有依赖和许可风险。
- ✅ `rig.json` 是数据，可以版本化、可以测试、可以 diff。
- ⚠️ 转头的立体感比不上专业 Live2D 绑定。Q 版风格对此比较宽容，可接受的转角范围约 ±25°。
- ⚠️ 需要自研网格形变和绳子物理，范围已限定在球面形变和尾巴绳子两种。

## 重新评估条件

如果 Gate 3（灵动感评审）**连续两次**因为形变质量不通过，就评估 iki，或者约稿 Live2D 模型。由于渲染器在 `Renderer` 端口后面，替换时域层不需要改动。

## 实施记录（2026-11-29，A 套首次落地）

- 实现：`src/rig/rig.ts`（解析与求值，纯函数）、`src/renderer/rigRenderer.ts`（Pixi）。部件位置来自导出脚本生成的 `parts.json`，`rig.json` 只写轴心、父子关系、绑定、命中形状和锚点。
- 通道合成：`x`、`y`、`rotation`（度）相加；`scaleX`、`scaleY` 按相对 1 的偏移量相加；**`alpha` 相乘**，这样「只在键盘上 且 没按键时显示」这类条件可以用两条绑定表达。
- 暂未实现 `frame`、`skewX`、`mesh` 通道和 `physics`（绳子尾巴）：A 套的表情切换用多个图层的 `alpha` 交叉淡化代替 `frame`，尾巴用整体旋转。
- 新增 `unboundParams`：没有绑定的 PetParam 必须写明原因，契约测试检查。
