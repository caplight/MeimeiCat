r"""图层清理（T006-10）：补上主体内部被误抠掉的小洞（例如眼睛高光）；可选去掉铺底色渗进来的边。

用法：
  G:\ArtTools\venv\Scripts\python.exe tools/art/clean_master.py 输入.png 输出.png [--max-area 400]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from inpaint_core import fill_enclosed_holes, parse_color, remove_spill  # noqa: E402


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--max-area", type=int, default=400, help="只补面积不超过这个值的洞（像素）")
    ap.add_argument("--fill", default="#FAFAFC", help="透明部分补成的颜色（高光一般是白色）")
    ap.add_argument("--despill", help="去掉这种铺底色渗进来的边（只用于本身不含该颜色的图层）")
    args = ap.parse_args()

    src = np.asarray(Image.open(args.src).convert("RGBA"))
    out, filled = fill_enclosed_holes(src, args.max_area, parse_color(args.fill))
    if args.despill:
        out, n = remove_spill(out, parse_color(args.despill))
        print(f"去掉 {n} 个渗色像素")
    Path(args.dst).parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out).save(args.dst)
    print(f"补了 {filled} 个封闭小洞 → {args.dst}")


if __name__ == "__main__":
    main()
