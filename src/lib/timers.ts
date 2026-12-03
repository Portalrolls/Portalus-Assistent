// Timers and alarms. Persisted so they survive restarts; ring through the island and a soft chime.
import { reactive } from 'vue'
import { pushActivity, dismissActivity } from './activity'
import { t } from './i18n'
import { notify } from './notify'

export interface Timer {
  id: string
  label: string
  endsAt: number
  total: number
  paused?: number
}

export interface Alarm {
  id: string
  time: string // HH:MM
  label: string
  days: number[] // 0-6, empty = once
  enabled: boolean
  lastFired?: string
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('portalus.timers') || '{}')
  } catch {
    return {}
  }
})()

export interface Reminder {
  id: string
  date: string // YYYY-MM-DD
  time: string // HH:MM
  text: string
  fired?: boolean
}

export const clock = reactive({
  timers: (saved.timers || []) as Timer[],
  alarms: (saved.alarms || []) as Alarm[],
  reminders: (saved.reminders || []) as Reminder[],
  stopwatch: { start: 0, elapsed: 0, running: false },
})

function persist() {
  localStorage.setItem('portalus.timers', JSON.stringify({ timers: clock.timers, alarms: clock.alarms, reminders: clock.reminders }))
}

export function addTimer(seconds: number, label = '') {
  const id = Math.random().toString(36).slice(2)
  clock.timers.push({ id, label: label || t('timer'), endsAt: Date.now() + seconds * 1000, total: seconds * 1000 })
  persist()
  pushActivity({ id: 'timer-' + id, kind: 'timer', state: 'live', title: label || t('timer'), data: { timerId: id }, sticky: true })
  return id
}

export function cancelTimer(id: string) {
  clock.timers = clock.timers.filter((x) => x.id !== id)
  dismissActivity('timer-' + id)
  persist()
}

export function togglePause(id: string) {
  const tm = clock.timers.find((x) => x.id === id)
  if (!tm) return
  if (tm.paused) {
    tm.endsAt = Date.now() + tm.paused
    tm.paused = undefined
  } else tm.paused = Math.max(0, tm.endsAt - Date.now())
  persist()
}

export function addAlarm(time: string, label = '', days: number[] = []) {
  clock.alarms.push({ id: Math.random().toString(36).slice(2), time, label, days, enabled: true })
  clock.alarms.sort((a, b) => a.time.localeCompare(b.time))
  persist()
}

export function removeAlarm(id: string) {
  clock.alarms = clock.alarms.filter((a) => a.id !== id)
  persist()
}

export function addReminder(date: string, time: string, text: string) {
  clock.reminders.push({ id: Math.random().toString(36).slice(2), date, time, text })
  clock.reminders.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  persist()
}

export function removeReminder(id: string) {
  clock.reminders = clock.reminders.filter((r) => r.id !== id)
  persist()
}

export function saveAlarms() {
  persist()
}

let ctx: AudioContext | null = null
let ringing = 0

export function chime(times = 3) {
  try {
    ctx = ctx || new AudioContext()
    const now = ctx.currentTime
    for (let i = 0; i < times; i++) {
      for (const [f, d] of [
        [880, 0],
        [1318.5, 0.16],
      ]) {
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        o.type = 'sine'
        o.frequency.value = f
        const t0 = now + i * 0.9 + d
        g.gain.setValueAtTime(0, t0)
        g.gain.linearRampToValueAtTime(0.18, t0 + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6)
        o.connect(g).connect(ctx.destination)
        o.start(t0)
        o.stop(t0 + 0.65)
      }
    }
  } catch {
    /* audio unavailable */
  }
}

export function stopRinging(id: string) {
  clearInterval(ringing)
  ringing = 0
  dismissActivity(id)
}

function ring(id: string, title: string, kind: 'timer' | 'alarm') {
  pushActivity({ id, kind: 'alarm', state: 'ringing', title, detail: kind === 'timer' ? t('timerDone') : t('alarm'), sticky: true })
  chime()
  clearInterval(ringing)
  let n = 0
  ringing = window.setInterval(() => {
    if (++n > 20) stopRinging(id)
    else chime(1)
  }, 3000)
  notify(title, kind === 'timer' ? t('timerDone') : t('alarm'))
}

function minuteKey(d: Date) {
  return `${d.toDateString()} ${d.getHours()}:${d.getMinutes()}`
}

export function startClock() {
  setInterval(() => {
    const now = Date.now()
    for (const tm of [...clock.timers]) {
      if (!tm.paused && tm.endsAt <= now) {
        clock.timers = clock.timers.filter((x) => x.id !== tm.id)
        dismissActivity('timer-' + tm.id)
        persist()
        ring('ring-' + tm.id, tm.label, 'timer')
      }
    }
    const d = new Date()
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    for (const a of clock.alarms) {
      if (!a.enabled || a.time !== hm || a.lastFired === minuteKey(d)) continue
      if (a.days.length && !a.days.includes(d.getDay())) continue
      a.lastFired = minuteKey(d)
      if (!a.days.length) a.enabled = false
      persist()
      ring('ring-' + a.id, a.label || a.time, 'alarm')
    }
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    for (const r of clock.reminders) {
      if (r.fired || r.date > today || (r.date === today && r.time > hm)) continue
      r.fired = true
      persist()
      pushActivity({ id: 'rem-' + r.id, kind: 'info', state: 'idle', title: r.text, detail: t('reminder'), ttl: 12000 })
      chime(1)
      notify(t('reminder'), r.text)
    }
  }, 500)
}
