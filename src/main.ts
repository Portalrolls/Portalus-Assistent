import { createApp } from 'vue'
import App from './App.vue'
import './styles/base.css'
import { applyTheme, settings } from './lib/settings'
import { detectPlatform, isWindows, isMobile, tryCall, platform } from './lib/bridge'
import { startMedia } from './lib/media'
import { startClock } from './lib/timers'
import { refreshWeather } from './lib/weather'
import { startDevices, setDevicesPaused } from './lib/devices'
import { startSystemEvents } from './lib/events'
import { startFx } from './lib/fx'
import { startDesktopLink, startMobileLink } from './lib/phone'
import { applyShortcut } from './lib/shortcut'
import { startWake, stopWake, speak } from './lib/voice'
import { pushActivity } from './lib/activity'
import { react, setMood } from './lib/mascot'
import { open, visible } from './lib/ui'
import { ask } from './lib/ai/agent'
import { t } from './lib/i18n'
import { watch } from 'vue'

// No browser behaviour inside the app: context menu, zoom, drag-and-drop navigation, F5.
function noBrowser() {
  window.addEventListener('contextmenu', (e) => {
    const el = e.target as HTMLElement
    if (!el.closest('input, textarea, [contenteditable]')) e.preventDefault()
  })
  window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false })
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase()
    if (e.key === 'F5' || e.key === 'F3' || e.key === 'F7' || ((e.ctrlKey || e.metaKey) && ['r', 'p', 'f', 'g', 'j', 'u', 's', 'o', '+', '-', '=', '0'].includes(k))) {
      if (!(e.target as HTMLElement).closest?.('input, textarea') || ['r', 'p', 'j', 'u', 's', 'o'].includes(k)) e.preventDefault()
    }
  })
  window.addEventListener('dragover', (e) => e.preventDefault())
  window.addEventListener('drop', (e) => e.preventDefault())
}

async function boot() {
  noBrowser()
  // The desktop weather window only needs its canvas.
  if (new URLSearchParams(location.search).has('fx')) {
    await detectPlatform()
    const Fx = (await import('./components/FxLayer.vue')).default
    createApp(Fx).mount('#app')
    return
  }
  applyTheme()
  await detectPlatform()
  document.documentElement.dataset.platform = platform()
  createApp(App).mount('#app')

  startClock()
  startMedia()
  startDevices()
  refreshWeather()
  setInterval(() => refreshWeather(), 30 * 60_000)

  if (isWindows()) {
    startFx()
    startSystemEvents()
    startDesktopLink()
    applyShortcut()
    await syncAutostart()
    watch(() => settings.autostart, syncAutostart)
    const wake = () =>
      settings.wakeWord
        ? startWake((rest) => {
            react('surprised', 900)
            open('chat')
            if (rest) ask(rest, { voice: true })
            else speak(t('yes'))
          })
        : stopWake()
    wake()
    watch(() => settings.wakeWord, wake)
    // "Run in background" off: pause polling while the island is hidden.
    watch(visible, (v) => {
      if (!settings.background) setDevicesPaused(!v)
      if (!v && !settings.background) stopWake()
      else if (v && settings.wakeWord) wake()
    })
    greet((await tryCall<boolean>('launched_at_startup')) ?? false)
  }
  if (isMobile()) startMobileLink()

  // Fall asleep after 10 idle minutes; wake on any activity.
  let idle = 0
  const bump = () => {
    clearTimeout(idle)
    idle = window.setTimeout(() => setMood('sleeping'), 10 * 60_000)
  }
  ;['pointermove', 'keydown'].forEach((e) => window.addEventListener(e, () => bump(), { passive: true }))
  bump()
}

async function syncAutostart() {
  try {
    const a = await import('@tauri-apps/plugin-autostart')
    const on = await a.isEnabled()
    if (settings.autostart && !on) await a.enable()
    if (!settings.autostart && on) await a.disable()
  } catch {
    /* not available */
  }
}

function greet(startup: boolean) {
  if (!settings.greeting) return
  const h = new Date().getHours()
  const part = h < 5 ? t('night') : h < 12 ? t('morning') : h < 18 ? t('afternoon') : t('evening')
  const name = settings.userName ? `, ${settings.userName}` : ''
  const text = `${part}${name}`
  pushActivity({ id: 'greeting', kind: 'greeting', state: 'idle', title: text, detail: startup ? t('greetingStartup') : undefined, ttl: 4500 })
  react('happy', 2500)
  if (startup && settings.speakReplies) setTimeout(() => speak(`${text}. ${t('greetingStartup')}`), 600)
}

boot()
