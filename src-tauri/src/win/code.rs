//! Files and commands for the coding agent. Everything runs as the user, inside the folder the
//! user picked; the frontend asks before writing files or running commands unless the user
//! turned on auto-approve.

use regex::RegexBuilder;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tokio::io::AsyncReadExt;

const SKIP: &[&str] = &[".git", "node_modules", "target", "dist", "build", ".next", ".venv", "venv", "__pycache__", ".idea", ".vs", "bin", "obj", ".gradle"];
const MAX_READ: usize = 400_000;

#[derive(Default)]
pub struct Shells(Mutex<HashMap<String, u32>>);

#[derive(Serialize)]
pub struct Entry {
    path: String,
    dir: bool,
    size: u64,
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Vec<Entry>, limit: usize) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut items: Vec<_> = rd.flatten().collect();
    items.sort_by_key(|e| (!e.path().is_dir(), e.file_name()));
    for e in items {
        if out.len() >= limit {
            return;
        }
        let name = e.file_name().to_string_lossy().into_owned();
        let path = e.path();
        let is_dir = path.is_dir();
        if is_dir && SKIP.contains(&name.as_str()) {
            continue;
        }
        let rel = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
        out.push(Entry { path: rel, dir: is_dir, size: e.metadata().map(|m| m.len()).unwrap_or(0) });
        if is_dir && depth > 1 {
            walk(root, &path, depth - 1, out, limit);
        }
    }
}

#[tauri::command]
pub fn fs_list(path: String, depth: Option<usize>) -> Result<Vec<Entry>, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("not a folder: {path}"));
    }
    let mut out = Vec::new();
    walk(&root, &root, depth.unwrap_or(2).clamp(1, 6), &mut out, 800);
    Ok(out)
}

#[tauri::command]
pub fn fs_read(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| format!("{path}: {e}"))?;
    if bytes.iter().take(8000).any(|b| *b == 0) {
        return Err(format!("{path} is a binary file ({} bytes)", bytes.len()));
    }
    let text = String::from_utf8_lossy(&bytes[..bytes.len().min(MAX_READ)]).into_owned();
    Ok(text)
}

#[tauri::command]
pub fn fs_write(path: String, content: String) -> Result<usize, String> {
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    std::fs::write(&p, content.as_bytes()).map_err(|e| format!("{path}: {e}"))?;
    Ok(content.len())
}

#[derive(Serialize)]
pub struct Hit {
    path: String,
    line: usize,
    text: String,
}

#[tauri::command]
pub fn fs_search(path: String, pattern: String, glob: Option<String>) -> Result<Vec<Hit>, String> {
    let re = RegexBuilder::new(&pattern).case_insensitive(true).size_limit(1 << 20).build().or_else(|_| RegexBuilder::new(&regex::escape(&pattern)).case_insensitive(true).build()).map_err(|e| e.to_string())?;
    let ext = glob.as_deref().map(|g| g.trim_start_matches("*.").trim_start_matches('.').to_ascii_lowercase()).filter(|g| !g.is_empty() && g != "*");
    let root = PathBuf::from(&path);
    let mut files = Vec::new();
    walk(&root, &root, 12, &mut files, 20_000);
    let mut hits = Vec::new();
    for f in files.iter().filter(|f| !f.dir && f.size < 2_000_000) {
        if let Some(e) = &ext {
            if !f.path.to_ascii_lowercase().ends_with(&format!(".{e}")) {
                continue;
            }
        }
        let Ok(bytes) = std::fs::read(root.join(&f.path)) else { continue };
        if bytes.iter().take(4000).any(|b| *b == 0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        for (i, line) in text.lines().enumerate() {
            if re.is_match(line) {
                hits.push(Hit { path: f.path.clone(), line: i + 1, text: line.trim().chars().take(200).collect() });
                if hits.len() >= 200 {
                    return Ok(hits);
                }
            }
        }
    }
    Ok(hits)
}

#[derive(Serialize)]
pub struct Run {
    code: Option<i32>,
    output: String,
    timed_out: bool,
}

/// Runs a PowerShell command in `cwd`, without a console window, with a time limit.
#[tauri::command]
pub async fn shell_run(state: tauri::State<'_, Shells>, id: String, command: String, cwd: Option<String>, timeout: Option<u64>) -> Result<Run, String> {
    let script = format!("[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; {command}");
    let mut cmd = tokio::process::Command::new("powershell.exe");
    cmd.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true)
        .creation_flags(0x0800_0000);
    if let Some(dir) = cwd.filter(|d| !d.is_empty()) {
        cmd.current_dir(dir);
    }
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    if let Some(pid) = child.id() {
        state.0.lock().unwrap().insert(id.clone(), pid);
    }
    let mut out = child.stdout.take().ok_or("no stdout")?;
    let mut err = child.stderr.take().ok_or("no stderr")?;
    let reader = async move {
        let (mut a, mut b) = (Vec::new(), Vec::new());
        let _ = tokio::join!(out.read_to_end(&mut a), err.read_to_end(&mut b));
        (a, b)
    };
    let limit = Duration::from_millis(timeout.unwrap_or(120_000).clamp(1000, 900_000));
    let res = tokio::time::timeout(limit, async {
        let (a, b) = reader.await;
        let status = child.wait().await;
        (a, b, status)
    })
    .await;
    let pid = state.0.lock().unwrap().remove(&id);
    let clip = |v: &[u8]| {
        let s = String::from_utf8_lossy(v).into_owned();
        if s.len() > 60_000 { format!("{}\n…\n{}", &s[..s.floor_char_boundary(20_000)], &s[s.ceil_char_boundary(s.len() - 38_000)..]) } else { s }
    };
    match res {
        Ok((a, b, status)) => {
            let mut output = clip(&a);
            let e = clip(&b);
            if !e.trim().is_empty() {
                output.push_str(if output.is_empty() { "" } else { "\n" });
                output.push_str(&e);
            }
            Ok(Run { code: status.ok().and_then(|s| s.code()), output, timed_out: false })
        }
        Err(_) => {
            if let Some(pid) = pid {
                kill_tree(pid);
            }
            Ok(Run { code: None, output: "time limit reached, process stopped".into(), timed_out: true })
        }
    }
}

fn kill_tree(pid: u32) {
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).creation_flags(0x0800_0000).status();
}

#[tauri::command]
pub fn shell_kill(state: tauri::State<'_, Shells>, id: String) {
    if let Some(pid) = state.0.lock().unwrap().remove(&id) {
        kill_tree(pid);
    }
}
