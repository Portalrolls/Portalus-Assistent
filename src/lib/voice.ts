// Voice in and out. Input: microphone PCM with a tiny energy VAD (no MediaRecorder, no polling
// timers), encoded to 16 kHz WAV and transcribed by the chosen provider. Output: the system voice
// via Web Speech (no SAPI setup), or a neural voice from Pollinations.
import { ref } from 'vue'
import { httpBytes, httpUpload, native, platform, secretGet, errorText, call, on } from './bridge'
import { t } from './i18n'
import { settings, provider, PROVIDERS } from './settings'
import { level, setMood, mood } from './mascot'

export const listening = ref(false)
export const speaking = ref(false)
export const callActive = ref(false)
export const heard = ref('')
export const voiceError = ref('')

// ---------- output ----------
let audio: HTMLAudioElement | null = null

function plain(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>|]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900)
}

export function stopSpeaking() {
  speechSynthesis?.cancel()
  audio?.pause()
  audio = null
  speaking.value = false
  if (platform() === 'android') native('speak', { text: '' }).catch(() => {})
}

export function systemVoices(): SpeechSynthesisVoice[] {
  return typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices()
}

export async function speak(text: string): Promise<void> {
  const say = plain(text)
  if (!say) return
  stopSpeaking()
  speaking.value = true
  const prev = mood.value
  setMood('speaking')
  try {
    // Pollinations voice needs a (free) key since 2026; without one we go straight to the system voice.
    const pkey = settings.voice === 'neural' ? await secretGet('key-pollinations').catch(() => null) : null
    if (pkey) {
      const url = `https://gen.pollinations.ai/text/${encodeURIComponent(say)}?model=openai-audio&voice=${settings.voiceName || 'nova'}`
      const r = await httpBytes({ url, headers: { Authorization: `Bearer ${pkey}` }, timeout: 60000 }).catch(() => null)
      if (r && r.status < 400 && r.mime.startsWith('audio')) {
        await new Promise<void>((resolve) => {
          audio = new Audio(r.dataUrl)
          audio.playbackRate = settings.voiceRate
          audio.onended = audio.onerror = () => resolve()
          audio.play().catch(() => resolve())
        })
        return
      }
    }
    if (platform() === 'android') {
      await native('speak', { text: say, rate: settings.voiceRate })
      return
    }
    if (typeof speechSynthesis === 'undefined') return
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(say)
      const lang = /[а-яё]/i.test(say) ? 'ru' : 'en'
      const voices = systemVoices()
      u.voice = voices.find((v) => v.name === settings.voiceName) || voices.find((v) => v.lang.toLowerCase().startsWith(lang) && /natural|online|neural/i.test(v.name)) || voices.find((v) => v.lang.toLowerCase().startsWith(lang)) || null
      u.lang = lang === 'ru' ? 'ru-RU' : 'en-US'
      u.rate = settings.voiceRate
      u.onend = u.onerror = () => resolve()
      u.onboundary = () => {
        level.value = 0.5 + Math.random() * 0.5
      }
      speechSynthesis.speak(u)
    })
  } finally {
    speaking.value = false
    level.value = 0
    if (mood.value === 'speaking') setMood(prev === 'speaking' ? 'idle' : prev)
  }
}

// ---------- input ----------
interface Mic {
  ctx: AudioContext
  stream: MediaStream
  node: ScriptProcessorNode
  src: MediaStreamAudioSourceNode
}
let mic: Mic | null = null
let onFrame: ((buf: Float32Array, rms: number) => void) | null = null

async function openMic(): Promise<Mic> {
  if (mic) return mic
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  const ctx = new AudioContext()
  const src = ctx.createMediaStreamSource(stream)
  const node = ctx.createScriptProcessor(4096, 1, 1)
  node.onaudioprocess = (e) => {
    const buf = e.inputBuffer.getChannelData(0)
    let sum = 0
    for (let i = 0; i < buf.length; i += 4) sum += buf[i] * buf[i]
    const rms = Math.sqrt(sum / (buf.length / 4))
    onFrame?.(new Float32Array(buf), rms)
  }
  src.connect(node)
  node.connect(ctx.destination)
  mic = { ctx, stream, node, src }
  return mic
}

function closeMic() {
  if (!mic) return
  mic.node.disconnect()
  mic.src.disconnect()
  mic.stream.getTracks().forEach((t) => t.stop())
  mic.ctx.close().catch(() => {})
  mic = null
  onFrame = null
}

/** Records one utterance: waits for speech, stops after a pause. Resolves with 16 kHz mono PCM. */
function captureUtterance(m: Mic, opts: { maxMs?: number; waitMs?: number; silenceMs?: number } = {}): Promise<Float32Array | null> {
  const rate = m.ctx.sampleRate
  const frameMs = (4096 / rate) * 1000
  let noise = 0.004
  let started = false
  let silent = 0
  let waited = 0
  let total = 0
  const chunks: Float32Array[] = []
  const pre: Float32Array[] = []
  return new Promise((resolve) => {
    onFrame = (buf, rms) => {
      if (speaking.value) return // do not hear ourselves
      level.value = Math.min(1, rms * 12)
      const threshold = Math.max(0.012, noise * 3)
      if (!started) {
        noise = noise * 0.95 + rms * 0.05
        pre.push(buf)
        if (pre.length > 3) pre.shift()
        waited += frameMs
        if (rms > threshold) {
          started = true
          chunks.push(...pre)
        } else if (opts.waitMs && waited > opts.waitMs) {
          onFrame = null
          resolve(null)
        }
        return
      }
      chunks.push(buf)
      total += frameMs
      silent = rms < threshold * 0.7 ? silent + frameMs : 0
      if (silent > (opts.silenceMs ?? 900) || total > (opts.maxMs ?? 20000)) {
        onFrame = null
        level.value = 0
        if (total - silent < 300) return resolve(null)
        resolve(downsample(chunks, rate))
      }
    }
  })
}

function downsample(chunks: Float32Array[], rate: number): Float32Array {
  const len = chunks.reduce((a, c) => a + c.length, 0)
  const all = new Float32Array(len)
  let o = 0
  for (const c of chunks) {
    all.set(c, o)
    o += c.length
  }
  const ratio = rate / 16000
  const out = new Float32Array(Math.floor(len / ratio))
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.min(len, Math.floor((i + 1) * ratio))
    let s = 0
    for (let j = start; j < end; j++) s += all[j]
    out[i] = s / Math.max(1, end - start)
  }
  return out
}

function wav(pcm: Float32Array): Uint8Array {
  const buf = new ArrayBuffer(44 + pcm.length * 2)
  const v = new DataView(buf)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF')
  v.setUint32(4, 36 + pcm.length * 2, true)
  w(8, 'WAVE')
  w(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 16000, true)
  v.setUint32(28, 32000, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  w(36, 'data')
  v.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true)
  return new Uint8Array(buf)
}

function b64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

async function sttProvider() {
  const order = settings.sttProvider === 'auto' ? [settings.provider, 'groq', 'openai', 'glm'] : [settings.sttProvider]
  for (const id of order) {
    const p = PROVIDERS.find((x) => x.id === id)
    if (!p?.sttModel) continue
    const key = await secretGet('key-' + id)
    if (key) return { ...provider(id), key }
  }
  return null
}

export const sttProgress = ref<{ received: number; total: number; stage: string } | null>(null)

/** Offline recognizer state on Windows: is the Vosk runtime and the model for this language on disk. */
export async function offlineSttReady(): Promise<boolean> {
  if (platform() !== 'windows') return false
  return call<{ installed: boolean }>('stt_status', { lang: settings.lang })
    .then((r) => !!r.installed)
    .catch(() => false)
}

/** Downloads the offline recognizer (~45 MB). Progress arrives as `stt-progress` events. */
export async function installOfflineStt(): Promise<void> {
  const off = await on<{ received: number; total: number; stage: string }>('stt-progress', (e) => (sttProgress.value = e))
  try {
    sttProgress.value = { received: 0, total: 0, stage: 'lib' }
    await call('stt_install', { lang: settings.lang })
  } finally {
    off()
    sttProgress.value = null
  }
}

export async function transcribe(pcm: Float32Array): Promise<string> {
  const data = wav(pcm)
  const p = await sttProvider()
  if (p) {
    const r = await httpUpload(
      {
        url: `${p.baseUrl}/audio/transcriptions`,
        headers: { Authorization: `Bearer ${p.key}` },
        fields: { model: p.sttModel!, language: settings.lang, response_format: 'json' },
        fileName: 'speech.wav',
        mime: 'audio/wav',
      },
      data,
    )
    if (r.status >= 400) throw new Error(errorText(r.status, r.body))
    return (JSON.parse(r.body).text || '').trim()
  }
  if (await offlineSttReady()) {
    return ((await call<string>('stt_transcribe', { wav: b64(data), lang: settings.lang })) || '').trim()
  }
  throw new Error(t('sttMissing'))
}

/** One phrase from the mic. Android uses the system recognizer, which is free and offline-capable. */
export async function listenOnce(): Promise<string> {
  voiceError.value = ''
  listening.value = true
  setMood('listening')
  try {
    if (platform() === 'android') {
      const r = await native<{ text?: string }>('listen', { lang: settings.lang === 'en' ? 'en-US' : 'ru-RU' })
      return (r.text || '').trim()
    }
    const m = await openMic()
    const pcm = await captureUtterance(m, { waitMs: 8000 })
    if (!callActive.value && !wakeRunning) closeMic()
    if (!pcm) return ''
    setMood('thinking')
    return await transcribe(pcm)
  } catch (e: any) {
    voiceError.value = String(e?.message || e)
    return ''
  } finally {
    listening.value = false
    level.value = 0
    if (mood.value === 'listening') setMood('idle')
  }
}

export function stopListening() {
  if (onFrame) onFrame = null
  listening.value = false
  if (platform() === 'android') native('stopListening').catch(() => {})
}

/** Endless voice conversation: listen, answer aloud, listen again, until ended. */
export async function startCall(handle: (text: string) => Promise<void>) {
  if (callActive.value) return
  callActive.value = true
  heard.value = ''
  voiceError.value = ''
  try {
    while (callActive.value) {
      const text = await listenOnce()
      if (!callActive.value) break
      if (!text) {
        if (voiceError.value) await new Promise((r) => setTimeout(r, 1500))
        continue
      }
      heard.value = text
      if (/^(стоп|хватит|пока|отбой|stop|bye|goodbye)[.!]?$/i.test(text)) break
      await handle(text)
    }
  } finally {
    endCall()
  }
}

export function endCall() {
  callActive.value = false
  stopListening()
  stopSpeaking()
  if (!wakeRunning) closeMic()
}

// ---------- wake word ----------
let wakeRunning = false
const WAKE = /(^|\s)(портал\w*|portal\w*|порта лус)/i

/** Listens for short phrases and reacts only to ones starting with the name. Off by default. */
export async function startWake(onWake: (rest: string) => void) {
  if (wakeRunning || platform() !== 'windows') return
  wakeRunning = true
  try {
    const m = await openMic()
    while (wakeRunning && settings.wakeWord) {
      if (callActive.value || listening.value) {
        await new Promise((r) => setTimeout(r, 1000))
        continue
      }
      const pcm = await captureUtterance(m, { maxMs: 6000, silenceMs: 700 })
      if (!pcm || pcm.length < 16000 * 0.4 || !wakeRunning) continue
      try {
        const text = await transcribe(pcm)
        const match = text.match(WAKE)
        if (match) onWake(text.slice((match.index || 0) + match[0].length).replace(/^[\s,.!?]+/, ''))
      } catch {
        await new Promise((r) => setTimeout(r, 5000))
      }
    }
  } catch (e: any) {
    voiceError.value = String(e?.message || e)
  } finally {
    wakeRunning = false
    if (!callActive.value) closeMic()
  }
}

export function stopWake() {
  wakeRunning = false
  onFrame = null
  if (!callActive.value) closeMic()
}
