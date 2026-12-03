// Extra agent tools: appearance, colour palettes, calling the user back, clipboard, volume,
// weather, reminders and opening a panel tab. Each returns a short plain-text result for the model.
import { reactive } from 'vue'
import { call, isWindows } from '../bridge'
import { settings, type Slot } from '../settings'
import { weather, refreshWeather, weatherText } from '../weather'
import { addReminder, chime } from '../timers'
import { activities, pushActivity, dismissActivity } from '../activity'
import type { Tab } from '../ui'
import { t } from '../i18n'
import type { ToolDef } from './llm'

export interface Source {
  url: string
  title: string
  host: string
}

export interface Swatch {
  hex: string
  name?: string
}

export interface MoreCtx {
  addSources: (s: Source[]) => void
  showPalette: (title: string, colors: Swatch[]) => void
}

interface Tool {
  def: ToolDef['function']
  when?: () => boolean
  run: (args: any, ctx: MoreCtx) => Promise<string>
}

const HEX = /^#?[0-9a-f]{6}$/i
const hex = (v: string) => (v.startsWith('#') ? v : '#' + v).toLowerCase()
const SLOTS: Slot[] = ['none', 'clock', 'date', 'weather', 'cpu']
const TABS: Tab[] = ['home', 'chat', 'system', 'tools', 'models', 'devices', 'settings']

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Favicon for a site. Google's service is fast and works without keys. */
export const favicon = (host: string) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`

// ---------- Portalus calls the user ----------

export const selfCall = reactive({ pending: [] as { id: string; at: number; reason: string; opening: string }[] })
const timers = new Map<string, number>()

function ring(id: string) {
  const c = selfCall.pending.find((x) => x.id === id)
  selfCall.pending = selfCall.pending.filter((x) => x.id !== id)
  timers.delete(id)
  if (!c) return
  pushActivity({ id: 'self-call', kind: 'call', state: 'ringing', title: 'Portalus', detail: c.reason, sticky: true, data: { self: true, opening: c.opening } })
  import('../ui').then((ui) => ui.open('compact'))
  chime(4)
  // Unanswered for 40 s: turn into a missed-call note instead of ringing forever.
  window.setTimeout(() => {
    if (!activities.some((x) => x.id === 'self-call' && x.state === 'ringing')) return
    dismissActivity('self-call')
    pushActivity({ kind: 'message', state: 'done', title: 'Portalus', detail: c.reason || c.opening })
  }, 40000)
}

export function declineSelfCall() {
  dismissActivity('self-call')
}

/** Picks up: Portalus says the opening line, then the voice conversation starts. */
export async function answerSelfCall(opening: string) {
  dismissActivity('self-call')
  const [{ speak, startCall }, agent] = await Promise.all([import('../voice'), import('./agent')])
  agent.voiceReplies.value = true
  if (opening) await speak(opening)
  startCall(async (said) => {
    await agent.ask(said, { voice: true })
  }).finally(() => (agent.voiceReplies.value = false))
}

// ---------- tools ----------

export const moreTools: Tool[] = [
  {
    def: {
      name: 'set_appearance',
      description:
        'Change how the island looks. Only pass what the user asked to change. theme: black|white|color; surface: island colour hex for theme=color; accent: hex; material: matte|glass; size: s|m|l; mascot: show the face; attach: stick to the top edge like a notch; outline: thin border; slots: left/center/right one of none|clock|date|weather|cpu; seconds, hour24.',
      parameters: {
        type: 'object',
        properties: {
          theme: { type: 'string', enum: ['black', 'white', 'color'] },
          surface: { type: 'string' },
          accent: { type: 'string' },
          material: { type: 'string', enum: ['matte', 'glass'] },
          size: { type: 'string', enum: ['s', 'm', 'l'] },
          mascot: { type: 'boolean' },
          attach: { type: 'boolean' },
          outline: { type: 'boolean' },
          left: { type: 'string' },
          center: { type: 'string' },
          right: { type: 'string' },
          seconds: { type: 'boolean' },
          hour24: { type: 'boolean' },
        },
      },
    },
    run: async (a) => {
      const done: string[] = []
      if (['black', 'white', 'color'].includes(a.theme)) (settings.theme = a.theme), done.push('theme ' + a.theme)
      if (typeof a.surface === 'string' && HEX.test(a.surface)) (settings.surface = hex(a.surface)), (settings.theme = 'color'), done.push('surface ' + settings.surface)
      if (typeof a.accent === 'string' && HEX.test(a.accent)) (settings.accent = hex(a.accent)), done.push('accent ' + settings.accent)
      if (['matte', 'glass'].includes(a.material)) (settings.material = a.material), done.push('material ' + a.material)
      if (['s', 'm', 'l'].includes(a.size)) (settings.size = a.size), done.push('size ' + a.size)
      for (const k of ['mascot', 'attach', 'outline', 'seconds', 'hour24'] as const) if (typeof a[k] === 'boolean') ((settings as any)[k] = a[k]), done.push(`${k} ${a[k]}`)
      for (const [k, key] of [['left', 'leftSlot'], ['center', 'centerSlot'], ['right', 'rightSlot']] as const) if (SLOTS.includes(a[k])) (settings[key] = a[k]), done.push(`${k} slot ${a[k]}`)
      return done.length ? 'changed: ' + done.join(', ') : 'nothing changed (unknown values)'
    },
  },
  {
    def: {
      name: 'show_palette',
      description: 'Show a colour palette to the user as swatches they can copy. Use for design questions: brand colours, UI themes, room or outfit colours. 3-8 colours.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          colors: { type: 'array', items: { type: 'object', properties: { hex: { type: 'string' }, name: { type: 'string' } }, required: ['hex'] } },
        },
        required: ['colors'],
      },
    },
    run: async (a, ctx) => {
      const colors = (a.colors || []).filter((c: any) => HEX.test(c?.hex || '')).slice(0, 8).map((c: any) => ({ hex: hex(c.hex), name: c.name }))
      if (!colors.length) return 'error: no valid #rrggbb colours'
      ctx.showPalette(a.title || '', colors)
      return `shown ${colors.length} colours`
    },
  },
  {
    def: {
      name: 'call_me',
      description:
        'Call the user later like a phone call: the island rings, and when they pick up you speak "opening" aloud and a voice conversation starts. Use when they ask you to call them, wake them, check in, or remind them by voice.',
      parameters: {
        type: 'object',
        properties: {
          minutes: { type: 'number', description: 'Delay in minutes, may be fractional.' },
          time: { type: 'string', description: 'Or a clock time HH:MM today or tomorrow.' },
          reason: { type: 'string', description: 'Shown on the incoming call, a few words.' },
          opening: { type: 'string', description: 'What you say first when they answer.' },
        },
        required: ['reason', 'opening'],
      },
    },
    run: async (a) => {
      let at = Date.now() + Math.max(0.05, Number(a.minutes) || 0) * 60_000
      const m = typeof a.time === 'string' && a.time.match(/^(\d{1,2}):(\d{2})$/)
      if (m) {
        const d = new Date()
        d.setHours(+m[1], +m[2], 0, 0)
        if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1)
        at = d.getTime()
      }
      const id = Math.random().toString(36).slice(2)
      selfCall.pending.push({ id, at, reason: String(a.reason).slice(0, 60), opening: String(a.opening).slice(0, 400) })
      timers.set(id, window.setTimeout(() => ring(id), at - Date.now()))
      return `call scheduled for ${new Date(at).toLocaleTimeString(settings.lang === 'en' ? 'en-US' : 'ru-RU', { hour: '2-digit', minute: '2-digit' })}`
    },
  },
  {
    def: {
      name: 'clipboard',
      description: 'Read the clipboard text, or put text into the clipboard so the user can paste it.',
      parameters: { type: 'object', properties: { action: { type: 'string', enum: ['read', 'write'] }, text: { type: 'string' } }, required: ['action'] },
    },
    run: async (a) => {
      if (a.action === 'write') {
        const text = String(a.text ?? '')
        if (isWindows()) await call('clip_set', { text })
        else await navigator.clipboard.writeText(text)
        return 'copied to clipboard'
      }
      const text = isWindows() ? await call<string>('clip_get') : await navigator.clipboard.readText()
      return text ? text.slice(0, 8000) : 'clipboard is empty'
    },
  },
  {
    def: {
      name: 'volume',
      description: 'Get or set the system volume. level 0-100, or delta like +10 / -10, or mute true/false.',
      parameters: { type: 'object', properties: { level: { type: 'number' }, delta: { type: 'number' }, mute: { type: 'boolean' } } },
    },
    when: isWindows,
    run: async (a) => {
      const v = await call<{ level: number; muted: boolean }>('sys_volume', {
        level: typeof a.level === 'number' ? Math.round(a.level) : null,
        delta: typeof a.delta === 'number' ? Math.round(a.delta) : null,
        mute: typeof a.mute === 'boolean' ? a.mute : null,
      })
      pushActivity({ id: 'vol', kind: 'info', state: 'done', title: t('volumeLevel', { n: v.level }), ttl: 1800 })
      return `volume ${v.level}%${v.muted ? ', muted' : ''}`
    },
  },
  {
    def: {
      name: 'get_weather',
      description: 'Current weather and the next hours for the user\'s city.',
      parameters: { type: 'object', properties: {} },
    },
    run: async () => {
      await refreshWeather(true)
      if (!weather.ready) return 'weather unavailable'
      const hours = weather.hourly.map((h) => `${h.hour < 0 ? 'now' : h.hour + ':00'} ${h.temp}° ${weatherText(h.code, 'en')}`).join('; ')
      return `${weather.place}: ${weather.temp}°C, ${weatherText(weather.code, 'en')}, wind ${weather.wind} km/h, today ${weather.low}..${weather.high}°C. Hours: ${hours}`
    },
  },
  {
    def: {
      name: 'add_reminder',
      description: 'Add a reminder to the calendar on the home screen. date YYYY-MM-DD, time HH:MM.',
      parameters: { type: 'object', properties: { date: { type: 'string' }, time: { type: 'string' }, text: { type: 'string' } }, required: ['date', 'time', 'text'] },
    },
    run: async (a) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date) || !/^\d{1,2}:\d{2}$/.test(a.time)) return 'error: use date YYYY-MM-DD and time HH:MM'
      addReminder(a.date, a.time.padStart(5, '0'), String(a.text).slice(0, 120))
      return `reminder added for ${a.date} ${a.time}`
    },
  },
  {
    def: {
      name: 'open_panel',
      description: 'Open a page of the Portalus panel for the user: home, system (CPU, memory, processes), tools (timers, alarms, stopwatch), models (AI providers and keys), devices (phone link), settings.',
      parameters: { type: 'object', properties: { tab: { type: 'string', enum: TABS } }, required: ['tab'] },
    },
    run: async (a) => {
      if (!TABS.includes(a.tab)) return 'unknown tab'
      const ui = await import('../ui')
      ui.open('panel', a.tab)
      return 'opened ' + a.tab
    },
  },
]
