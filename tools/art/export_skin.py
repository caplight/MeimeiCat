r"""S4：把 A 套的部件导出到 assets/pet/skins/a-soft/（T006-24）。

每个部件裁到不透明区域，写成 parts/<id>.png；parts.json 记录它在母版画布里的位置（x, y, w, h）。
rig.json 里的锚点、轴心都用母版画布坐标，渲染器据此把部件放回原位。

用法：G:\ArtTools\venv\Scripts\python.exe tools/art/export_skin.py
输入都在本地（art/inbox/a-soft/、art/work/a-soft/masks*/），输出进仓库。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
INBOX = ROOT / "art/inbox/a-soft"
MASKS = ROOT / "art/work/a-soft/masks"
OUT = ROOT / "assets/pet/skins/a-soft"
CANVAS = (1536, 1024)

# 表情层：取自 E1–E4 的眼睛（和嘴）周围，羽化后叠在头上
EYES = [(636, 411), (789, 415)]
MOUTH = (712, 512)


def load(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGBA"))


def cut(src: np.ndarray, m: np.ndarray | Path) -> np.ndarray:
    if isinstance(m, Path):
        m = np.asarray(Image.open(m).convert("L")).astype(np.float32) / 255.0
    out = src.copy()
    out[..., 3] = np.clip(np.rint(out[..., 3].astype(np.float32) * m), 0, 255).astype(np.uint8)
    return out


def ellipse_mask(centers: list[tuple[int, int, int, int]], feather: float) -> np.ndarray:
    yy, xx = np.mgrid[: CANVAS[1], : CANVAS[0]]
    m = np.zeros((CANVAS[1], CANVAS[0]), bool)
    for cx, cy, rx, ry in centers:
        m |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
    img = Image.fromarray(m.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(feather))
    return np.asarray(img, np.float32) / 255.0


def parts() -> dict[str, np.ndarray]:
    master = load(INBOX / "a-master-clean.png")
    eyes = ellipse_mask([(x, y, 62, 50) for x, y in EYES], 6)
    eyes_mouth = ellipse_mask([(x, y, 62, 50) for x, y in EYES] + [(*MOUTH, 54, 48)], 6)
    return {
        "tail": cut(master, MASKS / "tail.png"),
        "body": load(INBOX / "a-plate-body.png"),
        "head": load(INBOX / "a-head.png"),
        "ear_l": cut(master, MASKS / "ear_l.png"),
        "ear_r": cut(master, MASKS / "ear_r.png"),
        "face_closed": cut(load(INBOX / "a-eyes-closed.png"), eyes),
        "face_half": cut(load(INBOX / "a-eyes-half.png"), eyes),
        "face_happy": cut(load(INBOX / "a-eyes-happy.png"), eyes),
        "face_yawn": cut(load(INBOX / "a-yawn.png"), eyes_mouth),
        "props": load(INBOX / "a-plate-props-nomouse.png"),
        "mouse": load(INBOX / "a-mouse.png"),
        "paw_l": cut(master, MASKS / "paw_l.png"),
        "paw_l_up": load(INBOX / "a-paw-l-up.png"),
        "paw_r": cut(master, MASKS / "paw_r.png"),
        "paw_r_up": load(INBOX / "a-paw-r-up.png"),
        "paw_r_down": load(INBOX / "a-paw-r-down.png"),
    }


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    (OUT / "parts").mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict[str, object]] = {}
    total = 0
    for pid, rgba in parts().items():
        if rgba.shape[:2] != (CANVAS[1], CANVAS[0]):
            raise ValueError(f"{pid} 的尺寸 {rgba.shape[1::-1]} 与母版画布不一致")
        ys, xs = np.nonzero(rgba[..., 3] > 0)
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
        crop = rgba[y0:y1, x0:x1].copy()
        crop[crop[..., 3] == 0] = 0  # 全透明像素清零，压缩更小，也避免缩放时渗色
        path = OUT / "parts" / f"{pid}.png"
        Image.fromarray(crop).save(path, optimize=True)
        size = path.stat().st_size
        total += size
        manifest[pid] = {"file": f"parts/{pid}.png", "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}
        print(f"{pid:12s} ({x0:4d},{y0:4d}) {x1 - x0:4d}×{y1 - y0:<4d} {size / 1024:7.1f} KB")
    doc = {"schema_version": 1, "canvas": {"width": CANVAS[0], "height": CANVAS[1]}, "parts": manifest}
    (OUT / "parts.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print(f"共 {len(manifest)} 个部件，{total / 1024 / 1024:.2f} MB → {OUT / 'parts.json'}")


if __name__ == "__main__":
    main()
