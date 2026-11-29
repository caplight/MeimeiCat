"""本地局部重绘：按配方批量生成母版的表情、爪子变体和拆层底图（T006-21）。

用法（在仓库根目录）：
  G:\\ArtTools\\venv\\Scripts\\python.exe tools/art/inpaint.py art/recipes/a-soft-s2.json
  ... --only E1,E2        只跑部分变体
  ... --seeds 5,6         覆盖配方里的种子
  ... --dry-run           不加载模型，只输出掩码预览（调掩码用）

输出：<outDir>/<变体 id>/
  <名字>-s<种子>.png    候选图（RGBA，和母版同尺寸、同位置；掩码外的像素与「加了引导的底图」逐字节相同）
  <名字>-s<种子>.json   来源记录（模型、提示词、参数），用于 PROVENANCE（REQ-ART-008）
  _mask.png             掩码叠加预览（红 = 重绘区，黄 = 送给模型的外扩区，框 = 裁剪范围）
  _sheet.jpg            原图和各候选在裁剪范围内的对比
模型和缓存放在 HF_HOME（默认 G:\\RustCache\\huggingface）。首次运行需要联网下载，记得设置 HTTPS_PROXY。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import replace
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from inpaint_core import (  # noqa: E402
    Variant,
    apply_guides,
    crop_box,
    flatten,
    mask_bbox,
    mask_from_shapes,
    parse_recipe,
    sd_mask,
    soft_mask,
    stitch,
    target_size,
)

os.environ.setdefault("HF_HOME", r"G:\RustCache\huggingface")

MODEL_ID = "diffusers/stable-diffusion-xl-1.0-inpainting-0.1"
VAE_ID = "madebyollin/sdxl-vae-fp16-fix"
REPO_ROOT = Path(__file__).resolve().parents[2]


def load_pipeline():
    import torch
    from diffusers import AutoencoderKL, AutoPipelineForInpainting

    vae = AutoencoderKL.from_pretrained(VAE_ID, torch_dtype=torch.float16)
    pipe = AutoPipelineForInpainting.from_pretrained(
        MODEL_ID, vae=vae, torch_dtype=torch.float16, variant="fp16"
    )
    pipe.enable_model_cpu_offload()  # 8 GB 显存：组件按需搬上 GPU
    pipe.set_progress_bar_config(disable=True)
    return pipe


def mask_preview(src: np.ndarray, mask: np.ndarray, grown: np.ndarray, box) -> Image.Image:
    base = Image.fromarray(flatten(src, (128, 128, 128)))
    over = np.zeros((*mask.shape, 4), np.uint8)
    over[grown] = (255, 220, 0, 90)
    over[mask] = (255, 0, 0, 140)
    img = Image.alpha_composite(base.convert("RGBA"), Image.fromarray(over))
    ImageDraw.Draw(img).rectangle([box[0], box[1], box[2] - 1, box[3] - 1], outline=(0, 160, 255), width=3)
    return img.convert("RGB")


def sheet(src: np.ndarray, results: list[tuple[int, np.ndarray]], box) -> Image.Image:
    x0, y0, x1, y1 = box
    tiles = [("orig", src)] + [(f"s{seed}", img) for seed, img in results]
    w, h = x1 - x0, y1 - y0
    scale = min(1.0, 480 / max(w, h))
    tw, th = max(1, int(w * scale)), max(1, int(h * scale))
    out = Image.new("RGB", (tw * len(tiles), th + 20), (40, 40, 40))
    draw = ImageDraw.Draw(out)
    for i, (label, rgba) in enumerate(tiles):
        crop = Image.fromarray(flatten(rgba[y0:y1, x0:x1], (128, 128, 128))).resize((tw, th))
        out.paste(crop, (i * tw, 20))
        draw.text((i * tw + 4, 4), label, fill=(255, 255, 255))
    return out


def run_variant(pipe, v: Variant, out_dir: Path, seeds: list[int], dry_run: bool, tag: str = "") -> None:
    import_torch = None if dry_run else __import__("torch")
    src = np.asarray(Image.open(REPO_ROOT / v.source).convert("RGBA"))
    h, w = src.shape[:2]
    mask = mask_from_shapes((w, h), v.mask)
    grown = sd_mask(mask, v.feather)
    soft = soft_mask(mask, v.feather)
    box = crop_box(mask_bbox(grown), v.pad, (w, h), v.min_side)
    x0, y0, x1, y1 = box

    vdir = out_dir / v.id
    vdir.mkdir(parents=True, exist_ok=True)
    mask_preview(src, mask, grown, box).save(vdir / "_mask.png")
    print(f"[{v.id}] 裁剪 {box}（{x1 - x0}×{y1 - y0}）→ 掩码预览 {vdir / '_mask.png'}")
    if dry_run:
        return

    tw, th = target_size(x1 - x0, y1 - y0)
    guided = apply_guides(src, v.guides)
    if v.guides:
        Image.fromarray(flatten(guided, (128, 128, 128))).crop(box).save(vdir / "_guide.png")
    if v.strength == 0:  # 只用引导：直接输出引导后的图，不调模型
        name = f"{Path(v.out).stem}{tag}-guide"
        Image.fromarray(guided).save(vdir / f"{name}.png")
        meta = {"variant": v.id, "target": v.out, "source": v.source, "model": None,
                "guides": v.guides, "mask": v.mask, "date": time.strftime("%Y-%m-%d")}
        (vdir / f"{name}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), "utf-8")
        print(f"[{v.id}] 只用引导 → {vdir / (name + '.png')}")
        return
    flat = Image.fromarray(flatten(guided, v.bg)).crop(box).resize((tw, th), Image.LANCZOS)
    m_img = Image.fromarray(grown[y0:y1, x0:x1].astype(np.uint8) * 255).resize((tw, th), Image.BILINEAR)
    m_img = m_img.point(lambda p: 255 if p > 0 else 0)

    stem = Path(v.out).stem
    results: list[tuple[int, np.ndarray]] = []
    for seed in seeds:
        t = time.time()
        gen = import_torch.Generator("cpu").manual_seed(seed)
        image = pipe(
            prompt=v.full_prompt,
            negative_prompt=v.negative or None,
            image=flat,
            mask_image=m_img,
            width=tw,
            height=th,
            strength=v.strength,
            guidance_scale=v.guidance,
            num_inference_steps=v.steps,
            generator=gen,
        ).images[0]
        crop = np.asarray(image.convert("RGB").resize((x1 - x0, y1 - y0), Image.LANCZOS))
        out = stitch(guided, crop, box, soft, v.alpha, v.bg)  # 以引导后的图为底：拆层时 keepOnly 等改动要保留
        name = f"{stem}{tag}-s{seed}"
        Image.fromarray(out).save(vdir / f"{name}.png")
        meta = {
            "variant": v.id,
            "target": v.out,
            "source": v.source,
            "model": MODEL_ID,
            "vae": VAE_ID,
            "prompt": v.full_prompt,
            "negative": v.negative,
            "seed": seed,
            "steps": v.steps,
            "guidance": v.guidance,
            "strength": v.strength,
            "mask": v.mask,
            "feather": v.feather,
            "crop": box,
            "generateSize": [tw, th],
            "alpha": v.alpha,
            "guides": v.guides,
            "bg": "#%02X%02X%02X" % v.bg,
            "date": time.strftime("%Y-%m-%d"),
        }
        (vdir / f"{name}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), "utf-8")
        results.append((seed, out))
        print(f"[{v.id}] seed {seed} 完成，用时 {time.time() - t:.1f}s")
    sheet(src, results, box).save(vdir / f"_sheet{tag}.jpg", quality=90)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Windows 控制台默认 GBK
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("recipe")
    ap.add_argument("--only", help="逗号分隔的变体 id")
    ap.add_argument("--seeds", help="逗号分隔的种子，覆盖配方")
    ap.add_argument("--strength", type=float, help="覆盖配方里的重绘强度（扫参用）")
    ap.add_argument("--tag", default="", help="候选文件名后缀，区分不同扫参批次")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    recipe = parse_recipe(json.loads(Path(args.recipe).read_text("utf-8")))
    only = set(args.only.split(",")) if args.only else None
    variants = [v for v in recipe.variants if only is None or v.id in only]
    if only and len(variants) != len(only):
        sys.exit(f"找不到变体：{sorted(only - {v.id for v in variants})}")

    if args.strength is not None:
        need_model = not args.dry_run and args.strength > 0
    else:
        need_model = not args.dry_run and any(v.strength > 0 for v in variants)
    pipe = load_pipeline() if need_model else None
    out_dir = REPO_ROOT / recipe.out_dir
    for v in variants:
        seeds = [int(s) for s in args.seeds.split(",")] if args.seeds else v.seeds
        if args.strength is not None:
            v = replace(v, strength=args.strength)
        run_variant(pipe, v, out_dir, seeds, args.dry_run, args.tag)


if __name__ == "__main__":
    main()
