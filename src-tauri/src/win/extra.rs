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
