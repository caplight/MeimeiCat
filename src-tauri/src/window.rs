//! 窗口控制（PLAN-001 §1 WindowController）。所有窗口操作都经过这里，平台修正统一在此应用。

use tauri::{Runtime, WebviewWindow};

/// 应用桌宠窗口的平台修正（Windows：不进 Alt-Tab，REQ-SHELL-004）
pub fn apply_platform_fixes<R: Runtime>(win: &WebviewWindow<R>) -> tauri::Result<()> {
    #[cfg(windows)]
    {
        let hwnd = win.hwnd()?;
        crate::platform::windows::hide_from_alt_tab(hwnd)
            .map_err(|e| tauri::Error::Anyhow(e.into()))?;
    }
    #[cfg(not(windows))]
    let _ = win;
    Ok(())
}

/// TS → Rust：切换点击穿透（REQ-SHELL-002）。之后重新应用平台修正，抵消 tao 对样式的重算。
#[tauri::command]
pub fn set_click_through<R: Runtime>(window: WebviewWindow<R>, ignore: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())?;
    apply_platform_fixes(&window).map_err(|e| e.to_string())
}
