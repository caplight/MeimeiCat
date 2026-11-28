//! 窗口位置（T001-11/12 · REQ-SHELL-005/006/014 · PLAN-001 §4）。纯函数，物理 px。

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// 默认位置离工作区右下角的边距
pub const MARGIN: i32 = 24;

/// 主显示器工作区右下角（REQ-SHELL-006 首次启动和回退位置）
pub fn default_position(size: (i32, i32), primary: Rect) -> (i32, i32) {
    (
        primary.x + primary.w - size.0 - MARGIN,
        primary.y + primary.h - size.1 - MARGIN,
    )
}

fn overlap(a: (i32, i32), size: (i32, i32), r: Rect) -> i64 {
    let w = (a.0 + size.0).min(r.x + r.w) - a.0.max(r.x);
    let h = (a.1 + size.1).min(r.y + r.h) - a.1.max(r.y);
    if w <= 0 || h <= 0 {
        0
    } else {
        i64::from(w) * i64::from(h)
    }
}

fn clamp_into(pos: (i32, i32), size: (i32, i32), r: Rect) -> (i32, i32) {
    let max_x = (r.x + r.w - size.0).max(r.x);
    let max_y = (r.y + r.h - size.1).max(r.y);
    (pos.0.clamp(r.x, max_x), pos.1.clamp(r.y, max_y))
}

/// 让窗口完整落在某个工作区内（REQ-SHELL-005）：
/// 选与窗口重叠面积最大的工作区并夹回；与任何工作区都不重叠时回退到默认位置。
pub fn constrain(
    pos: (i32, i32),
    size: (i32, i32),
    work_areas: &[Rect],
    primary: Rect,
) -> (i32, i32) {
    work_areas
        .iter()
        .map(|r| (overlap(pos, size, *r), r))
        .filter(|(area, _)| *area > 0)
        .max_by_key(|(area, _)| *area)
        .map_or_else(
            || default_position(size, primary),
            |(_, r)| clamp_into(pos, size, *r),
        )
}

/// 缩放时保持底边中点不动（REQ-SHELL-014）
pub fn keep_bottom_center(pos: (i32, i32), old: (i32, i32), new: (i32, i32)) -> (i32, i32) {
    (pos.0 + old.0 / 2 - new.0 / 2, pos.1 + old.1 - new.1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    const PRIMARY: Rect = Rect {
        x: 0,
        y: 0,
        w: 1920,
        h: 1040,
    };
    const SECOND: Rect = Rect {
        x: -2560,
        y: -200,
        w: 2560,
        h: 1400,
    };
    const SIZE: (i32, i32) = (600, 500);

    fn inside(pos: (i32, i32), size: (i32, i32), r: Rect) -> bool {
        pos.0 >= r.x && pos.1 >= r.y && pos.0 + size.0 <= r.x + r.w && pos.1 + size.1 <= r.y + r.h
    }

    #[test]
    fn default_is_bottom_right_of_primary_with_margin() {
        assert_eq!(
            default_position(SIZE, PRIMARY),
            (1920 - 600 - MARGIN, 1040 - 500 - MARGIN)
        );
    }

    #[test]
    fn inside_position_is_kept() {
        assert_eq!(
            constrain((100, 100), SIZE, &[PRIMARY, SECOND], PRIMARY),
            (100, 100)
        );
        assert_eq!(
            constrain((-2000, 0), SIZE, &[PRIMARY, SECOND], PRIMARY),
            (-2000, 0)
        );
    }

    #[test]
    fn partially_outside_is_pulled_back_into_the_most_overlapping_area() {
        assert_eq!(
            constrain((1700, 900), SIZE, &[PRIMARY, SECOND], PRIMARY),
            (1320, 540)
        );
        // 横跨两块屏，与副屏重叠更多 → 夹进副屏
        assert_eq!(
            constrain((-500, 100), SIZE, &[PRIMARY, SECOND], PRIMARY),
            (-600, 100)
        );
    }

    #[test]
    fn rest_on_a_disconnected_display_falls_back_to_default() {
        assert_eq!(
            constrain((5000, 5000), SIZE, &[PRIMARY], PRIMARY),
            default_position(SIZE, PRIMARY)
        );
    }

    #[test]
    fn ac_shell_014_a_scaling_keeps_bottom_center() {
        // 底边中点 = (1600, 1000)
        let pos = (1600 - 300, 1000 - 500);
        let new = keep_bottom_center(pos, (600, 500), (900, 750));
        assert_eq!((new.0 + 450, new.1 + 750), (1600, 1000));
    }

    proptest! {
        #[test]
        fn constrained_window_is_always_fully_inside_some_work_area(
            x in -10_000i32..10_000, y in -10_000i32..10_000
        ) {
            let p = constrain((x, y), SIZE, &[PRIMARY, SECOND], PRIMARY);
            prop_assert!(inside(p, SIZE, PRIMARY) || inside(p, SIZE, SECOND), "{p:?}");
        }

        #[test]
        fn constrain_is_idempotent(x in -10_000i32..10_000, y in -10_000i32..10_000) {
            let once = constrain((x, y), SIZE, &[PRIMARY, SECOND], PRIMARY);
            prop_assert_eq!(constrain(once, SIZE, &[PRIMARY, SECOND], PRIMARY), once);
        }
    }
}
