//! Desktop weather: a click-through layer over the whole primary screen. It is created only
//! when the user turns the effect on and destroyed when it is off, so it costs nothing by default.

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::UI::WindowsAndMessaging::*;

pub const LABEL: &str = "fx";

#[tauri::command]
pub fn fx_show(app: AppHandle, on: bool) -> Result<(), String> {
    let existing = app.get_webview_window(LABEL);
    if !on {
        if let Some(w) = existing {
            let _ = w.destroy();
        }
        return Ok(());
    }
    if existing.is_some() {
        return Ok(());
    }
    let island = app.get_webview_window(super::island::LABEL).ok_or("no island")?;
    let monitor = island.primary_monitor().map_err(|e| e.to_string())?.ok_or("no monitor")?;
    let scale = monitor.scale_factor();
    let pos = monitor.position();
    let size = monitor.size();
    let win = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("index.html?fx".into()))
        .title("Portalus FX")
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .resizable(false)
        .position(pos.x as f64 / scale, pos.y as f64 / scale)
        .inner_size(size.width as f64 / scale, size.height as f64 / scale)
        .build()
        .map_err(|e| e.to_string())?;
    let _ = win.set_ignore_cursor_events(true);
    super::webview::harden(&win);
    // Keep the island above the weather.
    let _ = island.set_always_on_top(false);
    let _ = island.set_always_on_top(true);
    Ok(())
}

#[derive(Serialize)]
pub struct Surface {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

#[derive(Serialize)]
pub struct Scene {
    cursor: (i32, i32),
    /// Visible top-level windows, front to back, in physical pixels relative to the screen.
    windows: Vec<Surface>,
    /// Top edge of the taskbar, where snow settles.
    floor: i32,
}

struct Ctx {
    out: Vec<Surface>,
    own: Vec<isize>,
    floor: i32,
}

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
    let ctx = &mut *(lparam.0 as *mut Ctx);
    if ctx.own.contains(&(hwnd.0 as isize)) || !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return true.into();
    }
    let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    let mut class = [0u16; 64];
    let n = GetClassNameW(hwnd, &mut class);
    let class = String::from_utf16_lossy(&class[..n.max(0) as usize]);
    if class == "Shell_TrayWnd" {
        let mut r = RECT::default();
        if GetWindowRect(hwnd, &mut r).is_ok() {
            ctx.floor = r.top;
        }
        return true.into();
    }
    if ex & WS_EX_TOOLWINDOW.0 != 0 || ex & WS_EX_TRANSPARENT.0 != 0 || class == "Progman" || class == "WorkerW" {
        return true.into();
    }
    let mut cloaked = 0u32;
    let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
    if cloaked != 0 {
        return true.into();
    }
    let mut r = RECT::default();
    if DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as *mut _, std::mem::size_of::<RECT>() as u32).is_err() {
        let _ = GetWindowRect(hwnd, &mut r);
    }
    let (w, h) = (r.right - r.left, r.bottom - r.top);
    if w > 80 && h > 40 && ctx.out.len() < 40 {
        ctx.out.push(Surface { x: r.left, y: r.top, w, h });
    }
    true.into()
}

#[tauri::command]
pub fn fx_scene(app: AppHandle) -> Scene {
    let own = app.webview_windows().values().filter_map(|w| w.hwnd().ok().map(|h| h.0 as isize)).collect();
    let mut ctx = Ctx { out: Vec::new(), own, floor: i32::MAX };
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
        let _ = EnumWindows(Some(collect), LPARAM(&mut ctx as *mut Ctx as isize));
    }
    Scene { cursor: (p.x, p.y), windows: ctx.out, floor: ctx.floor }
}
