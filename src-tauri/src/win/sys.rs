//! System monitor: CPU, GPU (PDH 3D engine counters), RAM, network, processes, open windows.

use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Instant;
use sysinfo::{Networks, Pid, ProcessesToUpdate, System};
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W,
    PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow,
    ShowWindow, GetWindow, GW_OWNER, SW_RESTORE,
};

struct Gpu {
    query: PDH_HQUERY,
    counter: PDH_HCOUNTER,
}
unsafe impl Send for Gpu {}

pub struct Monitor {
    sys: Mutex<System>,
    nets: Mutex<(Networks, Instant)>,
    gpu: Mutex<Option<Gpu>>,
}

impl Default for Monitor {
    fn default() -> Self {
        let mut sys = System::new();
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        Self {
            sys: Mutex::new(sys),
            nets: Mutex::new((Networks::new_with_refreshed_list(), Instant::now())),
            gpu: Mutex::new(open_gpu()),
        }
    }
}

fn open_gpu() -> Option<Gpu> {
    unsafe {
        let mut query = PDH_HQUERY::default();
        if PdhOpenQueryW(PCWSTR::null(), 0, &mut query) != 0 {
            return None;
        }
        let mut counter = PDH_HCOUNTER::default();
        if PdhAddEnglishCounterW(query, w!("\\GPU Engine(*engtype_3D)\\Utilization Percentage"), 0, &mut counter) != 0 {
            return None;
        }
        PdhCollectQueryData(query);
        Some(Gpu { query, counter })
    }
}

fn gpu_usage(gpu: &Gpu) -> Option<f64> {
    unsafe {
        if PdhCollectQueryData(gpu.query) != 0 {
            return None;
        }
        let mut size = 0u32;
        let mut count = 0u32;
        PdhGetFormattedCounterArrayW(gpu.counter, PDH_FMT_DOUBLE, &mut size, &mut count, None);
        if size == 0 {
            return Some(0.0);
        }
        let mut buf = vec![0u8; size as usize];
        let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
        if PdhGetFormattedCounterArrayW(gpu.counter, PDH_FMT_DOUBLE, &mut size, &mut count, Some(items)) != 0 {
            return None;
        }
        let slice = std::slice::from_raw_parts(items, count as usize);
        let total: f64 = slice.iter().map(|i| i.FmtValue.Anonymous.doubleValue).sum();
        Some(total.clamp(0.0, 100.0))
    }
}

#[derive(Serialize)]
pub struct Stats {
    cpu: f32,
    gpu: Option<f64>,
    ram_used: u64,
    ram_total: u64,
    net_down: f64,
    net_up: f64,
    cores: usize,
}

#[tauri::command]
pub fn sys_stats(m: tauri::State<'_, Monitor>) -> Stats {
    let mut sys = m.sys.lock().unwrap();
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    let (down, up) = {
        let mut guard = m.nets.lock().unwrap();
        let elapsed = guard.1.elapsed().as_secs_f64().max(0.2);
        guard.0.refresh(true);
        guard.1 = Instant::now();
        let (d, u) = guard.0.iter().fold((0u64, 0u64), |a, (_, n)| (a.0 + n.received(), a.1 + n.transmitted()));
        (d as f64 / elapsed, u as f64 / elapsed)
    };
    let gpu = m.gpu.lock().unwrap().as_ref().and_then(gpu_usage);
    Stats {
        cpu: sys.global_cpu_usage(),
        gpu,
        ram_used: sys.used_memory(),
        ram_total: sys.total_memory(),
        net_down: down,
        net_up: up,
        cores: sys.cpus().len(),
    }
}

#[derive(Serialize)]
pub struct Proc {
    pid: u32,
    name: String,
    cpu: f32,
    memory: u64,
    path: String,
}

#[tauri::command]
pub fn sys_processes(m: tauri::State<'_, Monitor>) -> Vec<Proc> {
    let mut sys = m.sys.lock().unwrap();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let cores = sys.cpus().len().max(1) as f32;
    let mut grouped: HashMap<String, Proc> = HashMap::new();
    for (pid, p) in sys.processes() {
        let name = p.name().to_string_lossy().into_owned();
        let path = p.exe().map(|e| e.to_string_lossy().into_owned()).unwrap_or_default();
        let entry = grouped.entry(name.clone()).or_insert(Proc { pid: pid.as_u32(), name, cpu: 0.0, memory: 0, path: String::new() });
        if entry.path.is_empty() {
            entry.path = path;
        }
        entry.cpu += p.cpu_usage() / cores;
        entry.memory += p.memory();
    }
    let mut list: Vec<Proc> = grouped.into_values().collect();
    list.sort_by(|a, b| b.memory.cmp(&a.memory));
    list.truncate(60);
    list
}

#[tauri::command]
pub fn sys_kill(m: tauri::State<'_, Monitor>, name: String) -> bool {
    let mut sys = m.sys.lock().unwrap();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let protected = ["System", "csrss.exe", "wininit.exe", "winlogon.exe", "lsass.exe", "services.exe", "smss.exe", "dwm.exe", "explorer.exe"];
    if protected.iter().any(|p| p.eq_ignore_ascii_case(&name)) {
        return false;
    }
    let me = std::process::id();
    let mut killed = false;
    for (pid, p) in sys.processes() {
        if pid.as_u32() != me && p.name().to_string_lossy().eq_ignore_ascii_case(&name) {
            killed |= p.kill();
        }
    }
    killed
}

#[derive(Serialize)]
pub struct Win {
    hwnd: isize,
    title: String,
    process: String,
    pid: u32,
    path: String,
}

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
    let out = &mut *(lparam.0 as *mut Vec<(HWND, String, u32)>);
    if IsWindowVisible(hwnd).as_bool() && GetWindow(hwnd, GW_OWNER).map(|h| h.0.is_null()).unwrap_or(true) {
        let len = GetWindowTextLengthW(hwnd);
        if len > 0 {
            let mut buf = vec![0u16; len as usize + 1];
            let n = GetWindowTextW(hwnd, &mut buf);
            let title = String::from_utf16_lossy(&buf[..n as usize]);
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if !title.trim().is_empty() && title != "Portalus" && title != "Program Manager" {
                out.push((hwnd, title, pid));
            }
        }
    }
    true.into()
}

#[tauri::command]
pub fn sys_windows(m: tauri::State<'_, Monitor>) -> Vec<Win> {
    let mut found: Vec<(HWND, String, u32)> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut found as *mut _ as isize));
    }
    let mut sys = m.sys.lock().unwrap();
    sys.refresh_processes(ProcessesToUpdate::All, false);
    found
        .into_iter()
        .map(|(h, title, pid)| {
            let p = sys.process(Pid::from_u32(pid));
            Win {
                hwnd: h.0 as isize,
                title,
                process: p.map(|p| p.name().to_string_lossy().into_owned()).unwrap_or_default(),
                pid,
                path: p.and_then(|p| p.exe()).map(|e| e.to_string_lossy().into_owned()).unwrap_or_default(),
            }
        })
        .collect()
}

#[tauri::command]
pub fn sys_focus_window(hwnd: isize) -> bool {
    unsafe {
        let h = HWND(hwnd as *mut _);
        if IsIconic(h).as_bool() {
            let _ = ShowWindow(h, SW_RESTORE);
        }
        SetForegroundWindow(h).as_bool()
    }
}

#[derive(Serialize)]
pub struct Devices {
    mic_in_use: bool,
    camera_in_use: bool,
    /// Short name of the app holding the mic/camera ("chrome", "Telegram"), empty when unknown.
    mic_app: String,
    camera_app: String,
    /// Full exe path of that app when Windows knows it (desktop apps), for the icon.
    mic_path: String,
    camera_path: String,
    /// A call in progress: a call app or a browser tab with a call service holds the mic.
    call: String,
    caps_lock: bool,
    layout: String,
}

/// Mic/camera usage from the CapabilityAccessManager consent store (what Windows uses for its own tray icon).
/// Returns the app that holds it, skipping Portalus itself (wake word, dictation).
fn in_use(kind: &str) -> Option<(String, String)> {
    let root = format!("Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\{kind}");
    let me = std::env::current_exe().ok().and_then(|p| p.file_stem().map(|s| s.to_string_lossy().to_lowercase())).unwrap_or_default();
    let mut apps = reg_active(&format!("{root}\\NonPackaged"));
    apps.extend(reg_active(&root));
    // NonPackaged keys are exe paths with '#' in place of the backslash.
    let found: Vec<(String, String)> = apps.iter().map(|k| (app_name(k), if k.contains('#') { k.replace('#', "\\") } else { String::new() })).collect();
    if found.is_empty() {
        return None;
    }
    found.iter().find(|(n, _)| n.to_lowercase() != me).cloned().or_else(|| if me.is_empty() { found.first().cloned() } else { None })
}

/// "C:#Program Files#Google#Chrome#Application#chrome.exe" -> "chrome"; "Microsoft.WindowsCamera_8wek..." -> "WindowsCamera".
fn app_name(key: &str) -> String {
    let last = key.rsplit('#').next().unwrap_or(key);
    let last = last.strip_suffix(".exe").or_else(|| last.strip_suffix(".EXE")).unwrap_or(last);
    let pkg = last.split('_').next().unwrap_or(last);
    pkg.rsplit('.').next().unwrap_or(pkg).to_string()
}

const BROWSERS: [&str; 8] = ["chrome", "msedge", "firefox", "opera", "brave", "browser", "vivaldi", "arc"];
const CALLS: [(&str, &str); 10] = [
    ("meet.google", "Google Meet"),
    ("google meet", "Google Meet"),
    ("meet -", "Google Meet"),
    ("zoom", "Zoom"),
    ("discord", "Discord"),
    ("telegram", "Telegram"),
    ("teams", "Teams"),
    ("jitsi", "Jitsi"),
    ("whatsapp", "WhatsApp"),
    ("звонок", "VK"),
];

fn call_for(app: &str) -> String {
    let lower = app.to_lowercase();
    for (needle, name) in CALLS.iter() {
        if lower.contains(needle) {
            return name.to_string();
        }
    }
    if !BROWSERS.iter().any(|b| lower == *b) {
        return String::new();
    }
    // Browser holds the mic: look for a call service in visible window titles (the active tab's title).
    let mut found: Vec<(HWND, String, u32)> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut found as *mut _ as isize));
    }
    for (_, title, _) in found {
        let t = title.to_lowercase();
        for (needle, name) in CALLS.iter() {
            if t.contains(needle) {
                return name.to_string();
            }
        }
    }
    String::new()
}

fn reg_active(path: &str) -> Vec<String> {
    use windows::Win32::System::Registry::*;
    let mut out = Vec::new();
    unsafe {
        let mut key = HKEY::default();
        let wide: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
        if RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wide.as_ptr()), Some(0), KEY_READ, &mut key).is_err() {
            return out;
        }
        let mut index = 0;
        loop {
            let mut name = [0u16; 512];
            let mut len = name.len() as u32;
            if RegEnumKeyExW(key, index, Some(windows::core::PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None).is_err() {
                break;
            }
            index += 1;
            let sub = String::from_utf16_lossy(&name[..len as usize]);
            if sub == "NonPackaged" {
                continue;
            }
            let full: Vec<u16> = format!("{path}\\{sub}").encode_utf16().chain(Some(0)).collect();
            let mut stop: u64 = 1;
            let mut size = 8u32;
            let r = RegGetValueW(
                HKEY_CURRENT_USER,
                PCWSTR(full.as_ptr()),
                w!("LastUsedTimeStop"),
                RRF_RT_REG_QWORD,
                None,
                Some(&mut stop as *mut u64 as *mut _),
                Some(&mut size),
            );
            if r.is_ok() && stop == 0 {
                out.push(sub);
            }
        }
        let _ = RegCloseKey(key);
    }
    out
}

#[tauri::command]
pub fn sys_devices() -> Devices {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, GetKeyboardLayout};
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let caps = unsafe { GetKeyState(0x14) } & 1 == 1;
    let layout = unsafe {
        let fg = GetForegroundWindow();
        let tid = GetWindowThreadProcessId(fg, None);
        let hkl = GetKeyboardLayout(tid);
        match (hkl.0 as usize) & 0xFFFF {
            0x0419 => "RU",
            0x0409 => "EN",
            0x0809 => "EN",
            0x0422 => "UA",
            0x0412 => "KO",
            0x0411 => "JA",
            0x0407 => "DE",
            _ => "",
        }
        .to_string()
    };
    let mic = in_use("microphone");
    let cam = in_use("webcam");
    let call = mic.as_ref().map(|(n, _)| call_for(n)).unwrap_or_default();
    let (mic_app, mic_path) = mic.clone().unwrap_or_default();
    let (camera_app, camera_path) = cam.clone().unwrap_or_default();
    Devices {
        mic_in_use: mic.is_some(),
        camera_in_use: cam.is_some(),
        mic_app,
        camera_app,
        mic_path,
        camera_path,
        call,
        caps_lock: caps,
        layout: layout.into(),
    }
}
