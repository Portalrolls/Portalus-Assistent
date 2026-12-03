//! Phone link over the local network. The PC runs a tiny HTTP server; the phone scans a QR code
//! with the address and a one-time token. Every request must carry the token. Unpairing from either
//! side drops the token, so the other side sees the link disappear on its next poll.

use rand::{distributions::Alphanumeric, Rng};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::io::Read;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const PORT: u16 = 47821;

#[derive(Default)]
struct Inner {
    token: Option<String>,
    device: Option<String>,
    last_seen: Option<Instant>,
    outbox: VecDeque<Value>,
    files: HashMap<String, PathBuf>,
    running: bool,
}

#[derive(Default, Clone)]
pub struct Pair(Arc<(Mutex<Inner>, Condvar)>);

#[derive(Serialize)]
pub struct PairInfo {
    url: String,
    host: String,
    port: u16,
    paired: bool,
    device: Option<String>,
}

fn host() -> String {
    local_ip_address::local_ip().map(|ip| ip.to_string()).unwrap_or_else(|_| "127.0.0.1".into())
}

fn info(inner: &Inner) -> PairInfo {
    let h = host();
    PairInfo {
        url: format!("portalus://pair?h={}&p={}&t={}", h, PORT, inner.token.clone().unwrap_or_default()),
        host: h,
        port: PORT,
        paired: inner.device.is_some(),
        device: inner.device.clone(),
    }
}

#[tauri::command]
pub fn pair_start(app: AppHandle, pair: tauri::State<'_, Pair>) -> Result<PairInfo, String> {
    let (lock, _) = &*pair.0;
    let mut inner = lock.lock().unwrap();
    if inner.token.is_none() {
        inner.token = Some(rand::thread_rng().sample_iter(&Alphanumeric).take(24).map(char::from).collect());
    }
    if !inner.running {
        let server = tiny_http::Server::http(("0.0.0.0", PORT)).map_err(|e| e.to_string())?;
        inner.running = true;
        let state = pair.inner().clone();
        std::thread::spawn(move || serve(app, state, server));
    }
    Ok(info(&inner))
}

#[tauri::command]
pub fn pair_state(pair: tauri::State<'_, Pair>) -> PairInfo {
    let (lock, _) = &*pair.0;
    let inner = lock.lock().unwrap();
    info(&inner)
}

#[tauri::command]
pub fn pair_stop(app: AppHandle, pair: tauri::State<'_, Pair>) {
    let (lock, cv) = &*pair.0;
    let mut inner = lock.lock().unwrap();
    inner.outbox.push_back(json!({"type": "unpair"}));
    inner.token = None;
    inner.device = None;
    inner.files.clear();
    cv.notify_all();
    let _ = app.emit("phone-link", json!({"paired": false}));
}

/// Queue a command for the phone: reply to a notification, answer a call, dismiss, ring.
#[tauri::command]
pub fn phone_send(pair: tauri::State<'_, Pair>, command: Value) -> Result<(), String> {
    let (lock, cv) = &*pair.0;
    let mut inner = lock.lock().unwrap();
    if inner.device.is_none() {
        return Err("not paired".into());
    }
    inner.outbox.push_back(command);
    cv.notify_all();
    Ok(())
}

#[tauri::command]
pub fn phone_offer_file(pair: tauri::State<'_, Pair>, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let meta = std::fs::metadata(&p).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("not a file".into());
    }
    let (lock, cv) = &*pair.0;
    let mut inner = lock.lock().unwrap();
    if inner.device.is_none() {
        return Err("not paired".into());
    }
    let id: String = rand::thread_rng().sample_iter(&Alphanumeric).take(12).map(char::from).collect();
    let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "file".into());
    inner.files.insert(id.clone(), p);
    inner.outbox.push_back(json!({"type": "file", "id": id, "name": name, "size": meta.len()}));
    cv.notify_all();
    Ok(())
}

fn query(url: &str) -> HashMap<String, String> {
    url.split_once('?')
        .map(|(_, q)| {
            q.split('&')
                .filter_map(|kv| kv.split_once('='))
                .map(|(k, v)| (k.to_string(), crate::net::percent_decode(v)))
                .collect()
        })
        .unwrap_or_default()
}

fn respond(req: tiny_http::Request, status: u16, body: Value) {
    let header = tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap();
    let _ = req.respond(tiny_http::Response::from_string(body.to_string()).with_status_code(status).with_header(header));
}

fn downloads_dir() -> PathBuf {
    let dir = dirs::download_dir().unwrap_or_else(std::env::temp_dir).join("Portalus");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '_' } else { c })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    if trimmed.is_empty() { "file".into() } else { trimmed.chars().take(120).collect() }
}

fn serve(app: AppHandle, state: Pair, server: tiny_http::Server) {
    for req in server.incoming_requests() {
        let app = app.clone();
        let state = state.clone();
        std::thread::spawn(move || handle(app, state, req));
    }
}

fn handle(app: AppHandle, state: Pair, mut req: tiny_http::Request) {
    {
        let url = req.url().to_string();
        let path = url.split('?').next().unwrap_or("").to_string();
        let q = query(&url);
        let token_ok = {
            let inner = state.0 .0.lock().unwrap();
            inner.token.is_some() && q.get("t") == inner.token.as_ref()
        };
        if path == "/ping" {
            respond(req, 200, json!({"app": "portalus", "paired": token_ok}));
            return;
        }
        if !token_ok {
            respond(req, 401, json!({"error": "unpaired"}));
            return;
        }
        state.0 .0.lock().unwrap().last_seen = Some(Instant::now());
        match path.as_str() {
            "/pair" => {
                let device = q.get("name").cloned().unwrap_or_else(|| "Телефон".into());
                state.0 .0.lock().unwrap().device = Some(device.clone());
                let _ = app.emit("phone-link", json!({"paired": true, "device": device}));
                let pc = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".into());
                respond(req, 200, json!({"ok": true, "pc": pc}));
            }
            "/unpair" => {
                {
                    let mut inner = state.0 .0.lock().unwrap();
                    inner.token = None;
                    inner.device = None;
                    inner.files.clear();
                }
                let _ = app.emit("phone-link", json!({"paired": false}));
                respond(req, 200, json!({"ok": true}));
            }
            "/notify" => {
                let mut body = String::new();
                let _ = req.as_reader().take(64 * 1024).read_to_string(&mut body);
                match serde_json::from_str::<Value>(&body) {
                    Ok(v) => {
                        let _ = app.emit("phone-notify", v);
                        respond(req, 200, json!({"ok": true}));
                    }
                    Err(_) => respond(req, 400, json!({"error": "json"})),
                }
            }
            "/inbox" => {
                let (lock, cv) = &*state.0;
                let guard = lock.lock().unwrap();
                let (mut guard, _) = cv
                    .wait_timeout_while(guard, Duration::from_secs(20), |i| i.outbox.is_empty() && i.token.is_some())
                    .unwrap();
                let items: Vec<Value> = guard.outbox.drain(..).collect();
                drop(guard);
                respond(req, 200, json!({"items": items}));
            }
            "/upload" => {
                let name = safe_name(q.get("name").map(|s| s.as_str()).unwrap_or("file"));
                let mut target = downloads_dir().join(&name);
                let mut n = 1;
                while target.exists() {
                    let stem = std::path::Path::new(&name).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
                    let ext = std::path::Path::new(&name).extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
                    target = downloads_dir().join(format!("{stem} ({n}){ext}"));
                    n += 1;
                }
                let result = std::fs::File::create(&target).and_then(|mut f| std::io::copy(&mut req.as_reader().take(4 << 30), &mut f));
                match result {
                    Ok(size) => {
                        let _ = app.emit("phone-file", json!({"name": name, "path": target.to_string_lossy(), "size": size}));
                        respond(req, 200, json!({"ok": true}));
                    }
                    Err(e) => {
                        let _ = std::fs::remove_file(&target);
                        let _ = app.emit("phone-file", json!({"name": name, "error": e.to_string()}));
                        respond(req, 500, json!({"error": e.to_string()}));
                    }
                }
            }
            "/file" => {
                let file = q.get("id").and_then(|id| state.0 .0.lock().unwrap().files.get(id).cloned());
                match file.and_then(|p| std::fs::File::open(&p).ok().map(|f| (p, f))) {
                    Some((p, f)) => {
                        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                        let disp = format!("attachment; filename=\"{}\"", safe_name(&name).replace('"', ""));
                        let mut res = tiny_http::Response::from_file(f);
                        if let Ok(h) = tiny_http::Header::from_bytes("Content-Disposition", disp.as_bytes()) {
                            res = res.with_header(h);
                        }
                        let _ = req.respond(res);
                    }
                    None => respond(req, 404, json!({"error": "missing"})),
                }
            }
            _ => respond(req, 404, json!({"error": "route"})),
        }
    }
}
