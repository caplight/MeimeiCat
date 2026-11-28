//! 设置（T001-10 · REQ-SHELL-006/021 · PLAN-001 §6）。
//!
//! - 严格解析：`schema_version` 不是 1 就拒绝，不静默转换；
//! - 文件缺失 → 默认；损坏 → 改名为 `settings.json.corrupt-<ts>` 后用默认（不得崩溃）；
//! - 原子写入：先写临时文件再 rename。

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const SCHEMA_VERSION: u32 = 1;
/// REQ-SHELL-014 允许的缩放档位
pub const SCALES: [f64; 6] = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WindowPlacement {
    /// 窗口左上角（物理 px，虚拟桌面坐标）
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Settings {
    pub schema_version: u32,
    pub window: Option<WindowPlacement>,
    pub scale: f64,
    pub always_on_top: bool,
    pub privacy_mode: bool,
    pub autostart: bool,
    pub visible: bool,
    pub skin: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            schema_version: SCHEMA_VERSION,
            window: None,
            scale: 1.0,
            always_on_top: true,
            privacy_mode: false,
            autostart: false,
            visible: true,
            skin: "placeholder".into(),
        }
    }
}

#[derive(Debug, PartialEq)]
pub enum SettingsError {
    Json(String),
    UnsupportedVersion(u32),
    InvalidScale(String),
}

impl Settings {
    /// 严格解析（REQ-SHELL-021）
    pub fn parse(json: &str) -> Result<Settings, SettingsError> {
        let s: Settings =
            serde_json::from_str(json).map_err(|e| SettingsError::Json(e.to_string()))?;
        if s.schema_version != SCHEMA_VERSION {
            return Err(SettingsError::UnsupportedVersion(s.schema_version));
        }
        if !SCALES.iter().any(|v| (v - s.scale).abs() < 1e-9) {
            return Err(SettingsError::InvalidScale(s.scale.to_string()));
        }
        Ok(s)
    }

    pub fn to_json(&self) -> String {
        // 结构体只含基本类型，序列化不会失败
        serde_json::to_string_pretty(self).unwrap_or_default()
    }
}

/// 读取结果：设置 + 损坏文件被备份到的位置（如果有）
#[derive(Debug)]
pub struct Loaded {
    pub settings: Settings,
    pub backup: Option<PathBuf>,
}

pub fn load_or_default(path: &Path, timestamp: &str) -> Loaded {
    let defaults = || Loaded {
        settings: Settings::default(),
        backup: None,
    };
    let Ok(text) = std::fs::read_to_string(path) else {
        return defaults();
    };
    match Settings::parse(&text) {
        Ok(settings) => Loaded {
            settings,
            backup: None,
        },
        Err(_) => {
            let mut name = path.file_name().unwrap_or_default().to_os_string();
            name.push(format!(".corrupt-{timestamp}"));
            let backup = path.with_file_name(name);
            Loaded {
                settings: Settings::default(),
                backup: std::fs::rename(path, &backup).ok().map(|()| backup),
            }
        }
    }
}

pub fn save_atomic(path: &Path, settings: &Settings) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut tmp_name = path.file_name().unwrap_or_default().to_os_string();
    tmp_name.push(".tmp");
    let tmp = path.with_file_name(tmp_name);
    std::fs::write(&tmp, settings.to_json())?;
    // Windows 与 macOS 上 rename 都会原子地替换已有文件
    std::fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> tempfile::TempDir {
        tempfile::tempdir().expect("tempdir")
    }

    #[test]
    fn defaults_match_spec() {
        let s = Settings::default();
        assert_eq!(s.schema_version, 1);
        assert!(s.always_on_top, "置顶默认开启（REQ-SHELL-012）");
        assert!(!s.privacy_mode);
        assert!(!s.autostart, "开机自启默认关闭（REQ-SHELL-017）");
        assert!(s.visible);
        assert_eq!(s.scale, 1.0);
        assert_eq!(s.window, None);
    }

    #[test]
    fn round_trips_through_json() {
        let s = Settings {
            window: Some(WindowPlacement { x: -1200, y: 640 }),
            scale: 1.5,
            always_on_top: false,
            ..Settings::default()
        };
        assert_eq!(Settings::parse(&s.to_json()), Ok(s));
    }

    #[test]
    fn rejects_other_schema_versions() {
        let json = Settings::default()
            .to_json()
            .replace("\"schema_version\": 1", "\"schema_version\": 2");
        assert_eq!(
            Settings::parse(&json),
            Err(SettingsError::UnsupportedVersion(2))
        );
    }

    #[test]
    fn rejects_scales_outside_the_menu() {
        let json = Settings::default()
            .to_json()
            .replace("\"scale\": 1.0", "\"scale\": 3.0");
        assert!(matches!(
            Settings::parse(&json),
            Err(SettingsError::InvalidScale(_))
        ));
    }

    #[test]
    fn rejects_malformed_json_and_unknown_fields() {
        assert!(matches!(
            Settings::parse("{not json"),
            Err(SettingsError::Json(_))
        ));
        let extra = Settings::default().to_json().replacen('{', "{\"x\": 1,", 1);
        assert!(matches!(
            Settings::parse(&extra),
            Err(SettingsError::Json(_))
        ));
    }

    #[test]
    fn missing_file_gives_defaults_without_backup() {
        let dir = tmp();
        let loaded = load_or_default(&dir.path().join("settings.json"), "20261129T120000");
        assert_eq!(loaded.settings, Settings::default());
        assert!(loaded.backup.is_none());
    }

    #[test]
    fn ac_shell_021_a_corrupt_file_is_backed_up_and_defaults_used() {
        let dir = tmp();
        let path = dir.path().join("settings.json");
        std::fs::write(&path, "{broken").expect("write");
        let loaded = load_or_default(&path, "20261129T120000");
        assert_eq!(loaded.settings, Settings::default());
        let backup = loaded.backup.expect("应当备份损坏文件");
        assert_eq!(
            backup.file_name().and_then(|n| n.to_str()),
            Some("settings.json.corrupt-20261129T120000")
        );
        assert_eq!(std::fs::read_to_string(backup).expect("read"), "{broken");
        assert!(!path.exists(), "原文件应被改名");
    }

    #[test]
    fn save_then_load_returns_same_settings_and_leaves_no_temp_file() {
        let dir = tmp();
        let path = dir.path().join("settings.json");
        let s = Settings {
            scale: 0.75,
            privacy_mode: true,
            ..Settings::default()
        };
        save_atomic(&path, &s).expect("save");
        assert_eq!(load_or_default(&path, "t").settings, s);
        let names: Vec<_> = std::fs::read_dir(dir.path())
            .expect("read_dir")
            .filter_map(|e| e.ok().map(|e| e.file_name()))
            .collect();
        assert_eq!(names, vec![std::ffi::OsString::from("settings.json")]);
    }

    #[test]
    fn save_creates_missing_parent_directory() {
        let dir = tmp();
        let path = dir.path().join("nested").join("settings.json");
        save_atomic(&path, &Settings::default()).expect("save");
        assert!(path.exists());
    }
}
