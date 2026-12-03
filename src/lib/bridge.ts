// Thin typed layer over Tauri commands. Every call degrades quietly in a plain browser (vite dev).
import { invoke, Channel, isTauri } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'

export type Platform = 'windows' | 'android' | 'ios' | 'macos' | 'linux' | 'web'

export const inTauri = isTauri()
let platformValue: Platform = 'web'

export async function detectPlatform(): Promise<Platform> {
  if (!inTauri) {
    const p = new URLSearchParams(location.search).get('platform')
    platformValue = (p as Platform) || 'web'
    return platformValue
  }
  platformValue = await invoke<Platform>('platform')
  return platformValue
}

export const platform = () => platformValue
export const isDesktop = () => platformValue === 'windows' || platformValue === 'macos' || platformValue === 'linux' || platformValue === 'web'
export const isWindows = () => platformValue === 'windows'
export const isMobile = () => platformValue === 'android' || platformValue === 'ios'

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inTauri) throw new Error('not in app')
  return invoke<T>(cmd, args)
}

export async function tryCall<T>(cmd: string, args?: Record<string, unknown>, fallback?: T): Promise<T | undefined> {
  try {
    return await call<T>(cmd, args)
  } catch {
    return fallback
  }
}

export async function on<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {}
  return listen<T>(event, (e) => cb(e.payload))
}

/** Android Kotlin plugin. */
export async function native<T = Record<string, unknown>>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  return call<T>('plugin:portalus|native', { method, args })
}

// ---------- HTTP through Rust (no CORS) ----------
export interface HttpReq {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  timeout?: number
}

export async function http(req: HttpReq): Promise<{ status: number; body: string }> {
  if (!inTauri) {
    const r = await fetch(req.url, { method: req.method || 'GET', headers: req.headers, body: req.body })
    return { status: r.status, body: await r.text() }
  }
  return invoke('http_request', { req })
}

export async function httpJson<T = any>(req: HttpReq): Promise<T> {
  const r = await http(req)
  if (r.status >= 400) throw new Error(errorText(r.status, r.body))
  return JSON.parse(r.body) as T
}

export function errorText(status: number, body: string): string {
  try {
    const j = JSON.parse(body)
    const msg = j?.error?.message || j?.error || j?.message || j?.detail
    if (msg) return `${status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`
  } catch {
    /* plain text */
  }
  return `${status}: ${body.slice(0, 200)}`
}

export async function httpBytes(req: HttpReq): Promise<{ status: number; mime: string; dataUrl: string }> {
  if (!inTauri) {
    const r = await fetch(req.url, { method: req.method || 'GET', headers: req.headers, body: req.body })
    const blob = await r.blob()
    const dataUrl = await new Promise<string>((res) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result))
      fr.readAsDataURL(blob)
    })
    return { status: r.status, mime: blob.type, dataUrl }
  }
  const r = await invoke<{ status: number; mime: string; base64: string }>('http_bytes', { req })
  return { status: r.status, mime: r.mime, dataUrl: `data:${r.mime};base64,${r.base64}` }
}

type StreamEvent = { type: 'start'; status: number } | { type: 'chunk'; data: string } | { type: 'end' } | { type: 'error'; message: string }

/** Streams a response body; resolves with the HTTP status when finished. */
export async function httpStream(req: HttpReq, onChunk: (text: string) => void, signal?: AbortSignal): Promise<number> {
  if (!inTauri) {
    const r = await fetch(req.url, { method: req.method || 'GET', headers: req.headers, body: req.body, signal })
    const reader = r.body!.getReader()
    const dec = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      onChunk(dec.decode(value, { stream: true }))
    }
    return r.status
  }
  const id = Math.random().toString(36).slice(2)
  let status = 0
  const channel = new Channel<StreamEvent>()
  channel.onmessage = (e) => {
    if (e.type === 'start') status = e.status
    else if (e.type === 'chunk') onChunk(e.data)
  }
  const abort = () => invoke('http_abort', { id }).catch(() => {})
  signal?.addEventListener('abort', abort)
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
  try {
    await invoke('http_stream', { id, req, onEvent: channel })
  } finally {
    signal?.removeEventListener('abort', abort)
  }
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
  return status
}

/** Multipart or raw upload of binary data. */
export async function httpUpload(
  meta: { url: string; headers?: Record<string, string>; fields?: Record<string, string>; fileField?: string; fileName?: string; mime?: string; raw?: boolean },
  data: Uint8Array,
): Promise<{ status: number; body: string }> {
  if (!inTauri) {
    if (meta.raw) {
      const r = await fetch(meta.url, { method: 'POST', body: data as BodyInit })
      return { status: r.status, body: await r.text() }
    }
    const form = new FormData()
    for (const [k, v] of Object.entries(meta.fields || {})) form.append(k, v)
    form.append(meta.fileField || 'file', new Blob([data as BlobPart], { type: meta.mime }), meta.fileName || 'file')
    const r = await fetch(meta.url, { method: 'POST', headers: meta.headers, body: form })
    return { status: r.status, body: await r.text() }
  }
  return invoke('http_upload', data, { headers: { 'x-meta': encodeURIComponent(JSON.stringify(meta)) } })
}

// ---------- secrets ----------
export async function secretGet(name: string): Promise<string> {
  if (!inTauri) return localStorage.getItem('dev-secret-' + name) || ''
  return (await invoke<string | null>('secret_get', { name })) || ''
}

export async function secretSet(name: string, value: string): Promise<void> {
  if (!inTauri) {
    localStorage.setItem('dev-secret-' + name, value)
    return
  }
  await invoke('secret_set', { name, value: value || null })
}

export async function openUrl(url: string) {
  if (!inTauri) {
    window.open(url, '_blank')
    return
  }
  const { openUrl } = await import('@tauri-apps/plugin-opener')
  await openUrl(url)
}
