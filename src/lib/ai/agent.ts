// The Portalus agent: one conversation, streamed answers, tool loop, visible plan and steps.
import { reactive, ref } from 'vue'
import { chat, type Msg, type Content } from './llm'
import { toolDefs, runTool, type ToolContext } from './tools'
import type { ImageSet } from './images'
import { settings, provider } from '../settings'
import { memory } from './memory'
import { platform } from '../bridge'
import { setMood, react } from '../mascot'
import { pushActivity, updateActivity } from '../activity'
import { t, type Key } from '../i18n'
import { speak } from '../voice'

export interface Step {
  id: string
  name: string
  label: string
  state: 'run' | 'ok' | 'fail'
}

export interface Item {
  id: string
  role: 'user' | 'assistant'
  text: string
  attachments?: { name: string; dataUrl?: string; kind: 'image' | 'text' }[]
  reasoning?: string
  state?: 'thinking' | 'streaming' | 'done' | 'error' | 'stopped'
  steps?: Step[]
  plan?: { text: string; done: boolean }[]
  images?: ImageSet[]
  error?: string
}

export const conversation = reactive<Item[]>(loadConversation())
export const busy = ref(false)
let api: Msg[] = []
let controller: AbortController | null = null

function loadConversation(): Item[] {
  try {
    return (JSON.parse(localStorage.getItem('portalus.chat') || '[]') as Item[]).slice(-30)
  } catch {
    return []
  }
}

function persist() {
  const slim = conversation.slice(-30).map((i) => ({ ...i, images: undefined, attachments: i.attachments?.map((a) => ({ ...a, dataUrl: undefined })) }))
  localStorage.setItem('portalus.chat', JSON.stringify(slim))
}

export function clearConversation() {
  stop()
  conversation.splice(0)
  api = []
  persist()
}

export function stop() {
  controller?.abort()
  controller = null
}

const stepKeys: Record<string, Key> = {
  update_plan: 'stepPlan',
  open_app: 'stepOpenApp',
  web_search: 'stepSearch',
  read_url: 'stepRead',
  open_url: 'stepOpenUrl',
  pinterest: 'stepPinterest',
  generate_images: 'stepImages',
  set_wallpaper: 'stepWallpaper',
  look_at_screen: 'stepLook',
  click: 'stepClick',
  scroll: 'stepScroll',
  type_text: 'stepType',
  press_keys: 'stepKeys',
  set_timer: 'stepTimer',
  set_alarm: 'stepAlarm',
  media: 'stepMedia',
  system_status: 'stepSystem',
  windows: 'stepWindows',
  close_app: 'stepClose',
  remember: 'stepRemember',
  screenshot: 'stepScreenshot',
}

function stepLabel(name: string, args: string): string {
  let a: any = {}
  try {
    a = JSON.parse(args || '{}')
  } catch {
    /* partial json */
  }
  const base = stepKeys[name] ? t(stepKeys[name]) : name
  const detail = a.name || a.query || a.process || a.text?.slice?.(0, 40) || a.url?.replace?.(/^https?:\/\//, '').slice(0, 40) || a.label || a.time || a.keys?.join?.('+') || ''
  return detail && name !== 'update_plan' ? `${base}: ${detail}` : base
}

function systemPrompt(): string {
  const now = new Date()
  const lang = settings.lang === 'en' ? 'English' : 'Russian'
  const facts = memory.length ? `\nWhat you know about the user:\n- ${memory.join('\n- ')}` : ''
  return `You are Portalus, a personal assistant that lives in a dynamic island at the top of the user's ${platform() === 'windows' ? 'Windows PC' : 'phone'}. You respond to the name "Portalus" (Портал, Порталус).
Reply in ${lang} unless the user writes in another language. Be brief and natural: short sentences, no filler, no emoji, light Markdown only when it helps.
Now: ${now.toLocaleString(settings.lang === 'en' ? 'en-US' : 'ru-RU', { dateStyle: 'full', timeStyle: 'short' })}.${settings.userName ? `\nThe user's name: ${settings.userName}.` : ''}${facts}
You can act with tools. Rules:
- For tasks with several steps, call update_plan first, then keep it updated.
- Before clicking anything, call look_at_screen and use its pixel coordinates.
- For wallpapers, generate_images with aspect "wide" and let the user pick, unless they asked to set one directly.
- When writing for the user (messages, posts, emails), match their tone and keep it human.
- Never claim you did something unless a tool confirmed it. If something is impossible, say so in one sentence.
- Do not ask for passwords and never store them.`
}

function textOf(c: Content | null): string {
  if (!c) return ''
  if (typeof c === 'string') return c
  return c.map((p) => (p.type === 'text' ? p.text : '[image]')).join(' ')
}

export async function ask(text: string, opts: { attachments?: Item['attachments']; voice?: boolean } = {}): Promise<string> {
  if (busy.value) stop()
  const trimmed = text.trim()
  if (!trimmed && !opts.attachments?.length) return ''
  busy.value = true
  controller = new AbortController()
  const signal = controller.signal
  conversation.push({ id: crypto.randomUUID(), role: 'user', text: trimmed, attachments: opts.attachments })
  const item: Item = reactive({ id: crypto.randomUUID(), role: 'assistant', text: '', state: 'thinking', steps: [], images: [] }) as Item
  conversation.push(item)
  setMood('thinking')
  const actId = pushActivity({ kind: 'agent', state: 'progress', title: t('thinking'), detail: trimmed.slice(0, 60) })

  let userContent: Content = trimmed
  const imgs = opts.attachments?.filter((a) => a.kind === 'image' && a.dataUrl) || []
  const texts = opts.attachments?.filter((a) => a.kind === 'text') || []
  const extra = texts.map((a) => `\n\n[${a.name}]\n${a.dataUrl}`).join('')
  let vision = imgs.length > 0
  if (vision) userContent = [{ type: 'text', text: trimmed + extra || 'Look at this.' }, ...imgs.map((a) => ({ type: 'image_url' as const, image_url: { url: a.dataUrl! } }))]
  else if (extra) userContent = trimmed + extra

  if (!api.length) {
    // Rebuild short text history from the persisted conversation.
    for (const i of conversation.slice(-14, -2)) if (i.text) api.push({ role: i.role, content: i.text })
  }
  api.push({ role: 'user', content: userContent })
  if (api.length > 40) api = api.slice(-40)

  const ctx: ToolContext = {
    showImages: (set) => item.images!.push(set),
    attachScreenshot: (dataUrl, note) => {
      pendingImages.push({ dataUrl, note })
    },
    setPlan: (steps) => (item.plan = steps),
  }
  const pendingImages: { dataUrl: string; note: string }[] = []
  let useTools = true
  try {
    for (let round = 0; round < 10; round++) {
      const messages: Msg[] = [{ role: 'system', content: systemPrompt() }, ...api]
      let res
      try {
        res = await chat({
          messages,
          tools: useTools ? toolDefs() : undefined,
          vision,
          signal,
          onDelta: (txt) => {
            item.text = txt
            item.state = 'streaming'
          },
          onReasoning: (r) => (item.reasoning = r),
        })
      } catch (e: any) {
        const msg = String(e?.message || e)
        if (useTools && /tool|function/i.test(msg) && /40\d/.test(msg)) {
          useTools = false
          continue
        }
        throw e
      }
      if (!res.toolCalls.length) {
        item.text = res.content.trim()
        api.push({ role: 'assistant', content: item.text })
        break
      }
      api.push({ role: 'assistant', content: res.content || null, tool_calls: res.toolCalls })
      if (res.content) item.text = res.content
      setMood('working')
      for (const tc of res.toolCalls) {
        const step: Step = reactive({ id: tc.id, name: tc.function.name, label: stepLabel(tc.function.name, tc.function.arguments), state: 'run' }) as Step
        if (tc.function.name !== 'update_plan') item.steps!.push(step)
        updateActivity(actId, { title: step.label })
        const out = await runTool(tc.function.name, tc.function.arguments, ctx)
        step.state = /^(error|unknown|failed|app ".*" not found)/.test(out) ? 'fail' : 'ok'
        api.push({ role: 'tool', tool_call_id: tc.id, name: tc.function.name, content: out.slice(0, 8000) })
        if (signal.aborted) throw new DOMException('aborted', 'AbortError')
      }
      if (pendingImages.length) {
        vision = true
        api.push({
          role: 'user',
          content: [{ type: 'text', text: pendingImages.map((p) => p.note).join('\n') }, ...pendingImages.map((p) => ({ type: 'image_url' as const, image_url: { url: p.dataUrl } }))],
        })
        pendingImages.splice(0)
      }
      setMood('thinking')
      item.state = 'thinking'
    }
    item.state = 'done'
    if (item.plan) item.plan = item.plan.map((s) => ({ ...s, done: true }))
    react('happy', 1800)
    updateActivity(actId, { state: 'done', title: t('done'), detail: item.text.slice(0, 80), ttl: 3500 })
    if (opts.voice || (settings.speakReplies && opts.voice !== false && voiceReplies.value)) await speak(item.text)
    return item.text
  } catch (e: any) {
    if (e?.name === 'AbortError' || signal.aborted) {
      item.state = 'stopped'
      updateActivity(actId, { state: 'fail', title: t('stopped'), ttl: 1500 })
      setMood('idle')
      return ''
    }
    const msg = String(e?.message || e)
    item.state = 'error'
    item.error = msg === 'provider-key' ? t('errNoKey', { name: provider().name }) : msg === 'provider-url' ? t('errNoUrl') : msg
    react('error', 2500)
    updateActivity(actId, { state: 'fail', title: t('errorShort'), detail: item.error.slice(0, 80), ttl: 5000 })
    // Drop the failed turn from API history so a retry starts clean.
    while (api.length && api[api.length - 1].role !== 'user') api.pop()
    api.pop()
    return ''
  } finally {
    busy.value = false
    controller = null
    persist()
    void textOf
  }
}

/** Set by the voice call so answers are spoken. */
export const voiceReplies = ref(false)
