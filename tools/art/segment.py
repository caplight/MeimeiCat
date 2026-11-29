r"""用 SAM 2.1 按配方分割部件遮罩（T006-23）。

用法（在仓库根目录）：
  G:\ArtTools\venv\Scripts\python.exe tools/art/segment.py art/recipes/a-soft-parts.json [--only paw_l,head]

输出：<outDir>/<部件>.png（白 = 部件，L 模式）和 _overview.jpg（所有部件着色叠加，用来检查）。
模型：facebook/sam2.1-hiera-large（Apache-2.0），缓存在 HF_HOME（默认 G:\RustCache\huggingface）。
"""

from __future__ import annotations

import argparse
import colorsys
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from inpaint_core import flatten  # noqa: E402
from parts_core import Part, derive_masks, fit_top_edge, parse_parts, refine_mask  # noqa: E402

os.environ.setdefault("HF_HOME", r"G:\RustCache\huggingface")
MODEL_ID = "facebook/sam2.1-hiera-large"
REPO_ROOT = Path(__file__).resolve().parents[2]


class Segmenter:
    def __init__(self, image: Image.Image):
        import torch
        from transformers import Sam2Model, Sam2Processor

        self.torch = torch
        self.processor = Sam2Processor.from_pretrained(MODEL_ID)
        self.model = Sam2Model.from_pretrained(MODEL_ID).to("cuda").eval()
        self.image = image

    def predict(self, part: Part) -> np.ndarray:
        kwargs: dict = {}
        pts = part.points + part.negative
        if pts:
            kwargs["input_points"] = [[[list(p) for p in pts]]]
            kwargs["input_labels"] = [[[1] * len(part.points) + [0] * len(part.negative)]]
        if part.box:
            kwargs["input_boxes"] = [[list(part.box)]]
        inputs = self.processor(images=self.image, return_tensors="pt", **kwargs).to("cuda")
        with self.torch.no_grad():
            out = self.model(**inputs, multimask_output=False)
        masks = self.processor.post_process_masks(out.pred_masks.cpu(), inputs["original_sizes"])[0]
        return masks[0, 0].numpy().astype(bool)


def grow(mask: np.ndarray, r: int) -> np.ndarray:
    if r <= 0:
        return mask
    img = Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(2 * r + 1))
    return np.asarray(img) > 0


def overview(base: np.ndarray, masks: dict[str, np.ndarray], parts) -> Image.Image:
    img = Image.fromarray(base).convert("RGBA")
    draw_layer = np.zeros((*base.shape[:2], 4), np.uint8)
    labels = []
    for i, p in enumerate(parts):
        r, g, b = (int(c * 255) for c in colorsys.hsv_to_rgb((i * 0.137) % 1, 0.9, 1))
        m = masks[p.id]
        draw_layer[m] = (r, g, b, 110)
        ys, xs = np.nonzero(m)
        if len(xs):
            labels.append((p.id, int(xs.mean()), int(ys.mean())))
    img = Image.alpha_composite(img, Image.fromarray(draw_layer))
    d = ImageDraw.Draw(img)
    for name, x, y in labels:
        d.text((x - 12, y - 6), name, fill=(0, 0, 0, 255))
    return img.convert("RGB")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("recipe")
    ap.add_argument("--only", help="逗号分隔；推导部件依赖的部件会从已有输出读取")
    args = ap.parse_args()

    cfg = parse_parts(json.loads(Path(args.recipe).read_text("utf-8")))
    rgba = np.asarray(Image.open(REPO_ROOT / cfg.source).convert("RGBA"))
    alpha = rgba[..., 3] > 0
    base = flatten(rgba, (128, 128, 128))
    out_dir = REPO_ROOT / cfg.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    only = set(args.only.split(",")) if args.only else None
    seg = None
    masks: dict[str, np.ndarray] = {}
    for p in cfg.parts:
        path = out_dir / f"{p.id}.png"
        if only is not None and p.id not in only:
            if path.exists():
                masks[p.id] = np.asarray(Image.open(path)) > 127
            continue
        if p.derive_from:
            m = derive_masks(p.derive_from, p.minus, p.within, alpha, masks)
        else:
            if seg is None:
                seg = Segmenter(Image.fromarray(base))
            m = seg.predict(p) & alpha
        if p.fit_top:
            m = fit_top_edge(m, p.fit_top)
        m = refine_mask(m, p.fill_holes, p.smooth, p.close)
        m = grow(m, p.grow)
        if not (p.close or p.fit_top):
            m &= alpha  # 闭运算补出的外形可以超出原图的不透明区域（被挡住的道具）
        masks[p.id] = m
        Image.fromarray(m.astype(np.uint8) * 255).save(path)
        print(f"{p.id}: {int(m.sum())} px")
    shown = [p for p in cfg.parts if p.id in masks]
    overview(base, masks, shown).save(out_dir / "_overview.jpg", quality=90)


if __name__ == "__main__":
    main()
