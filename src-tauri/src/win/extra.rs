//! Small system helpers for the agent: master volume and the clipboard.

use serde::Serialize;
use windows::Win32::Foundation::{HANDLE, HGLOBAL};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

const CF_UNICODETEXT: u32 = 13;

#[derive(Serialize)]
pub struct Volume {
    level: u32,
    muted: bool,
}

/// Reads or changes the master volume. `level` is 0..100, `delta` adds to the current level.
#[tauri::command]
pub fn sys_volume(level: Option<i32>, delta: Option<i32>, mute: Option<bool>) -> Result<Volume, String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eConsole).map_err(|e| e.to_string())?;
        let vol: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).map_err(|e| e.to_string())?;
        let now = (vol.GetMasterVolumeLevelScalar().map_err(|e| e.to_string())? * 100.0).round() as i32;
        let target = level.or(delta.map(|d| now + d));
        if let Some(t) = target {
            let t = t.clamp(0, 100) as f32 / 100.0;
            vol.SetMasterVolumeLevelScalar(t, std::ptr::null()).map_err(|e| e.to_string())?;
        }
        if let Some(m) = mute {
            vol.SetMute(m, std::ptr::null()).map_err(|e| e.to_string())?;
        }
        let level = (vol.GetMasterVolumeLevelScalar().map_err(|e| e.to_string())? * 100.0).round() as u32;
        let muted = vol.GetMute().map(|b| b.as_bool()).unwrap_or(false);
        Ok(Volume { level, muted })
    }
}

#[tauri::command]
pub fn clip_get() -> Result<String, String> {
    unsafe {
        OpenClipboard(None).map_err(|e| e.to_string())?;
        let out = (|| {
            let h = GetClipboardData(CF_UNICODETEXT).map_err(|_| "clipboard has no text".to_string())?;
            let g = HGLOBAL(h.0);
            let p = GlobalLock(g) as *const u16;
            if p.is_null() {
                return Err("clipboard locked".to_string());
            }
            let mut len = 0;
            while *p.add(len) != 0 && len < 200_000 {
                len += 1;
            }
            let s = String::from_utf16_lossy(std::slice::from_raw_parts(p, len));
            let _ = GlobalUnlock(g);
            Ok(s)
        })();
        let _ = CloseClipboard();
        out
    }
}

#[tauri::command]
pub fn clip_set(text: String) -> Result<(), String> {
    let wide: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
    unsafe {
        OpenClipboard(None).map_err(|e| e.to_string())?;
        let out = (|| {
            EmptyClipboard().map_err(|e| e.to_string())?;
            let g = GlobalAlloc(GMEM_MOVEABLE, wide.len() * 2).map_err(|e| e.to_string())?;
            let p = GlobalLock(g) as *mut u16;
            std::ptr::copy_nonoverlapping(wide.as_ptr(), p, wide.len());
            let _ = GlobalUnlock(g);
            SetClipboardData(CF_UNICODETEXT, Some(HANDLE(g.0))).map_err(|e| e.to_string())?;
            Ok(())
        })();
        let _ = CloseClipboard();
        out
    }
}

// ---------- app icons and names from the .exe ----------

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

#[derive(serde::Serialize, Clone, Default)]
pub struct AppInfo {
    /// PNG data URL, empty when the file has no icon.
    icon: String,
    /// FileDescription from the version resource ("Google Chrome"), empty when missing.
    name: String,
}

fn cache() -> &'static Mutex<HashMap<String, AppInfo>> {
    static C: OnceLock<Mutex<HashMap<String, AppInfo>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Icons and names for a batch of executables. Results are cached for the session, so
/// refreshing the process list every few seconds costs nothing after the first pass.
#[tauri::command]
pub async fn app_info(paths: Vec<String>) -> HashMap<String, AppInfo> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = HashMap::new();
        for p in paths.into_iter().take(80) {
            if p.is_empty() {
                continue;
            }
            let key = p.to_lowercase();
            if let Some(v) = cache().lock().unwrap().get(&key) {
                out.insert(p, v.clone());
                continue;
            }
            let info = AppInfo { icon: icon_png(&p, 48).unwrap_or_default(), name: description(&p).unwrap_or_default() };
            cache().lock().unwrap().insert(key, info.clone());
            out.insert(p, info);
        }
        out
    })
    .await
    .unwrap_or_default()
}

fn icon_png(path: &str, size: i32) -> Option<String> {
    use base64::Engine;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, PrivateExtractIconsW, HICON, ICONINFO};

    let mut name = [0u16; 260];
    let wide: Vec<u16> = path.encode_utf16().collect();
    if wide.len() >= 260 {
        return None;
    }
    name[..wide.len()].copy_from_slice(&wide);
    let mut icons = [HICON::default()];
    let got = unsafe { PrivateExtractIconsW(&name, 0, size, size, Some(&mut icons), None, 0) };
    if got == 0 || got == u32::MAX || icons[0].is_invalid() {
        return None;
    }
    let hicon = icons[0];
    let result = unsafe {
        let mut ii = ICONINFO::default();
        let r = (|| {
            GetIconInfo(hicon, &mut ii).ok()?;
            let dc = CreateCompatibleDC(None);
            let read = |bmp| -> Option<Vec<u8>> {
                let mut bi = BITMAPINFO::default();
                bi.bmiHeader = BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: size,
                    biHeight: -size,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                };
                let mut buf = vec![0u8; (size * size * 4) as usize];
                let n = GetDIBits(dc, bmp, 0, size as u32, Some(buf.as_mut_ptr() as *mut _), &mut bi, DIB_RGB_COLORS);
                (n != 0).then_some(buf)
            };
            let color = read(ii.hbmColor);
            let mask = read(ii.hbmMask);
            let _ = DeleteDC(dc);
            let mut px = color?;
            // Old icons have no alpha channel: take transparency from the AND mask instead.
            if px.chunks(4).all(|c| c[3] == 0) {
                let m = mask.unwrap_or_default();
                for (i, c) in px.chunks_mut(4).enumerate() {
                    c[3] = if m.get(i * 4).copied().unwrap_or(0) == 0 { 255 } else { 0 };
                }
            }
            for c in px.chunks_mut(4) {
                c.swap(0, 2); // BGRA -> RGBA
            }
            let img = image::RgbaImage::from_raw(size as u32, size as u32, px)?;
            let mut png = Vec::new();
            image::DynamicImage::ImageRgba8(img).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).ok()?;
            Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png)))
        })();
        if !ii.hbmColor.is_invalid() {
            let _ = DeleteObject(ii.hbmColor.into());
        }
        if !ii.hbmMask.is_invalid() {
            let _ = DeleteObject(ii.hbmMask.into());
        }
        let _ = DestroyIcon(hicon);
        r
    };
    result
}

fn description(path: &str) -> Option<String> {
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
    let wide: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
    unsafe {
        let size = GetFileVersionInfoSizeW(PCWSTR(wide.as_ptr()), None);
        if size == 0 {
            return None;
        }
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(PCWSTR(wide.as_ptr()), None, size, data.as_mut_ptr() as *mut _).ok()?;
        let q = |sub: &str| -> Option<(*mut core::ffi::c_void, u32)> {
            let s: Vec<u16> = sub.encode_utf16().chain(Some(0)).collect();
            let mut ptr = std::ptr::null_mut();
            let mut len = 0u32;
            VerQueryValueW(data.as_ptr() as *const _, PCWSTR(s.as_ptr()), &mut ptr, &mut len).as_bool().then_some((ptr, len))
        };
        let mut langs = vec![(0x0409u16, 0x04B0u16), (0x0419, 0x04B0), (0x0409, 0x04E4)];
        if let Some((p, len)) = q("\\VarFileInfo\\Translation") {
            let pairs = std::slice::from_raw_parts(p as *const u16, (len / 2) as usize);
            for c in pairs.chunks(2).rev() {
                if c.len() == 2 {
                    langs.insert(0, (c[0], c[1]));
                }
            }
        }
        for (l, cp) in langs {
            if let Some((p, len)) = q(&format!("\\StringFileInfo\\{l:04x}{cp:04x}\\FileDescription")) {
                if len > 1 {
                    let s = String::from_utf16_lossy(std::slice::from_raw_parts(p as *const u16, len as usize - 1));
                    let s = s.trim_matches(char::from(0)).trim().to_string();
                    if !s.is_empty() {
                        return Some(s);
                    }
                }
            }
        }
        None
    }
}
