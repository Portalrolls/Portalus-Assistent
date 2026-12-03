//! Screenshots (saved to Pictures\Screenshots, plus a small JPEG for the AI), wallpapers and
//! saved images.

use base64::Engine;
use serde::Serialize;
use std::io::Cursor;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};

fn stamp() -> String {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs();
    // Local wall time is not needed for uniqueness; a compact UTC stamp keeps names sortable.
    let (d, s) = (now / 86400, now % 86400);
    let (y, m, day) = civil(d as i64);
    format!("{y:04}-{m:02}-{day:02} {:02}-{:02}-{:02}", s / 3600, s / 60 % 60, s % 60)
}

fn civil(z: i64) -> (i64, u32, u32) {
    let z = z + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + if m <= 2 { 1 } else { 0 }, m, d)
}

pub fn new_file(base: Option<PathBuf>, sub: &str, prefix: &str, ext: &str) -> String {
    folder(base, sub).join(format!("{prefix} {}.{ext}", stamp())).to_string_lossy().into_owned()
}

fn folder(base: Option<PathBuf>, sub: &str) -> PathBuf {
    let dir = base.unwrap_or_else(std::env::temp_dir).join(sub);
    let _ = std::fs::create_dir_all(&dir);
    dir
}

#[derive(Serialize)]
pub struct Shot {
    path: String,
    preview: String,
    width: u32,
    height: u32,
}

#[tauri::command]
pub async fn screenshot(app: AppHandle, save: Option<bool>, hide: Option<bool>) -> Result<Shot, String> {
    // The island is kept out of the picture with display affinity instead of hide/show: hiding a
    // click-through window and showing it again can leave it catching the mouse.
    let win = app.get_webview_window(super::island::LABEL);
    let hide = hide.unwrap_or(true);
    let glass = app.state::<super::backdrop::Backdrop>().running.load(std::sync::atomic::Ordering::Relaxed);
    if hide && !glass {
        if let Some(w) = &win {
            super::backdrop::exclude(w, true);
        }
        tokio::time::sleep(Duration::from_millis(60)).await;
    }
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<Shot, String> {
        let monitors = xcap::Monitor::all().map_err(|e| e.to_string())?;
        let monitor = monitors
            .iter()
            .find(|m| m.is_primary().unwrap_or(false))
            .or(monitors.first())
            .ok_or("no monitor")?;
        let img = monitor.capture_image().map_err(|e| e.to_string())?;
        let (width, height) = (img.width(), img.height());
        let mut path = String::new();
        if save.unwrap_or(true) {
            let file = folder(dirs::picture_dir(), "Screenshots").join(format!("Portalus {}.png", stamp()));
            img.save(&file).map_err(|e| e.to_string())?;
            path = file.to_string_lossy().into_owned();
        }
        let small = image::DynamicImage::ImageRgba8(img).resize(1280, 1280, image::imageops::FilterType::Triangle).to_rgb8();
        let mut jpg = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut Cursor::new(&mut jpg), 72)
            .encode_image(&small)
            .map_err(|e| e.to_string())?;
        Ok(Shot {
            path,
            preview: format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(&jpg)),
            width,
            height,
        })
    })
    .await
    .map_err(|e| e.to_string());
    if hide && !glass {
        if let Some(w) = &win {
            super::backdrop::exclude(w, false);
        }
    }
    if let Some(w) = &win {
        super::island::resync(&app, w);
    }
    result?
}

#[tauri::command]
pub fn set_wallpaper(base64_data: String, ext: Option<String>) -> Result<String, String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDWININICHANGE, SPIF_UPDATEINIFILE, SPI_SETDESKWALLPAPER,
    };
    let raw = base64_data.split(',').next_back().unwrap_or("");
    let bytes = base64::engine::general_purpose::STANDARD.decode(raw).map_err(|e| e.to_string())?;
    let ext = ext.unwrap_or_else(|| "jpg".into()).chars().filter(|c| c.is_ascii_alphanumeric()).take(4).collect::<String>();
    let file = folder(dirs::picture_dir(), "Portalus").join(format!("Обои {}.{ext}", stamp()));
    std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;
    let wide: Vec<u16> = file.to_string_lossy().encode_utf16().chain(Some(0)).collect();
    unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide.as_ptr() as *mut _),
            SPIF_UPDATEINIFILE | SPIF_SENDWININICHANGE,
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(file.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn save_image(base64_data: String, ext: Option<String>) -> Result<String, String> {
    let raw = base64_data.split(',').next_back().unwrap_or("");
    let bytes = base64::engine::general_purpose::STANDARD.decode(raw).map_err(|e| e.to_string())?;
    let ext = ext.unwrap_or_else(|| "jpg".into()).chars().filter(|c| c.is_ascii_alphanumeric()).take(4).collect::<String>();
    let file = folder(dirs::picture_dir(), "Portalus").join(format!("Portalus {}.{ext}", stamp()));
    std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;
    Ok(file.to_string_lossy().into_owned())
}
