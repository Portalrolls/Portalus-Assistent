//! Launch apps and games by name from Start Menu shortcuts (including Steam/Epic shortcuts).

use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};

const NO_WINDOW: u32 = 0x0800_0000;

fn roots() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(p) = std::env::var("APPDATA") {
        v.push(PathBuf::from(p).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Ok(p) = std::env::var("ProgramData") {
        v.push(PathBuf::from(p).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Some(d) = dirs::desktop_dir() {
        v.push(d);
    }
    if let Ok(p) = std::env::var("PUBLIC") {
        v.push(PathBuf::from(p).join("Desktop"));
    }
    v
}

fn walk(dir: &Path, depth: u8, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() && depth < 4 {
            walk(&p, depth + 1, out);
        } else if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
            if ["lnk", "url", "appref-ms"].contains(&ext.to_ascii_lowercase().as_str()) {
                let name = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
                let lower = name.to_lowercase();
                if !lower.contains("uninstall") && !lower.contains("удал") {
                    out.push((name, p));
                }
            }
        }
    }
}

fn all() -> Vec<(String, PathBuf)> {
    let mut out = Vec::new();
    for r in roots() {
        walk(&r, 0, &mut out);
    }
    out.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    out.dedup_by(|a, b| a.0.eq_ignore_ascii_case(&b.0));
    out
}

fn score(name: &str, query: &str) -> i32 {
    let n = name.to_lowercase();
    if n == query {
        100
    } else if n.starts_with(query) {
        80
    } else if n.split_whitespace().any(|w| w.starts_with(query)) {
        60
    } else if n.contains(query) {
        40
    } else if query.contains(&n) && n.len() > 3 {
        30
    } else {
        0
    }
}

fn start(target: &str) -> bool {
    std::process::Command::new("cmd")
        .args(["/C", "start", "", target])
        .creation_flags(NO_WINDOW)
        .spawn()
        .is_ok()
}

#[derive(Serialize)]
pub struct Opened {
    ok: bool,
    name: String,
}

#[tauri::command]
pub fn open_app(name: String) -> Opened {
    let q = name.trim().to_lowercase();
    if q.is_empty() {
        return Opened { ok: false, name };
    }
    let builtin = match q.as_str() {
        "проводник" | "explorer" | "files" | "файлы" => Some("explorer.exe"),
        "настройки" | "settings" | "параметры" => Some("ms-settings:"),
        "блокнот" | "notepad" => Some("notepad.exe"),
        "калькулятор" | "calculator" | "calc" => Some("calc.exe"),
        "диспетчер задач" | "task manager" => Some("taskmgr.exe"),
        "терминал" | "terminal" | "cmd" => Some("wt.exe"),
        "paint" | "пейнт" => Some("mspaint.exe"),
        _ => None,
    };
    if let Some(b) = builtin {
        return Opened { ok: start(b), name };
    }
    let best = all().into_iter().map(|(n, p)| (score(&n, &q), n, p)).filter(|x| x.0 > 0).max_by_key(|x| x.0);
    match best {
        Some((_, n, p)) => Opened { ok: start(&p.to_string_lossy()), name: n },
        None => Opened { ok: false, name },
    }
}

#[tauri::command]
pub fn list_apps() -> Vec<String> {
    all().into_iter().map(|(n, _)| n).collect()
}

/// Opens a file or folder the app itself produced (screenshots, recordings, received files).
#[tauri::command]
pub fn open_path(path: String, reveal: Option<bool>) -> bool {
    let path = match path.strip_prefix("%DOWNLOADS%") {
        Some(rest) => {
            let dir = dirs::download_dir().unwrap_or_else(std::env::temp_dir);
            let full = format!("{}{}", dir.display(), rest);
            let _ = std::fs::create_dir_all(&full);
            full
        }
        None => path,
    };
    let p = PathBuf::from(&path);
    if !p.exists() {
        return false;
    }
    if reveal.unwrap_or(false) {
        return std::process::Command::new("explorer").arg(format!("/select,{}", p.display())).spawn().is_ok();
    }
    start(&path)
}
