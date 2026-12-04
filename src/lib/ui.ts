// Island state shared by the desktop shell and the mobile preview.
import { ref, computed, watch } from 'vue'
import { current } from './activity'
import { track } from './media'
import { busy } from './ai/agent'
import { callActive, awake } from './voice'
import { settings } from './settings'

export type Mode = 'compact' | 'chat' | 'panel' | 'music'
export type Tab = 'home' | 'chat' | 'system' | 'tools' | 'models' | 'devices' | 'settings'

export const mode = ref<Mode>('compact')
const TAB_KEY = 'portalus.tab'
/** The panel reopens on the tab the user left it on, across expands and app restarts. */
export const tab = ref<Tab>((() => {
  const saved = localStorage.getItem(TAB_KEY) as Tab | null
  return saved && ['home', 'chat', 'system', 'tools', 'models', 'devices', 'settings'].includes(saved) ? saved : 'home'
})())
watch(tab, (v) => localStorage.setItem(TAB_KEY, v))
export const visible = ref(true)
export const hovering = ref(false)
export const pinned = ref(false)
export const typing = ref(false)
/** Card rearrangement mode for the current panel page (Home, System). */
export const customizing = ref(false)
export const replyingTo = ref<string | null>(null)
export const lyricsOpen = ref(false)

export function open(m: Mode, t?: Tab) {
  if (t) tab.value = t
  mode.value = m
  visible.value = true
}

export function collapse() {
  mode.value = 'compact'
  replyingTo.value = null
  lyricsOpen.value = false
  customizing.value = false
}

/** Whether something keeps the island from auto-collapsing. */
export const holding = computed(() => pinned.value || typing.value || !!replyingTo.value || callActive.value || awake.value || (mode.value === 'chat' && busy.value))

let leaveTimer = 0
let enterTimer = 0
watch(hovering, (h) => {
  clearTimeout(leaveTimer)
  clearTimeout(enterTimer)
  if (h && settings.hoverExpand && mode.value === 'compact' && !current.value) {
    enterTimer = window.setTimeout(() => hovering.value && mode.value === 'compact' && open('panel'), 450)
  }
  if (!h && mode.value !== 'compact') {
    leaveTimer = window.setTimeout(() => {
      if (!hovering.value && !holding.value && autoCollapse()) collapse()
    }, settings.collapseDelay * 1000)
  }
})

let autoCollapse = () => true
export function setAutoCollapse(fn: () => boolean) {
  autoCollapse = fn
}

export type Shape = { w: number; h: number; r: number }

/** Exact size for every state, so the morph is one smooth width/height/radius transition. */
export const shape = computed<Shape>(() => {
  if (callActive.value && mode.value === 'compact') return { w: 340, h: 64, r: 28 }
  if (mode.value === 'panel') return { w: 700, h: 480, r: 30 }
  if (mode.value === 'chat') return { w: 460, h: 440, r: 28 }
  if (mode.value === 'music') return lyricsOpen.value ? { w: 440, h: 380, r: 28 } : { w: 440, h: 176, r: 28 }
  const a = current.value
  if (a) {
    if (a.kind === 'message') return replyingTo.value ? { w: 400, h: 112, r: 26 } : { w: 400, h: 68, r: 26 }
    if (a.kind === 'call') return a.state === 'ringing' ? { w: 380, h: 68, r: 28 } : { w: 300, h: 38, r: 19 }
    if (a.kind === 'alarm' && a.state === 'ringing') return { w: 360, h: 68, r: 28 }
    if (a.kind === 'greeting') return { w: 320, h: 38, r: 19 }
    if (a.kind === 'record') return { w: 230, h: 38, r: 19 }
    if (a.data?.icon) return { w: 250, h: 38, r: 19 }
    return { w: 330, h: 38, r: 19 }
  }
  if (settings.activities.music && track.available && track.title) return { w: hovering.value ? 262 : 250, h: 38, r: 19 }
  return { w: hovering.value ? 200 : 188, h: 38, r: 19 }
})
