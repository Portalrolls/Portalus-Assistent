//! The island window is a fixed transparent layer at the top of the screen. It ignores the mouse
//! everywhere except the regions the frontend reports (the pill and any open panel), so it never
//! blocks the apps underneath. A light polling thread watches the cursor and the global chord.

use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

pub const LABEL: &str = "island";

#[derive(Deserialize, Clone, Copy, Debug)]
pub struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

pub struct Island {
    rects: Arc<Mutex<Vec<Rect>>>,
    keys: Arc<Mutex<Vec<i32>>>,
    focused: Arc<AtomicBool>,
    /// Set after anything that may have touched window styles; the watcher re-applies click-through.
    force: Arc<AtomicBool>,
    /// The agent is running; Esc stops it and real mouse movement is left alone.
    agent: Arc<AtomicBool>,
}

impl Default for Island {
    fn default() -> Self {
        Self {
            rects: Arc::new(Mutex::new(Vec::new())),
            // F8 + G
            keys: Arc::new(Mutex::new(vec![0x77, 0x47])),
            focused: Arc::new(AtomicBool::new(false)),
            force: Arc::new(AtomicBool::new(false)),
            agent: Arc::new(AtomicBool::new(false)),
        }
    }
}

pub fn place(app: &AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let size = win.outer_size().unwrap_or_default();
        let area = monitor.work_area();
        let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
        let _ = win.set_position(PhysicalPosition::new(x, area.position.y));
    }
    let _ = win.set_ignore_cursor_events(true);
    super::webview::harden(&win);
    let _ = win.show();
}

pub fn start_threads(app: &AppHandle) {
    let state = app.state::<Island>();
    let rects = state.rects.clone();
    let keys = state.keys.clone();
    let force = state.force.clone();
    let agent = state.agent.clone();
    let handle = app.clone();
    std::thread::spawn(move || {
        let Some(win) = handle.get_webview_window(LABEL) else { return };
        let mut inside = false;
        let mut origin = win.outer_position().unwrap_or_default();
        let mut scale = win.scale_factor().unwrap_or(1.0);
        let mut chord_down = false;
        let mut fullscreen = false;
        let mut tick: u32 = 0;
        let mut events = super::events::Watch::default();
        let mut near = true;
        let mut esc_down = false;
        let mut healed = std::time::Instant::now();
        let mut last_events = std::time::Instant::now();
        let mut last_fullscreen = std::time::Instant::now();
        loop {
            // Fast polling only while the cursor is near the island; far away 60 ms is plenty for hover and the chord.
            std::thread::sleep(Duration::from_millis(if near || inside { 16 } else { 60 }));
            tick = tick.wrapping_add(if near || inside { 1 } else { 4 });
            if tick % 30 == 0 {
                origin = win.outer_position().unwrap_or(origin);
                scale = win.scale_factor().unwrap_or(scale);
            }
            let mut p = POINT::default();
            if unsafe { GetCursorPos(&mut p) }.is_ok() {
                let x = (p.x - origin.x) as f64 / scale;
                let y = (p.y - origin.y) as f64 / scale;
                let list = rects.lock().unwrap();
                let hit = list.iter().any(|r| x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
                near = list.iter().any(|r| x >= r.x - 120.0 && x <= r.x + r.w + 120.0 && y <= r.y + r.h + 120.0);
                drop(list);
                // Self-healing: once a second (or when asked) the click-through state is applied again,
                // so the transparent window can never keep swallowing clicks outside the island.
                let heal = force.swap(false, Ordering::Relaxed) || healed.elapsed() > Duration::from_secs(1);
                if heal {
                    healed = std::time::Instant::now();
                }
                if hit != inside || heal {
                    if hit != inside {
                        let _ = handle.emit("island-hover", hit);
                    }
                    inside = hit;
                    let _ = win.set_ignore_cursor_events(!inside);
                    enforce(&win, !inside);
                }
            }
            // Clipboard, power, Num Lock, layout: every 500 ms by wall clock. A tick modulo here
            // would skip runs whenever the cursor is far (tick steps by 4, 7 % 30 is never hit).
            if last_events.elapsed() >= Duration::from_millis(500) {
                last_events = std::time::Instant::now();
                events.poll(&handle);
            }
            if last_fullscreen.elapsed() >= Duration::from_millis(1000) {
                last_fullscreen = std::time::Instant::now();
                let full = foreground_fullscreen();
                if full != fullscreen {
                    fullscreen = full;
                    let _ = handle.emit("fullscreen", full);
                }
            }
            if agent.load(Ordering::Relaxed) {
                let esc = unsafe { GetAsyncKeyState(0x1B) } as u16 & 0x8000 != 0;
                if esc && !esc_down {
                    let _ = handle.emit("agent-abort", ());
                }
                esc_down = esc;
            }
            if tick % 2 == 0 {
                let combo = keys.lock().unwrap().clone();
                let down = !combo.is_empty()
                    && combo.iter().all(|k| unsafe { GetAsyncKeyState(*k) } as u16 & 0x8000 != 0);
                if down && !chord_down {
                    let _ = handle.emit("island-toggle", "toggle");
                }
                chord_down = down;
            }
        }
    });
}

/// Checks the real extended style, not tao's cached flags, and fixes it if something reset it.
fn enforce(win: &tauri::WebviewWindow, through: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_TRANSPARENT};
    let Ok(h) = win.hwnd() else { return };
    let hwnd = HWND(h.0);
    unsafe {
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let want = (WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as isize;
        let has = ex & WS_EX_TRANSPARENT.0 as isize != 0;
        if through && !has {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | want);
        } else if !through && has {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex & !(WS_EX_TRANSPARENT.0 as isize));
        }
    }
}

/// Re-apply click-through after the window was shown, hidden or restyled.
pub fn resync(app: &AppHandle, win: &tauri::WebviewWindow) {
    let state = app.state::<Island>();
    let _ = win.set_ignore_cursor_events(true);
    enforce(win, true);
    state.force.store(true, Ordering::Relaxed);
}

#[tauri::command]
pub fn agent_busy(state: tauri::State<'_, Island>, on: bool) {
    state.agent.store(on, Ordering::Relaxed);
}

#[tauri::command]
pub fn set_hit_regions(state: tauri::State<'_, Island>, rects: Vec<Rect>) {
    *state.rects.lock().unwrap() = rects;
}

/// Keyboard focus only when the user opens chat or a text field; otherwise the island never steals it.
#[tauri::command]
pub fn focus_island(app: AppHandle, state: tauri::State<'_, Island>) {
    state.focused.store(true, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.set_ignore_cursor_events(false);
        let _ = win.set_focus();
    }
}

#[tauri::command]
pub fn blur_island(state: tauri::State<'_, Island>) {
    state.focused.store(false, Ordering::Relaxed);
    state.force.store(true, Ordering::Relaxed);
}

#[tauri::command]
pub fn set_shortcut(state: tauri::State<'_, Island>, keys: Vec<i32>) -> Result<(), String> {
    if keys.is_empty() || keys.len() > 4 || keys.iter().any(|k| !(1..=0xFE).contains(k)) {
        return Err("bad shortcut".into());
    }
    *state.keys.lock().unwrap() = keys;
    Ok(())
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// True when the foreground window covers its whole monitor (games, video, presentations).
fn foreground_fullscreen() -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
    use windows::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow, GetWindowRect};
    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return false;
        }
        let mut class = [0u16; 64];
        let n = GetClassNameW(fg, &mut class);
        let class = String::from_utf16_lossy(&class[..n.max(0) as usize]);
        if class == "Progman" || class == "WorkerW" || class == "Shell_TrayWnd" {
            return false;
        }
        let mut r = RECT::default();
        if GetWindowRect(fg, &mut r).is_err() {
            return false;
        }
        let mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(mon, &mut info).as_bool() {
            return false;
        }
        let m = info.rcMonitor;
        r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom
    }
}
