//! 托盘菜单模型（T001-13 · REQ-SHELL-012..019 · PLAN-001 §5）。纯函数，与 Tauri 无关，便于测试。

use crate::settings::{SCALES, Settings};

#[derive(Debug, Clone, PartialEq)]
pub enum MenuEntry {
    Item {
        id: String,
        label: String,
        enabled: bool,
    },
    Check {
        id: String,
        label: String,
        checked: bool,
    },
    Submenu {
        label: String,
        items: Vec<MenuEntry>,
    },
    Separator,
}

/// 键盘监听状态（REQ-SHELL-016）。F2 实现前为 `NotEnabled`。
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum KeyboardStatus {
    NotEnabled,
    Ok,
    NotGranted,
    /// T003-11（Windows 管理员前台检测，Should）接入后构造
    #[allow(dead_code)]
    ElevatedForeground,
    /// 监听线程启动失败（REQ-F2-024）
    Failed,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SkinOption {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq)]
pub enum MenuCommand {
    ToggleVisible,
    ToggleAlwaysOnTop,
    SetScale(f64),
    SetSkin(String),
    TogglePrivacy,
    GrantInputMonitoring,
    Quit,
}

fn item(id: &str, label: impl Into<String>, enabled: bool) -> MenuEntry {
    MenuEntry::Item {
        id: id.into(),
        label: label.into(),
        enabled,
    }
}

fn check(id: impl Into<String>, label: impl Into<String>, checked: bool) -> MenuEntry {
    MenuEntry::Check {
        id: id.into(),
        label: label.into(),
        checked,
    }
}

pub fn menu_model(
    settings: &Settings,
    keyboard: KeyboardStatus,
    skins: &[SkinOption],
    version: &str,
) -> Vec<MenuEntry> {
    let visible_label = if settings.visible {
        "隐藏煤煤"
    } else {
        "显示煤煤"
    };
    let scales = SCALES
        .iter()
        .map(|v| {
            let checked = (v - settings.scale).abs() < 1e-9;
            check(
                format!("scale:{v}"),
                format!("{}%", (v * 100.0).round() as i32),
                checked,
            )
        })
        .collect();
    let skin_items = skins
        .iter()
        .map(|s| {
            check(
                format!("skin:{}", s.id),
                s.name.clone(),
                s.id == settings.skin,
            )
        })
        .collect();

    let mut m = vec![
        item("toggle_visible", visible_label, true),
        check("always_on_top", "置顶", settings.always_on_top),
        MenuEntry::Submenu {
            label: "大小".into(),
            items: scales,
        },
        MenuEntry::Submenu {
            label: "形象".into(),
            items: skin_items,
        },
        check("privacy_mode", "隐私模式", settings.privacy_mode),
        MenuEntry::Separator,
    ];
    let status = match keyboard {
        KeyboardStatus::NotEnabled => "键盘：尚未启用",
        KeyboardStatus::Ok => "键盘：正常",
        KeyboardStatus::NotGranted => "键盘：未授权",
        KeyboardStatus::ElevatedForeground => "键盘：不可用（前台为管理员窗口）",
        KeyboardStatus::Failed => "键盘：启动失败",
    };
    m.push(item("keyboard_status", status, false));
    if keyboard == KeyboardStatus::NotGranted {
        m.push(item("grant_input_monitoring", "授予输入监控权限…", true));
    }
    m.extend([
        MenuEntry::Separator,
        item("about", format!("关于煤煤桌宠 v{version}"), false),
        item("quit", "退出", true),
    ]);
    m
}

/// 菜单项 id → 命令；未知或只读项返回 None
pub fn command_for(id: &str) -> Option<MenuCommand> {
    match id {
        "toggle_visible" => Some(MenuCommand::ToggleVisible),
        "always_on_top" => Some(MenuCommand::ToggleAlwaysOnTop),
        "privacy_mode" => Some(MenuCommand::TogglePrivacy),
        "grant_input_monitoring" => Some(MenuCommand::GrantInputMonitoring),
        "quit" => Some(MenuCommand::Quit),
        _ => {
            if let Some(v) = id.strip_prefix("scale:") {
                let v: f64 = v.parse().ok()?;
                SCALES
                    .iter()
                    .any(|s| (s - v).abs() < 1e-9)
                    .then_some(MenuCommand::SetScale(v))
            } else {
                id.strip_prefix("skin:")
                    .filter(|s| !s.is_empty())
                    .map(|s| MenuCommand::SetSkin(s.into()))
            }
        }
    }
}

/// 只改设置的命令应用到设置上（纯函数）；其他命令原样返回
pub fn apply_to_settings(settings: &Settings, cmd: &MenuCommand) -> Settings {
    let mut s = settings.clone();
    match cmd {
        MenuCommand::ToggleVisible => s.visible = !s.visible,
        MenuCommand::ToggleAlwaysOnTop => s.always_on_top = !s.always_on_top,
        MenuCommand::TogglePrivacy => s.privacy_mode = !s.privacy_mode,
        MenuCommand::SetScale(v) => s.scale = *v,
        MenuCommand::SetSkin(id) => s.skin.clone_from(id),
        MenuCommand::GrantInputMonitoring | MenuCommand::Quit => {}
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn skins() -> Vec<SkinOption> {
        vec![SkinOption {
            id: "placeholder".into(),
            name: "占位形象".into(),
        }]
    }

    fn model(s: &Settings, k: KeyboardStatus) -> Vec<MenuEntry> {
        menu_model(s, k, &skins(), "0.1.0")
    }

    fn find_check<'a>(items: &'a [MenuEntry], wanted: &str) -> Option<&'a MenuEntry> {
        items.iter().find_map(|e| match e {
            MenuEntry::Check { id, .. } if id == wanted => Some(e),
            MenuEntry::Submenu { items, .. } => find_check(items, wanted),
            _ => None,
        })
    }

    fn labels(items: &[MenuEntry]) -> Vec<String> {
        items
            .iter()
            .map(|e| match e {
                MenuEntry::Item { label, .. } | MenuEntry::Check { label, .. } => label.clone(),
                MenuEntry::Submenu { label, .. } => format!("{label} ▸"),
                MenuEntry::Separator => "—".into(),
            })
            .collect()
    }

    #[test]
    fn top_level_layout() {
        let m = model(&Settings::default(), KeyboardStatus::NotEnabled);
        assert_eq!(
            labels(&m),
            vec![
                "隐藏煤煤",
                "置顶",
                "大小 ▸",
                "形象 ▸",
                "隐私模式",
                "—",
                "键盘：尚未启用",
                "—",
                "关于煤煤桌宠 v0.1.0",
                "退出",
            ]
        );
    }

    #[test]
    fn ac_shell_012_topmost_is_a_checkbox_reflecting_settings() {
        let on = model(&Settings::default(), KeyboardStatus::NotEnabled);
        assert!(matches!(
            find_check(&on, "always_on_top"),
            Some(MenuEntry::Check { checked: true, .. })
        ));
        let off = Settings {
            always_on_top: false,
            ..Settings::default()
        };
        let m = model(&off, KeyboardStatus::NotEnabled);
        assert!(matches!(
            find_check(&m, "always_on_top"),
            Some(MenuEntry::Check { checked: false, .. })
        ));
    }

    #[test]
    fn visibility_item_label_follows_state() {
        let hidden = Settings {
            visible: false,
            ..Settings::default()
        };
        assert_eq!(
            labels(&model(&hidden, KeyboardStatus::NotEnabled))[0],
            "显示煤煤"
        );
    }

    #[test]
    fn scale_submenu_lists_all_levels_with_current_checked() {
        let s = Settings {
            scale: 1.5,
            ..Settings::default()
        };
        let m = model(&s, KeyboardStatus::NotEnabled);
        let Some(MenuEntry::Submenu { items, .. }) = m.get(2) else {
            panic!("第 3 项应是「大小」子菜单");
        };
        assert_eq!(
            labels(items),
            vec!["50%", "75%", "100%", "125%", "150%", "200%"]
        );
        assert!(matches!(
            find_check(items, "scale:1.5"),
            Some(MenuEntry::Check { checked: true, .. })
        ));
        assert!(matches!(
            find_check(items, "scale:1"),
            Some(MenuEntry::Check { checked: false, .. })
        ));
    }

    #[test]
    fn skin_submenu_checks_current_skin() {
        let m = model(&Settings::default(), KeyboardStatus::NotEnabled);
        assert!(matches!(
            find_check(&m, "skin:placeholder"),
            Some(MenuEntry::Check { checked: true, .. })
        ));
    }

    #[test]
    fn keyboard_status_lines() {
        let line = |k| labels(&model(&Settings::default(), k))[6].clone();
        assert_eq!(line(KeyboardStatus::Ok), "键盘：正常");
        assert_eq!(
            line(KeyboardStatus::ElevatedForeground),
            "键盘：不可用（前台为管理员窗口）"
        );
        assert_eq!(line(KeyboardStatus::Failed), "键盘：启动失败");
        let not_granted = model(&Settings::default(), KeyboardStatus::NotGranted);
        assert_eq!(labels(&not_granted)[6], "键盘：未授权");
        assert_eq!(labels(&not_granted)[7], "授予输入监控权限…");
        assert!(matches!(
            &not_granted[6],
            MenuEntry::Item { enabled: false, .. }
        ));
    }

    #[test]
    fn ids_map_to_commands() {
        assert_eq!(
            command_for("toggle_visible"),
            Some(MenuCommand::ToggleVisible)
        );
        assert_eq!(
            command_for("always_on_top"),
            Some(MenuCommand::ToggleAlwaysOnTop)
        );
        assert_eq!(command_for("scale:1.25"), Some(MenuCommand::SetScale(1.25)));
        assert_eq!(
            command_for("skin:b-cel"),
            Some(MenuCommand::SetSkin("b-cel".into()))
        );
        assert_eq!(
            command_for("privacy_mode"),
            Some(MenuCommand::TogglePrivacy)
        );
        assert_eq!(
            command_for("grant_input_monitoring"),
            Some(MenuCommand::GrantInputMonitoring)
        );
        assert_eq!(command_for("quit"), Some(MenuCommand::Quit));
        assert_eq!(command_for("keyboard_status"), None);
        assert_eq!(command_for("scale:abc"), None);
        assert_eq!(command_for("scale:3"), None, "不在档位里的缩放被拒绝");
    }

    #[test]
    fn every_menu_id_round_trips_to_a_command_except_readonly_items() {
        let m = model(&Settings::default(), KeyboardStatus::NotGranted);
        fn ids(items: &[MenuEntry], out: &mut Vec<String>) {
            for e in items {
                match e {
                    MenuEntry::Item {
                        id, enabled: true, ..
                    }
                    | MenuEntry::Check { id, .. } => out.push(id.clone()),
                    MenuEntry::Submenu { items, .. } => ids(items, out),
                    _ => {}
                }
            }
        }
        let mut all = Vec::new();
        ids(&m, &mut all);
        for id in all {
            assert!(command_for(&id).is_some(), "菜单项 {id} 没有对应的命令");
        }
    }

    #[test]
    fn applying_commands_updates_settings() {
        let s = Settings::default();
        assert!(!apply_to_settings(&s, &MenuCommand::ToggleAlwaysOnTop).always_on_top);
        assert!(!apply_to_settings(&s, &MenuCommand::ToggleVisible).visible);
        assert!(apply_to_settings(&s, &MenuCommand::TogglePrivacy).privacy_mode);
        assert_eq!(
            apply_to_settings(&s, &MenuCommand::SetScale(0.75)).scale,
            0.75
        );
        assert_eq!(
            apply_to_settings(&s, &MenuCommand::SetSkin("a-soft".into())).skin,
            "a-soft"
        );
        assert_eq!(apply_to_settings(&s, &MenuCommand::Quit), s);
    }

    #[test]
    fn scale_levels_come_from_settings_constants() {
        assert_eq!(SCALES.len(), 6);
    }
}
