// The Portalus agent: one conversation, streamed answers, tool loop, visible plan and steps.
import { reactive, ref } from 'vue'
import { chat, type Msg, type Content } from './llm'
import { toolDefs, runTool, type ToolContext } from './tools'
import type { ImageSet } from './images'
import { settings, provider } from '../settings'
import { memory } from './memory'
import { platform, tryCall, on, inTauri } from '../bridge'
import { codePrompt, codeAvailable, type Approval } from './code'
import type { Source, Swatch } from './more'
import { setMood, react, stripMood, type Mood } from '../mascot'
import { pushActivity, updateActivity } from '../activity'
import { t, type Key } from '../i18n'
import { speak } from '../voice'

export interface Step {
  id: string
  name: string
  label: string
  state: 'run' | 'ok' | 'fail' | 'stopped'
  output?: string
  diff?: { removed: string; added: string }
}

export interface PendingApproval extends Approval {
  id: string
  answer?: (ok: boolean, always?: boolean) => void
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
  approval?: PendingApproval | null
  sources?: Source[]
  palettes?: { title: string; colors: Swatch[] }[]
}

export const conversation = reactive<Item[]>(loadConversation())
export const busy = ref(false)
let api: Msg[] = []
let controller: AbortController | null = null
let current: Item | null = null
let shellId: string | null = null
let runNo = 0
let abortListen = false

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

/** Stops everything at once: the request, a running command, a pending approval, the UI state. */
export function stop() {
  controller?.abort()
  controller = null
  if (shellId) tryCall('shell_kill', { id: shellId })
  shellId = null
  if (current) {
    current.approval?.answer?.(false)
    current.approval = null
    for (const s of current.steps || []) if (s.state === 'run') s.state = 'stopped'
    if (current.state === 'thinking' || current.state === 'streaming') current.state = 'stopped'
  }
  runNo++
  busy.value = false
  tryCall('agent_busy', { on: false })
}

function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('aborted', 'AbortError'))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('aborted', 'AbortError'))
    signal.addEventListener('abort', onAbort, { once: true })
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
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
  open_project: 'stepProject',
  list_files: 'stepList',
  read_file: 'stepReadFile',
  search_code: 'stepSearchCode',
  edit_file: 'stepEdit',
  write_file: 'stepWrite',
  run_command: 'stepRun',
  set_appearance: 'stepAppearance',
  show_palette: 'stepPalette',
  call_me: 'stepCallMe',
  clipboard: 'stepClipboard',
  volume: 'stepVolume',
  get_weather: 'stepWeather',
  add_reminder: 'stepReminder',
  open_panel: 'stepPanel',
}

function stepLabel(name: string, args: string): string {
  let a: any = {}
  try {
    a = JSON.parse(args || '{}')
  } catch {
    /* partial json */
  }
  const base = stepKeys[name] ? t(stepKeys[name]) : name
  const detail = a.path || a.command?.slice?.(0, 60) || a.pattern || a.name || a.query || a.process || a.text?.slice?.(0, 40) || a.url?.replace?.(/^https?:\/\//, '').slice(0, 40) || a.label || a.time || a.keys?.join?.('+') || ''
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

How you work:
- Think before acting. Understand what the user really wants; if a request is ambiguous but low-risk, pick the most likely meaning and do it.
- Use tools instead of guessing. Anything current or factual (news, prices, versions, schedules, people, places, how-to) goes through web_search, then read_url on the 1-2 best results, then a short answer built on what you read. Do not invent facts, links or numbers. The user sees the sites you used as icons, so do not paste raw URLs unless asked.
- Check your work: after an action, confirm it from the tool result; if a tool fails, try a different approach once, then explain briefly.
- Keep answers short and concrete: the answer first, then the 2-4 details that matter.
- Design questions: suggest concrete colours with show_palette, fonts and sizes; you can restyle the island itself with set_appearance.
- If the user asks you to call them, wake them or check in later, use call_me.

Tools:
- For tasks with several steps, call update_plan first and keep it updated.
- Before clicking, call look_at_screen and use its pixel coordinates.
- For wallpapers, generate_images with aspect "wide" and let the user pick, unless they asked to set one directly.
- When you learn a lasting fact about the user (preferences, projects, people), call remember.
- Never claim you did something unless a tool confirmed it. If something is impossible, say so in one sentence.
- Never ask for passwords and never store them.${codeAvailable() ? codePrompt() : ''}`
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

/** Screenshot data URLs are huge; only the newest one may stay in the request history. */
function dropOldImages() {
  let seenNewest = false
  for (let i = api.length - 1; i >= 0; i--) {
    const m = api[i]
    if (!Array.isArray(m.content) || !m.content.some((c) => c.type === 'image_url')) continue
    if (!seenNewest) {
      seenNewest = true
      continue
    }
    const text = m.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text).join(' ')
    m.content = (text || '[screenshot]') + ' [older screenshot removed]'
  }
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
  if (!abortListen && inTauri) {
    abortListen = true
    on('agent-abort', () => busy.value && stop())
  }
  const my = ++runNo
  busy.value = true
  tryCall('agent_busy', { on: true })
  controller = new AbortController()
  const signal = controller.signal
  conversation.push({ id: crypto.randomUUID(), role: 'user', text: trimmed, attachments: opts.attachments })
  const item: Item = reactive({ id: crypto.randomUUID(), role: 'assistant', text: '', state: 'thinking', steps: [], images: [] }) as Item
  conversation.push(item)
  current = item
  setMood('thinking')
  const actId = pushActivity({ kind: 'agent', state: 'progress', title: t('thinking'), detail: trimmed.slice(0, 60) })

  let userContent: Content = trimmed
  const imgs = opts.attachments?.filter((a) => a.kind === 'image' && a.dataUrl) || []
  const texts = opts.attachments?.filter((a) => a.kind === 'text') || []
  const extra = texts.map((a) => `\n\n[${a.name}]\n${a.dataUrl}`).join('')
  const hiddenNote = opts.hidden ? `\n\n[System note: ${opts.hidden}]` : ''
  let vision = imgs.length > 0
  if (vision) userContent = [{ type: 'text', text: (trimmed + extra || 'Look at this.') + hiddenNote }, ...imgs.map((a) => ({ type: 'image_url' as const, image_url: { url: a.dataUrl! } }))]
  else if (extra || hiddenNote) userContent = trimmed + extra + hiddenNote

  if (!api.length) {
    // Rebuild short text history from the persisted conversation.
    for (const i of conversation.slice(-14, -2)) if (i.text) api.push({ role: i.role, content: i.text })
  }
  const base = api.length
  api.push({ role: 'user', content: userContent })
  if (api.length > 40) api = api.slice(-40)

  let step: Step | null = null
  const ctx: ToolContext = {
    showImages: (set) => item.images!.push(set),
    attachScreenshot: (dataUrl, note) => {
      pendingImages.push({ dataUrl, note })
    },
    setPlan: (steps) => (item.plan = steps),
    addSources: (list) => {
      const have = new Set((item.sources ||= []).map((x) => x.url))
      for (const x of list) if (x.host && !have.has(x.url) && item.sources.length < 10) item.sources.push(x), have.add(x.url)
    },
    showPalette: (title, colors) => (item.palettes ||= []).push({ title, colors }),
    output: (text, diff) => {
      if (!step) return
      if (text) step.output = text
      if (diff) step.diff = diff
    },
    runId: (id) => (shellId = id),
    confirm: (a) => {
      if (settings.autoApprove || signal.aborted) return Promise.resolve(!signal.aborted)
      setMood('confused')
      return new Promise<boolean>((resolve) => {
        item.approval = {
          ...a,
          id: crypto.randomUUID(),
          answer: (ok, always) => {
            if (always) settings.autoApprove = true
            item.approval = null
            setMood('working')
            resolve(ok)
          },
        }
      })
    },
  }
  const pendingImages: { dataUrl: string; note: string }[] = []
  let faceMood: Mood = 'happy'
  try {
    for (let round = 0; round < 30; round++) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError')
      const messages: Msg[] = [{ role: 'system', content: systemPrompt() }, ...api]
      const res = await abortable(chat({
        messages,
        tools: toolDefs(),
        vision,
        signal,
        onDelta: (txt) => {
          if (signal.aborted) return
          const v = stripMood(txt)
          if (v.mood) setMood(v.mood)
          item.text = v.text
          item.state = 'streaming'
        },
        onReasoning: (r) => (item.reasoning = r),
      }), signal)
      if (!res.toolCalls.length) {
        const v = stripMood(res.content)
        item.text = v.text.trim()
        if (v.mood) faceMood = v.mood
        api.push({ role: 'assistant', content: res.content.trim() })
        break
      }
      // Some providers reject assistant messages with null content.
      api.push({ role: 'assistant', content: res.content || '', tool_calls: res.toolCalls })
      if (res.content) item.text = stripMood(res.content).text
      setMood('working')
      for (const tc of res.toolCalls) {
        if (signal.aborted) throw new DOMException('aborted', 'AbortError')
        const s: Step = reactive({ id: tc.id, name: tc.function.name, label: stepLabel(tc.function.name, tc.function.arguments), state: 'run' }) as Step
        step = s
        if (tc.function.name !== 'update_plan') item.steps!.push(s)
        updateActivity(actId, { title: s.label })
        const out = await abortable(runTool(tc.function.name, tc.function.arguments, ctx), signal)
        s.state = /^(error|unknown|failed|app ".*" not found|the user declined|timed out)/.test(out) || /^exit code [1-9]/.test(out) ? 'fail' : 'ok'
        step = null
        // Empty tool results, and the deprecated name field, make strict APIs answer 400.
        api.push({ role: 'tool', tool_call_id: tc.id, content: (out || '(no output)').slice(0, 12000) })
      }
      if (pendingImages.length) {
        vision = true
        // Keep the request small: only the newest screenshot stays as an image.
        dropOldImages()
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
      item.approval = null
      for (const st of item.steps || []) if (st.state === 'run') st.state = 'stopped'
      // Keep the API history consistent: drop the half-finished tool exchange of this turn.
      api.splice(base)
      api.push({ role: 'user', content: typeof userContent === 'string' ? userContent : trimmed })
      if (item.text) api.push({ role: 'assistant', content: item.text + ' (stopped by the user)' })
      updateActivity(actId, { state: 'fail', title: t('stopped'), ttl: 1500 })
      setMood('idle')
      return ''
    }
    const msg = String(e?.message || e)
    item.state = 'error'
    item.error = msg === 'provider-key' ? t('errNoKey', { name: provider().name }) : msg === 'provider-url' ? t('errNoUrl') : msg === 'provider-stream' ? t('errStream') : msg
    react('error', 2500)
    updateActivity(actId, { state: 'fail', title: t('errorShort'), detail: item.error.slice(0, 80), ttl: 5000 })
    // Drop the failed turn from API history so a retry starts clean.
    while (api.length && api[api.length - 1].role !== 'user') api.pop()
    api.pop()
    return ''
  } finally {
    if (my === runNo) {
      busy.value = false
      controller = null
      current = null
      tryCall('agent_busy', { on: false })
    }
    persist()
    void textOf
  }
}

/** Set by the voice call so answers are spoken. */
export const voiceReplies = ref(false)
