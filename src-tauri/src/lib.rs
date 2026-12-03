//! Portalus core. Desktop (Windows) gets the floating island window, global chord, tray,
//! media sessions, system monitor, screen tools, input control and the phone link server.
//! Mobile builds share the network layer and talk to the Kotlin plugin.

mod net;
mod secrets;
#[cfg(desktop)]
mod pair;
#[cfg(windows)]
mod win;

use tauri::Manager;

#[tauri::command]
fn platform() -> &'static str {
    if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }
}

#[tauri::command]
fn launched_at_startup() -> bool {
    std::env::args().any(|a| a == "--autostart")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_portalus::init());

    #[cfg(mobile)]
    {
        builder = builder.plugin(tauri_plugin_barcode_scanner::init());
    }

    #[cfg(windows)]
    {
        builder = builder
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec!["--autostart"]),
            ))
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                use tauri::Emitter;
                let _ = app.emit("island-toggle", "show");
            }));
    }

    builder
        // Mic, camera, clipboard and screen capture are granted to our own bundled UI without a
        // browser-style prompt; Windows and Android still apply their own OS-level privacy toggles.
        .on_permission_request(|_, kind| {
            use tauri::webview::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Microphone
                | PermissionKind::Camera
                | PermissionKind::ClipboardRead
                | PermissionKind::Notifications => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })
        .manage(net::Http::default())
        .invoke_handler(tauri::generate_handler![
            platform,
            launched_at_startup,
            net::http_request,
            net::http_stream,
            net::http_abort,
            net::http_bytes,
            net::http_upload,
            secrets::secret_get,
            secrets::secret_set,
            #[cfg(desktop)]
            pair::pair_start,
            #[cfg(desktop)]
            pair::pair_stop,
            #[cfg(desktop)]
            pair::pair_state,
            #[cfg(desktop)]
            pair::phone_send,
            #[cfg(desktop)]
            pair::phone_offer_file,
            #[cfg(windows)]
            win::island::set_hit_regions,
            #[cfg(windows)]
            win::island::focus_island,
            #[cfg(windows)]
            win::island::blur_island,
            #[cfg(windows)]
            win::island::set_shortcut,
            #[cfg(windows)]
            win::island::quit_app,
            #[cfg(windows)]
            win::media::media_state,
            #[cfg(windows)]
            win::media::media_control,
            #[cfg(windows)]
            win::sys::sys_stats,
            #[cfg(windows)]
            win::sys::sys_processes,
            #[cfg(windows)]
            win::sys::sys_kill,
            #[cfg(windows)]
            win::sys::sys_windows,
            #[cfg(windows)]
            win::sys::sys_focus_window,
            #[cfg(windows)]
            win::sys::sys_devices,
            #[cfg(windows)]
            win::screen::screenshot,
            #[cfg(windows)]
            win::record::record_start,
            #[cfg(windows)]
            win::record::record_stop,
            #[cfg(windows)]
            win::backdrop::backdrop_set,
            #[cfg(windows)]
            win::code::fs_list,
            #[cfg(windows)]
            win::code::fs_read,
            #[cfg(windows)]
            win::code::fs_write,
            #[cfg(windows)]
            win::code::fs_search,
            #[cfg(windows)]
            win::code::shell_run,
            #[cfg(windows)]
            win::code::shell_kill,
            #[cfg(windows)]
            win::island::agent_busy,
            #[cfg(windows)]
            win::extra::sys_volume,
            #[cfg(windows)]
            win::extra::clip_get,
            #[cfg(windows)]
            win::extra::clip_set,
            #[cfg(windows)]
            win::extra::app_info,
            #[cfg(windows)]
            win::stt::stt_status,
            #[cfg(windows)]
            win::stt::stt_install,
            #[cfg(windows)]
            win::stt::stt_transcribe,
            #[cfg(windows)]
            win::webview::webview_memory,
            #[cfg(windows)]
            win::screen::set_wallpaper,
            #[cfg(windows)]
            win::screen::save_image,
            #[cfg(windows)]
            win::input::cursor_move,
            #[cfg(windows)]
            win::input::cursor_click,
            #[cfg(windows)]
            win::input::type_text,
            #[cfg(windows)]
            win::input::press_keys,
            #[cfg(windows)]
            win::apps::open_app,
            #[cfg(windows)]
            win::apps::list_apps,
            #[cfg(windows)]
            win::apps::open_path,
        ])
        .setup(|app| {
            #[cfg(desktop)]
            app.manage(pair::Pair::default());
            #[cfg(windows)]
            win::setup(app)?;
            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start Portalus");
}

