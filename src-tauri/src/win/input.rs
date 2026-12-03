//! Mouse and keyboard for the agent. Coordinates are in screenshot pixels of the primary screen.

use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::SetCursorPos;

fn send(inputs: &[INPUT]) -> bool {
    unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) == inputs.len() as u32 }
}

fn mouse(flags: MOUSE_EVENT_FLAGS, data: i32) -> INPUT {
    INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    }
}

fn key(vk: u16, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    }
}

#[tauri::command]
pub fn cursor_move(x: i32, y: i32) -> bool {
    unsafe { SetCursorPos(x, y).is_ok() }
}

#[tauri::command]
pub fn cursor_click(x: Option<i32>, y: Option<i32>, button: Option<String>, double: Option<bool>, scroll: Option<i32>) -> bool {
    if let (Some(x), Some(y)) = (x, y) {
        if !cursor_move(x, y) {
            return false;
        }
        std::thread::sleep(std::time::Duration::from_millis(30));
    }
    if let Some(delta) = scroll {
        return send(&[mouse(MOUSEEVENTF_WHEEL, delta * 120)]);
    }
    let (down, up) = match button.as_deref() {
        Some("right") => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
        Some("middle") => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
        _ => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
    };
    let times = if double.unwrap_or(false) { 2 } else { 1 };
    (0..times).all(|_| send(&[mouse(down, 0), mouse(up, 0)]))
}

#[tauri::command]
pub fn type_text(text: String) -> bool {
    let mut inputs = Vec::new();
    for unit in text.encode_utf16() {
        if unit == '\n' as u16 {
            inputs.push(key(0x0D, 0, KEYBD_EVENT_FLAGS(0)));
            inputs.push(key(0x0D, 0, KEYEVENTF_KEYUP));
            continue;
        }
        inputs.push(key(0, unit, KEYEVENTF_UNICODE));
        inputs.push(key(0, unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
    }
    inputs.chunks(200).all(|c| {
        let ok = send(c);
        std::thread::sleep(std::time::Duration::from_millis(8));
        ok
    })
}

fn vk(name: &str) -> Option<u16> {
    let n = name.to_ascii_lowercase();
    Some(match n.as_str() {
        "ctrl" | "control" => 0x11,
        "shift" => 0x10,
        "alt" => 0x12,
        "win" | "meta" | "super" => 0x5B,
        "enter" | "return" => 0x0D,
        "esc" | "escape" => 0x1B,
        "tab" => 0x09,
        "space" => 0x20,
        "backspace" => 0x08,
        "delete" | "del" => 0x2E,
        "up" => 0x26,
        "down" => 0x28,
        "left" => 0x25,
        "right" => 0x27,
        "home" => 0x24,
        "end" => 0x23,
        "pageup" => 0x21,
        "pagedown" => 0x22,
        "volumeup" => 0xAF,
        "volumedown" => 0xAE,
        "mute" => 0xAD,
        "playpause" => 0xB3,
        "printscreen" => 0x2C,
        _ if n.len() > 1 && n.starts_with('f') => {
            let num: u16 = n[1..].parse().ok()?;
            if !(1..=24).contains(&num) {
                return None;
            }
            0x6F + num
        }
        _ if n.len() == 1 => {
            let c = n.as_bytes()[0];
            if c.is_ascii_alphanumeric() { c.to_ascii_uppercase() as u16 } else { return None }
        }
        _ => return None,
    })
}

/// Presses a combination such as ["ctrl", "v"] or ["alt", "tab"].
#[tauri::command]
pub fn press_keys(keys: Vec<String>) -> Result<bool, String> {
    let codes: Vec<u16> = keys.iter().map(|k| vk(k).ok_or(format!("unknown key {k}"))).collect::<Result<_, _>>()?;
    let mut inputs: Vec<INPUT> = codes.iter().map(|c| key(*c, 0, KEYBD_EVENT_FLAGS(0))).collect();
    inputs.extend(codes.iter().rev().map(|c| key(*c, 0, KEYEVENTF_KEYUP)));
    Ok(send(&inputs))
}
