//! 煤煤桌宠：Rust 平台适配层入口（ADR-0004）。
//!
//! 这一层只负责窗口、托盘、全局输入、设置和权限；行为逻辑都在 TS 域层（`src/domain/`）。

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
