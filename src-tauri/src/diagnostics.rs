//! 诊断日志（T001-27）：正式版里前端出错时看不到控制台，把启动信息和前端错误写到日志文件。
//!
//! 位置：Windows `%LOCALAPPDATA%\com.caplight.meimeicat\logs\meimei.log`，
//! macOS `~/Library/Logs/com.caplight.meimeicat/meimei.log`。
//! 隐私（宪章 II）：只记录窗口几何、显示器信息和前端异常文本；**绝不记录按键**（按键事件只发物理键名给前端，
//! 前端的异常文本里也不包含按键）。文件超过上限时轮换为 `meimei.log.old`，只保留一份旧文件。

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

const FILE_NAME: &str = "meimei.log";
/// 单个日志文件上限；超过后轮换
const MAX_BYTES: u64 = 256 * 1024;
/// 单条消息上限（字符数），防止异常文本过长
const MAX_MESSAGE_CHARS: usize = 2000;

/// 一条日志：`[秒级时间戳] [来源] 内容`，内容截断到上限
pub fn format_entry(ts: u64, source: &str, message: &str) -> String {
    let mut text: String = message.chars().take(MAX_MESSAGE_CHARS).collect();
    if message.chars().count() > MAX_MESSAGE_CHARS {
        text.push('…');
    }
    format!("[{ts}] [{source}] {text}\n")
}

/// 追加一条日志；文件超过上限先轮换
pub fn append(path: &Path, entry: &str) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    if fs::metadata(path).map(|m| m.len()).unwrap_or(0) > MAX_BYTES {
        fs::rename(path, path.with_extension("log.old"))?;
    }
    let mut f = OpenOptions::new().create(true).append(true).open(path)?;
    f.write_all(entry.as_bytes())
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default()
}

/// 写一条日志；写不进去也不影响运行
pub fn log(app: &AppHandle, source: &str, message: &str) {
    if let Ok(dir) = app.path().app_log_dir() {
        let _ = append(&dir.join(FILE_NAME), &format_entry(now(), source, message));
    }
}

/// 前端上报未捕获的异常（正式版没有开发者工具，只能这样看到）
#[tauri::command]
pub fn log_frontend_error(app: AppHandle, message: String) {
    log(&app, "frontend", &message);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entry_has_timestamp_source_and_newline() {
        assert_eq!(
            format_entry(42, "shell", "窗口已显示"),
            "[42] [shell] 窗口已显示\n"
        );
    }

    #[test]
    fn long_messages_are_truncated() {
        let long = "x".repeat(MAX_MESSAGE_CHARS + 50);
        let e = format_entry(1, "frontend", &long);
        assert!(e.chars().count() < MAX_MESSAGE_CHARS + 30);
        assert!(e.contains('…'));
    }

    #[test]
    fn append_creates_dirs_and_rotates_when_too_big() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let path = tmp.path().join("logs").join(FILE_NAME);
        append(&path, "a\n").expect("append");
        assert_eq!(fs::read_to_string(&path).expect("read"), "a\n");

        fs::write(
            &path,
            vec![b'x'; usize::try_from(MAX_BYTES).unwrap_or(0) + 1],
        )
        .expect("fill");
        append(&path, "b\n").expect("append after rotate");
        assert_eq!(fs::read_to_string(&path).expect("read"), "b\n");
        assert!(path.with_extension("log.old").exists());
    }
}
