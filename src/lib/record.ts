// Screen recording: Windows Graphics Capture + Media Foundation in Rust, straight to an MP4 in
// Videos/Portalus. No browser picker, no frames through the WebView.
import { reactive } from 'vue'
import { call } from './bridge'
import { pushActivity, dismissActivity } from './activity'
import { t } from './i18n'

// Fold the open panel back into the notch first so the picture shows the desktop, not Portalus.
async function getOutOfTheWay() {
  const ui = await import('./ui')
  if (ui.mode.value !== 'compact') {
    ui.collapse()
    await new Promise((r) => setTimeout(r, 380))
  }
}

export const recording = reactive({ active: false, seconds: 0 })
let tick = 0

export async function startRecording() {
  if (recording.active) return
  await getOutOfTheWay()
  try {
    await call<string>('record_start')
  } catch (e) {
    pushActivity({ kind: 'file', state: 'fail', title: t('recordingFailed'), detail: String(e) })
    return
  }
  recording.active = true
  recording.seconds = 0
  tick = window.setInterval(() => recording.seconds++, 1000)
  pushActivity({ id: 'record', kind: 'record', state: 'live', title: t('recording'), sticky: true })
}

export async function stopRecording() {
  if (!recording.active) return
  clearInterval(tick)
  recording.active = false
  dismissActivity('record')
  pushActivity({ id: 'rec-save', kind: 'file', state: 'progress', title: t('recordingSaving') })
  try {
    const path = await call<string>('record_stop')
    pushActivity({ id: 'rec-save', kind: 'file', state: 'done', title: t('recordingSaved'), detail: path.split(/[\\/]/).pop(), data: { path } })
  } catch (e) {
    pushActivity({ id: 'rec-save', kind: 'file', state: 'fail', title: t('recordingFailed'), detail: String(e) })
  }
}

export async function takeScreenshot() {
  await getOutOfTheWay()
  pushActivity({ id: 'shot', kind: 'screenshot', state: 'progress', title: t('screenshot') })
  try {
    const s = await call<{ path: string }>('screenshot', { save: true, hide: true })
    pushActivity({ id: 'shot', kind: 'screenshot', state: 'done', title: t('screenshotSaved'), detail: s.path.split(/[\\/]/).pop(), data: { path: s.path } })
  } catch (e) {
    pushActivity({ id: 'shot', kind: 'screenshot', state: 'fail', title: t('screenshotFailed'), detail: String(e) })
  }
}
