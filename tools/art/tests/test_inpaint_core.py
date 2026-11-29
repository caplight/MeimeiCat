"""inpaint_core 的单元测试（T006-21 本地局部重绘管线）。

运行：G:\\ArtTools\\venv\\Scripts\\python.exe -m pytest tools/art/tests -q
"""

import numpy as np
import pytest

from inpaint_core import (
    crop_box,
    flatten,
    key_alpha,
    mask_bbox,
    mask_from_shapes,
    parse_recipe,
    soft_mask,
    stitch,
    target_size,
)


# ---------- 掩码 ----------


def test_T006_21_mask_from_shapes_ellipse_rect_and_subtract():
    m = mask_from_shapes(
        (100, 80),
        [
            {"rect": [10, 10, 50, 40]},
            {"ellipse": [70, 40, 10, 10]},
            {"rect": [20, 20, 30, 30], "op": "sub"},
        ],
    )
    assert m.shape == (80, 100)
    assert m.dtype == bool
    assert m[15, 15] and m[40, 70]
    assert not m[25, 25]  # 被 sub 挖掉
    assert not m[5, 5]


def test_T006_21_mask_from_shapes_polygon():
    m = mask_from_shapes((50, 50), [{"polygon": [[0, 0], [49, 0], [0, 49]]}])
    assert m[2, 2] and not m[45, 45]


def test_T006_21_mask_from_shapes_rejects_unknown_shape():
    with pytest.raises(ValueError):
        mask_from_shapes((10, 10), [{"circle": [1, 1, 1]}])


def test_T006_21_mask_bbox():
    m = np.zeros((20, 30), bool)
    m[5:8, 10:15] = True
    assert mask_bbox(m) == (10, 5, 15, 8)
    with pytest.raises(ValueError):
        mask_bbox(np.zeros((4, 4), bool))


# ---------- 裁剪框与生成尺寸 ----------


def test_T006_21_crop_box_pads_clamps_and_respects_min_side():
    # 贴着左上角的小框：外扩后被画布截断，并保证最短边不小于 min_side
    box = crop_box((2, 3, 12, 13), pad=10, size=(400, 300), min_side=128)
    x0, y0, x1, y1 = box
    assert x0 == 0 and y0 == 0
    assert x1 - x0 >= 128 and y1 - y0 >= 128
    assert x1 <= 400 and y1 <= 300
    # 框始终包含原掩码
    assert x0 <= 2 and y0 <= 3 and x1 >= 12 and y1 >= 13


def test_T006_21_crop_box_never_exceeds_canvas():
    assert crop_box((0, 0, 50, 50), pad=500, size=(60, 40), min_side=999) == (0, 0, 60, 40)


def test_T006_21_target_size_is_multiple_of_64_and_near_area():
    w, h = target_size(300, 200, area=1024 * 1024)
    assert w % 64 == 0 and h % 64 == 0
    assert abs(w / h - 1.5) < 0.1
    assert 0.8 < (w * h) / (1024 * 1024) < 1.2


# ---------- 羽化与拼回 ----------


def test_T006_21_soft_mask_is_zero_far_outside_and_one_deep_inside():
    m = np.zeros((60, 60), bool)
    m[20:40, 20:40] = True
    s = soft_mask(m, feather=4)
    assert s.dtype == np.float32
    assert s[30, 30] == pytest.approx(1.0, abs=1e-3)
    assert s[0, 0] == 0.0
    assert s[20 - 9, 30] == 0.0  # 超出外扩范围必须严格为 0
    assert 0.0 < s[19, 30] < 1.0  # 边缘过渡


def _rgba(h, w, rgb, a):
    img = np.zeros((h, w, 4), np.uint8)
    img[..., :3] = rgb
    img[..., 3] = a
    return img


def test_T006_21_stitch_keeps_pixels_outside_mask_bit_identical():
    rng = np.random.default_rng(1)
    orig = rng.integers(0, 256, (50, 70, 4), dtype=np.uint8)
    gen = np.full((20, 30, 3), 7, np.uint8)
    soft = np.zeros((50, 70), np.float32)
    soft[25:35, 30:45] = 1.0
    out = stitch(orig, gen, (25, 20, 55, 40), soft, alpha="keep", bg=(0, 177, 64))
    outside = soft == 0
    assert np.array_equal(out[outside], orig[outside])
    assert np.all(out[28, 35, :3] == 7)
    assert out[28, 35, 3] == orig[28, 35, 3]  # keep：透明度不变


def test_T006_21_stitch_key_mode_makes_background_transparent():
    orig = _rgba(10, 10, (200, 200, 200), 255)
    bg = (0, 177, 64)
    gen = np.zeros((10, 10, 3), np.uint8)
    gen[...] = bg  # 整块生成成背景色 → 应变透明
    gen[0:2, 0:2] = (250, 250, 250)  # 一小块实体
    soft = np.ones((10, 10), np.float32)
    out = stitch(orig, gen, (0, 0, 10, 10), soft, alpha="key", bg=bg)
    assert out[5, 5, 3] == 0
    assert out[0, 0, 3] == 255
    assert tuple(out[0, 0, :3]) == (250, 250, 250)


def test_T006_21_stitch_rejects_size_mismatch():
    with pytest.raises(ValueError):
        stitch(
            _rgba(10, 10, 0, 255),
            np.zeros((5, 5, 3), np.uint8),
            (0, 0, 6, 6),
            np.ones((10, 10), np.float32),
            alpha="keep",
            bg=(0, 0, 0),
        )


# ---------- 背景铺底与抠色 ----------


def test_T006_21_flatten_composites_over_bg():
    img = _rgba(2, 2, (255, 0, 0), 0)
    img[0, 0, 3] = 255
    out = flatten(img, (0, 0, 255))
    assert tuple(out[0, 0]) == (255, 0, 0)
    assert tuple(out[1, 1]) == (0, 0, 255)


def test_T006_21_key_alpha_ramps_with_distance():
    bg = (0, 177, 64)
    rgb = np.array([[bg, (0, 190, 64), (255, 255, 255)]], np.uint8)
    a = key_alpha(rgb, bg, lo=20, hi=80)
    assert a[0, 0] == 0.0 and a[0, 1] == 0.0
    assert a[0, 2] == 1.0


# ---------- 配方 ----------


def _recipe():
    return {
        "source": "art/inbox/a-soft/a-master.png",
        "outDir": "art/work/a-soft/candidates",
        "stylePrompt": "soft painterly",
        "defaults": {"seeds": [1, 2]},
        "variants": [
            {"id": "E1", "out": "a-eyes-closed.png", "prompt": "closed eyes",
             "mask": [{"ellipse": [1, 1, 1, 1]}], "strength": 0.9},
        ],
    }


def test_T006_21_parse_recipe_merges_defaults():
    r = parse_recipe(_recipe())
    v = r.variants[0]
    assert v.seeds == [1, 2]
    assert v.strength == 0.9
    assert v.steps == 30  # 内置默认
    assert v.alpha == "keep"
    assert "soft painterly" in v.full_prompt and "closed eyes" in v.full_prompt


def test_T006_21_parse_recipe_rejects_unknown_keys_and_duplicates():
    bad = _recipe()
    bad["variants"][0]["stregth"] = 0.5
    with pytest.raises(ValueError):
        parse_recipe(bad)
    dup = _recipe()
    dup["variants"].append(dict(dup["variants"][0]))
    with pytest.raises(ValueError):
        parse_recipe(dup)


def test_T006_21_parse_recipe_validates_ranges():
    bad = _recipe()
    bad["variants"][0]["strength"] = 1.5
    with pytest.raises(ValueError):
        parse_recipe(bad)
    bad = _recipe()
    bad["variants"][0]["alpha"] = "magic"
    with pytest.raises(ValueError):
        parse_recipe(bad)


# ---------- 草图引导 ----------

from inpaint_core import apply_guides  # noqa: E402


def test_T006_21_apply_guides_patch_fills_with_ring_color_and_keeps_alpha():
    img = _rgba(40, 40, (200, 100, 50), 255)
    img[15:25, 15:25, :3] = (0, 0, 255)  # 中间一块要盖掉的「眼睛」
    img[0, 0, 3] = 0
    out = apply_guides(img, [{"patch": {"rect": [14, 14, 26, 26]}}])
    assert tuple(out[20, 20, :3]) == (200, 100, 50)
    assert out[0, 0, 3] == 0  # 透明度不变
    assert img[20, 20, 2] == 255  # 不修改输入


def test_T006_21_apply_guides_stroke_draws_color():
    img = _rgba(20, 20, (255, 255, 255), 255)
    out = apply_guides(img, [{"stroke": [[2, 10], [18, 10]], "color": "#102030", "width": 3}])
    assert tuple(out[10, 10, :3]) == (16, 32, 48)
    assert tuple(out[2, 10, :3]) == (255, 255, 255)


def test_T006_21_apply_guides_rejects_unknown():
    with pytest.raises(ValueError):
        apply_guides(_rgba(4, 4, 0, 255), [{"spray": 1}])


def test_T006_21_parse_recipe_accepts_guides():
    r = _recipe()
    r["variants"][0]["guides"] = [{"stroke": [[0, 0], [1, 1]], "color": "#000000", "width": 2}]
    assert parse_recipe(r).variants[0].guides == r["variants"][0]["guides"]


# ---------- 母版清理：封闭小洞 ----------

from inpaint_core import fill_enclosed_holes  # noqa: E402


def test_T006_10_fill_enclosed_holes_fills_small_interior_holes_only():
    img = _rgba(40, 40, (100, 100, 100), 0)
    img[5:35, 5:35, 3] = 255  # 不透明主体
    img[10:13, 10:13, 3] = 0  # 小洞（9 px）
    img[10:13, 10:13, :3] = 200
    img[20:30, 20:30, 3] = 0  # 大洞（100 px），超过上限，保留
    out, filled = fill_enclosed_holes(img, max_area=50, fill_rgb=(250, 250, 252))
    assert filled == 1
    assert out[11, 11, 3] == 255
    assert tuple(out[11, 11, :3]) == (250, 250, 252)  # alpha 0 → 全部是填充色
    assert out[25, 25, 3] == 0
    assert out[0, 0, 3] == 0  # 和画布边缘相连的透明区域不动
    assert img[11, 11, 3] == 0  # 不修改输入


def test_T006_10_fill_enclosed_holes_blends_semi_transparent_pixels():
    img = _rgba(9, 9, (0, 0, 0), 255)
    img[0, :, 3] = 0
    img[4, 4] = (100, 100, 100, 128)
    out, _ = fill_enclosed_holes(img, max_area=10, fill_rgb=(200, 200, 200))
    assert out[4, 4, 3] == 255
    assert abs(int(out[4, 4, 0]) - 150) <= 1


def test_T006_21_apply_guides_fill_paints_shape_with_color():
    img = _rgba(20, 20, (255, 255, 255), 255)
    out = apply_guides(img, [{"fill": {"rect": [0, 0, 10, 10]}, "color": "#FF0000"}])
    assert tuple(out[5, 5, :3]) == (255, 0, 0)
    assert tuple(out[15, 15, :3]) == (255, 255, 255)


def test_T006_21_apply_guides_patch_noise_is_deterministic_and_local():
    img = _rgba(40, 40, (150, 120, 110), 255)
    g = [{"patch": {"rect": [10, 10, 30, 30]}, "noise": 8}]
    a = apply_guides(img, g)
    b = apply_guides(img, g)
    assert np.array_equal(a, b)  # 固定种子，可复现
    assert a[10:30, 10:30, :3].std() > 2  # 形状内有纹理
    assert np.array_equal(a[0:5, 0:5], img[0:5, 0:5])  # 形状外不变


# ---------- 拆层底图用的引导 ----------


def test_T006_23_mask_from_shapes_reads_mask_file(tmp_path):
    from PIL import Image

    f = tmp_path / "m.png"
    arr = np.zeros((10, 12), np.uint8)
    arr[2:5, 3:6] = 255
    Image.fromarray(arr).save(f)
    m = mask_from_shapes((12, 10), [{"file": str(f)}, {"rect": [3, 2, 4, 3], "op": "sub"}])
    assert m[3, 4] and not m[2, 3] and not m[0, 0]


def test_T006_23_apply_guides_copy_moves_rgba_by_offset():
    img = _rgba(10, 20, (0, 0, 0), 0)
    img[2:4, 12:15] = (10, 20, 30, 255)
    out = apply_guides(img, [{"copy": {"rect": [12, 2, 15, 4]}, "offset": [-10, 1]}])
    assert tuple(out[3, 2]) == (10, 20, 30, 255)
    assert tuple(out[2, 12]) == (10, 20, 30, 255)  # 原处不变
    assert out[0, 0, 3] == 0


def test_T006_23_apply_guides_keep_only_and_opaque():
    img = _rgba(10, 10, (50, 60, 70), 255)
    img[0:2, 0:2, 3] = 0
    out = apply_guides(
        img,
        [
            {"keepOnly": {"rect": [0, 0, 5, 10]}},
            {"fill": {"rect": [0, 0, 2, 2]}, "color": "#FFFFFF", "opaque": True},
        ],
    )
    assert out[5, 7, 3] == 0  # keepOnly 之外变透明
    assert out[5, 2, 3] == 255
    assert tuple(out[1, 1]) == (255, 255, 255, 255)  # opaque：原本透明的地方变不透明


def test_T006_23_apply_guides_accepts_shape_lists():
    img = _rgba(10, 10, (0, 0, 0), 255)
    out = apply_guides(
        img, [{"fill": [{"rect": [0, 0, 10, 10]}, {"rect": [0, 0, 10, 5], "op": "sub"}], "color": "#FFFFFF"}]
    )
    assert tuple(out[2, 2, :3]) == (0, 0, 0)
    assert tuple(out[7, 2, :3]) == (255, 255, 255)


def test_T006_23_mask_from_shapes_and_op_intersects():
    m = mask_from_shapes((10, 10), [{"rect": [0, 0, 6, 10]}, {"rect": [4, 0, 10, 10], "op": "and"}])
    assert m[5, 4] and m[5, 5] and not m[5, 2] and not m[5, 7]


def test_T006_23_apply_guides_fill_supports_noise():
    img = _rgba(20, 20, (0, 0, 0), 255)
    out = apply_guides(img, [{"fill": {"rect": [0, 0, 20, 20]}, "color": "#808080", "noise": 6}])
    assert out[..., :3].std() > 2 and abs(out[..., :3].mean() - 128) < 3


def test_T006_23_mask_from_shapes_group_scopes_ops():
    # A ∪ (B ∩ C)：and 只作用在组内
    m = mask_from_shapes(
        (10, 10),
        [
            {"rect": [0, 0, 3, 10]},
            {"group": [{"rect": [5, 0, 10, 10]}, {"rect": [0, 0, 10, 5], "op": "and"}]},
        ],
    )
    assert m[8, 1]  # A 保留
    assert m[2, 7] and not m[8, 7]  # B ∩ C


def test_T006_23_parse_recipe_allows_guide_only_strength_zero():
    r = _recipe()
    r["variants"][0]["strength"] = 0
    assert parse_recipe(r).variants[0].strength == 0.0
    r["variants"][0]["strength"] = -0.1
    with pytest.raises(ValueError):
        parse_recipe(r)


def test_T006_23_apply_guides_copy_within_limits_destination():
    img = _rgba(10, 20, (0, 0, 0), 255)
    img[:, 10:20, :3] = 200  # 右半边是「毛」
    out = apply_guides(
        img, [{"copy": {"rect": [10, 0, 20, 10]}, "offset": [-10, 0], "within": {"rect": [0, 0, 5, 10]}}]
    )
    assert out[5, 2, 0] == 200  # 目标区域内被拷贝
    assert out[5, 7, 0] == 0  # 目标区域外不动


def test_T006_23_apply_guides_patch_from_limits_color_sources():
    img = _rgba(20, 20, (0, 0, 255), 255)  # 下半是「鼠标垫」
    img[0:8, :, :3] = (240, 190, 140)  # 上半是「桌面」
    hole = {"rect": [6, 6, 14, 14]}
    out = apply_guides(img, [{"patch": hole, "from": {"rect": [0, 10, 20, 20]}}])
    assert out[7, 10, 2] > 200 and out[7, 10, 0] < 40  # 只从垫子取色，不混入木色


from inpaint_core import remove_spill  # noqa: E402


def test_T006_10_remove_spill_replaces_greenish_pixels_only():
    img = _rgba(20, 20, (240, 190, 140), 255)  # 木色
    img[10, 5:15, :3] = (120, 200, 110)  # 一条绿边
    img[0:3, 0:3, :3] = (90, 110, 180)  # 蓝色鼠标垫不能动
    out, n = remove_spill(img, (0, 177, 64))
    assert n == 10
    assert out[10, 8, 1] < out[10, 8, 0]  # 绿边变回木色
    assert tuple(out[1, 1, :3]) == (90, 110, 180)
