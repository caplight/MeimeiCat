//! 平台差异只允许出现在这里（宪章 VI、NFR-PORT-001）。

#[cfg(target_os = "macos")]
pub mod macos;
#[cfg(windows)]
pub mod windows;
