//! HTTP from Rust so AI providers and the phone link work without CORS limits.
//! Streaming responses are pushed to the webview through a Channel.

use base64::Engine;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tokio::sync::oneshot;

pub struct Http {
    client: reqwest::Client,
    aborts: Mutex<HashMap<String, oneshot::Sender<()>>>,
}

impl Default for Http {
    fn default() -> Self {
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(12))
            .user_agent("Portalus/1.0")
            .build()
            .expect("http client");
        Self { client, aborts: Mutex::new(HashMap::new()) }
    }
}

#[derive(Deserialize)]
pub struct Req {
    url: String,
    #[serde(default = "get")]
    method: String,
    #[serde(default)]
    headers: HashMap<String, String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    timeout: Option<u64>,
}

fn get() -> String {
    "GET".into()
}

#[derive(Serialize)]
pub struct Resp {
    status: u16,
    body: String,
}

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum StreamEvent {
    Start { status: u16 },
    Chunk { data: String },
    End,
    Error { message: String },
}

fn check_url(url: &str) -> Result<(), String> {
    if url.starts_with("https://") || url.starts_with("http://") {
        Ok(())
    } else {
        Err("only http(s) urls".into())
    }
}

/// Body as text without hard failures: invalid UTF-8 or a broken compression stream must not
/// surface as "error decoding body", it degrades to a lossy string instead.
async fn body_text(res: reqwest::Response) -> Result<String, String> {
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn build(http: &Http, req: &Req) -> Result<reqwest::RequestBuilder, String> {
    check_url(&req.url)?;
    let method = reqwest::Method::from_bytes(req.method.to_uppercase().as_bytes()).map_err(|e| e.to_string())?;
    let mut builder = http.client.request(method, &req.url);
    for (k, v) in &req.headers {
        builder = builder.header(k, v);
    }
    if let Some(body) = &req.body {
        builder = builder.body(body.clone());
    }
    if let Some(t) = req.timeout.filter(|t| *t > 0) {
        builder = builder.timeout(Duration::from_millis(t));
    }
    Ok(builder)
}

#[tauri::command]
pub async fn http_request(http: tauri::State<'_, Http>, req: Req) -> Result<Resp, String> {
    let res = build(&http, &req)?.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let body = body_text(res).await?;
    Ok(Resp { status, body })
}

#[tauri::command]
pub async fn http_stream(
    http: tauri::State<'_, Http>,
    id: String,
    req: Req,
    on_event: Channel<StreamEvent>,
) -> Result<(), String> {
    let (tx, mut rx) = oneshot::channel();
    http.aborts.lock().unwrap().insert(id.clone(), tx);
    let result = async {
        // Stop works while waiting for the first byte too, not only during streaming.
        let res = tokio::select! {
            _ = &mut rx => return Ok(()),
            r = build(&http, &req)?.send() => r.map_err(|e| e.to_string())?,
        };
        let status = res.status().as_u16();
        let _ = on_event.send(StreamEvent::Start { status });
        let mut stream = res.bytes_stream();
        let mut pending: Vec<u8> = Vec::new();
        loop {
            tokio::select! {
                _ = &mut rx => break,
                item = stream.next() => match item {
                    Some(Ok(bytes)) => {
                        pending.extend_from_slice(&bytes);
                        // Only forward complete UTF-8 sequences.
                        let valid = match std::str::from_utf8(&pending) {
                            Ok(_) => pending.len(),
                            Err(e) => e.valid_up_to(),
                        };
                        if valid > 0 {
                            let data = String::from_utf8_lossy(&pending[..valid]).into_owned();
                            pending.drain(..valid);
                            let _ = on_event.send(StreamEvent::Chunk { data });
                        }
                    }
                    Some(Err(e)) => return Err(e.to_string()),
                    None => break,
                }
            }
        }
        Ok::<(), String>(())
    }
    .await;
    http.aborts.lock().unwrap().remove(&id);
    match result {
        Ok(()) => {
            let _ = on_event.send(StreamEvent::End);
            Ok(())
        }
        Err(message) => {
            let _ = on_event.send(StreamEvent::Error { message: message.clone() });
            Err(message)
        }
    }
}

#[tauri::command]
pub fn http_abort(http: tauri::State<'_, Http>, id: String) {
    if let Some(tx) = http.aborts.lock().unwrap().remove(&id) {
        let _ = tx.send(());
    }
}

#[derive(Serialize)]
pub struct Bytes {
    status: u16,
    mime: String,
    base64: String,
}

#[tauri::command]
pub async fn http_bytes(http: tauri::State<'_, Http>, req: Req) -> Result<Bytes, String> {
    let res = build(&http, &req)?.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let mime = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    Ok(Bytes { status, mime, base64: base64::engine::general_purpose::STANDARD.encode(&bytes) })
}

/// Multipart upload (speech transcription). The file arrives as the raw IPC body.
#[tauri::command]
pub async fn http_upload(http: tauri::State<'_, Http>, request: tauri::ipc::Request<'_>) -> Result<Resp, String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string())
    };
    let meta: serde_json::Value = serde_json::from_str(
        &percent_decode(&header("x-meta").ok_or("missing meta")?),
    )
    .map_err(|e| e.to_string())?;
    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(b) => b.clone(),
        _ => return Err("expected raw body".into()),
    };
    let url = meta["url"].as_str().ok_or("url")?.to_string();
    check_url(&url)?;
    if meta["raw"].as_bool().unwrap_or(false) {
        let res = http
            .client
            .post(&url)
            .header("Content-Type", "application/octet-stream")
            .body(bytes)
            .timeout(Duration::from_secs(600))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = res.status().as_u16();
        let body = body_text(res).await?;
        return Ok(Resp { status, body });
    }
    let file_field = meta["fileField"].as_str().unwrap_or("file").to_string();
    let file_name = meta["fileName"].as_str().unwrap_or("audio.webm").to_string();
    let mime = meta["mime"].as_str().unwrap_or("application/octet-stream").to_string();
    let part = reqwest::multipart::Part::bytes(bytes).file_name(file_name).mime_str(&mime).map_err(|e| e.to_string())?;
    let mut form = reqwest::multipart::Form::new().part(file_field, part);
    if let Some(fields) = meta["fields"].as_object() {
        for (k, v) in fields {
            form = form.text(k.clone(), v.as_str().map(|s| s.to_string()).unwrap_or_else(|| v.to_string()));
        }
    }
    let mut builder = http.client.post(&url).multipart(form).timeout(Duration::from_secs(60));
    if let Some(headers) = meta["headers"].as_object() {
        for (k, v) in headers {
            if let Some(v) = v.as_str() {
                builder = builder.header(k.as_str(), v);
            }
        }
    }
    let res = builder.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let body = body_text(res).await?;
    Ok(Resp { status, body })
}

pub fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
