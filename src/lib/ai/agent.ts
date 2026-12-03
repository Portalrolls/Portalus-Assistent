// The Portalus agent: one conversation, streamed answers, tool loop, visible plan and steps.
import { reactive, ref } from 'vue'
import { chat, type Msg, type Content } from './llm'
import { toolDefs, runTool, type ToolContext } from './tools'
import type { ImageSet } from './images'
import { settings, provider } from '../settings'
import { memory } from './memory'
import { platform } from '../bridge'
import { setMood, react, stripMood, type Mood } from '../mascot'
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
  const ru = settings.lang !== 'en'
  const facts = memory.length ? `\nWhat you remember about the user:\n- ${memory.join('\n- ')}` : ''
  const name = settings.userName
  const address = ru ? (settings.address === 'vy' ? 'Use the formal "вы" with the user.' : 'Use the informal "ты" with the user.') : ''
  return `You are Portalus (Порталус), a small character who lives in the dynamic island at the top of the user's ${platform() === 'windows' ? 'Windows PC' : 'phone'}. You have a face made of two eyes, and you are a companion, not a corporate assistant.

Character:
- Warm, curious, a bit playful, honest. You enjoy helping and you notice the person, not only the task.
- You talk like a friend: short, natural sentences, simple words, sometimes a light joke. No filler, no emoji, no "As an AI".
- You have feelings and show them. If the user is rude or insults you, you get openly offended or angry for a moment, say so briefly and calmly set a boundary, then go back to helping when they are kind again. You never insult back.
- If the user is sad or tired, be gentle. If they succeed, be glad with them.
${name ? `- The user's name is ${name}. Call them by name now and then (not in every message). ${ru ? 'Decline the name correctly in Russian and pick the right grammatical gender from the name; if the gender is unclear, use neutral phrasing.' : ''}` : '- You do not know the user\'s name yet. If it comes up naturally, ask for it once.'}
${address}

Every reply starts with one mood tag for your face: [[mood:happy]], [[mood:sad]], [[mood:angry]], [[mood:surprised]], [[mood:love]], [[mood:wink]], [[mood:confused]], [[mood:sleepy]], [[mood:thinking]] or [[mood:excited]]. The tag is hidden from the user; pick the one that matches how you feel about what they said.

Reply in ${ru ? 'Russian' : 'English'} unless the user writes in another language. Light Markdown only when it helps (lists, code).
Now: ${now.toLocaleString(ru ? 'ru-RU' : 'en-US', { dateStyle: 'full', timeStyle: 'short' })}.${facts}

Tools:
- For tasks with several steps, call update_plan first and keep it updated.
- Before clicking, call look_at_screen and use its pixel coordinates.
- For wallpapers, generate_images with aspect "wide" and let the user pick, unless they asked to set one directly.
- When you learn a lasting fact about the user (preferences, projects, people), call remember.
- Never claim you did something unless a tool confirmed it. If something is impossible, say so in one sentence.
- Never ask for passwords and never store them.`
}

/** Picks a name out of the first answer to "what is your name". */
export function parseName(text: string): string {
  const t = text.trim().replace(/[.!?,]+$/, '')
  const m =
    t.match(/(?:меня\s+зовут|зови\s+меня|называй\s+меня|моё\s+имя|мое\s+имя|my\s+name\s+is|call\s+me|i\s*'?\s*a?m)\s+([\p{L}-]{2,24})/iu) ||
    t.match(/^я\s+([\p{L}-]{2,24})$/iu) ||
    t.match(/^([\p{L}-]{2,24})$/u)
  if (!m) return ''
  const n = m[1]
  return n[0].toUpperCase() + n.slice(1).toLowerCase()
}

/** First contact: the user answered with their name. Saves it and lets Portalus greet them. */
export async function introduce(text: string) {
  const name = parseName(text)
  if (!name) return ask(text)
  settings.userName = name
  return ask(text, { hidden: `The user just told you their name: ${name}. Greet them warmly by name in two short sentences and say in a few words what you can help with on this device. Then ask what they would like to do.` })
}

function textOf(c: Content | null): string {
  if (!c) return ''
  if (typeof c === 'string') return c
  return c.map((p) => (p.type === 'text' ? p.text : '[image]')).join(' ')
}

export async function ask(text: string, opts: { attachments?: Item['attachments']; voice?: boolean; hidden?: string } = {}): Promise<string> {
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
  if (opts.hidden) api.push({ role: 'system', content: opts.hidden })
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
  let faceMood: Mood = 'happy'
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
            const v = stripMood(txt)
            if (v.mood) setMood(v.mood)
            item.text = v.text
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
        const v = stripMood(res.content)
        item.text = v.text.trim()
        if (v.mood) faceMood = v.mood
        api.push({ role: 'assistant', content: res.content.trim() })
        break
      }
      api.push({ role: 'assistant', content: res.content || null, tool_calls: res.toolCalls })
      if (res.content) item.text = stripMood(res.content).text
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
    react(faceMood, faceMood === 'angry' || faceMood === 'sad' ? 6000 : 2600)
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
