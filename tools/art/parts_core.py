"""部件分割配方的纯函数部分（T006-23）：严格解析、遮罩推导。模型调用在 segment.py。

配方里每个部件二选一：
- SAM 提示：points（正点）、negative（负点）、box（[x0,y0,x1,y1]），至少给点或框之一；
- 推导：derive = {from: "alpha" | 已定义的部件, minus: [部件...], within: [部件...]}，
  结果 = from − ∪minus（再与 ∪within 求交，within 为空则不求交）。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np

Point = tuple[int, int]

_TOP_KEYS = {"source", "outDir", "parts", "notes"}
_PART_KEYS = {"id", "points", "negative", "box", "derive", "notes", "grow", "fillHoles", "smooth", "close", "fitTop"}
_DERIVE_KEYS = {"from", "minus", "within"}


@dataclass(frozen=True)
class Part:
    id: str
    points: list[Point] = field(default_factory=list)
    negative: list[Point] = field(default_factory=list)
    box: tuple[int, int, int, int] | None = None
    derive_from: str | None = None
    minus: list[str] = field(default_factory=list)
    within: list[str] = field(default_factory=list)
    grow: int = 0  # 输出前外扩的像素（例如把部件自己的描边收进来）
    fill_holes: bool = False  # 补上内部的洞（例如 SAM 没选上的眼睛）
    smooth: int = 0  # 先开后闭的形态学半径，去掉锯齿和碎点
    close: int = 0  # 只做闭运算的半径：补平被挡出的缺口（例如道具被爪子挡住的地方）
    fit_top: tuple[int, int] | None = None  # 在这个 x 范围内用二次曲线拟合并补全被挡住的上沿


@dataclass(frozen=True)
class PartsConfig:
    source: str
    out_dir: str
    parts: list[Part]


def _points(raw: Any, pid: str) -> list[Point]:
    if not isinstance(raw, list) or not all(isinstance(p, list) and len(p) == 2 for p in raw):
        raise ValueError(f"{pid}: 点必须是 [[x, y], ...]")
    return [(int(x), int(y)) for x, y in raw]


def parse_parts(data: dict[str, Any]) -> PartsConfig:
    if not isinstance(data, dict) or set(data) - _TOP_KEYS:
        raise ValueError(f"配方里有未知字段：{sorted(set(data) - _TOP_KEYS)}")
    for key in ("source", "outDir", "parts"):
        if key not in data:
            raise ValueError(f"配方缺少 {key}")
    defined: set[str] = set()
    parts: list[Part] = []
    for raw in data["parts"]:
        pid = raw.get("id")
        if not isinstance(pid, str) or not pid:
            raise ValueError(f"部件缺少 id：{raw}")
        unknown = set(raw) - _PART_KEYS
        if unknown:
            raise ValueError(f"{pid}: 未知字段 {sorted(unknown)}")
        if pid in defined or pid == "alpha":
            raise ValueError(f"部件 id 重复或保留：{pid}")
        grow = int(raw.get("grow", 0))
        refine = {"fill_holes": bool(raw.get("fillHoles", False)), "smooth": int(raw.get("smooth", 0)),
                  "close": int(raw.get("close", 0)),
                  "fit_top": tuple(raw["fitTop"]) if "fitTop" in raw else None}
        if "derive" in raw:
            d = raw["derive"]
            if set(d) - _DERIVE_KEYS or "from" not in d:
                raise ValueError(f"{pid}: derive 只能有 from/minus/within，且必须有 from")
            refs = [d["from"], *d.get("minus", []), *d.get("within", [])]
            missing = [r for r in refs if r != "alpha" and r not in defined]
            if missing:
                raise ValueError(f"{pid}: 引用了未定义的部件 {missing}（只能引用前面定义过的）")
            parts.append(
                Part(pid, derive_from=d["from"], minus=list(d.get("minus", [])),
                     within=list(d.get("within", [])), grow=grow, **refine)
            )
        else:
            pts = _points(raw.get("points", []), pid)
            neg = _points(raw.get("negative", []), pid)
            box = raw.get("box")
            if box is not None and (not isinstance(box, list) or len(box) != 4):
                raise ValueError(f"{pid}: box 必须是 [x0, y0, x1, y1]")
            if not pts and box is None:
                raise ValueError(f"{pid}: 至少要给 points 或 box")
            parts.append(
                Part(pid, pts, neg, tuple(int(v) for v in box) if box else None, grow=grow, **refine)
            )
        defined.add(pid)
    return PartsConfig(data["source"], data["outDir"], parts)


def derive_masks(
    src: str, minus: list[str], within: list[str], alpha: np.ndarray, masks: dict[str, np.ndarray]
) -> np.ndarray:
    def get(name: str) -> np.ndarray:
        if name == "alpha":
            return alpha
        if name not in masks:
            raise ValueError(f"未知的部件：{name}")
        return masks[name]

    out = get(src).copy()
    for m in minus:
        out &= ~get(m)
    if within:
        keep = np.zeros_like(out)
        for w in within:
            keep |= get(w)
        out &= keep
    return out


def refine_mask(
    mask: np.ndarray, fill_holes: bool = False, smooth: int = 0, close: int = 0
) -> np.ndarray:
    """补洞（不与画布边缘相连的背景区域）和形态学平滑（先开运算去碎点和锯齿，再闭运算填小缺口）。"""
    import cv2

    m = mask.astype(np.uint8)
    if smooth > 0:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * smooth + 1, 2 * smooth + 1))
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, k)
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, k)
    if close > 0:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * close + 1, 2 * close + 1))
        m = cv2.morphologyEx(np.pad(m, close), cv2.MORPH_CLOSE, k)[close:-close, close:-close]
    if fill_holes:
        h, w = m.shape
        flood = np.pad(1 - m, 1, constant_values=1).astype(np.uint8)
        cv2.floodFill(flood, None, (0, 0), 2)
        holes = flood[1:-1, 1:-1] == 1
        m = (m.astype(bool) | holes).astype(np.uint8)
    return m.astype(bool)


def fit_top_edge(mask: np.ndarray, x_range: tuple[int, int], iters: int = 5, tol: float = 2.0) -> np.ndarray:
    """补全被上方物体挡住的上沿（例如被猫的爪子和毛压住的桌沿）。

    在 x_range 内取每列的最高点，用二次曲线稳健拟合：被挡住的列上沿偏低（y 偏大），
    每轮去掉比拟合曲线低 tol 像素以上的点再重新拟合。然后每列从拟合上沿填到该列原有的最低点。
    """
    out = mask.copy()
    w = mask.shape[1]
    cols = {}
    for x in range(max(0, x_range[0]), min(w, x_range[1])):
        col = np.nonzero(mask[:, x])[0]
        if len(col):
            cols[x] = (int(col.min()), int(col.max()))
    if len(cols) < 3:
        raise ValueError("可用的列太少，无法拟合上沿")
    xs = np.array(list(cols), float)
    ys = np.array([cols[int(x)][0] for x in xs], float)
    keep = np.ones(len(xs), bool)
    for _ in range(iters):
        coef = np.polyfit(xs[keep], ys[keep], 2)
        keep = ys - np.polyval(coef, xs) <= tol
    coef = np.polyfit(xs[keep], ys[keep], 2)
    for x, (_, bottom) in cols.items():
        y_top = int(round(float(np.polyval(coef, x))))
        out[max(0, y_top) : bottom + 1, x] = True
    return out
