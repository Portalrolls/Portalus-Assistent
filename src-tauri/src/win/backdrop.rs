//! Live backdrop for the glass material. A WebView cannot see the desktop behind its window, so
//! we grab the screen area under the island at half resolution and send it to the frontend, which
//! refracts and blurs it. The island window is excluded from capture while this runs, otherwise
//! it would photograph itself.

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE};

#[derive(Deserialize, Clone, Copy)]
pub struct Region {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Serialize, Clone)]
struct Frame {
    url: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Default)]
pub struct Backdrop {
    pub running: Arc<AtomicBool>,
    region: Arc<Mutex<Option<Region>>>,
    interval: Arc<AtomicU64>,
    kick: Arc<AtomicBool>,
}

pub fn exclude(win: &WebviewWindow, on: bool) {
    if let Ok(h) = win.hwnd() {
        unsafe {
            let _ = SetWindowDisplayAffinity(HWND(h.0), if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE });
        }
    }
}

/// `region` is in CSS pixels relative to the window. `None` stops capturing.
#[tauri::command]
pub fn backdrop_set(app: AppHandle, window: WebviewWindow, state: tauri::State<'_, Backdrop>, region: Option<Region>, interval: Option<u64>) {
    *state.region.lock().unwrap() = region;
    state.interval.store(interval.unwrap_or(600).clamp(80, 5000), Ordering::Relaxed);
    state.kick.store(true, Ordering::Relaxed);
    if region.is_none() {
        state.running.store(false, Ordering::Relaxed);
        exclude(&window, false);
        return;
    }
    if state.running.swap(true, Ordering::Relaxed) {
        return;
    }
    exclude(&window, true);
    let (region, interval, running, kick) = (state.region.clone(), state.interval.clone(), state.running.clone(), state.kick.clone());
    std::thread::spawn(move || {
        let mut last = 0u64;
        let mut waited = 0u64;
        while running.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(40));
            waited += 40;
            if waited < interval.load(Ordering::Relaxed) && !kick.swap(false, Ordering::Relaxed) {
                continue;
            }
            waited = 0;
            let Some(r) = *region.lock().unwrap() else { continue };
            let Some(win) = app.get_webview_window(super::island::LABEL) else { break };
            let origin = win.outer_position().unwrap_or_default();
            let scale = win.scale_factor().unwrap_or(1.0);
            let sx = origin.x + (r.x * scale) as i32;
            let sy = origin.y + (r.y * scale) as i32;
            let (sw, sh) = ((r.w * scale) as i32, (r.h * scale) as i32);
            if sw < 8 || sh < 8 {
                continue;
            }
            let Some((rgb, dw, dh)) = grab(sx, sy, sw, sh) else { continue };
            let hash = rgb.iter().step_by(97).fold(1469598103934665603u64, |h, b| (h ^ *b as u64).wrapping_mul(1099511628211));
            if hash == last {
                continue;
            }
            last = hash;
            let mut jpg = Vec::new();
            if image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpg, 62)
                .encode(&rgb, dw as u32, dh as u32, image::ExtendedColorType::Rgb8)
                .is_err()
            {
                continue;
            }
            let url = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(&jpg));
            let _ = app.emit_to(super::island::LABEL, "backdrop", Frame { url, x: r.x, y: r.y, w: r.w, h: r.h });
        }
    });
}

/// Half-resolution copy of a screen rectangle as tightly packed RGB.
fn grab(x: i32, y: i32, w: i32, h: i32) -> Option<(Vec<u8>, i32, i32)> {
    let (dw, dh) = ((w / 2).max(1), (h / 2).max(1));
    unsafe {
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, dw, dh);
        let old = SelectObject(mem, bmp.into());
        SetStretchBltMode(mem, HALFTONE);
        let ok = StretchBlt(mem, 0, 0, dw, dh, Some(screen), x, y, w, h, SRCCOPY).as_bool();
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: dw,
                biHeight: -dh,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bgra = vec![0u8; (dw * dh * 4) as usize];
        let lines = GetDIBits(mem, bmp, 0, dh as u32, Some(bgra.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS);
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        if !ok || lines == 0 {
            return None;
        }
        let mut rgb = Vec::with_capacity((dw * dh * 3) as usize);
        for px in bgra.chunks_exact(4) {
            rgb.extend_from_slice(&[px[2], px[1], px[0]]);
        }
        Some((rgb, dw, dh))
    }
}
