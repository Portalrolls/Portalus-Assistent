// The island's live activity queue: downloads, timers, screenshots, messages, calls, agent steps.
import { reactive, computed } from 'vue'
import { settings, type ActivityKey } from './settings'

export type ActivityKind =
  | 'download'
  | 'timer'
  | 'alarm'
  | 'screenshot'
  | 'record'
  | 'message'
  | 'call'
  | 'agent'
  | 'model'
  | 'phone'
  | 'file'
  | 'info'
  | 'greeting'

export type ActivityState = 'progress' | 'done' | 'fail' | 'idle' | 'ringing' | 'live'

export interface Activity {
  id: string
  kind: ActivityKind
  state: ActivityState
  title: string
  detail?: string
  progress?: number
  /** Stays until dismissed (calls, alarms, recordings, live model downloads). */
  sticky?: boolean
  /** Auto-dismiss after this many ms. */
  ttl?: number
  data?: Record<string, any>
  createdAt: number
}

const GATES: Partial<Record<ActivityKind, ActivityKey>> = { download: 'downloads', screenshot: 'screenshots', message: 'phone', phone: 'phone', file: 'phone', call: 'calls', timer: 'timers' }

export const activities = reactive<Activity[]>([])
const timers = new Map<string, number>()

export function pushActivity(a: Omit<Activity, 'createdAt' | 'id'> & { id?: string }): string {
  const id = a.id || Math.random().toString(36).slice(2)
  const gate = GATES[a.kind]
  if (gate && settings.activities[gate] === false && a.state !== 'ringing') return id
  const existing = activities.findIndex((x) => x.id === id)
  const full: Activity = { ...a, id, createdAt: existing >= 0 ? activities[existing].createdAt : Date.now() }
  if (existing >= 0) activities.splice(existing, 1, full)
  else activities.push(full)
  scheduleDismiss(full)
  return id
}

export function updateActivity(id: string, patch: Partial<Activity>) {
  const i = activities.findIndex((x) => x.id === id)
  if (i < 0) return
  activities.splice(i, 1, { ...activities[i], ...patch })
  scheduleDismiss(activities[i])
}

function scheduleDismiss(a: Activity) {
  const old = timers.get(a.id)
  if (old) clearTimeout(old)
  timers.delete(a.id)
  const ttl = a.ttl ?? (a.sticky || a.state === 'progress' || a.state === 'live' || a.state === 'ringing' ? 0 : 4200)
  if (ttl > 0) timers.set(a.id, window.setTimeout(() => dismissActivity(a.id), ttl))
}

export function dismissActivity(id: string) {
  const i = activities.findIndex((x) => x.id === id)
  if (i >= 0) activities.splice(i, 1)
  const old = timers.get(id)
  if (old) clearTimeout(old)
  timers.delete(id)
}

/** Most important activity first: calls, alarms, then the newest. */
export const current = computed<Activity | null>(() => {
  if (!activities.length) return null
  const rank = (a: Activity) =>
    a.kind === 'call' ? 5 : a.kind === 'alarm' && a.state === 'ringing' ? 4 : a.kind === 'message' ? 3 : a.state === 'progress' || a.state === 'live' ? 1 : 2
  return [...activities].sort((a, b) => rank(b) - rank(a) || b.createdAt - a.createdAt)[0]
})
