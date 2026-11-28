//! 煤煤桌宠：Rust 平台适配层入口（ADR-0004）。
//!
//! 这一层只负责窗口、托盘、全局输入、设置和权限；行为逻辑都在 TS 域层（`src/domain/`）。

mod cursor;
mod platform;
mod window;

use std::time::Duration;
use tauri::Manager;

const MAIN_WINDOW: &str = "main";
/// 60 Hz 光标轮询（PLAN-002 §1）
const CURSOR_POLL_INTERVAL: Duration = Duration::from_millis(16);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![window::set_click_through])
        .setup(|app| {
            if let Some(win) = app.get_webview_window(MAIN_WINDOW) {
                window::apply_platform_fixes(&win)?;
            }
            cursor::spawn(app.handle().clone(), MAIN_WINDOW, CURSOR_POLL_INTERVAL);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
