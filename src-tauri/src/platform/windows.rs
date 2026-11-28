//! Windows 平台适配。
//!
//! REQ-SHELL-004：桌宠窗口不得出现在 Alt-Tab。tao 给无父窗口加 `WS_EX_APPWINDOW`，且每次
//! 窗口状态变化（例如切换点击穿透）都会按内部标志重算并覆盖扩展样式，所以每次窗口操作后都要
//! 重新应用「工具窗口」样式（见 docs/research/06-phase0-spike.md）。
#![allow(unsafe_code)]

use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    SWP_NOZORDER, SetWindowLongPtrW, SetWindowPos, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

/// 纯函数：加上 TOOLWINDOW、去掉 APPWINDOW，其他位保持不变
pub fn tool_window_ex_style(ex: isize) -> isize {
    let tool = WS_EX_TOOLWINDOW.0 as isize;
    let app = WS_EX_APPWINDOW.0 as isize;
    (ex | tool) & !app
}

/// 让窗口不出现在 Alt-Tab 与任务栏。样式已正确时不做任何调用。
pub fn hide_from_alt_tab(hwnd: HWND) -> windows::core::Result<()> {
    // SAFETY: hwnd 来自 tauri 的 `WebviewWindow::hwnd()`，在窗口存活期间有效；
    // Get/SetWindowLongPtrW 与 SetWindowPos 对任意有效顶层窗口句柄都是安全的调用。
    unsafe {
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let wanted = tool_window_ex_style(ex);
        if wanted == ex {
            return Ok(());
        }
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, wanted);
        SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOPMOST: isize = 0x8;
    const TRANSPARENT: isize = 0x20;
    const TOOLWINDOW: isize = 0x80;
    const APPWINDOW: isize = 0x40000;
    const NOACTIVATE: isize = 0x0800_0000;

    #[test]
    fn replaces_appwindow_with_toolwindow() {
        let before = TOPMOST | TRANSPARENT | APPWINDOW | NOACTIVATE;
        let after = tool_window_ex_style(before);
        assert_eq!(after & APPWINDOW, 0);
        assert_ne!(after & TOOLWINDOW, 0);
    }

    #[test]
    fn keeps_other_flags_untouched() {
        let before = TOPMOST | TRANSPARENT | APPWINDOW | NOACTIVATE;
        let after = tool_window_ex_style(before);
        assert_eq!(
            after & (TOPMOST | TRANSPARENT | NOACTIVATE),
            TOPMOST | TRANSPARENT | NOACTIVATE
        );
    }

    #[test]
    fn is_idempotent() {
        let once = tool_window_ex_style(APPWINDOW | TOPMOST);
        assert_eq!(tool_window_ex_style(once), once);
    }
}
