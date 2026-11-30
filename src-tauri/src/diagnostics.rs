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

use std::time::Duration;

use tauri::{AppHandle, Manager, WindowEvent};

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

/// 前端上报运行状态（启动后的心跳：页面可见性、渲染器、帧率等；不含按键）
#[tauri::command]
pub fn log_frontend_info(app: AppHandle, message: String) {
    log(&app, "frontend-info", &message);
}

/// 诊断截图允许的文件名（白名单，防止写到任意路径）
const SNAPSHOT_NAMES: [&str; 4] = [
    "stage-2s.png",
    "canvas-2s.png",
    "stage-10s.png",
    "canvas-10s.png",
];

/// 标准 base64 解码（不引入新依赖）；非法字符返回 None
pub fn decode_base64(input: &str) -> Option<Vec<u8>> {
    fn val(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some(u32::from(c - b'A')),
            b'a'..=b'z' => Some(u32::from(c - b'a') + 26),
            b'0'..=b'9' => Some(u32::from(c - b'0') + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let bytes: Vec<u8> = input.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    let trimmed = bytes
        .iter()
        .rposition(|&b| b != b'=')
        .map_or(&bytes[..0], |i| &bytes[..=i]);
    let mut out = Vec::with_capacity(trimmed.len() * 3 / 4);
    for chunk in trimmed.chunks(4) {
        let mut acc = 0u32;
        for (i, &c) in chunk.iter().enumerate() {
            acc |= val(c)? << (18 - 6 * i);
        }
        let n = match chunk.len() {
            4 => 3,
            3 => 2,
            2 => 1,
            _ => return None,
        };
        out.extend_from_slice(&acc.to_be_bytes()[1..=n]);
    }
    Some(out)
}

/// 前端把画布截图（PNG 的 base64）存进日志目录，用来判断「画布里到底有没有煤煤」
#[tauri::command]
pub fn save_diag_png(app: AppHandle, name: String, base64: String) {
    if !SNAPSHOT_NAMES.contains(&name.as_str()) {
        return;
    }
    let (Ok(dir), Some(bytes)) = (app.path().app_log_dir(), decode_base64(&base64)) else {
        return;
    };
    if fs::create_dir_all(&dir).is_ok() && fs::write(dir.join(&name), bytes).is_ok() {
        log(&app, "diag", &format!("已保存截图 {name}"));
    }
}

/// 诊断实验开关（T001-28）：环境变量 `MEIMEI_DIAG`，例如 `dom,canvas`。前端按白名单解析
#[tauri::command]
pub fn get_diag_flags() -> Option<String> {
    std::env::var("MEIMEI_DIAG").ok()
}

/// 开关里有 `devtools` 时打开网页检查器（排查 macOS 合成问题用）
pub fn maybe_open_devtools(app: &AppHandle, label: &str) {
    let wants = std::env::var("MEIMEI_DIAG")
        .map(|v| {
            v.split(',')
                .any(|f| f.trim().eq_ignore_ascii_case("devtools"))
        })
        .unwrap_or(false);
    if wants && let Some(win) = app.get_webview_window(label) {
        win.open_devtools();
        log(app, "diag", "已打开网页检查器");
    }
}

/// 值得记录的窗口事件（移动、尺寸变化太频繁，不记）
pub fn describe_event(e: &WindowEvent) -> Option<String> {
    match e {
        WindowEvent::Focused(f) => Some(format!("焦点 {f}")),
        WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
            Some(format!("缩放变为 {scale_factor}"))
        }
        WindowEvent::CloseRequested { .. } => Some("请求关闭".into()),
        WindowEvent::Destroyed => Some("已销毁".into()),
        _ => None,
    }
}

/// 启动后第 1、3、10 秒记录窗口状态：用来区分「窗口被系统藏起来了」和「窗口还在但画面空了」
pub fn watch_window(app: AppHandle, label: &'static str) {
    std::thread::spawn(move || {
        let mut elapsed = 0;
        for at in [1u64, 3, 10] {
            std::thread::sleep(Duration::from_secs(at - elapsed));
            elapsed = at;
            let Some(win) = app.get_webview_window(label) else {
                log(&app, "watch", &format!("{at}s：窗口不存在"));
                return;
            };
            log(
                &app,
                "watch",
                &format!(
                    "{at}s：可见 {:?}，最小化 {:?}，焦点 {:?}，位置 {:?}，尺寸 {:?}",
                    win.is_visible().ok(),
                    win.is_minimized().ok(),
                    win.is_focused().ok(),
                    win.outer_position().ok(),
                    win.outer_size().ok()
                ),
            );
        }
    });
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
    fn only_notable_window_events_are_described() {
        assert_eq!(
            describe_event(&WindowEvent::Focused(true)),
            Some("焦点 true".into())
        );
        assert_eq!(
            describe_event(&WindowEvent::Destroyed),
            Some("已销毁".into())
        );
        assert_eq!(
            describe_event(&WindowEvent::Moved(tauri::PhysicalPosition::new(1, 2))),
            None
        );
    }

    #[test]
    fn base64_decodes_standard_input() {
        assert_eq!(decode_base64("QUJD").as_deref(), Some(&b"ABC"[..]));
        assert_eq!(decode_base64("QUI=").as_deref(), Some(&b"AB"[..]));
        assert_eq!(decode_base64("QQ==").as_deref(), Some(&b"A"[..]));
        assert_eq!(decode_base64("").as_deref(), Some(&b""[..]));
        assert_eq!(decode_base64("Q!=="), None);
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
