//! Native screen recording through Windows Graphics Capture and Media Foundation (H.264 MP4).
//! No browser share prompt and no "sharing your screen" bar.

use std::sync::Mutex;
use windows_capture::capture::{CaptureControl, Context, GraphicsCaptureApiHandler};
use windows_capture::encoder::{AudioSettingsBuilder, ContainerSettingsBuilder, VideoEncoder, VideoSettingsBuilder};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::InternalCaptureControl;
use windows_capture::monitor::Monitor;
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings, MinimumUpdateIntervalSettings,
    SecondaryWindowSettings, Settings,
};

type BoxErr = Box<dyn std::error::Error + Send + Sync>;

pub struct Recorder {
    encoder: Option<VideoEncoder>,
}

impl GraphicsCaptureApiHandler for Recorder {
    type Flags = (u32, u32, String);
    type Error = BoxErr;

    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        let (w, h, path) = ctx.flags;
        let encoder = VideoEncoder::new(
            VideoSettingsBuilder::new(w, h).frame_rate(30).bitrate(8_000_000),
            AudioSettingsBuilder::default().disabled(true),
            ContainerSettingsBuilder::default(),
            &path,
        )?;
        Ok(Self { encoder: Some(encoder) })
    }

    fn on_frame_arrived(&mut self, frame: &mut Frame, _control: InternalCaptureControl) -> Result<(), Self::Error> {
        if let Some(e) = self.encoder.as_mut() {
            e.send_frame(frame)?;
        }
        Ok(())
    }

    fn on_closed(&mut self) -> Result<(), Self::Error> {
        if let Some(e) = self.encoder.take() {
            e.finish()?;
        }
        Ok(())
    }
}

#[derive(Default)]
pub struct Recording(Mutex<Option<(CaptureControl<Recorder, BoxErr>, String)>>);

#[tauri::command]
pub fn record_start(state: tauri::State<'_, Recording>) -> Result<String, String> {
    let mut slot = state.0.lock().unwrap();
    if slot.is_some() {
        return Err("already recording".into());
    }
    let monitor = Monitor::primary().map_err(|e| e.to_string())?;
    // H.264 needs even dimensions.
    let (w, h) = (monitor.width().map_err(|e| e.to_string())? & !1, monitor.height().map_err(|e| e.to_string())? & !1);
    // Windows 10 can't hide the capture border or toggle the cursor; asking for it makes the capture fail.
    use windows_capture::graphics_capture_api::GraphicsCaptureApi;
    let border = if GraphicsCaptureApi::is_border_settings_supported().unwrap_or(false) { DrawBorderSettings::WithoutBorder } else { DrawBorderSettings::Default };
    let cursor = if GraphicsCaptureApi::is_cursor_settings_supported().unwrap_or(false) { CursorCaptureSettings::WithCursor } else { CursorCaptureSettings::Default };
    let path = super::screen::new_file(dirs::video_dir(), "Portalus", "Запись", "mp4");
    let settings = Settings::new(
        monitor,
        cursor,
        border,
        SecondaryWindowSettings::Default,
        MinimumUpdateIntervalSettings::Default,
        DirtyRegionSettings::Default,
        ColorFormat::Bgra8,
        (w, h, path.clone()),
    );
    let control = Recorder::start_free_threaded(settings).map_err(|e| e.to_string())?;
    *slot = Some((control, path.clone()));
    Ok(path)
}

#[tauri::command]
pub fn record_stop(state: tauri::State<'_, Recording>) -> Result<String, String> {
    let Some((control, path)) = state.0.lock().unwrap().take() else { return Err("not recording".into()) };
    if let Some(e) = control.callback().lock().encoder.take() {
        e.finish().map_err(|e| e.to_string())?;
    }
    control.stop().map_err(|e| e.to_string())?;
    Ok(path)
}
