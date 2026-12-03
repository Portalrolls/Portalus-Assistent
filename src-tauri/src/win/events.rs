//! Small system events for the island: clipboard copies, charger, Num Lock, keyboard layout.
//! Polled twice a second from the island thread; each check is a single cheap Win32 call.

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::System::DataExchange::GetClipboardSequenceNumber;
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, GetKeyboardLayout, VK_NUMLOCK};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

#[derive(Default)]
pub struct Watch {
    clip: u32,
    power: Option<(bool, u8)>,
    num: Option<bool>,
    layout: Option<u16>,
}

#[derive(Serialize, Clone)]
struct Power {
    charging: bool,
    percent: u8,
    plugged: bool,
}

impl Watch {
    pub fn poll(&mut self, app: &AppHandle) {
        unsafe {
            let clip = GetClipboardSequenceNumber();
            if self.clip != 0 && clip != self.clip {
                let _ = app.emit("clipboard", ());
            }
            self.clip = clip;

            let mut st = SYSTEM_POWER_STATUS::default();
            if GetSystemPowerStatus(&mut st).is_ok() && st.BatteryFlag != 128 && st.BatteryLifePercent <= 100 {
                let now = (st.ACLineStatus == 1, st.BatteryLifePercent);
                if let Some(prev) = self.power {
                    if prev.0 != now.0 || (prev.1 > 20 && now.1 <= 20 && !now.0) {
                        let _ = app.emit("power", Power { charging: st.BatteryFlag & 8 != 0, percent: now.1, plugged: now.0 });
                    }
                }
                self.power = Some(now);
            }

            let num = GetKeyState(VK_NUMLOCK.0 as i32) & 1 != 0;
            if self.num.is_some_and(|n| n != num) {
                let _ = app.emit("numlock", num);
            }
            self.num = Some(num);

            let fg = GetForegroundWindow();
            let thread = GetWindowThreadProcessId(fg, None);
            let lang = (GetKeyboardLayout(thread).0 as usize & 0xffff) as u16;
            if lang != 0 {
                if self.layout.is_some_and(|l| l != lang) {
                    let _ = app.emit("layout", lang);
                }
                self.layout = Some(lang);
            }
        }
    }
}
