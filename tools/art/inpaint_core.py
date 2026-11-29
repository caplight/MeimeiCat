"""局部重绘管线的纯函数部分（T006-21）：掩码、裁剪框、羽化、拼回、透明通道、配方解析。

只依赖 numpy 和 Pillow，不加载模型，便于单元测试。模型调用在 inpaint.py。

核心保证：羽化掩码为 0 的像素，输出和原图逐字节相同（stitch 只写掩码覆盖到的像素）。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from math import sqrt
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RGB = tuple[int, int, int]
Box = tuple[int, int, int, int]  # x0, y0, x1, y1（右下不含）

SHAPE_KINDS = ("rect", "ellipse", "polygon", "file", "group")
REPO_ROOT = Path(__file__).resolve().parents[2]
ALPHA_MODES = ("keep", "key")

# ---------- 掩码 ----------


def _check_shape(shape: dict[str, Any]) -> tuple[str, Any, str]:
    op = shape.get("op", "add")
    kinds = [k for k in shape if k != "op"]
    if op not in ("add", "sub", "and") or len(kinds) != 1 or kinds[0] not in SHAPE_KINDS:
        raise ValueError(f"无法识别的掩码形状：{shape}")
    kind = kinds[0]
    value = shape[kind]
    if kind in ("rect", "ellipse") and (not isinstance(value, list) or len(value) != 4):
        raise ValueError(f"{kind} 需要 4 个数：{shape}")
    if kind == "polygon" and (not isinstance(value, list) or len(value) < 3):
        raise ValueError(f"polygon 至少需要 3 个点：{shape}")
    if kind == "group":
        if not isinstance(value, list) or not value:
            raise ValueError(f"group 需要非空的形状列表：{shape}")
        for sub in value:
            _check_shape(sub)
    if kind == "file" and not isinstance(value, str):
        raise ValueError(f"file 需要遮罩 PNG 的路径：{shape}")
    return kind, value, op


def _shape_mask(size: tuple[int, int], kind: str, v: Any) -> np.ndarray:
    if kind == "group":
        return mask_from_shapes(size, v)
    if kind == "file":
        path = Path(v) if Path(v).is_absolute() else REPO_ROOT / v
        sel = np.asarray(Image.open(path).convert("L")) > 127
        if sel.shape != (size[1], size[0]):
            raise ValueError(f"遮罩文件尺寸 {sel.shape[::-1]} 与画布 {size} 不一致：{v}")
        return sel
    img = Image.new("L", size, 0)
    draw = ImageDraw.Draw(img)
    if kind == "rect":
        draw.rectangle([v[0], v[1], v[2] - 1, v[3] - 1], fill=255)
    elif kind == "ellipse":
        cx, cy, rx, ry = v
        draw.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
    else:
        draw.polygon([(float(x), float(y)) for x, y in v], fill=255)
    return np.asarray(img) > 0


def mask_from_shapes(size: tuple[int, int], shapes: list[dict[str, Any]]) -> np.ndarray:
    """size=(宽, 高)。按顺序组合形状：op=add（并，默认）| sub（减）| and（交）。

    rect=[x0,y0,x1,y1]，ellipse=[cx,cy,rx,ry]，polygon=[[x,y],...]，
    file=遮罩 PNG 路径（相对仓库根目录，白色为选中，例如 segment.py 的输出），
    group=[形状...]（组内先按顺序组合，结果再作为一个整体参与外层运算）。
    """
    out = np.zeros((size[1], size[0]), bool)
    for shape in shapes:
        kind, v, op = _check_shape(shape)
        m = _shape_mask(size, kind, v)
        if op == "add":
            out |= m
        elif op == "sub":
            out &= ~m
        else:
            out &= m
    return out


def mask_bbox(mask: np.ndarray) -> Box:
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        raise ValueError("掩码为空")
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def _dilate(mask: np.ndarray, r: int) -> np.ndarray:
    if r <= 0:
        return mask.copy()
    img = Image.fromarray(mask.astype(np.uint8) * 255)
    return np.asarray(img.filter(ImageFilter.MaxFilter(2 * r + 1))) > 0


def sd_mask(mask: np.ndarray, feather: int) -> np.ndarray:
    """交给模型重绘的区域：比羽化范围再大一圈，保证拼回时过渡带里都是新内容。"""
    return _dilate(mask, 2 * feather)


def soft_mask(mask: np.ndarray, feather: int) -> np.ndarray:
    """拼回用的羽化掩码，float32 ∈ [0,1]；超出 sd_mask 的像素严格为 0。"""
    if feather <= 0:
        return mask.astype(np.float32)
    grown = Image.fromarray(_dilate(mask, feather).astype(np.uint8) * 255)
    blurred = np.asarray(grown.filter(ImageFilter.GaussianBlur(feather / 2)), np.float32) / 255.0
    blurred = np.where(mask, 1.0, blurred).astype(np.float32)
    blurred[~sd_mask(mask, feather)] = 0.0
    return blurred


# ---------- 裁剪框与生成尺寸 ----------


def _grow_axis(a0: int, a1: int, min_len: int, limit: int) -> tuple[int, int]:
    length = a1 - a0
    if length < min_len:
        extra = min_len - length
        a0 -= extra // 2
        a1 += extra - extra // 2
    if a0 < 0:
        a1 -= a0
        a0 = 0
    if a1 > limit:
        a0 -= a1 - limit
        a1 = limit
    return max(a0, 0), min(a1, limit)


def crop_box(bbox: Box, pad: int, size: tuple[int, int], min_side: int) -> Box:
    """在掩码外接框外扩 pad，并保证最短边 ≥ min_side（给模型足够的上下文），不超出画布。"""
    w, h = size
    x0, y0, x1, y1 = bbox
    x0, x1 = _grow_axis(x0 - pad, x1 + pad, min_side, w)
    y0, y1 = _grow_axis(y0 - pad, y1 + pad, min_side, h)
    return x0, y0, x1, y1


def target_size(w: int, h: int, area: int = 1024 * 1024, multiple: int = 64) -> tuple[int, int]:
    """把裁剪块缩放到 SDXL 擅长的像素量（约 1 MP），宽高取 multiple 的倍数。"""
    scale = sqrt(area / (w * h))
    tw = max(multiple, round(w * scale / multiple) * multiple)
    th = max(multiple, round(h * scale / multiple) * multiple)
    return tw, th


# ---------- 透明通道 ----------


def flatten(rgba: np.ndarray, bg: RGB) -> np.ndarray:
    a = rgba[..., 3:4].astype(np.float32) / 255.0
    out = rgba[..., :3].astype(np.float32) * a + np.array(bg, np.float32) * (1.0 - a)
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def key_alpha(rgb: np.ndarray, bg: RGB, lo: float = 24.0, hi: float = 90.0) -> np.ndarray:
    """按与背景色的距离估算透明度：≤lo 全透明，≥hi 全不透明，中间线性过渡。"""
    d = np.linalg.norm(rgb.astype(np.float32) - np.array(bg, np.float32), axis=-1)
    return np.clip((d - lo) / (hi - lo), 0.0, 1.0).astype(np.float32)


def stitch(
    orig: np.ndarray,
    gen_crop: np.ndarray,
    box: Box,
    soft: np.ndarray,
    alpha: str,
    bg: RGB,
) -> np.ndarray:
    """把生成的裁剪块（RGB，已缩放回 box 尺寸）按羽化掩码拼回原图（RGBA）。

    alpha="keep"：透明度沿用原图（表情、爪子这类在不透明区域内的修改）。
    alpha="key"：在掩码内按背景色抠出透明度并去除背景色污染（去掉头、去掉爪子这类会露出透明区域的修改）。
    """
    x0, y0, x1, y1 = box
    if gen_crop.shape[:2] != (y1 - y0, x1 - x0) or soft.shape != orig.shape[:2]:
        raise ValueError("裁剪块、掩码和原图尺寸不一致")
    if alpha not in ALPHA_MODES:
        raise ValueError(f"未知的 alpha 模式：{alpha}")

    out = orig.copy()
    s = soft[y0:y1, x0:x1]
    sel = s > 0
    if not sel.any():
        return out
    s3 = s[..., None]
    o = orig[y0:y1, x0:x1].astype(np.float32)
    g = gen_crop.astype(np.float32)

    if alpha == "keep":
        rgb = o[..., :3] * (1 - s3) + g * s3
        a = o[..., 3]
    else:
        bgv = np.array(bg, np.float32)
        ga = key_alpha(gen_crop, bg)[..., None]
        clean = np.clip((g - (1 - ga) * bgv) / np.maximum(ga, 1e-3), 0, 255)
        oa = o[..., 3:4] / 255.0
        a_f = oa * (1 - s3) + ga * s3
        premult = o[..., :3] * oa * (1 - s3) + clean * ga * s3
        rgb = np.where(a_f > 1e-4, premult / np.maximum(a_f, 1e-4), 0)
        a = a_f[..., 0] * 255.0

    region = out[y0:y1, x0:x1]
    region[..., :3][sel] = np.clip(np.rint(rgb[sel]), 0, 255).astype(np.uint8)
    region[..., 3][sel] = np.clip(np.rint(a[sel]), 0, 255).astype(np.uint8)
    return out


# ---------- 母版清理 ----------


def fill_enclosed_holes(
    rgba: np.ndarray, max_area: int, fill_rgb: RGB, threshold: int = 250
) -> tuple[np.ndarray, int]:
    """补上主体内部的小透明洞（例如被误抠掉的眼睛高光），返回 (新图, 补了几个洞)。

    只处理不接触画布边缘、面积 ≤ max_area 的连通区域（alpha < threshold）；
    半透明像素按原透明度和 fill_rgb 混合后设为不透明。
    """
    import cv2

    out = rgba.copy()
    h, w = out.shape[:2]
    n, labels, stats, _ = cv2.connectedComponentsWithStats(
        (out[..., 3] < threshold).astype(np.uint8), connectivity=4
    )
    filled = 0
    fill = np.array(fill_rgb, np.float32)
    for i in range(1, n):
        x, y, bw, bh, area = (int(v) for v in stats[i])
        if x == 0 or y == 0 or x + bw == w or y + bh == h or area > max_area:
            continue
        m = labels == i
        a = out[..., 3][m].astype(np.float32)[:, None] / 255.0
        rgb = out[..., :3][m].astype(np.float32) * a + fill * (1 - a)
        out[..., :3][m] = np.clip(np.rint(rgb), 0, 255).astype(np.uint8)
        out[..., 3][m] = 255
        filled += 1
    return out, filled


def remove_spill(rgba: np.ndarray, key: RGB, margin: int = 10) -> tuple[np.ndarray, int]:
    """去掉生成时铺底色渗进来的边（例如绿色）：该通道明显高于另外两个通道的不透明像素，按周围颜色重新填充。

    只适用于本身不含这种颜色的图层（例如桌子、键盘、鼠标垫），返回 (新图, 处理的像素数)。
    """
    import cv2

    ch = int(np.argmax(key))
    rgb = rgba[..., :3].astype(np.int32)
    others = [i for i in range(3) if i != ch]
    spill = (rgb[..., ch] > rgb[..., others[0]] + margin) & (rgb[..., ch] > rgb[..., others[1]] + margin)
    spill &= rgba[..., 3] > 0
    out = rgba.copy()
    n = int(spill.sum())
    if n:
        unknown = spill | (rgba[..., 3] == 0)
        filled = cv2.inpaint(np.ascontiguousarray(rgba[..., :3]), unknown.astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA)
        out[..., :3][spill] = filled[spill]
    return out, n


# ---------- 草图引导 ----------


def _guide_mask(size: tuple[int, int], shape: dict[str, Any] | list[dict[str, Any]]) -> np.ndarray:
    """引导的区域可以是一个形状，也可以是按顺序叠加/挖掉的形状列表。"""
    return mask_from_shapes(size, shape if isinstance(shape, list) else [shape])


def apply_guides(rgba: np.ndarray, guides: list[dict[str, Any]]) -> np.ndarray:
    """在生成前往母版上画引导（不修改输入）。模型再以较低强度把引导「画成」这套画风。

    patch：用周围不透明的像素向内扩散填平形状（OpenCV Telea，例如先抹掉睁开的眼睛），noise=噪点强度，
           from=只从这个区域取色；
    fill：用指定颜色填满形状（例如半闭眼的上眼皮、张开的嘴），noise=噪点强度；
    stroke：画一条折线（例如闭眼线），color=#RRGGBB，width=像素；
    copy：把形状内的像素（含透明度）平移 offset=[dx,dy] 后贴上（例如从旁边拷贝被挡住的键帽），within=只贴到这个区域内；
    keepOnly：形状以外全部变透明（例如拆层时只留道具）。
    patch 和 fill 可加 opaque=true，把形状内的透明度设为 255（补全原本被挡住的区域）。
    """
    out = rgba.copy()
    h, w = out.shape[:2]
    for g in guides:
        if "patch" in g and set(g) <= {"patch", "noise", "opaque", "from"}:
            m = _guide_mask((w, h), g["patch"])
            if not (_dilate(m, 6) & ~m).any():
                raise ValueError(f"patch 周围没有可取色的像素：{g}")
            import cv2  # 延迟导入：只有用到 patch 时才需要 OpenCV

            unknown = m | (out[..., 3] == 0)  # 透明像素的颜色不可信，不拿来取色
            if "from" in g:  # 只从这个区域取色（例如只从鼠标垫取，不混入桌面）
                unknown |= ~_guide_mask((w, h), g["from"])
            filled = cv2.inpaint(
                np.ascontiguousarray(out[..., :3]), unknown.astype(np.uint8) * 255, 9, cv2.INPAINT_TELEA
            )
            amp = float(g.get("noise", 0))
            if amp > 0:  # 轻微的灰度噪点，给模型一点「毛发」纹理可以延续
                grain = np.random.default_rng(0).normal(0.0, amp, (h, w, 1)).astype(np.float32)
                filled = np.clip(filled.astype(np.float32) + grain, 0, 255).astype(np.uint8)
            out[..., :3][m] = filled[m]
            if g.get("opaque"):
                out[..., 3][m] = 255
        elif "fill" in g and set(g) <= {"fill", "color", "opaque", "noise"}:
            m = _guide_mask((w, h), g["fill"])
            color = np.array(parse_color(g.get("color", "#000000")), np.float32)
            amp = float(g.get("noise", 0))
            if amp > 0:
                grain = np.random.default_rng(0).normal(0.0, amp, (h, w, 1)).astype(np.float32)
                out[..., :3][m] = np.clip(color + grain[m], 0, 255).astype(np.uint8)
            else:
                out[..., :3][m] = color.astype(np.uint8)
            if g.get("opaque"):
                out[..., 3][m] = 255
        elif "copy" in g and set(g) <= {"copy", "offset", "within"}:
            dx, dy = (int(v) for v in g.get("offset", [0, 0]))
            m = _guide_mask((w, h), g["copy"])
            ys, xs = np.nonzero(m)
            ty, tx = ys + dy, xs + dx
            ok = (tx >= 0) & (tx < w) & (ty >= 0) & (ty < h)
            if "within" in g:  # 只贴到目标区域内（例如只补爪子留下的洞）
                dest = _guide_mask((w, h), g["within"])
                ok &= dest[np.clip(ty, 0, h - 1), np.clip(tx, 0, w - 1)]
            out[ty[ok], tx[ok]] = out[ys[ok], xs[ok]].copy()  # 从当前状态拷贝（前面的引导已生效）
        elif "keepOnly" in g and len(g) == 1:
            m = _guide_mask((w, h), g["keepOnly"])
            out[..., 3][~m] = 0
        elif "stroke" in g and set(g) <= {"stroke", "color", "width"}:
            pts = g["stroke"]
            if not isinstance(pts, list) or len(pts) < 2:
                raise ValueError(f"stroke 至少需要 2 个点：{g}")
            layer = Image.fromarray(out[..., :3])
            ImageDraw.Draw(layer).line(
                [(float(x), float(y)) for x, y in pts],
                fill=parse_color(g.get("color", "#000000")),
                width=int(g.get("width", 3)),
                joint="curve",
            )
            out[..., :3] = np.asarray(layer)
        else:
            raise ValueError(f"无法识别的引导：{g}")
    return out


# ---------- 配方 ----------

_DEFAULTS: dict[str, Any] = {
    "seeds": [1, 2, 3, 4],
    "steps": 30,
    "guidance": 7.0,
    "strength": 0.99,
    "pad": 96,
    "minSide": 384,
    "feather": 6,
    "bg": "#00B140",
    "alpha": "keep",
    "negative": "",
    "guides": [],
}
_VARIANT_REQUIRED = ("id", "out", "prompt", "mask")
_VARIANT_OPTIONAL = ("source", "notes", *_DEFAULTS.keys())
_TOP_KEYS = ("source", "outDir", "stylePrompt", "negativePrompt", "defaults", "variants", "notes")


@dataclass(frozen=True)
class Variant:
    id: str
    out: str
    source: str
    full_prompt: str
    negative: str
    mask: list[dict[str, Any]]
    seeds: list[int]
    steps: int
    guidance: float
    strength: float
    pad: int
    min_side: int
    feather: int
    bg: RGB
    alpha: str
    guides: list[dict[str, Any]] = field(default_factory=list)
    notes: str = ""


@dataclass(frozen=True)
class Recipe:
    source: str
    out_dir: str
    variants: list[Variant] = field(default_factory=list)


def parse_color(value: str) -> RGB:
    if not isinstance(value, str) or len(value) != 7 or not value.startswith("#"):
        raise ValueError(f"颜色格式应为 #RRGGBB：{value}")
    return int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16)


def _check(cond: bool, msg: str) -> None:
    if not cond:
        raise ValueError(msg)


def parse_recipe(data: dict[str, Any]) -> Recipe:
    """严格解析配方：未知字段、重复 id、越界参数都报错。"""
    _check(isinstance(data, dict), "配方必须是对象")
    unknown = set(data) - set(_TOP_KEYS)
    _check(not unknown, f"配方里有未知字段：{sorted(unknown)}")
    for key in ("source", "outDir", "variants"):
        _check(key in data, f"配方缺少 {key}")
    defaults = dict(_DEFAULTS)
    user_defaults = data.get("defaults", {})
    unknown = set(user_defaults) - set(_DEFAULTS)
    _check(not unknown, f"defaults 里有未知字段：{sorted(unknown)}")
    defaults.update(user_defaults)

    style = data.get("stylePrompt", "")
    base_negative = data.get("negativePrompt", "")
    seen: set[str] = set()
    variants: list[Variant] = []
    for raw in data["variants"]:
        missing = [k for k in _VARIANT_REQUIRED if k not in raw]
        _check(not missing, f"变体缺少字段 {missing}：{raw.get('id')}")
        unknown = set(raw) - set(_VARIANT_REQUIRED) - set(_VARIANT_OPTIONAL)
        _check(not unknown, f"变体 {raw['id']} 有未知字段：{sorted(unknown)}")
        vid = raw["id"]
        _check(vid not in seen, f"变体 id 重复：{vid}")
        seen.add(vid)
        merged = {**defaults, **raw}

        _check(0 <= merged["strength"] <= 1, f"{vid}: strength 必须在 [0, 1]（0 = 只用引导，不调模型）")
        _check(1 <= merged["steps"] <= 150, f"{vid}: steps 必须在 1–150")
        _check(0 <= merged["guidance"] <= 30, f"{vid}: guidance 必须在 0–30")
        _check(merged["pad"] >= 0 and merged["feather"] >= 0, f"{vid}: pad/feather 不能为负")
        _check(merged["minSide"] >= 64, f"{vid}: minSide 至少 64")
        _check(merged["alpha"] in ALPHA_MODES, f"{vid}: alpha 只能是 {ALPHA_MODES}")
        seeds = merged["seeds"]
        _check(
            isinstance(seeds, list) and len(seeds) > 0 and all(isinstance(s, int) for s in seeds),
            f"{vid}: seeds 必须是非空整数列表",
        )
        _check(isinstance(raw["mask"], list) and len(raw["mask"]) > 0, f"{vid}: mask 不能为空")
        for shape in raw["mask"]:
            _check_shape(shape)

        negative = ", ".join(x for x in (base_negative, merged["negative"]) if x)
        variants.append(
            Variant(
                id=vid,
                out=raw["out"],
                source=raw.get("source", data["source"]),
                full_prompt=", ".join(x for x in (raw["prompt"], style) if x),
                negative=negative,
                mask=raw["mask"],
                seeds=list(seeds),
                steps=int(merged["steps"]),
                guidance=float(merged["guidance"]),
                strength=float(merged["strength"]),
                pad=int(merged["pad"]),
                min_side=int(merged["minSide"]),
                feather=int(merged["feather"]),
                bg=parse_color(merged["bg"]),
                alpha=merged["alpha"],
                guides=list(merged["guides"]),
                notes=raw.get("notes", ""),
            )
        )
    return Recipe(source=data["source"], out_dir=data["outDir"], variants=variants)
