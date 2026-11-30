//! 桌面外壳适配（SPEC-001 · PLAN-001）：托盘、窗口状态、设置持久化。
//!
//! 只做 IO 与 Tauri 调用；决策都在纯函数里（`menu`、`settings`、`placement`，均有单元测试）。
//! 所有窗口操作之后都调用 `apply_platform_fixes`（research/06 §2.1：tao 会覆盖窗口样式）。

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent, Wry,
};

use crate::menu::{self, MenuCommand, MenuEntry, SkinOption};
use crate::placement::{self, Rect};
use crate::settings::{self, Settings, WindowPlacement};
use crate::window::apply_platform_fixes;

/// 100% 缩放时的窗口逻辑尺寸（PLAN-001 §2）
pub const BASE_SIZE: (f64, f64) = (480.0, 400.0);
pub const SETTINGS_EVENT: &str = "settings-changed";
const TRAY_ID: &str = "main-tray";
/// 拖动停止多久后吸附并保存（PLAN-001 §4）
const MOVE_SETTLE: Duration = Duration::from_millis(500);

pub struct Shell {
    window_label: &'static str,
    path: PathBuf,
    settings: Mutex<Settings>,
    move_generation: AtomicU64,
}

/// Rust → TS 的设置快照（PLAN-000 §6）
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsSnapshot {
    pub scale: f64,
    pub visible: bool,
    pub always_on_top: bool,
    pub privacy_mode: bool,
    pub skin: String,
}

impl From<&Settings> for SettingsSnapshot {
    fn from(s: &Settings) -> Self {
        SettingsSnapshot {
            scale: s.scale,
            visible: s.visible,
            always_on_top: s.always_on_top,
            privacy_mode: s.privacy_mode,
            skin: s.skin.clone(),
        }
    }
}

impl Shell {
    fn lock(&self) -> MutexGuard<'_, Settings> {
        self.settings
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn save(&self) {
        let snapshot = self.lock().clone();
        // 保存失败不影响运行；日志在 T001-x 接入后记录错误码（不含任何用户数据）
        let _ = settings::save_atomic(&self.path, &snapshot);
    }
}

/// 托盘「形象」子菜单（ADR-0008）。与 assets/pet/skins/*/skin.json 保持一致（见下方测试）；
/// 制作中的形象也列出并标注，方便在桌面上做 Gate 3 评审（clarifications A-8）
fn skins() -> Vec<SkinOption> {
    let opt = |id: &str, name: &str| SkinOption {
        id: id.into(),
        name: name.into(),
    };
    vec![
        opt("placeholder", "占位形象"),
        opt("a-soft", "软萌厚涂（制作中）"),
    ]
}

fn timestamp() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_default()
}

fn work_areas(app: &AppHandle) -> (Vec<Rect>, Option<Rect>) {
    let to_rect = |m: &tauri::Monitor| {
        let a = m.work_area();
        Rect {
            x: a.position.x,
            y: a.position.y,
            w: i32::try_from(a.size.width).unwrap_or(i32::MAX),
            h: i32::try_from(a.size.height).unwrap_or(i32::MAX),
        }
    };
    let all = app
        .available_monitors()
        .map(|ms| ms.iter().map(to_rect).collect())
        .unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten().map(|m| to_rect(&m));
    (all, primary)
}

fn physical_size(win: &WebviewWindow, scale: f64) -> (i32, i32) {
    let dpi = win.scale_factor().unwrap_or(1.0);
    (
        (BASE_SIZE.0 * scale * dpi).round() as i32,
        (BASE_SIZE.1 * scale * dpi).round() as i32,
    )
}

fn place(win: &WebviewWindow, pos: (i32, i32), size: (i32, i32)) -> tauri::Result<()> {
    win.set_size(PhysicalSize::new(
        size.0.max(1) as u32,
        size.1.max(1) as u32,
    ))?;
    win.set_position(PhysicalPosition::new(pos.0, pos.1))
}

/// 启动时：读设置、摆放窗口、建托盘（REQ-SHELL-006/010/012）
pub fn setup(app: &AppHandle, window_label: &'static str) -> tauri::Result<()> {
    let path = app.path().app_config_dir()?.join("settings.json");
    // 损坏文件已被改名备份（REQ-SHELL-021）；日志接入后记录 `backup` 路径
    let settings::Loaded {
        settings: s,
        backup: _backup,
    } = settings::load_or_default(&path, &timestamp());
    let shell = Shell {
        window_label,
        path,
        settings: Mutex::new(s.clone()),
        move_generation: AtomicU64::new(0),
    };
    app.manage(shell);

    if let Some(win) = app.get_webview_window(window_label) {
        let size = physical_size(&win, s.scale);
        let (areas, primary) = work_areas(app);
        if let Some(primary) = primary {
            let wanted = s.window.as_ref().map_or_else(
                || placement::default_position(size, primary),
                |w| (w.x, w.y),
            );
            place(
                &win,
                placement::constrain(wanted, size, &areas, primary),
                size,
            )?;
        }
        win.set_always_on_top(s.always_on_top)?;
        // 诊断（T001-27）：只记录窗口几何和显示器信息，用来排查「窗口在屏幕外」之类的问题
        crate::diagnostics::log(
            app,
            "shell",
            &format!(
                "启动 v{}：窗口 {:?} {:?}，缩放 {}，显示器工作区 {:?}，可见 {}",
                app.package_info().version,
                win.outer_position().ok(),
                win.outer_size().ok(),
                win.scale_factor().unwrap_or(0.0),
                primary,
                s.visible
            ),
        );
        if !s.visible {
            win.hide()?;
        }
        apply_platform_fixes(&win)?;

        let handle = app.clone();
        win.on_window_event(move |e| {
            if let WindowEvent::Moved(_) = e {
                on_moved(&handle);
            }
            if let Some(text) = crate::diagnostics::describe_event(e) {
                crate::diagnostics::log(&handle, "window", &text);
            }
        });
        crate::diagnostics::watch_window(app.clone(), window_label);
    }

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(
            app.default_window_icon()
                .cloned()
                .ok_or(tauri::Error::InvalidIcon(std::io::Error::other(
                    "缺少默认图标",
                )))?,
        )
        .tooltip("煤煤")
        .menu(&build_menu(app, &s)?)
        // REQ-SHELL-011：macOS 左右键都弹菜单；Windows 左键切换显示
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| {
            if let Some(cmd) = menu::command_for(event.id().as_ref()) {
                handle_command(app, &cmd);
            }
        })
        .on_tray_icon_event(|tray, event| {
            if cfg!(windows)
                && let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
            {
                handle_command(tray.app_handle(), &MenuCommand::ToggleVisible);
            }
        })
        .build(app)?;
    Ok(())
}

fn to_items(
    app: &AppHandle,
    entries: &[MenuEntry],
) -> tauri::Result<Vec<Box<dyn IsMenuItem<Wry>>>> {
    entries
        .iter()
        .map(|e| -> tauri::Result<Box<dyn IsMenuItem<Wry>>> {
            Ok(match e {
                MenuEntry::Item { id, label, enabled } => Box::new(MenuItem::with_id(
                    app,
                    id.as_str(),
                    label,
                    *enabled,
                    None::<&str>,
                )?),
                MenuEntry::Check { id, label, checked } => Box::new(CheckMenuItem::with_id(
                    app,
                    id.as_str(),
                    label,
                    true,
                    *checked,
                    None::<&str>,
                )?),
                MenuEntry::Submenu { label, items } => {
                    let sub = Submenu::new(app, label, true)?;
                    for item in to_items(app, items)? {
                        sub.append(item.as_ref())?;
                    }
                    Box::new(sub)
                }
                MenuEntry::Separator => Box::new(PredefinedMenuItem::separator(app)?),
            })
        })
        .collect()
}

fn build_menu(app: &AppHandle, s: &Settings) -> tauri::Result<Menu<Wry>> {
    let version = app.package_info().version.to_string();
    let entries = menu::menu_model(s, crate::input::keyboard::status(), &skins(), &version);
    let m = Menu::new(app)?;
    for item in to_items(app, &entries)? {
        m.append(item.as_ref())?;
    }
    Ok(m)
}

/// 键盘状态变化等场景下重建托盘菜单（可在任意线程调用）
pub fn refresh_menu(app: &AppHandle) {
    let Some(shell) = app.try_state::<Shell>() else {
        return;
    };
    let s = shell.lock().clone();
    if let (Some(tray), Ok(m)) = (app.tray_by_id(TRAY_ID), build_menu(app, &s)) {
        let _ = tray.set_menu(Some(m));
    }
}

/// 执行托盘命令（也供单实例回调使用）
pub fn handle_command(app: &AppHandle, cmd: &MenuCommand) {
    let shell = app.state::<Shell>();
    if *cmd == MenuCommand::Quit {
        shell.save();
        app.exit(0);
        return;
    }
    if *cmd == MenuCommand::GrantInputMonitoring {
        crate::input::keyboard::request_permission(app, shell.window_label);
        return;
    }

    let new = {
        let mut s = shell.lock();
        *s = menu::apply_to_settings(&s, cmd);
        s.clone()
    };
    if let Some(win) = app.get_webview_window(shell.window_label) {
        let _ = apply_window_change(app, &win, cmd, &new);
    }
    shell.save();
    if let (Some(tray), Ok(m)) = (app.tray_by_id(TRAY_ID), build_menu(app, &new)) {
        let _ = tray.set_menu(Some(m));
    }
    let _ = app.emit_to(
        shell.window_label,
        SETTINGS_EVENT,
        SettingsSnapshot::from(&new),
    );
}

fn apply_window_change(
    app: &AppHandle,
    win: &WebviewWindow,
    cmd: &MenuCommand,
    s: &Settings,
) -> tauri::Result<()> {
    match cmd {
        MenuCommand::ToggleAlwaysOnTop => win.set_always_on_top(s.always_on_top)?,
        MenuCommand::ToggleVisible if s.visible => {
            win.show()?;
            // REQ-SHELL-013：置顶关闭时也要带到最前（短暂置顶再恢复，不抢焦点）
            win.set_always_on_top(true)?;
            win.set_always_on_top(s.always_on_top)?;
        }
        MenuCommand::ToggleVisible => win.hide()?,
        MenuCommand::SetScale(_) => {
            let pos = win.outer_position()?;
            let old = win.outer_size()?;
            let new = physical_size(win, s.scale);
            let pos = placement::keep_bottom_center(
                (pos.x, pos.y),
                (old.width as i32, old.height as i32),
                new,
            );
            let (areas, primary) = work_areas(app);
            let pos = primary.map_or(pos, |p| placement::constrain(pos, new, &areas, p));
            place(win, pos, new)?;
        }
        _ => {}
    }
    apply_platform_fixes(win)
}

/// 拖动结束 500 ms 后：吸附进工作区并保存位置（REQ-SHELL-005/006）
fn on_moved(app: &AppHandle) {
    let shell = app.state::<Shell>();
    let generation = shell.move_generation.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(MOVE_SETTLE);
        let shell = app.state::<Shell>();
        if shell.move_generation.load(Ordering::SeqCst) != generation {
            return; // 期间又移动过，交给最新的那一次
        }
        let Some(win) = app.get_webview_window(shell.window_label) else {
            return;
        };
        let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else {
            return;
        };
        let size = (size.width as i32, size.height as i32);
        let (areas, primary) = work_areas(&app);
        let fixed = primary.map_or((pos.x, pos.y), |p| {
            placement::constrain((pos.x, pos.y), size, &areas, p)
        });
        if fixed != (pos.x, pos.y) {
            let _ = win.set_position(PhysicalPosition::new(fixed.0, fixed.1));
            let _ = apply_platform_fixes(&win);
        }
        shell.lock().window = Some(WindowPlacement {
            x: fixed.0,
            y: fixed.1,
        });
        shell.save();
    });
}

/// 单实例回调：再次启动时把已有的煤煤显示出来（REQ-SHELL-020）
pub fn reveal(app: &AppHandle) {
    let visible = app.state::<Shell>().lock().visible;
    if !visible {
        handle_command(app, &MenuCommand::ToggleVisible);
    }
}

/// TS 启动时读取设置
#[tauri::command]
pub fn get_settings(shell: tauri::State<'_, Shell>) -> SettingsSnapshot {
    SettingsSnapshot::from(&*shell.lock())
}

#[cfg(test)]
mod tests {
    use super::skins;

    /// 菜单里的形象必须和打包进前端的 skin.json 一一对应（名字一致；制作中的要标注）
    #[test]
    fn skins_match_bundled_skin_json() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/pet/skins");
        let menu = skins();
        let mut bundled = 0;
        for entry in std::fs::read_dir(dir).expect("assets/pet/skins") {
            let path = entry.expect("entry").path().join("skin.json");
            let raw = std::fs::read_to_string(&path).expect("skin.json");
            let v: serde_json::Value = serde_json::from_str(&raw).expect("json");
            let id = v["id"].as_str().expect("id");
            let name = v["name"].as_str().expect("name");
            let wip = v["status"] == "wip";
            let opt = menu
                .iter()
                .find(|o| o.id == id)
                .unwrap_or_else(|| panic!("菜单里缺少形象 {id}"));
            assert!(
                opt.name.starts_with(name),
                "{id} 的菜单名应以「{name}」开头"
            );
            assert_eq!(
                opt.name.contains("制作中"),
                wip,
                "{id} 的「制作中」标注与 status 不一致"
            );
            bundled += 1;
        }
        assert_eq!(menu.len(), bundled + 1, "菜单 = 占位形象 + 打包的形象");
    }
}
