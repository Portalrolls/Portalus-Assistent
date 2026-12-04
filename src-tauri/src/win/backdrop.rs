//! Live backdrop for the glass material. A WebView cannot see the desktop behind its window, so
//! we grab the screen area under the island (the island itself is excluded from capture), bend it
//! like thick glass with a displacement map computed here, and send a small JPEG. The frontend
//! only paints the picture, so glass stays smooth instead of re-running SVG filters per frame.

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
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

/// Where the island sits inside the region, in CSS pixels. The lens map is built from it.
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub struct Shape {
    ix: f64,
    iy: f64,
    w: f64,
    h: f64,
    r: f64,
    band: f64,
    flat_top: bool,
}

#[derive(Serialize, Clone)]
struct Frame {
    url: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// Per-destination-pixel sampling offset, in half-resolution pixels.
#[derive(Clone)]
struct LensMap {
    dx: Vec<f32>,
    dy: Vec<f32>,
}

/// The same rounded-edge band lens the browser preview draws with feDisplacementMap:
/// near the rim the samples are pushed outward, the centre stays clear.
fn build_map(dw: i32, dh: i32, s: Shape, scale: f64) -> LensMap {
    let (dw, dh) = (dw.max(1) as usize, dh.max(1) as usize);
    let fx = (scale / 2.0).max(0.001) as f32; // CSS pixel -> half-resolution pixels
    let cx = (s.ix + s.w / 2.0) as f32;
    let cy = (s.iy + s.h / 2.0) as f32;
    let hw = (s.w / 2.0).max(1.0) as f32;
    let hh = (s.h / 2.0).max(1.0) as f32;
    let r = (s.r.min(s.w / 2.0).min(s.h / 2.0)).max(0.0) as f32;
    let band = (s.band.max(1.0)) as f32;
    let strength = (band * 1.2 * fx) as f32; // maximum sample shift
    let n = dw * dh;
    let mut dx = Vec::with_capacity(n);
    let mut dy = Vec::with_capacity(n);
    for j in 0..dh {
        for i in 0..dw {
            let px = (i as f32 / fx) - cx;
            let mut py = (j as f32 / fx) - cy;
            // attached to the top: no edge up there, treat the shape as extending upward
            if s.flat_top && py < 0.0 {
                py = 0.0;
            }
            let qx = px.abs() - (hw - r);
            let qy = py.abs() - (hh - r);
            let ox = qx.max(0.0);
            let oy = qy.max(0.0);
            let dist = ox.hypot(oy) + qx.max(qy).min(0.0) - r; // < 0 inside
            let (mut mx, mut my) = (0.0f32, 0.0f32);
            if dist < 0.0 && dist > -band {
                let (nx, ny) = if ox > 0.0 || oy > 0.0 {
                    let l = ox.hypot(oy).max(1e-4);
                    ((ox / l) * px.signum(), (oy / l) * py.signum())
                } else if qx > qy {
                    (px.signum(), 0.0)
                } else {
                    (0.0, py.signum())
                };
                let f = (1.0 + dist / band).powf(2.2);
                mx = nx * f * strength;
                my = ny * f * strength;
            }
            dx.push(mx);
            dy.push(my);
        }
    }
    LensMap { dx, dy }
}

/// Bilinear sample of `rgb` shifted by the lens map. Out-of-bounds samples repeat the edge.
fn warp(rgb: &[u8], dw: i32, dh: i32, map: &LensMap) -> Vec<u8> {
    let (dw, dh) = (dw.max(1) as usize, dh.max(1) as usize);
    let mut out = Vec::with_capacity(dw * dh * 3);
    for j in 0..dh {
        for i in 0..dw {
            let k = j * dw + i;
            let xc = (i as f32 + map.dx[k]).clamp(0.0, (dw - 1) as f32);
            let yc = (j as f32 + map.dy[k]).clamp(0.0, (dh - 1) as f32);
            let x0 = xc as usize;
            let y0 = yc as usize;
            let x1 = (x0 + 1).min(dw - 1);
            let y1 = (y0 + 1).min(dh - 1);
            let ax = xc - x0 as f32;
            let ay = yc - y0 as f32;
            let at = |x: usize, y: usize| -> [f32; 3] {
                let q = (y * dw + x) * 3;
                [rgb[q] as f32, rgb[q + 1] as f32, rgb[q + 2] as f32]
            };
            let a = at(x0, y0);
            let b = at(x1, y0);
            let c = at(x0, y1);
            let d = at(x1, y1);
            for ch in 0..3 {
                let top = a[ch] + (b[ch] - a[ch]) * ax;
                let bot = c[ch] + (d[ch] - c[ch]) * ax;
                out.push((top + (bot - top) * ay) as u8);
            }
        }
    }
    out
}

fn map_key(dw: i32, dh: i32, s: Shape, scale: f64) -> String {
    format!(
        "{}|{}|{}|{}|{}|{}|{}|{}|{}|{}",
        dw,
        dh,
        s.ix as i32,
        s.iy as i32,
        s.w as i32,
        s.h as i32,
        (s.r * 10.0) as i32,
        (s.band * 10.0) as i32,
        s.flat_top as u8,
        (scale * 100.0) as i32
    )
}

#[derive(Default)]
pub struct Backdrop {
    pub running: Arc<AtomicBool>,
    region: Arc<Mutex<Option<Region>>>,
    shape: Arc<Mutex<Option<Shape>>>,
    interval: Arc<AtomicU64>,
    kick: Arc<AtomicBool>,
    maps: Arc<Mutex<HashMap<String, LensMap>>>,
}

pub fn exclude(win: &WebviewWindow, on: bool) {
    if let Ok(h) = win.hwnd() {
        unsafe {
            let _ = SetWindowDisplayAffinity(HWND(h.0), if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE });
        }
    }
}

/// `region` is in CSS pixels relative to the window; `shape` describes the island inside it.
/// `None` stops the capture thread.
#[tauri::command]
pub fn backdrop_set(app: AppHandle, window: WebviewWindow, state: tauri::State<'_, Backdrop>, region: Option<Region>, interval: Option<u64>, shape: Option<Shape>) {
    *state.region.lock().unwrap() = region;
    *state.shape.lock().unwrap() = shape;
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
    let (region, shape, interval, running, kick, maps) = (
        state.region.clone(),
        state.shape.clone(),
        state.interval.clone(),
        state.running.clone(),
        state.kick.clone(),
        state.maps.clone(),
    );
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
            // Bend the picture here so the frontend paints a plain image, no filters.
            let rgb = match *shape.lock().unwrap() {
                Some(s) => {
                    let key = map_key(dw, dh, s, scale);
                    let lens = {
                        let mut cache = maps.lock().unwrap();
                        if cache.len() > 16 {
                            cache.clear();
                        }
                        cache.entry(key).or_insert_with(|| build_map(dw, dh, s, scale)).clone()
                    };
                    warp(&rgb, dw, dh, &lens)
                }
                None => rgb,
            };
            let mut jpg = Vec::new();
            if image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpg, 68)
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
