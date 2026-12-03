// Now playing, lyrics and listening stats. Polls slowly; faster only while the player is visible.
import { reactive, ref } from 'vue'
import { tryCall, native, isWindows, isMobile, platform, httpJson } from './bridge'

export interface Track {
  available: boolean
  playing: boolean
  title: string
  artist: string
  album: string
  app: string
  position: number
  duration: number
  art?: string | null
}

export const track = reactive<Track>({ available: false, playing: false, title: '', artist: '', album: '', app: '', position: 0, duration: 0, art: null })
export const accent = ref<string | null>(null)
export const lyrics = ref<{ time: number; text: string }[] | null>(null)
export const plainLyrics = ref<string>('')
export const stats = reactive<{ day: string; seconds: number; tracks: string[] }>(loadStats())

let fastUntil = 0
let timer = 0
let lastKey = ''
let fetchedAt = 0

function loadStats() {
  const today = new Date().toDateString()
  try {
    const s = JSON.parse(localStorage.getItem('portalus.music') || '{}')
    if (s.day === today) return s
  } catch {
    /* ignore */
  }
  return { day: today, seconds: 0, tracks: [] as string[] }
}

export function wantFast(ms = 4000) {
  fastUntil = Date.now() + ms
}

async function poll() {
  let next: Partial<Track> | undefined
  if (isWindows()) next = await tryCall<Track>('media_state')
  else if (platform() === 'android') next = await native<Track>('media').catch(() => undefined)
  if (next) {
    const wasPlaying = track.playing
    Object.assign(track, { art: null, album: '', app: '', position: 0, duration: 0, ...next })
    fetchedAt = Date.now()
    const key = `${track.title}\u0001${track.artist}`
    if (key !== lastKey && track.title) {
      lastKey = key
      lyrics.value = null
      plainLyrics.value = ''
      if (!stats.tracks.includes(track.title)) stats.tracks.push(track.title)
      if (track.art) extractAccent(track.art)
      else accent.value = null
    }
    if (wasPlaying && track.playing) {
      stats.seconds += 1.5
      localStorage.setItem('portalus.music', JSON.stringify(stats))
    }
  }
  const delay = Date.now() < fastUntil ? 1000 : track.playing ? 1500 : 3000
  timer = window.setTimeout(poll, delay)
}

export function startMedia() {
  if (!timer && (isWindows() || isMobile())) poll()
}

/** Position extrapolated between polls so the seek bar moves smoothly. */
export function livePosition(): number {
  if (!track.playing) return track.position
  return Math.min(track.duration || Infinity, track.position + (Date.now() - fetchedAt) / 1000)
}

export async function control(action: 'toggle' | 'next' | 'previous' | 'seek', position?: number) {
  wantFast()
  if (action === 'toggle') track.playing = !track.playing
  if (isWindows()) await tryCall('media_control', { action, position })
  else if (platform() === 'android') await native('mediaAction', { kind: action === 'toggle' ? 'playPause' : action }).catch(() => {})
  if (action === 'seek' && position != null) {
    track.position = position
    fetchedAt = Date.now()
  }
}

export async function loadLyrics() {
  if (!track.title || lyrics.value) return
  const q = new URLSearchParams({ track_name: track.title, artist_name: track.artist })
  if (track.duration > 0) q.set('duration', String(Math.round(track.duration)))
  try {
    const r = await httpJson<{ syncedLyrics?: string; plainLyrics?: string }>({ url: `https://lrclib.net/api/get?${q}` })
    plainLyrics.value = r.plainLyrics || ''
    lyrics.value = r.syncedLyrics ? parseLrc(r.syncedLyrics) : []
  } catch {
    try {
      const list = await httpJson<any[]>({ url: `https://lrclib.net/api/search?${new URLSearchParams({ q: `${track.artist} ${track.title}` })}` })
      const hit = list.find((x) => x.syncedLyrics) || list[0]
      plainLyrics.value = hit?.plainLyrics || ''
      lyrics.value = hit?.syncedLyrics ? parseLrc(hit.syncedLyrics) : []
    } catch {
      lyrics.value = []
    }
  }
}

function parseLrc(src: string) {
  const out: { time: number; text: string }[] = []
  for (const line of src.split('\n')) {
    const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/)
    if (m) out.push({ time: +m[1] * 60 + +m[2], text: m[3].trim() })
  }
  return out
}

/** Dominant cover color, used only to tint the equalizer bars. */
function extractAccent(src: string) {
  const img = new Image()
  img.onload = () => {
    const c = document.createElement('canvas')
    c.width = c.height = 16
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, 16, 16)
    const d = ctx.getImageData(0, 0, 16, 16).data
    let best = { s: -1, r: 255, g: 255, b: 255 }
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]]
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const s = max === 0 ? 0 : (max - min) / max
      const score = s * (max / 255)
      if (score > best.s && max > 70) best = { s: score, r, g, b }
    }
    accent.value = best.s > 0.18 ? `rgb(${best.r} ${best.g} ${best.b})` : null
  }
  img.src = src
}
