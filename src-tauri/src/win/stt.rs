//! Offline speech recognition with Vosk. Nothing is bundled: the library (15 MB) and a small
//! model (~45 MB) are downloaded on request into %LOCALAPPDATA%\Portalus\vosk. The model is
//! loaded only while voice is used and released after a quiet minute and a half.

use base64::Engine;
use futures_util::StreamExt;
use serde::Serialize;
use std::ffi::{c_char, c_float, c_int, c_void, CStr, CString};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const LIB_URL: &str = "https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-win64-0.3.45.zip";

fn model_url(lang: &str) -> (&'static str, &'static str) {
    if lang == "en" {
        ("vosk-model-small-en-us-0.15", "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip")
    } else {
        ("vosk-model-small-ru-0.22", "https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip")
    }
}

fn root() -> PathBuf {
    dirs::data_local_dir().unwrap_or_else(std::env::temp_dir).join("Portalus").join("vosk")
}

fn lib_dir() -> PathBuf {
    root().join("vosk-win64-0.3.45")
}

type ModelNew = unsafe extern "C" fn(*const c_char) -> *mut c_void;
type ModelFree = unsafe extern "C" fn(*mut c_void);
type RecNew = unsafe extern "C" fn(*mut c_void, c_float) -> *mut c_void;
type RecAccept = unsafe extern "C" fn(*mut c_void, *const c_char, c_int) -> c_int;
type RecFinal = unsafe extern "C" fn(*mut c_void) -> *const c_char;
type RecFree = unsafe extern "C" fn(*mut c_void);
type LogLevel = unsafe extern "C" fn(c_int);

struct Loaded {
    lib: libloading::Library,
    model: *mut c_void,
    lang: String,
    used: Instant,
    /// How long the model stays in memory after the last use. Wake word keeps it warm 10 minutes;
    /// single dictations drop it after 90 seconds.
    keep: Duration,
}

unsafe impl Send for Loaded {}

#[derive(Default)]
pub struct Stt(Mutex<Option<Loaded>>);

#[derive(Serialize)]
pub struct SttStatus {
    installed: bool,
    loaded: bool,
}

#[tauri::command]
pub fn stt_status(state: tauri::State<'_, Stt>, lang: String) -> SttStatus {
    let (name, _) = model_url(&lang);
    SttStatus {
        installed: lib_dir().join("libvosk.dll").exists() && root().join(name).join("conf").exists(),
        loaded: state.0.lock().unwrap().is_some(),
    }
}

#[derive(Serialize, Clone)]
struct Progress {
    received: u64,
    total: u64,
    stage: &'static str,
}

async fn fetch(app: &AppHandle, url: &str, to: &Path, stage: &'static str, base: u64, total: u64) -> Result<u64, String> {
    let resp = reqwest::Client::new().get(url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    let mut file = std::fs::File::create(to).map_err(|e| e.to_string())?;
    let mut got = 0u64;
    let mut stream = resp.bytes_stream();
    let mut last = Instant::now();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        got += chunk.len() as u64;
        if last.elapsed() > Duration::from_millis(200) {
            last = Instant::now();
            let _ = app.emit("stt-progress", Progress { received: base + got, total, stage });
        }
    }
    Ok(got)
}

fn unzip(file: &Path, into: &Path) -> Result<(), String> {
    let f = std::fs::File::open(file).map_err(|e| e.to_string())?;
    zip::ZipArchive::new(f).map_err(|e| e.to_string())?.extract(into).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn stt_install(app: AppHandle, lang: String) -> Result<(), String> {
    let dir = root();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let (name, url) = model_url(&lang);
    let total = 15_000_000 + if lang == "en" { 41_000_000 } else { 46_000_000 };
    let mut done = 0;
    if !lib_dir().join("libvosk.dll").exists() {
        let zip = dir.join("lib.zip");
        done += fetch(&app, LIB_URL, &zip, "lib", 0, total).await?;
        unzip(&zip, &dir)?;
        let _ = std::fs::remove_file(zip);
    }
    if !dir.join(name).join("conf").exists() {
        let zip = dir.join("model.zip");
        fetch(&app, url, &zip, "model", done, total).await?;
        unzip(&zip, &dir)?;
        let _ = std::fs::remove_file(zip);
    }
    let _ = app.emit("stt-progress", Progress { received: total, total, stage: "done" });
    Ok(())
}

fn load(lang: &str, keep: Duration) -> Result<Loaded, String> {
    use libloading::os::windows::{Library, LOAD_WITH_ALTERED_SEARCH_PATH};
    let (name, _) = model_url(lang);
    unsafe {
        let lib: libloading::Library =
            Library::load_with_flags(lib_dir().join("libvosk.dll"), LOAD_WITH_ALTERED_SEARCH_PATH).map_err(|e| e.to_string())?.into();
        if let Ok(f) = lib.get::<LogLevel>(b"vosk_set_log_level") {
            f(-1);
        }
        let model_new: libloading::Symbol<ModelNew> = lib.get(b"vosk_model_new").map_err(|e| e.to_string())?;
        let path = CString::new(root().join(name).to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        let model = model_new(path.as_ptr());
        if model.is_null() {
            return Err("model failed to load".into());
        }
        Ok(Loaded { lib, model, lang: lang.into(), used: Instant::now(), keep })
    }
}

fn unload(l: Loaded) {
    unsafe {
        if let Ok(free) = l.lib.get::<ModelFree>(b"vosk_model_free") {
            free(l.model);
        }
    }
}

/// `wav` is base64 of a 16 kHz mono 16-bit WAV (header is skipped). `keep` is how long the
/// model stays loaded after this call, in seconds.
#[tauri::command]
pub async fn stt_transcribe(app: AppHandle, wav: String, lang: String, keep: Option<u64>) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(wav.split(',').next_back().unwrap_or("")).map_err(|e| e.to_string())?;
    let keep = Duration::from_secs(keep.unwrap_or(90));
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Stt>();
        let mut slot = state.0.lock().unwrap();
        if slot.as_ref().map(|l| l.lang != lang).unwrap_or(false) {
            unload(slot.take().unwrap());
        }
        if slot.is_none() {
            *slot = Some(load(&lang, keep)?);
            let app = app.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(15));
                let state = app.state::<Stt>();
                let mut slot = state.0.lock().unwrap();
                match slot.as_ref() {
                    Some(l) if l.used.elapsed() > l.keep => {
                        unload(slot.take().unwrap());
                        break;
                    }
                    None => break,
                    _ => {}
                }
            });
        }
        let l = slot.as_mut().unwrap();
        l.used = Instant::now();
        l.keep = keep;
        let pcm = if bytes.len() > 44 && &bytes[0..4] == b"RIFF" { &bytes[44..] } else { &bytes[..] };
        unsafe {
            let rec_new: libloading::Symbol<RecNew> = l.lib.get(b"vosk_recognizer_new").map_err(|e| e.to_string())?;
            let accept: libloading::Symbol<RecAccept> = l.lib.get(b"vosk_recognizer_accept_waveform").map_err(|e| e.to_string())?;
            let fin: libloading::Symbol<RecFinal> = l.lib.get(b"vosk_recognizer_final_result").map_err(|e| e.to_string())?;
            let free: libloading::Symbol<RecFree> = l.lib.get(b"vosk_recognizer_free").map_err(|e| e.to_string())?;
            let rec = rec_new(l.model, 16000.0);
            if rec.is_null() {
                return Err("recognizer failed".into());
            }
            for chunk in pcm.chunks(8000) {
                accept(rec, chunk.as_ptr() as *const c_char, chunk.len() as c_int);
            }
            let json = CStr::from_ptr(fin(rec)).to_string_lossy().into_owned();
            free(rec);
            let v: serde_json::Value = serde_json::from_str(&json).unwrap_or_default();
            Ok(v["text"].as_str().unwrap_or("").trim().to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
