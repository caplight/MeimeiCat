//! 煤煤桌宠：Rust 平台适配层入口（ADR-0004）。
//!
//! 这一层只负责窗口、托盘、全局输入、设置和权限；行为逻辑都在 TS 域层（`src/domain/`）。

mod cursor;
mod diagnostics;
mod input;
mod menu;
mod placement;
mod platform;
mod settings;
mod shell;
mod window;

use std::time::Duration;

const MAIN_WINDOW: &str = "main";
/// 60 Hz 光标轮询（PLAN-002 §1）
const CURSOR_POLL_INTERVAL: Duration = Duration::from_millis(16);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // REQ-SHELL-020：必须最先注册
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            shell::reveal(app);
        }))
        .invoke_handler(tauri::generate_handler![
            window::set_click_through,
            shell::get_settings,
            diagnostics::log_frontend_error,
            diagnostics::log_frontend_info,
            diagnostics::get_diag_flags,
            diagnostics::save_diag_png
        ])
        .setup(|app| {
            shell::setup(app.handle(), MAIN_WINDOW)?;
            input::keyboard::start(app.handle(), MAIN_WINDOW);
            cursor::spawn(app.handle().clone(), MAIN_WINDOW, CURSOR_POLL_INTERVAL);
            diagnostics::maybe_open_devtools(app.handle(), MAIN_WINDOW);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
