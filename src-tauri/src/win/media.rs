//! Now-playing from any app that publishes a Windows media session (Spotify, browsers, players).

use base64::Engine;
use serde::Serialize;
use std::cell::RefCell;
use std::sync::Mutex;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;

#[derive(Serialize, Default, Clone)]
pub struct MediaState {
    available: bool,
    playing: bool,
    title: String,
    artist: String,
    album: String,
    app: String,
    position: f64,
    duration: f64,
    art: Option<String>,
}

static ART: Mutex<Option<(String, String)>> = Mutex::new(None);

fn init_com() {
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
    }
}

// Requesting the manager is an expensive async round trip; media is polled every couple of
// seconds, so it is cached per worker thread instead of being re-created on every snapshot.
thread_local! {
    static MANAGER: RefCell<Option<Manager>> = const { RefCell::new(None) };
}

fn manager() -> windows::core::Result<Manager> {
    MANAGER.with(|cell| {
        if let Some(m) = cell.borrow().as_ref() {
            return Ok(m.clone());
        }
        let m = Manager::RequestAsync()?.get()?;
        *cell.borrow_mut() = Some(m.clone());
        Ok(m)
    })
}

fn session() -> windows::core::Result<Option<Session>> {
    let manager = manager()?;
    let sessions = manager.GetSessions()?;
    let mut fallback = None;
    for s in sessions {
        if s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing {
            return Ok(Some(s));
        }
        if fallback.is_none() {
            fallback = Some(s);
        }
    }
    Ok(fallback.or_else(|| manager.GetCurrentSession().ok()))
}

fn read_art(props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties) -> windows::core::Result<Option<String>> {
    let Ok(thumb) = props.Thumbnail() else { return Ok(None) };
    let stream = thumb.OpenReadAsync()?.get()?;
    let size = stream.Size()? as u32;
    if size == 0 || size > 4 << 20 {
        return Ok(None);
    }
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    reader.LoadAsync(size)?.get()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf)?;
    let mime = if buf.starts_with(&[0x89, b'P']) { "image/png" } else { "image/jpeg" };
    Ok(Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&buf))))
}

fn snapshot() -> windows::core::Result<MediaState> {
    init_com();
    let Some(s) = session()? else { return Ok(MediaState::default()) };
    let props = s.TryGetMediaPropertiesAsync()?.get()?;
    let info = s.GetPlaybackInfo()?;
    let timeline = s.GetTimelineProperties()?;
    let title = props.Title()?.to_string();
    let artist = props.Artist()?.to_string();
    let key = format!("{title}\u{1}{artist}");
    let art = {
        let cached = ART.lock().unwrap().clone();
        match cached {
            Some((k, v)) if k == key => Some(v),
            _ => {
                let fresh = read_art(&props).ok().flatten();
                if let Some(v) = &fresh {
                    *ART.lock().unwrap() = Some((key, v.clone()));
                }
                fresh
            }
        }
    };
    let ticks = 10_000_000.0;
    Ok(MediaState {
        available: true,
        playing: info.PlaybackStatus()? == Status::Playing,
        title,
        artist,
        album: props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default(),
        app: s.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default(),
        position: timeline.Position()?.Duration as f64 / ticks,
        duration: (timeline.EndTime()?.Duration - timeline.StartTime()?.Duration) as f64 / ticks,
        art,
    })
}

#[tauri::command]
pub async fn media_state() -> MediaState {
    tauri::async_runtime::spawn_blocking(|| snapshot().unwrap_or_default()).await.unwrap_or_default()
}

#[tauri::command]
pub async fn media_control(action: String, position: Option<f64>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || -> windows::core::Result<bool> {
        init_com();
        let Some(s) = session()? else { return Ok(false) };
        let op = match action.as_str() {
            "toggle" => s.TryTogglePlayPauseAsync()?,
            "play" => s.TryPlayAsync()?,
            "pause" => s.TryPauseAsync()?,
            "next" => s.TrySkipNextAsync()?,
            "previous" => s.TrySkipPreviousAsync()?,
            "seek" => s.TryChangePlaybackPositionAsync((position.unwrap_or(0.0) * 10_000_000.0) as i64)?,
            _ => return Ok(false),
        };
        op.get()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}
