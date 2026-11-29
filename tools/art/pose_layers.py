r"""从 ChatGPT 生成的爪子姿势图（已用 align.py 对齐到母版）里取出姿势图层（T006-23）。

输出到 art/inbox/a-soft/，都和母版同尺寸、同位置：
  a-paw-l-up.png    左爪抬起（只取爪子）
  a-paw-r-up.png    右爪离开鼠标、悬在键盘上方（爪子连同前腿）
  a-paw-r-down.png  右爪按在键盘上（爪子连同前腿）
  a-mouse.png       完整的鼠标（没有被爪子挡住）

右爪连同前腿取：用 SAM 分出的「猫」与覆盖爪子和前腿的多边形求交；多边形边缘做高斯羽化，
前腿与身体交界处渐隐到身体底图里。爪子本身保持完全不透明；下沿由猫的轮廓决定，保持清晰。

用法：G:\ArtTools\venv\Scripts\python.exe tools/art/pose_layers.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "art/work/a-soft"
INBOX = ROOT / "art/inbox/a-soft"
SIZE = (1536, 1024)

# 爪子连同前腿的范围（母版坐标）。上沿和右沿落在毛里，会被羽化；下沿和左沿放宽，由猫的轮廓裁切
LEG_REGIONS = {
    "pawR-up": [(735, 515), (905, 515), (1000, 555), (1075, 572), (1080, 730), (735, 730)],
    "pawR-down": [(685, 628), (760, 596), (860, 582), (1000, 576), (1100, 588), (1110, 770), (685, 770)],
}
FEATHER = 12


def load(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGBA"))


def mask(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("L")) > 127


def with_alpha(rgba: np.ndarray, a: np.ndarray) -> np.ndarray:
    out = rgba.copy()
    out[..., 3] = np.clip(np.rint(out[..., 3].astype(np.float32) * a), 0, 255).astype(np.uint8)
    return out


def leg_layer(name: str) -> np.ndarray:
    src = load(WORK / f"a-{name}-aligned.png")
    poly = Image.new("L", SIZE, 0)
    ImageDraw.Draw(poly).polygon(LEG_REGIONS[name], fill=255)
    soft = np.asarray(poly.filter(ImageFilter.GaussianBlur(FEATHER)), np.float32) / 255.0
    paw = mask(WORK / f"masks-{name}/paw.png")
    cat = mask(WORK / f"masks-{name}/cat.png")
    a = np.where(paw, 1.0, soft) * cat
    return with_alpha(src, a)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    out = {
        "a-paw-l-up.png": with_alpha(
            load(WORK / "a-pawL-up-aligned.png"), mask(WORK / "masks-pawL-up/paw_l_up.png").astype(np.float32)
        ),
        "a-paw-r-up.png": leg_layer("pawR-up"),
        "a-paw-r-down.png": leg_layer("pawR-down"),
        "a-mouse.png": with_alpha(
            load(WORK / "a-pawR-up-aligned.png"), mask(WORK / "masks-pawR-up/mouse.png").astype(np.float32)
        ),
    }
    for name, img in out.items():
        Image.fromarray(img).save(INBOX / name)
        print(f"{name}: {int((img[..., 3] > 0).sum())} px")


if __name__ == "__main__":
    main()
