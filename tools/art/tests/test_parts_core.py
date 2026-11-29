"""parts_core 的单元测试（T006-23 部件分割）。"""

import numpy as np
import pytest

from parts_core import derive_masks, parse_parts


def _cfg():
    return {
        "source": "art/work/a-soft/a-master-clean.png",
        "outDir": "art/work/a-soft/masks",
        "parts": [
            {"id": "paw_l", "box": [0, 0, 10, 10], "points": [[5, 5]], "negative": [[9, 9]]},
            {"id": "head", "points": [[1, 1]]},
            {"id": "body", "derive": {"from": "alpha", "minus": ["paw_l", "head"]}},
        ],
    }


def test_T006_23_parse_parts_accepts_valid_config():
    cfg = parse_parts(_cfg())
    assert [p.id for p in cfg.parts] == ["paw_l", "head", "body"]
    assert cfg.parts[0].box == (0, 0, 10, 10)
    assert cfg.parts[0].negative == [(9, 9)]
    assert cfg.parts[2].derive_from == "alpha"
    assert cfg.parts[2].minus == ["paw_l", "head"]


def test_T006_23_parse_parts_rejects_bad_configs():
    bad = _cfg()
    bad["parts"][0]["pointz"] = []
    with pytest.raises(ValueError):
        parse_parts(bad)
    bad = _cfg()
    bad["parts"][2]["derive"]["minus"] = ["nope"]  # 引用未定义（或定义在后面）的部件
    with pytest.raises(ValueError):
        parse_parts(bad)
    bad = _cfg()
    bad["parts"][1] = {"id": "head"}  # 既没有点也没有框，也不是推导
    with pytest.raises(ValueError):
        parse_parts(bad)
    bad = _cfg()
    bad["parts"].append({"id": "head", "points": [[0, 0]]})
    with pytest.raises(ValueError):
        parse_parts(bad)


def test_T006_23_derive_masks_subtracts_and_intersects():
    alpha = np.zeros((10, 10), bool)
    alpha[2:8, 2:8] = True
    masks = {"a": np.zeros((10, 10), bool), "b": np.zeros((10, 10), bool)}
    masks["a"][2:4, 2:8] = True
    masks["b"][0:10, 6:10] = True
    got = derive_masks("alpha", ["a"], ["b"], alpha, masks)
    expect = alpha & ~masks["a"] & masks["b"]
    assert np.array_equal(got, expect)
    with pytest.raises(ValueError):
        derive_masks("zzz", [], [], alpha, masks)


from parts_core import refine_mask  # noqa: E402


def test_T006_23_refine_mask_fills_holes_and_smooths():
    m = np.zeros((40, 40), bool)
    m[5:35, 5:35] = True
    m[15:20, 15:20] = False  # 洞（像没被选上的眼睛）
    m[38, 20] = True  # 脱离主体的碎点
    out = refine_mask(m, fill_holes=True, smooth=2)
    assert out[17, 17]  # 洞被补上
    assert out[20, 20]
    assert not out[0, 0]
    # 平滑后：脱离主体的碎点被去掉，主体保留
    assert not out[38, 20]
    assert out[10:30, 10:30].all()


def test_T006_23_parse_parts_reads_refine_options():
    cfg = _cfg()
    cfg["parts"][1].update({"fillHoles": True, "smooth": 3})
    p = parse_parts(cfg).parts[1]
    assert p.fill_holes and p.smooth == 3


def test_T006_23_refine_mask_close_bridges_notches():
    m = np.zeros((30, 30), bool)
    m[10:20, 2:28] = True
    m[10:14, 12:16] = False  # 被爪子挡出的缺口（开口朝上）
    out = refine_mask(m, close=6)
    assert out[11, 13]
    cfg = _cfg()
    cfg["parts"][2]["close"] = 6
    assert parse_parts(cfg).parts[2].close == 6


from parts_core import fit_top_edge  # noqa: E402


def test_T006_23_fit_top_edge_restores_occluded_top_edge():
    # 一张「桌子」：上沿在 y=10；中间一段被「猫」从上面压住，被挡到 y=16
    alpha = np.zeros((30, 40), bool)
    alpha[10:25, 2:38] = True
    alpha[0:16, 15:25] = True  # 猫（不透明，从上方盖下来）
    desk = np.zeros((30, 40), bool)
    desk[10:25, 2:38] = True
    desk[10:16, 15:25] = False  # 被猫挡住的部分不算桌子
    out = fit_top_edge(desk, x_range=(2, 38))
    assert out[11, 20]  # 被挡住的上沿补回来了
    assert not out[8, 20]  # 不会超过拟合出的上沿
    assert out[20, 5] and not out[5, 5]
