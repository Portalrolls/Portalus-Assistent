// Drives the desktop weather window from the island: which effect, how much, paused or not.
// The window exists only while an effect is on.
import { watch, ref } from 'vue'
import { emitTo } from '@tauri-apps/api/event'
import { tryCall, isWindows, inTauri } from './bridge'
import { settings } from './settings'
import { weather } from './weather'

export const fullscreenNow = ref(false)

/** WMO weather code to an effect. */
export function kindFromCode(code: number): 'snow' | 'rain' | 'hail' | null {
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code === 96 || code === 99) return 'hail'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code === 95) return 'rain'
  return null
}

function config() {
  const kind = settings.fx === 'off' ? null : settings.fx === 'weather' ? (weather.ready ? kindFromCode(weather.code) : null) : settings.fx
  return { kind, amount: settings.fxAmount, wind: settings.fxWind, pile: settings.fxPile, paused: fullscreenNow.value }
}

let shown = false
async function sync() {
  const c = config()
  localStorage.setItem('portalus.fx', JSON.stringify(c))
  const want = !!c.kind
  if (want !== shown) {
    shown = want
    await tryCall('fx_show', { on: want })
  }
  if (want && inTauri) emitTo('fx', 'fx-config', c).catch(() => {})
}

export function startFx() {
  if (!isWindows()) return
  watch(() => [settings.fx, settings.fxAmount, settings.fxWind, settings.fxPile, weather.code, weather.ready, fullscreenNow.value], sync, { immediate: true })
}
