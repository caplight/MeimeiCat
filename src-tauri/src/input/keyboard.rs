//! 全局键盘监听（T003-08/09/10 · REQ-F2-020..024 · PLAN-003 §1）。
//!
//! - 只向 WebView 发送物理键名（W3C `KeyboardEvent.code`）和按下/抬起，**绝不发送字符文本**；
//!   rdev 事件里的 `unicode`/`name` 字段在这里直接丢弃（REQ-F2-020）。
//! - 键名词表与 TS 共享：`src/domain/input/key-codes.json`（契约测试见下）。

use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use tauri::{AppHandle, Emitter};

use crate::menu::KeyboardStatus;

/// Rust → TS 的按键样本：只有键名和方向
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct KeySample {
    pub code: &'static str,
    pub down: bool,
}

pub const KEY_EVENT: &str = "key";

/// rdev 键 → W3C `KeyboardEvent.code`；不认识的键返回 "Unknown"
pub fn code_of(key: rdev::Key) -> &'static str {
    use rdev::Key as K;
    match key {
        K::KeyA => "KeyA",
        K::KeyB => "KeyB",
        K::KeyC => "KeyC",
        K::KeyD => "KeyD",
        K::KeyE => "KeyE",
        K::KeyF => "KeyF",
        K::KeyG => "KeyG",
        K::KeyH => "KeyH",
        K::KeyI => "KeyI",
        K::KeyJ => "KeyJ",
        K::KeyK => "KeyK",
        K::KeyL => "KeyL",
        K::KeyM => "KeyM",
        K::KeyN => "KeyN",
        K::KeyO => "KeyO",
        K::KeyP => "KeyP",
        K::KeyQ => "KeyQ",
        K::KeyR => "KeyR",
        K::KeyS => "KeyS",
        K::KeyT => "KeyT",
        K::KeyU => "KeyU",
        K::KeyV => "KeyV",
        K::KeyW => "KeyW",
        K::KeyX => "KeyX",
        K::KeyY => "KeyY",
        K::KeyZ => "KeyZ",
        K::Num0 => "Digit0",
        K::Num1 => "Digit1",
        K::Num2 => "Digit2",
        K::Num3 => "Digit3",
        K::Num4 => "Digit4",
        K::Num5 => "Digit5",
        K::Num6 => "Digit6",
        K::Num7 => "Digit7",
        K::Num8 => "Digit8",
        K::Num9 => "Digit9",
        K::Kp0 => "Numpad0",
        K::Kp1 => "Numpad1",
        K::Kp2 => "Numpad2",
        K::Kp3 => "Numpad3",
        K::Kp4 => "Numpad4",
        K::Kp5 => "Numpad5",
        K::Kp6 => "Numpad6",
        K::Kp7 => "Numpad7",
        K::Kp8 => "Numpad8",
        K::Kp9 => "Numpad9",
        K::F1 => "F1",
        K::F2 => "F2",
        K::F3 => "F3",
        K::F4 => "F4",
        K::F5 => "F5",
        K::F6 => "F6",
        K::F7 => "F7",
        K::F8 => "F8",
        K::F9 => "F9",
        K::F10 => "F10",
        K::F11 => "F11",
        K::F12 => "F12",
        K::F13 => "F13",
        K::F14 => "F14",
        K::F15 => "F15",
        K::F16 => "F16",
        K::F17 => "F17",
        K::F18 => "F18",
        K::F19 => "F19",
        K::F20 => "F20",
        K::F21 => "F21",
        K::F22 => "F22",
        K::F23 => "F23",
        K::F24 => "F24",
        K::BackQuote => "Backquote",
        K::Minus => "Minus",
        K::Equal => "Equal",
        K::LeftBracket => "BracketLeft",
        K::RightBracket => "BracketRight",
        K::BackSlash => "Backslash",
        K::SemiColon => "Semicolon",
        K::Quote => "Quote",
        K::Comma => "Comma",
        K::Dot => "Period",
        K::Slash => "Slash",
        K::IntlBackslash => "IntlBackslash",
        K::Return => "Enter",
        K::Backspace => "Backspace",
        K::Space => "Space",
        K::Tab => "Tab",
        K::CapsLock => "CapsLock",
        K::Escape => "Escape",
        K::Delete => "Delete",
        K::Insert => "Insert",
        K::Home => "Home",
        K::End => "End",
        K::PageUp => "PageUp",
        K::PageDown => "PageDown",
        K::LeftArrow => "ArrowLeft",
        K::RightArrow => "ArrowRight",
        K::UpArrow => "ArrowUp",
        K::DownArrow => "ArrowDown",
        K::PrintScreen => "PrintScreen",
        K::ScrollLock => "ScrollLock",
        K::Pause => "Pause",
        K::NumLock => "NumLock",
        K::Apps => "ContextMenu",
        K::KpReturn => "NumpadEnter",
        K::KpPlus => "NumpadAdd",
        K::KpMinus => "NumpadSubtract",
        K::KpMultiply => "NumpadMultiply",
        K::KpDivide => "NumpadDivide",
        K::KpDecimal | K::KpComma => "NumpadDecimal",
        K::KpEqual => "NumpadEqual",
        K::ShiftLeft => "ShiftLeft",
        K::ShiftRight => "ShiftRight",
        K::ControlLeft => "ControlLeft",
        K::ControlRight => "ControlRight",
        K::Alt => "AltLeft",
        K::AltGr => "AltRight",
        K::MetaLeft => "MetaLeft",
        K::MetaRight => "MetaRight",
        K::Function => "Function",
        _ => "Unknown",
    }
}

/// 只处理按键事件；鼠标等事件返回 None
pub fn sample_of(event: &rdev::EventType) -> Option<KeySample> {
    match *event {
        rdev::EventType::KeyPress(k) => Some(KeySample {
            code: code_of(k),
            down: true,
        }),
        rdev::EventType::KeyRelease(k) => Some(KeySample {
            code: code_of(k),
            down: false,
        }),
        _ => None,
    }
}

static STATUS: AtomicU8 = AtomicU8::new(0);
static STARTED: AtomicBool = AtomicBool::new(false);

fn set_status(s: KeyboardStatus) {
    let v = match s {
        KeyboardStatus::NotEnabled => 0,
        KeyboardStatus::Ok => 1,
        KeyboardStatus::NotGranted => 2,
        KeyboardStatus::ElevatedForeground => 3,
        KeyboardStatus::Failed => 4,
    };
    STATUS.store(v, Ordering::SeqCst);
}

/// 当前监听状态（托盘状态行，REQ-SHELL-016）
pub fn status() -> KeyboardStatus {
    match STATUS.load(Ordering::SeqCst) {
        1 => KeyboardStatus::Ok,
        2 => KeyboardStatus::NotGranted,
        3 => KeyboardStatus::ElevatedForeground,
        4 => KeyboardStatus::Failed,
        _ => KeyboardStatus::NotEnabled,
    }
}

/// 启动全局监听。macOS 未授权时不启动、不弹窗（REQ-F2-021），只更新状态。
pub fn start(app: &AppHandle, label: &'static str) {
    #[cfg(target_os = "macos")]
    if !crate::platform::macos::listen_access_granted() {
        set_status(KeyboardStatus::NotGranted);
        crate::shell::refresh_menu(app);
        return;
    }
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    // 只监听键盘（不要每次鼠标移动都回调到主线程）；必须在 rdev::listen 之前设置
    #[cfg(target_os = "macos")]
    crate::platform::macos::rdev_keyboard_only();
    let handle = app.clone();
    let spawned = std::thread::Builder::new()
        .name("keyboard-listener".into())
        .spawn(move || {
            // 注意（T003-14，2026-11-30 macOS 实机闪退）：rdev 在 macOS 上把事件源挂到**主线程**的
            // run loop（CFRunLoopGetMain），回调本来就在主线程执行。若再调用 set_is_main_thread(false)，
            // rdev 会在主线程上对主队列 dispatch_sync，libdispatch 判定死锁并终止进程——一按键就闪退。
            // 所以这里保持 rdev 默认值（在当前线程即主线程上直接查询键盘布局）。
            set_status(KeyboardStatus::Ok);
            crate::shell::refresh_menu(&handle);
            let emitter = handle.clone();
            // 回调只做转换和转发：event 中的 unicode / name（字符文本）在这里被丢弃
            let result = rdev::listen(move |event| {
                if let Some(sample) = sample_of(&event.event_type) {
                    let _ = emitter.emit_to(label, KEY_EVENT, sample);
                }
            });
            if result.is_err() {
                STARTED.store(false, Ordering::SeqCst);
                set_status(KeyboardStatus::Failed);
                crate::shell::refresh_menu(&handle);
            }
        });
    if spawned.is_err() {
        STARTED.store(false, Ordering::SeqCst);
        set_status(KeyboardStatus::Failed);
    }
}

/// 用户点击「授予输入监控权限…」（REQ-F2-022）：请求权限、打开系统设置，
/// 之后每 2 s 检查一次（最多 60 s），授权后自动开始监听。
pub fn request_permission(app: &AppHandle, label: &'static str) {
    #[cfg(target_os = "macos")]
    {
        use crate::platform::macos;
        if macos::listen_access_granted() {
            start(app, label);
            return;
        }
        macos::request_listen_access();
        macos::open_input_monitoring_settings();
        let handle = app.clone();
        std::thread::spawn(move || {
            for _ in 0..30 {
                std::thread::sleep(std::time::Duration::from_secs(2));
                if macos::listen_access_granted() {
                    start(&handle, label);
                    return;
                }
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, label);
}

#[cfg(test)]
mod tests {
    use super::*;
    use rdev::Key;

    /// 与 TS 共享的词表
    fn contract() -> Vec<String> {
        let json = include_str!("../../../src/domain/input/key-codes.json");
        let v: serde_json::Value =
            serde_json::from_str(json).expect("key-codes.json 不是合法 JSON");
        v["codes"]
            .as_array()
            .expect("codes 应为数组")
            .iter()
            .filter_map(|c| c.as_str().map(str::to_owned))
            .collect()
    }

    const ALL_KEYS: &[Key] = &[
        Key::Alt,
        Key::AltGr,
        Key::Backspace,
        Key::CapsLock,
        Key::ControlLeft,
        Key::ControlRight,
        Key::Delete,
        Key::DownArrow,
        Key::End,
        Key::Escape,
        Key::F1,
        Key::F2,
        Key::F3,
        Key::F4,
        Key::F5,
        Key::F6,
        Key::F7,
        Key::F8,
        Key::F9,
        Key::F10,
        Key::F11,
        Key::F12,
        Key::F13,
        Key::F14,
        Key::F15,
        Key::F16,
        Key::F17,
        Key::F18,
        Key::F19,
        Key::F20,
        Key::F21,
        Key::F22,
        Key::F23,
        Key::F24,
        Key::Home,
        Key::LeftArrow,
        Key::MetaLeft,
        Key::MetaRight,
        Key::PageDown,
        Key::PageUp,
        Key::Return,
        Key::RightArrow,
        Key::ShiftLeft,
        Key::ShiftRight,
        Key::Space,
        Key::Tab,
        Key::UpArrow,
        Key::PrintScreen,
        Key::ScrollLock,
        Key::Pause,
        Key::NumLock,
        Key::BackQuote,
        Key::Num1,
        Key::Num2,
        Key::Num3,
        Key::Num4,
        Key::Num5,
        Key::Num6,
        Key::Num7,
        Key::Num8,
        Key::Num9,
        Key::Num0,
        Key::Minus,
        Key::Equal,
        Key::KeyQ,
        Key::KeyW,
        Key::KeyE,
        Key::KeyR,
        Key::KeyT,
        Key::KeyY,
        Key::KeyU,
        Key::KeyI,
        Key::KeyO,
        Key::KeyP,
        Key::LeftBracket,
        Key::RightBracket,
        Key::KeyA,
        Key::KeyS,
        Key::KeyD,
        Key::KeyF,
        Key::KeyG,
        Key::KeyH,
        Key::KeyJ,
        Key::KeyK,
        Key::KeyL,
        Key::SemiColon,
        Key::Quote,
        Key::BackSlash,
        Key::IntlBackslash,
        Key::KeyZ,
        Key::KeyX,
        Key::KeyC,
        Key::KeyV,
        Key::KeyB,
        Key::KeyN,
        Key::KeyM,
        Key::Comma,
        Key::Dot,
        Key::Slash,
        Key::Insert,
        Key::KpReturn,
        Key::KpMinus,
        Key::KpPlus,
        Key::KpMultiply,
        Key::KpDivide,
        Key::KpDecimal,
        Key::KpEqual,
        Key::KpComma,
        Key::Kp0,
        Key::Kp1,
        Key::Kp2,
        Key::Kp3,
        Key::Kp4,
        Key::Kp5,
        Key::Kp6,
        Key::Kp7,
        Key::Kp8,
        Key::Kp9,
        Key::Function,
        Key::Apps,
        Key::VolumeUp,
        Key::Unknown(999),
    ];

    #[test]
    fn every_emitted_code_is_in_the_shared_contract() {
        let codes = contract();
        for key in ALL_KEYS {
            let code = code_of(*key);
            assert!(
                code == "Unknown" || codes.iter().any(|c| c == code),
                "{key:?} → {code} 不在 key-codes.json 中"
            );
        }
    }

    #[test]
    fn letters_digits_and_numpad_follow_w3c_names() {
        assert_eq!(code_of(Key::KeyA), "KeyA");
        assert_eq!(code_of(Key::KeyZ), "KeyZ");
        assert_eq!(code_of(Key::Num0), "Digit0");
        assert_eq!(code_of(Key::Num7), "Digit7");
        assert_eq!(code_of(Key::Kp3), "Numpad3");
        assert_eq!(code_of(Key::F11), "F11");
    }

    #[test]
    fn named_keys_follow_w3c_names() {
        assert_eq!(code_of(Key::Return), "Enter");
        assert_eq!(code_of(Key::KpReturn), "NumpadEnter");
        assert_eq!(code_of(Key::LeftArrow), "ArrowLeft");
        assert_eq!(code_of(Key::Alt), "AltLeft");
        assert_eq!(code_of(Key::AltGr), "AltRight");
        assert_eq!(code_of(Key::Dot), "Period");
        assert_eq!(code_of(Key::SemiColon), "Semicolon");
        assert_eq!(code_of(Key::BackQuote), "Backquote");
        assert_eq!(code_of(Key::Apps), "ContextMenu");
    }

    #[test]
    fn unmapped_keys_become_unknown() {
        assert_eq!(code_of(Key::Unknown(999)), "Unknown");
        assert_eq!(code_of(Key::VolumeUp), "Unknown");
    }

    #[test]
    fn only_key_events_produce_samples() {
        assert_eq!(
            sample_of(&rdev::EventType::KeyPress(Key::KeyJ)),
            Some(KeySample {
                code: "KeyJ",
                down: true
            })
        );
        assert_eq!(
            sample_of(&rdev::EventType::KeyRelease(Key::KeyJ)),
            Some(KeySample {
                code: "KeyJ",
                down: false
            })
        );
        assert_eq!(
            sample_of(&rdev::EventType::MouseMove { x: 1.0, y: 2.0 }),
            None
        );
    }

    #[test]
    fn req_f2_020_serialized_sample_has_no_text_field() {
        let json = serde_json::to_value(KeySample {
            code: "KeyP",
            down: true,
        })
        .unwrap_or_default();
        let keys: Vec<_> = json
            .as_object()
            .map(|o| o.keys().cloned().collect())
            .unwrap_or_default();
        assert_eq!(keys, vec!["code".to_owned(), "down".to_owned()]);
    }
}
