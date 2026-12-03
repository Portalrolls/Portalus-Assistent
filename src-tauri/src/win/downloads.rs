//! Watches the Downloads folder and reports started, finished and failed downloads to the island.

use notify::event::{ModifyKind, RenameMode};
use notify::{Event, EventKind, RecursiveMode, Watcher};
use serde_json::json;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const PARTIAL: [&str; 5] = ["crdownload", "part", "partial", "download", "opdownload"];

fn partial(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).map(|e| PARTIAL.contains(&e.to_ascii_lowercase().as_str())).unwrap_or(false)
}

fn final_name(p: &Path) -> String {
    let stem = if partial(p) { p.file_stem() } else { p.file_name() };
    stem.map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

fn ignored(p: &Path) -> bool {
    let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    name.starts_with('.') || name.starts_with("~$") || name.ends_with(".tmp") || name == "desktop.ini" || name.starts_with("unconfirmed ")
}

pub fn watch(app: &AppHandle) {
    let Some(dir) = dirs::download_dir() else { return };
    let app = app.clone();
    std::thread::spawn(move || {
        let (tx, rx) = std::sync::mpsc::channel::<notify::Result<Event>>();
        let Ok(mut watcher) = notify::recommended_watcher(tx) else { return };
        if watcher.watch(&dir, RecursiveMode::NonRecursive).is_err() {
            return;
        }
        let mut pending: Vec<PathBuf> = Vec::new();
        for event in rx.into_iter().flatten() {
            for path in &event.paths {
                if ignored(path) {
                    continue;
                }
                match event.kind {
                    EventKind::Create(_) | EventKind::Modify(ModifyKind::Name(RenameMode::To)) if partial(path) => {
                        if !pending.contains(path) {
                            pending.push(path.clone());
                            let _ = app.emit("download", json!({"state": "start", "name": final_name(path)}));
                        }
                    }
                    EventKind::Remove(_) | EventKind::Modify(ModifyKind::Name(RenameMode::From)) if partial(path) => {
                        pending.retain(|p| p != path);
                        let name = final_name(path);
                        let app = app.clone();
                        let dir = dir.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(1500));
                            let target = dir.join(&name);
                            let ok = target.metadata().map(|m| m.len() > 0).unwrap_or(false);
                            let _ = app.emit("download", json!({"state": if ok { "done" } else { "fail" }, "name": name, "path": target}));
                        });
                    }
                    EventKind::Create(_) if !partial(path) => {
                        let path = path.clone();
                        let app = app.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(1500));
                            let name = path.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
                            let has_partial = PARTIAL.iter().any(|e| path.with_file_name(format!("{name}.{e}")).exists());
                            let size = path.metadata().map(|m| if m.is_file() { m.len() } else { 0 }).unwrap_or(0);
                            if !has_partial && size > 0 {
                                let _ = app.emit("download", json!({"state": "done", "name": name, "path": path}));
                            }
                        });
                    }
                    _ => {}
                }
            }
        }
        drop(watcher);
    });
}
