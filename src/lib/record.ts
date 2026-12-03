// Screen recording through the WebView's display capture (permission auto-granted in Rust).
import { reactive } from 'vue'
import { call } from './bridge'
import { pushActivity, dismissActivity } from './activity'
import { t } from './i18n'

export const recording = reactive({ active: false, seconds: 0 })
let recorder: MediaRecorder | null = null
let chunks: Blob[] = []
let tick = 0

export async function startRecording() {
  if (recording.active) return
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true })
  const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || ''
  recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 })
  chunks = []
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  recorder.onstop = async () => {
    stream.getTracks().forEach((tr) => tr.stop())
    clearInterval(tick)
    recording.active = false
    dismissActivity('record')
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
    chunks = []
    try {
      const path = await call<string>('save_recording', bytes as any)
      pushActivity({ kind: 'file', state: 'done', title: t('recordingSaved'), detail: path.split(/[\\/]/).pop(), data: { path } })
    } catch (e) {
      pushActivity({ kind: 'file', state: 'fail', title: t('recordingFailed'), detail: String(e) })
    }
  }
  stream.getVideoTracks()[0].onended = () => stopRecording()
  recorder.start(1000)
  recording.active = true
  recording.seconds = 0
  tick = window.setInterval(() => recording.seconds++, 1000)
  pushActivity({ id: 'record', kind: 'record', state: 'live', title: t('recording'), sticky: true })
}

export function stopRecording() {
  if (recorder && recorder.state !== 'inactive') recorder.stop()
  recorder = null
}

export async function takeScreenshot() {
  pushActivity({ id: 'shot', kind: 'screenshot', state: 'progress', title: t('screenshot') })
  try {
    const s = await call<{ path: string }>('screenshot', { save: true, hide: true })
    pushActivity({ id: 'shot', kind: 'screenshot', state: 'done', title: t('screenshotSaved'), detail: s.path.split(/[\\/]/).pop(), data: { path: s.path } })
  } catch (e) {
    pushActivity({ id: 'shot', kind: 'screenshot', state: 'fail', title: t('screenshotFailed'), detail: String(e) })
  }
}
