r"""把 AI 重新生成的整图对齐到母版坐标（T006-23）。

ChatGPT 重画时构图常常会缩放、平移（例如没有沿用 M1 的留边缩小）。这里用 SIFT 特征点匹配，
RANSAC 估计「缩放 + 旋转 + 平移」（相似变换），再把整张图变换到母版坐标。

用法：
  G:\ArtTools\venv\Scripts\python.exe tools/art/align.py 新图.png 母版.png 输出.png
输出会打印缩放、旋转、平移和匹配残差，残差中位数 ≤ 2 px 一般就可以直接用。
"""

from __future__ import annotations

import argparse
import sys

import cv2
import numpy as np
from PIL import Image


def _gray(rgba: np.ndarray) -> np.ndarray:
    a = rgba[..., 3:4].astype(np.float32) / 255.0
    rgb = rgba[..., :3].astype(np.float32) * a + 128.0 * (1 - a)
    return cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2GRAY)


def estimate(src: np.ndarray, ref: np.ndarray) -> tuple[np.ndarray, dict]:
    cv2.setRNGSeed(0)  # RANSAC 可复现：同一张图每次对齐结果相同
    sift = cv2.SIFT_create(6000)
    ks, ds = sift.detectAndCompute(_gray(src), None)
    kr, dr = sift.detectAndCompute(_gray(ref), None)
    pairs = cv2.BFMatcher().knnMatch(ds, dr, k=2)
    good = [m for m, n in (p for p in pairs if len(p) == 2) if m.distance < 0.7 * n.distance]
    if len(good) < 10:
        raise ValueError(f"匹配点太少（{len(good)}），两张图可能差别太大")
    a = np.float32([ks[m.queryIdx].pt for m in good])
    b = np.float32([kr[m.trainIdx].pt for m in good])
    mat, inl = cv2.estimateAffinePartial2D(a, b, method=cv2.RANSAC, ransacReprojThreshold=3, maxIters=5000)
    keep = inl[:, 0] == 1
    resid = np.linalg.norm(a[keep] @ mat[:, :2].T + mat[:, 2] - b[keep], axis=1)
    info = {
        "matches": len(good),
        "inliers": int(keep.sum()),
        "scale": float(np.hypot(mat[0, 0], mat[1, 0])),
        "rotationDeg": float(np.degrees(np.arctan2(mat[1, 0], mat[0, 0]))),
        "tx": float(mat[0, 2]),
        "ty": float(mat[1, 2]),
        "residualMedianPx": float(np.median(resid)),
    }
    return mat, info


def warp(src: np.ndarray, mat: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    return cv2.warpAffine(src, mat, size, flags=cv2.INTER_LANCZOS4, borderValue=(0, 0, 0, 0))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("ref")
    ap.add_argument("out")
    args = ap.parse_args()
    src = np.asarray(Image.open(args.src).convert("RGBA"))
    ref = np.asarray(Image.open(args.ref).convert("RGBA"))
    mat, info = estimate(src, ref)
    Image.fromarray(warp(src, mat, (ref.shape[1], ref.shape[0]))).save(args.out)
    print(
        f"缩放 {info['scale']:.4f}，旋转 {info['rotationDeg']:.2f}°，平移 ({info['tx']:.1f}, {info['ty']:.1f})，"
        f"匹配 {info['inliers']}/{info['matches']}，残差中位数 {info['residualMedianPx']:.2f} px → {args.out}"
    )


if __name__ == "__main__":
    main()
