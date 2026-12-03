//! Windows-only services.

pub mod apps;
pub mod backdrop;
mod events;
pub mod code;
pub mod extra;
pub mod input;
pub mod island;
pub mod media;
pub mod screen;
pub mod record;
pub mod stt;
pub mod sys;
pub mod webview;
mod downloads;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, Emitter, Manager,
};

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();
    app.manage(island::Island::default());
    app.manage(sys::Monitor::default());
    app.manage(backdrop::Backdrop::default());
    app.manage(record::Recording::default());
    app.manage(stt::Stt::default());
    app.manage(code::Shells::default());
    island::place(&handle);
    island::start_threads(&handle);
    downloads::watch(&handle);

    let show = MenuItem::with_id(app, "show", "Показать остров", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Настройки", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &settings, &sep, &quit])?;
    let mut tray = TrayIconBuilder::with_id("portalus")
        .tooltip("Portalus")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                let _ = app.emit("island-toggle", "show");
            }
            "settings" => {
                let _ = app.emit("island-open", "settings");
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                let _ = tray.app_handle().emit("island-toggle", "toggle");
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
