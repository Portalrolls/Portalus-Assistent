//! API keys live only on the device: DPAPI-encrypted on Windows (bound to the Windows user),
//! app-private storage on Android/iOS. Nothing is sent anywhere except the provider itself.

use std::path::PathBuf;
use tauri::Manager;

fn path(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("bad name".into());
    }
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("keys");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{name}.bin")))
}

#[cfg(windows)]
fn protect(data: &[u8], encrypt: bool) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if encrypt {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        }
        .map_err(|e| e.to_string())?;
        let out = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData as _)));
        Ok(out)
    }
}

#[cfg(not(windows))]
fn protect(data: &[u8], _encrypt: bool) -> Result<Vec<u8>, String> {
    Ok(data.to_vec())
}

#[tauri::command]
pub fn secret_get(app: tauri::AppHandle, name: String) -> Result<Option<String>, String> {
    let p = path(&app, &name)?;
    match std::fs::read(&p) {
        Ok(raw) => {
            let plain = protect(&raw, false)?;
            Ok(Some(String::from_utf8(plain).map_err(|e| e.to_string())?))
        }
        Err(_) => Ok(None),
    }
}

#[tauri::command]
pub fn secret_set(app: tauri::AppHandle, name: String, value: Option<String>) -> Result<(), String> {
    let p = path(&app, &name)?;
    match value.filter(|v| !v.is_empty()) {
        Some(v) => std::fs::write(&p, protect(v.as_bytes(), true)?).map_err(|e| e.to_string()),
        None => {
            let _ = std::fs::remove_file(&p);
            Ok(())
        }
    }
}
