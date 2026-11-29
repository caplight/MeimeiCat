r"""用拆好的部件拼出几种姿势的预览（T006-23 验证分层；正式的 rig viewer 见 T006-11）。

用法：G:\ArtTools\venv\Scripts\python.exe tools/art/compose_preview.py <输出.png> [--scale 0.4]
部件来自 art/inbox/a-soft/（底图）和 art/work/a-soft/masks*/（SAM 遮罩），都和母版同尺寸、同位置。
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
INBOX = ROOT / "art/inbox/a-soft"
MASKS = ROOT / "art/work/a-soft/masks"


def load(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGBA"))


def cut(src: np.ndarray, mask_path: Path) -> np.ndarray:
    m = np.asarray(Image.open(mask_path).convert("L")) > 127
    out = src.copy()
    out[..., 3] = np.where(m, out[..., 3], 0)
    return out


def layers() -> dict[str, np.ndarray]:
    master = load(INBOX / "a-master-clean.png")
    return {
        "tail": cut(master, MASKS / "tail.png"),
        "body": load(INBOX / "a-plate-body.png"),
        "head": load(INBOX / "a-head.png"),
        "ear_l": cut(master, MASKS / "ear_l.png"),
        "ear_r": cut(master, MASKS / "ear_r.png"),
        "props": load(INBOX / "a-plate-props-nomouse.png"),
        "mouse": load(INBOX / "a-mouse.png"),  # 取自 ChatGPT 的右爪悬空图（pose_layers.py）
        "paw_l": cut(master, MASKS / "paw_l.png"),
        "paw_r": cut(master, MASKS / "paw_r.png"),
    }


try:  # 中文标签用系统的微软雅黑，找不到就用默认字体
    from PIL import ImageFont

    FONT = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 18)
except OSError:
    FONT = None

ORDER = ["tail", "body", "head", "ear_l", "ear_r", "props", "mouse", "paw_l", "paw_r"]


def compose(
    parts: dict[str, np.ndarray],
    offsets: dict[str, tuple[int, int]],
    face: np.ndarray | None = None,
    swap: dict[str, np.ndarray] | None = None,
) -> Image.Image:
    parts = {**parts, **(swap or {})}
    h, w = parts["body"].shape[:2]
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for name in ORDER:
        layer = Image.fromarray(parts[name])
        dx, dy = offsets.get(name, (0, 0))
        canvas.alpha_composite(layer, (dx, dy)) if dx >= 0 and dy >= 0 else canvas.alpha_composite(
            layer.crop((max(0, -dx), max(0, -dy), w, h)), (max(0, dx), max(0, dy))
        )
        if name == "head" and face is not None:
            canvas.alpha_composite(Image.fromarray(face))
    return canvas


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--scale", type=float, default=0.4)
    args = ap.parse_args()

    parts = layers()
    master = load(INBOX / "a-master-clean.png")
    base = np.asarray(compose(parts, {}))
    # 预乘透明度后比较（透明像素的 RGB 没有意义）
    pa = base[..., 3:4].astype(int) * base[..., :3] // 255
    pm = master[..., 3:4].astype(int) * master[..., :3] // 255
    diff = (np.abs(pa - pm).max(-1) > 8) | (np.abs(base[..., 3].astype(int) - master[..., 3]) > 8)
    print(f"默认姿势与母版不同的像素：{int(diff.sum())}（{diff.mean() * 100:.2f}%）")

    face_mask = np.zeros(master.shape[:2], bool)
    yy, xx = np.ogrid[: master.shape[0], : master.shape[1]]
    for cx, cy in ((636, 411), (789, 415)):
        face_mask |= ((xx - cx) / 60) ** 2 + ((yy - cy) / 48) ** 2 <= 1
    happy = load(INBOX / "a-eyes-happy.png").copy()
    happy[..., 3] = np.where(face_mask, happy[..., 3], 0)

    pose = {n: load(INBOX / f"a-{n}.png") for n in ("paw-l-up", "paw-r-up", "paw-r-down")}
    poses = [
        ("默认", {}, None, None),
        ("左爪抬起", {}, None, {"paw_l": pose["paw-l-up"]}),
        ("右爪悬在键盘上", {}, None, {"paw_r": pose["paw-r-up"]}),
        ("右爪按键", {}, None, {"paw_r": pose["paw-r-down"]}),
        ("鼠标右下移", {"mouse": (40, 18), "paw_r": (40, 18)}, None, None),
        ("被摸·眯眼", {}, happy, None),
    ]
    tiles = []
    for label, off, face, swap in poses:
        img = compose(parts, off, face, swap)
        bg = Image.new("RGBA", img.size, (236, 236, 240, 255))
        bg.alpha_composite(img)
        t = bg.convert("RGB").crop((220, 170, 1350, 870))
        t = t.resize((int(t.width * args.scale), int(t.height * args.scale)), Image.LANCZOS)
        ImageDraw.Draw(t).text((6, 4), label, fill=(200, 0, 0), font=FONT)
        tiles.append(t)
    tw, th = tiles[0].size
    sheet = Image.new("RGB", (tw * 3, th * 2), (236, 236, 240))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 3) * tw, (i // 3) * th))
    sheet.save(args.out)
    print(f"预览 → {args.out}")


if __name__ == "__main__":
    main()
