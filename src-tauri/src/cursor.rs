//! 全局光标轮询（PLAN-002 §1）。两个平台都不需要任何权限。
//!
//! 每个 tick 读取光标与窗口内容区位置，只有变化时才发给 WebView（宪章 VII：降低空闲开销）。

use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Rust → TS 的光标样本。坐标均为物理 px、虚拟桌面坐标系（PLAN-000 §6）。
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PointerSample {
    pub x: f64,
    pub y: f64,
    /// 窗口内容区左上角
    pub window_x: f64,
    pub window_y: f64,
    pub scale_factor: f64,
    /// 光标所在显示器的范围（物理 px）；查询失败时宽高为 0（PLAN-002 §3）
    pub display_x: f64,
    pub display_y: f64,
    pub display_width: f64,
    pub display_height: f64,
}

/// 小于该位移（物理 px）视为没动
const EPSILON_PX: f64 = 0.5;

/// 是否需要发送：首次、光标或窗口移动超过阈值、或缩放比例变化（显示器范围不参与比较：只在光标移动时才查询）
pub fn should_emit(prev: Option<&PointerSample>, cur: &PointerSample) -> bool {
    let Some(p) = prev else { return true };
    (cur.x - p.x).abs() >= EPSILON_PX
        || (cur.y - p.y).abs() >= EPSILON_PX
        || (cur.window_x - p.window_x).abs() >= EPSILON_PX
        || (cur.window_y - p.window_y).abs() >= EPSILON_PX
        || (cur.scale_factor - p.scale_factor).abs() > f64::EPSILON
}

pub const POINTER_EVENT: &str = "pointer";

/// 启动轮询线程。Phase 0 spike：线程随进程结束；正式的停止顺序见 REQ-SHELL-022。
pub fn spawn<R: Runtime>(app: AppHandle<R>, window_label: &'static str, interval: Duration) {
    let spawned = std::thread::Builder::new()
        .name("cursor-poller".into())
        .spawn(move || {
            let mut last: Option<PointerSample> = None;
            loop {
                if let Some(win) = app.get_webview_window(window_label)
                    && let (Ok(c), Ok(pos), Ok(scale)) = (
                        app.cursor_position(),
                        win.inner_position(),
                        win.scale_factor(),
                    )
                {
                    let mut sample = PointerSample {
                        x: c.x,
                        y: c.y,
                        window_x: f64::from(pos.x),
                        window_y: f64::from(pos.y),
                        scale_factor: scale,
                        ..PointerSample::default()
                    };
                    if should_emit(last.as_ref(), &sample) {
                        if let Ok(Some(m)) = app.monitor_from_point(c.x, c.y) {
                            sample.display_x = f64::from(m.position().x);
                            sample.display_y = f64::from(m.position().y);
                            sample.display_width = f64::from(m.size().width);
                            sample.display_height = f64::from(m.size().height);
                        }
                        let _ = app.emit_to(window_label, POINTER_EVENT, sample);
                        last = Some(sample);
                    }
                }
                std::thread::sleep(interval);
            }
        });
    if let Err(e) = spawned {
        log_spawn_error(&e);
    }
}

fn log_spawn_error(e: &std::io::Error) {
    // 日志插件在 T001-x 接入；spike 阶段静默失败（窗口仍可用，只是不跟随）
    let _ = e;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(x: f64, y: f64) -> PointerSample {
        PointerSample {
            x,
            y,
            window_x: 100.0,
            window_y: 200.0,
            scale_factor: 1.5,
            ..PointerSample::default()
        }
    }

    #[test]
    fn first_sample_is_always_emitted() {
        assert!(should_emit(None, &sample(0.0, 0.0)));
    }

    #[test]
    fn sub_pixel_jitter_is_suppressed() {
        assert!(!should_emit(Some(&sample(10.0, 10.0)), &sample(10.4, 9.7)));
    }

    #[test]
    fn cursor_move_is_emitted() {
        assert!(should_emit(Some(&sample(10.0, 10.0)), &sample(10.5, 10.0)));
        assert!(should_emit(Some(&sample(10.0, 10.0)), &sample(10.0, 30.0)));
    }

    #[test]
    fn window_move_or_scale_change_is_emitted_even_if_cursor_still() {
        let prev = sample(10.0, 10.0);
        let moved = PointerSample {
            window_x: 140.0,
            ..prev
        };
        let rescaled = PointerSample {
            scale_factor: 2.0,
            ..prev
        };
        assert!(should_emit(Some(&prev), &moved));
        assert!(should_emit(Some(&prev), &rescaled));
    }

    #[test]
    fn display_change_alone_does_not_trigger_emit() {
        let prev = sample(10.0, 10.0);
        let other_display = PointerSample {
            display_width: 2560.0,
            ..prev
        };
        assert!(!should_emit(Some(&prev), &other_display));
    }

    #[test]
    fn serializes_as_camel_case_for_ts() {
        let json = serde_json::to_string(&sample(1.0, 2.0)).unwrap_or_default();
        assert!(json.contains("\"windowX\":100.0"), "{json}");
        assert!(json.contains("\"scaleFactor\":1.5"), "{json}");
        assert!(json.contains("\"displayWidth\":0.0"), "{json}");
    }
}
