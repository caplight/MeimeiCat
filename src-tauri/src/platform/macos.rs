//! macOS 平台适配：输入监控权限（REQ-F2-021/022 · PLAN-003 §1 · ADR-0024 同类边界）。
//!
//! 只使用「输入监控」（ListenEvent），不申请「辅助功能」；只在用户点击时请求。
#![allow(unsafe_code)]

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    // SAFETY: 两个函数都没有参数、只返回 bool，自 macOS 10.15 起在任意线程调用都是安全的
    safe fn CGPreflightListenEventAccess() -> bool;
    safe fn CGRequestListenEventAccess() -> bool;
}

/// 只读查询，不会弹窗
pub fn listen_access_granted() -> bool {
    CGPreflightListenEventAccess()
}

/// 发起授权请求（系统可能弹出提示，或把应用加入列表）
pub fn request_listen_access() -> bool {
    CGRequestListenEventAccess()
}

/// 打开「系统设置 → 隐私与安全性 → 输入监控」
pub fn open_input_monitoring_settings() {
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent")
        .spawn();
}

/// 让 rdev 只监听键盘事件（它读取环境变量 `KEYBOARD_ONLY`）。
/// 在启动键盘监听前调用一次；set_var 在多线程下不安全，但这个变量只有 rdev 在 listen 时读取。
pub fn rdev_keyboard_only() {
    // SAFETY: 只写一个仅供 rdev 读取的变量，写入发生在 rdev::listen 之前
    unsafe { std::env::set_var("KEYBOARD_ONLY", "1") };
}
