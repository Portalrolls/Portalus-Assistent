import { reactive, watch } from 'vue'

export type Theme = 'black' | 'white' | 'color'
export type Material = 'matte' | 'glass' | 'neu'
export type Motion = 'full' | 'reduced'
export type Size = 's' | 'm' | 'l'
export type RailPos = 'bottom' | 'top' | 'left' | 'right'
export type Lang = 'ru' | 'en'
export type Slot = 'none' | 'clock' | 'date' | 'weather' | 'cpu'
export type ActivityKey = 'caps' | 'numlock' | 'layout' | 'clipboard' | 'power' | 'battery' | 'headphones' | 'privacy' | 'downloads' | 'screenshots' | 'phone' | 'calls' | 'timers' | 'music' | 'volume'
export type HomeCard = 'clock' | 'calendar' | 'player' | 'actions'
export type SysCard = 'cpu' | 'gpu' | 'ram' | 'net'

export interface ProviderConfig {
  id: string
  name: string
  baseUrl: string
  model: string
  visionModel?: string
  needsKey: boolean
  keyUrl?: string
  sttModel?: string
}

export const PROVIDERS: ProviderConfig[] = [
  { id: 'pollinations', name: 'Pollinations', baseUrl: 'https://text.pollinations.ai/openai', model: 'openai-fast', needsKey: false, keyUrl: 'https://enter.pollinations.ai' },
  { id: 'glm', name: 'GLM (Zhipu)', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.5-flash', visionModel: 'glm-4v-flash', needsKey: true, keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', sttModel: 'glm-asr' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', visionModel: 'meta-llama/llama-4-scout-17b-16e-instruct', needsKey: true, keyUrl: 'https://console.groq.com/keys', sttModel: 'whisper-large-v3-turbo' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'z-ai/glm-4.5-air:free', visionModel: 'google/gemma-3-27b-it:free', needsKey: true, keyUrl: 'https://openrouter.ai/keys' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needsKey: true, keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', visionModel: 'gpt-4o-mini', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys', sttModel: 'whisper-1' },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', visionModel: 'pixtral-12b-2409', needsKey: true, keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'cerebras', name: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', model: 'llama-3.3-70b', needsKey: true, keyUrl: 'https://cloud.cerebras.ai' },
  { id: 'custom', name: 'OpenAI-compatible', baseUrl: '', model: '', needsKey: true },
]

/** Models offered per provider, newest stable ones first. free: works without payment. */
export const MODEL_CATALOG: Record<string, { id: string; free?: boolean }[]> = {
  pollinations: [
    { id: 'openai-fast', free: true },
    { id: 'openai', free: true },
    { id: 'openai-large', free: true },
    { id: 'openai-reasoning', free: true },
    { id: 'qwen-coder', free: true },
    { id: 'mistral', free: true },
    { id: 'deepseek', free: true },
  ],
  glm: [
    { id: 'glm-4.5-flash', free: true },
    { id: 'glm-4-flash', free: true },
    { id: 'glm-4v-flash', free: true },
    { id: 'glm-4.5-air', free: true },
    { id: 'glm-4.6' },
    { id: 'glm-4-plus' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', free: true },
    { id: 'llama-3.1-8b-instant', free: true },
    { id: 'openai/gpt-oss-120b', free: true },
    { id: 'openai/gpt-oss-20b', free: true },
    { id: 'meta-llama/llama-4-scout-17b-16e-instruct', free: true },
    { id: 'qwen/qwen3-32b', free: true },
    { id: 'moonshotai/kimi-k2-instruct' },
  ],
  openrouter: [
    { id: 'z-ai/glm-4.5-air:free', free: true },
    { id: 'deepseek/deepseek-chat-v3.1:free', free: true },
    { id: 'google/gemma-3-27b-it:free', free: true },
    { id: 'meta-llama/llama-3.3-70b-instruct:free', free: true },
    { id: 'qwen/qwen3-coder:free', free: true },
    { id: 'anthropic/claude-sonnet-4.5' },
    { id: 'openai/gpt-4o-mini' },
    { id: 'google/gemini-2.5-flash' },
  ],
  deepseek: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }],
  openai: [
    { id: 'gpt-5-mini' },
    { id: 'gpt-5' },
    { id: 'gpt-4.1-mini' },
    { id: 'gpt-4.1' },
    { id: 'gpt-4o-mini' },
    { id: 'gpt-4o' },
  ],
  mistral: [
    { id: 'mistral-small-latest' },
    { id: 'mistral-medium-latest' },
    { id: 'mistral-large-latest' },
    { id: 'magistral-small-latest' },
    { id: 'pixtral-12b-2409' },
  ],
  cerebras: [
    { id: 'llama-3.3-70b', free: true },
    { id: 'llama3.1-8b', free: true },
    { id: 'qwen-3-32b', free: true },
    { id: 'gpt-oss-120b', free: true },
  ],
}

const defaults = {
  lang: (navigator.language || 'ru').startsWith('ru') ? 'ru' : ('en' as Lang),
  theme: 'black' as Theme,
  material: 'matte' as Material,
  accent: '#f2f2f2',
  surface: '#2b4c7e',
  motion: (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full') as Motion,
  size: 'm' as Size,
  // Where the tab bar with page icons sits on the expanded panel.
  railPos: 'bottom' as RailPos,
  // Panel scale multiplier: 1 is the native 700x480 panel.
  panelScale: 1,
  autostart: false,
  background: true,
  greeting: true,
  hideFullscreen: true,
  mascot: true,
  autoCollapse: true,
  shortcut: ['F8', 'G'],
  provider: 'pollinations',
  models: {} as Record<string, string>,
  customUrl: '',
  sttProvider: 'auto',
  voice: 'system' as 'system' | 'neural',
  voiceName: '',
  voiceRate: 1,
  speakReplies: true,
  wakeWord: true,
  agentControl: false,
  // coding agent: the project folder it works in and whether it may act without asking
  workspace: '',
  autoApprove: false,
  imageModel: 'flux',
  imageCount: 4,
  city: '',
  // Exact coordinates of the city picked from the suggestions list, so weather is not confused
  // with same-named places.
  cityLat: null as number | null,
  cityLon: null as number | null,
  // Region (oblast/state) of the picked place, shown next to the city name.
  cityRegion: '',
  overlay: false,
  userName: '',
  address: 'ty' as 'ty' | 'vy',
  // island shape and behaviour
  attach: true,
  width: 1,
  outline: true,
  leftSlot: 'none' as Slot,
  rightSlot: 'weather' as Slot,
  centerSlot: 'clock' as Slot,
  seconds: false,
  hour24: true,
  fahrenheit: false,
  hoverExpand: false,
  collapseDelay: 2,
  speed: 1,
  eyesFollow: true,
  // which events the island shows
  activities: {
    caps: true,
    numlock: false,
    layout: true,
    clipboard: true,
    power: true,
    battery: true,
    headphones: true,
    privacy: true,
    downloads: true,
    screenshots: true,
    phone: true,
    calls: true,
    timers: true,
    music: true,
    volume: false,
  } as Record<ActivityKey, boolean>,
  // Panel pages: which cards are shown and in what order. Configured right on the page.
  homeCards: ['clock', 'calendar', 'player', 'actions'] as HomeCard[],
  sysCards: ['cpu', 'gpu', 'ram', 'net'] as SysCard[],
  // Colours picked with the eyedropper, shown as extra swatches next to the presets.
  customSurfaces: [] as string[],
  customAccents: [] as string[],
  schema: 3,
}

export type Settings = typeof defaults

const KEY = 'portalus.settings.v1'

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const v = JSON.parse(raw)
      if (v.schema !== 3) {
        // v1 stored autostart and mouse control as on; both are now opt-in.
        if (v.schema === 1 || !v.schema) Object.assign(v, { autostart: false, agentControl: false })
        // v3 makes the hands-free name wake the default; users who had it off get it once and can turn it back off.
        if (v.schema === 2) v.wakeWord = true
        v.schema = 3
      }
      // Removed options fall back to their defaults.
      if (v.material === 'neu') v.material = 'matte'
      if (v.provider === 'ollama') v.provider = 'pollinations'
      if (!['bottom', 'top', 'left', 'right'].includes(v.railPos)) v.railPos = 'bottom'
      v.panelScale = Math.min(1.3, Math.max(0.75, Number(v.panelScale) || 1))
      v.speed = 1
      v.eyesFollow = true
      // Card order/visibility: keep only known ids, drop duplicates.
      for (const [key, all] of [['homeCards', ['clock', 'calendar', 'player', 'actions']], ['sysCards', ['cpu', 'gpu', 'ram', 'net']]] as const) {
        if (Array.isArray(v[key])) v[key] = [...new Set((v[key] as string[]).filter((x) => (all as readonly string[]).includes(x)))]
        else v[key] = all
      }
      return { ...defaults, ...v, activities: { ...defaults.activities, ...(v.activities || {}) } }
    }
  } catch {
    /* corrupted storage falls back to defaults */
  }
  return { ...defaults, activities: { ...defaults.activities } }
}

export const settings = reactive<Settings>(load())

watch(settings, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true })

export function provider(id = settings.provider): ProviderConfig {
  const base = PROVIDERS.find((p) => p.id === id) || PROVIDERS[0]
  const model = settings.models[base.id] || base.model
  const baseUrl = base.id === 'custom' ? settings.customUrl : base.baseUrl
  return { ...base, model, baseUrl }
}

function hexToRgb(hex: string): [number, number, number] {
  if (!/^#[0-9a-fA-F]{3,8}$/.test(hex)) return [0, 0, 0]
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Mixes `a` towards `b`; t = 0 keeps a, t = 1 is b. */
function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  const m = (x: number, y: number) => Math.round(x + (y - x) * t)
  return `#${((1 << 24) | (m(r1, r2) << 16) | (m(g1, g2) << 8) | m(b1, b2)).toString(16).slice(1)}`
}

/**
 * The accent must stay readable on the surface, but recolouring it to plain white kills the
 * point of choosing it. Instead the hue is kept and the colour is lightened or darkened just
 * enough to separate it from the surface luminance.
 */
function fitAccent(accent: string, surface: string): string {
  const ls = luminance(surface)
  if (!/^#[0-9a-fA-F]{3,8}$/.test(accent) || Math.abs(luminance(accent) - ls) >= 0.25) return accent
  // Move away from the surface luminance: brighter accents lighten, darker ones deepen.
  const toward = luminance(accent) > ls ? '#ffffff' : '#000000'
  let lo = 0
  let hi = 1
  let best = accent
  for (let i = 0; i < 20; i++) {
    const t = (lo + hi) / 2
    const c = mixHex(accent, toward, t)
    if (Math.abs(luminance(c) - ls) >= 0.25) {
      hi = t
      best = c
    } else {
      lo = t
    }
  }
  return best
}

/** Writes the theme as CSS variables on <html>. One flat surface color, no gradients. */
export function applyTheme() {
  const root = document.documentElement
  const s = settings
  let surface = '#000000'
  if (s.theme === 'white') surface = '#f6f6f7'
  if (s.theme === 'color') surface = s.surface
  const light = luminance(surface) > 0.4
  const [r, g, b] = hexToRgb(surface)
  root.dataset.theme = s.theme
  root.dataset.material = s.material
  root.dataset.motion = s.motion
  root.dataset.size = s.size
  root.dataset.tone = light ? 'light' : 'dark'
  root.style.setProperty('--surface-rgb', `${r} ${g} ${b}`)
  root.style.setProperty('--surface', surface)
  // The open panel is the same surface as the notch, so it reads as one object growing out of it.
  root.style.setProperty('--panel-fill', 'var(--island-fill)')
  // The accent must stay visible on the surface; hue is preserved, only lightness adapts.
  const accent = fitAccent(s.accent, surface)
  root.style.setProperty('--accent', accent)
  root.style.setProperty('--on-accent', luminance(accent) > 0.4 ? '#0b0b0c' : '#ffffff')
  root.style.setProperty('--page', s.theme === 'color' ? `color-mix(in srgb, ${surface} 70%, #000)` : light ? '#e9e9ec' : '#121214')
  root.lang = s.lang
  root.dataset.attach = String(s.attach)
  root.style.setProperty('--speed', String(s.speed))
}

watch(() => [settings.theme, settings.material, settings.accent, settings.surface, settings.motion, settings.size, settings.lang, settings.attach, settings.speed], applyTheme)
