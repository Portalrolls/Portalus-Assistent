// Real glass on Windows: Rust copies the screen under the island (the island itself is excluded
// from capture) and sends a small JPEG; the island blurs and bends it. Nothing runs when the
// material is not glass or the island is hidden.
import { ref, watch } from 'vue'
import { call, inTauri, isWindows, on } from './bridge'
import { settings } from './settings'

export interface Frame {
  url: string
  x: number
  y: number
  w: number
  h: number
}

export const frame = ref<Frame | null>(null)
let started = false
let lastKey = ''

export const glassOn = () => settings.material === 'glass'

export async function startGlass() {
  if (started || !inTauri || !isWindows()) return
  started = true
  await on<Frame>('backdrop', (f) => (frame.value = f))
  watch(glassOn, (v) => !v && setRegion(null))
}

/** Region in CSS pixels relative to the window. `null` stops the capture thread. */
export function setRegion(r: { x: number; y: number; w: number; h: number } | null, fast = false) {
  if (!started) return
  const key = r ? [r.x, r.y, r.w, r.h].map(Math.round).join(',') + (fast ? 'f' : '') : 'off'
  if (key === lastKey) return
  lastKey = key
  if (!r) frame.value = null
  call('backdrop_set', { region: r, interval: fast ? 250 : 1000 }).catch(() => {})
}
