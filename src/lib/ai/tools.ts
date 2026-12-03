// What the agent can do. Desktop tools drive Windows through Rust; mobile tools use the Kotlin plugin.
import { call, tryCall, native, isWindows, platform, openUrl, http, httpBytes } from '../bridge'
import { settings } from '../settings'
import { addTimer, addAlarm } from '../timers'
import { control, track } from '../media'
import { keyFor, type ToolDef } from './llm'
import { provider } from '../settings'
import { createSet, render, picker, type ImageSet } from './images'
import { gaze, react } from '../mascot'
import { memory, remember } from './memory'
import { codeTools, codeAvailable, type CodeCtx } from './code'
import { moreTools, hostOf, type MoreCtx, type Source } from './more'

export interface ToolContext extends CodeCtx, MoreCtx {
  showImages: (set: ImageSet) => void
  attachScreenshot: (dataUrl: string, note: string) => void
  setPlan: (steps: { text: string; done: boolean }[]) => void
}

interface Tool {
  def: ToolDef['function']
  when?: () => boolean
  run: (args: any, ctx: ToolContext) => Promise<string>
}

let shotScale = 1

const desktop = () => isWindows()
const android = () => platform() === 'android'
const control_ = () => isWindows() && settings.agentControl

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

/** Main readable text: prefers <article>/<main>, drops navigation and boilerplate. */
function pageText(doc: Document, max = 9000): string {
  doc.querySelectorAll('script,style,noscript,svg,nav,footer,header,iframe,form,aside,[role=navigation],[aria-hidden=true]').forEach((n) => n.remove())
  const root = (doc.querySelector('article') || doc.querySelector('main') || doc.querySelector('[role=main]') || doc.body) as HTMLElement | null
  const text = root?.innerText || root?.textContent || ''
  return text.replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim().slice(0, max)
}

async function searchDuck(q: string) {
  const r = await http({ url: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=${settings.lang === 'en' ? 'us-en' : 'ru-ru'}`, headers: { 'User-Agent': UA } })
  const doc = new DOMParser().parseFromString(r.body, 'text/html')
  return [...doc.querySelectorAll('.result:not(.result--ad)')].slice(0, 8).flatMap((el) => {
    const link = el.querySelector('.result__a') as HTMLAnchorElement | null
    let url = link?.getAttribute('href') || ''
    const m = url.match(/uddg=([^&]+)/)
    if (m) url = decodeURIComponent(m[1])
    if (url.startsWith('//')) url = 'https:' + url
    if (!/^https?:/.test(url)) return []
    return [{ url, title: link?.textContent?.trim() || url, host: hostOf(url), snippet: el.querySelector('.result__snippet')?.textContent?.trim() || '' }]
  })
}

async function searchBing(q: string) {
  const r = await http({ url: `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=${settings.lang}`, headers: { 'User-Agent': UA } })
  const doc = new DOMParser().parseFromString(r.body, 'text/html')
  return [...doc.querySelectorAll('li.b_algo')].slice(0, 8).flatMap((el) => {
    const link = el.querySelector('h2 a') as HTMLAnchorElement | null
    const url = link?.getAttribute('href') || ''
    if (!/^https?:/.test(url)) return []
    return [{ url, title: link?.textContent?.trim() || url, host: hostOf(url), snippet: el.querySelector('.b_caption p, p')?.textContent?.trim() || '' }]
  })
}


const tools: Tool[] = [
  {
    def: {
      name: 'update_plan',
      description: 'Show or update a short TODO plan for multi-step tasks. Call it first for tasks with 2+ steps and again as steps finish.',
      parameters: {
        type: 'object',
        properties: { steps: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, done: { type: 'boolean' } }, required: ['text', 'done'] } } },
        required: ['steps'],
      },
    },
    run: async (a, ctx) => {
      ctx.setPlan((a.steps || []).slice(0, 8))
      return 'plan shown'
    },
  },
  {
    def: {
      name: 'open_app',
      description: 'Open an installed app or game by its name, e.g. "Telegram", "Steam", "Spotify", "Minecraft".',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    },
    when: () => desktop() || android(),
    run: async (a) => {
      const r = desktop() ? await call<{ ok: boolean; name: string }>('open_app', { name: a.name }) : await native<{ ok: boolean; name: string }>('openApp', { text: a.name })
      return r.ok ? `opened ${r.name}` : `app "${a.name}" not found`
    },
  },
  {
    def: {
      name: 'web_search',
      description:
        'Search the web for current facts, news, prices, docs, people, places. Returns numbered results with title, link and snippet; the user sees the sites as icons. For factual questions read the 1-2 best results with read_url before answering. Set open=true only if the user wants to see the search in their browser.',
      parameters: { type: 'object', properties: { query: { type: 'string' }, open: { type: 'boolean' } }, required: ['query'] },
    },
    run: async (a, ctx) => {
      if (a.open) await openUrl(`https://www.google.com/search?q=${encodeURIComponent(a.query)}`)
      let results: (Source & { snippet: string })[] = []
      let err = ''
      for (const engine of [searchDuck, searchBing]) {
        try {
          results = await engine(a.query)
          if (results.length) break
        } catch (e) {
          err = String(e)
        }
      }
      if (!results.length) return a.open ? 'opened in browser' : `no results${err ? ' (' + err + ')' : ''}`
      ctx.addSources(results.slice(0, 6).map(({ url, title, host }) => ({ url, title, host })))
      return results.map((r, i) => `[${i + 1}] ${r.title} | ${r.url}\n    ${r.snippet}`).join('\n')
    },
  },
  {
    def: {
      name: 'read_url',
      description: 'Read the main text of a web page (article, docs, product page).',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
    run: async (a, ctx) => {
      const r = await http({ url: a.url, headers: { 'User-Agent': UA, 'Accept-Language': settings.lang === 'en' ? 'en' : 'ru,en;q=0.8' }, timeout: 20000 })
      if (r.status >= 400) return `HTTP ${r.status}`
      const doc = new DOMParser().parseFromString(r.body, 'text/html')
      const title = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || doc.title || hostOf(a.url)
      ctx.addSources([{ url: a.url, title: title.trim().slice(0, 120), host: hostOf(a.url) }])
      return `${title}\n\n${pageText(doc)}`
    },
  },
  {
    def: {
      name: 'open_url',
      description: 'Open a link in the user\'s default browser.',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
    run: async (a) => {
      if (!/^https?:\/\//.test(a.url)) return 'only http(s) links'
      await openUrl(a.url)
      return 'opened'
    },
  },
  {
    def: {
      name: 'pinterest',
      description: 'Open a Pinterest search for ideas, references or wallpapers.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
    run: async (a) => {
      await openUrl(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(a.query)}`)
      return 'opened Pinterest'
    },
  },
  {
    def: {
      name: 'generate_images',
      description: 'Generate images from an English prompt and show them so the user can pick one. Use aspect "wide" for wallpapers.',
      parameters: {
        type: 'object',
        properties: { prompt: { type: 'string' }, count: { type: 'integer', minimum: 1, maximum: 4 }, aspect: { type: 'string', enum: ['square', 'wide', 'tall'] } },
        required: ['prompt'],
      },
    },
    run: async (a, ctx) => {
      const set = createSet(a.prompt, a.count || settings.imageCount, a.aspect || 'square')
      ctx.showImages(set)
      if (desktop()) picker.set = set
      await render(set)
      const ok = set.images.filter((i) => i.state === 'done').length
      return ok ? `${ok} images shown; the user picks one. Do not describe them in detail.` : 'image service did not respond'
    },
  },
  {
    def: {
      name: 'set_wallpaper',
      description: 'Set the desktop wallpaper from an image URL, or generate one from an English prompt.',
      parameters: { type: 'object', properties: { url: { type: 'string' }, prompt: { type: 'string' } } },
    },
    when: desktop,
    run: async (a, ctx) => {
      let dataUrl = ''
      if (a.url) {
        const r = await httpBytes({ url: a.url, timeout: 60000 })
        if (!r.mime.startsWith('image/')) return 'not an image'
        dataUrl = r.dataUrl
      } else if (a.prompt) {
        const set = createSet(a.prompt, 1, 'wide')
        ctx.showImages(set)
        await render(set)
        dataUrl = set.images[0].url || ''
      }
      if (!dataUrl) return 'no image'
      const path = await call<string>('set_wallpaper', { base64Data: dataUrl, ext: dataUrl.includes('png') ? 'png' : 'jpg' })
      return `wallpaper set (${path})`
    },
  },
  {
    def: {
      name: 'look_at_screen',
      description: 'Take a screenshot of the main screen and look at it. Use before clicking or when asked what is on screen.',
      parameters: { type: 'object', properties: {} },
    },
    when: desktop,
    run: async (_a, ctx) => {
      if (!(await canSee())) return 'error: the current model cannot see images. Tell the user that screen vision needs a free Pollinations key (enter.pollinations.ai) or another provider with vision, set in Models.'
      const s = await call<{ preview: string; width: number; height: number }>('screenshot', { save: false, hide: true })
      const img = new Image()
      await new Promise((r) => {
        img.onload = r
        img.src = s.preview
      })
      shotScale = s.width / img.width
      ctx.attachScreenshot(s.preview, `Screenshot ${img.width}x${img.height}. Give click coordinates in these pixels.`)
      return `screenshot attached (${img.width}x${img.height})`
    },
  },
  {
    def: {
      name: 'click',
      description: 'Move the mouse and click at screenshot pixel coordinates from look_at_screen.',
      parameters: {
        type: 'object',
        properties: { x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, double: { type: 'boolean' } },
        required: ['x', 'y'],
      },
    },
    when: control_,
    run: async (a) => {
      const x = Math.round(a.x * shotScale)
      const y = Math.round(a.y * shotScale)
      gaze.value = { x: x / screen.width - 0.5, y: y / screen.height - 0.5 }
      react('working', 1200)
      const ok = await call<boolean>('cursor_click', { x, y, button: a.button || 'left', double: !!a.double })
      return ok ? 'clicked' : 'click failed'
    },
  },
  {
    def: {
      name: 'scroll',
      description: 'Scroll the mouse wheel. Positive scrolls up, negative down.',
      parameters: { type: 'object', properties: { amount: { type: 'integer' } }, required: ['amount'] },
    },
    when: control_,
    run: async (a) => ((await call<boolean>('cursor_click', { scroll: a.amount })) ? 'scrolled' : 'failed'),
  },
  {
    def: {
      name: 'type_text',
      description: 'Type text into the focused field, as if the user typed it.',
      parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    },
    when: control_,
    run: async (a) => ((await call<boolean>('type_text', { text: a.text })) ? 'typed' : 'failed'),
  },
  {
    def: {
      name: 'press_keys',
      description: 'Press a key combination, e.g. ["ctrl","c"], ["alt","tab"], ["enter"], ["win","d"].',
      parameters: { type: 'object', properties: { keys: { type: 'array', items: { type: 'string' } } }, required: ['keys'] },
    },
    when: control_,
    run: async (a) => ((await call<boolean>('press_keys', { keys: a.keys })) ? 'pressed' : 'failed'),
  },
  {
    def: {
      name: 'set_timer',
      description: 'Start a countdown timer.',
      parameters: { type: 'object', properties: { seconds: { type: 'integer' }, label: { type: 'string' } }, required: ['seconds'] },
    },
    run: async (a) => {
      addTimer(Math.max(1, a.seconds), a.label || '')
      return 'timer started'
    },
  },
  {
    def: {
      name: 'set_alarm',
      description: 'Set an alarm at a local time HH:MM.',
      parameters: { type: 'object', properties: { time: { type: 'string' }, label: { type: 'string' } }, required: ['time'] },
    },
    run: async (a) => {
      if (!/^\d{1,2}:\d{2}$/.test(a.time)) return 'time must be HH:MM'
      addAlarm(a.time.padStart(5, '0'), a.label || '')
      return 'alarm set'
    },
  },
  {
    def: {
      name: 'media',
      description: 'Control music or video playback, or get what is playing.',
      parameters: { type: 'object', properties: { action: { type: 'string', enum: ['toggle', 'next', 'previous', 'status'] } }, required: ['action'] },
    },
    when: () => desktop() || android(),
    run: async (a) => {
      if (a.action !== 'status') await control(a.action)
      return track.available ? `${track.playing ? 'playing' : 'paused'}: ${track.artist} - ${track.title}` : 'nothing is playing'
    },
  },
  {
    def: {
      name: 'system_status',
      description: 'CPU, GPU, RAM, network load and the heaviest processes.',
      parameters: { type: 'object', properties: {} },
    },
    when: desktop,
    run: async () => {
      const s = await call<any>('sys_stats')
      await new Promise((r) => setTimeout(r, 400))
      const s2 = await call<any>('sys_stats')
      const procs = await call<any[]>('sys_processes')
      return JSON.stringify({
        cpu: Math.round(s2.cpu || s.cpu),
        gpu: s2.gpu != null ? Math.round(s2.gpu) : null,
        ramGB: +(s2.ram_used / 2 ** 30).toFixed(1),
        ramTotalGB: +(s2.ram_total / 2 ** 30).toFixed(1),
        top: procs.slice(0, 8).map((p) => `${p.name} ${Math.round(p.memory / 2 ** 20)}MB`),
      })
    },
  },
  {
    def: {
      name: 'windows',
      description: 'List open windows, or bring one to the front by part of its title.',
      parameters: { type: 'object', properties: { focus: { type: 'string' } } },
    },
    when: desktop,
    run: async (a) => {
      const list = await call<{ hwnd: number; title: string; process: string }[]>('sys_windows')
      if (a.focus) {
        const w = list.find((x) => x.title.toLowerCase().includes(String(a.focus).toLowerCase()) || x.process.toLowerCase().includes(String(a.focus).toLowerCase()))
        if (!w) return 'window not found'
        await call('sys_focus_window', { hwnd: w.hwnd })
        return `focused ${w.title}`
      }
      return list.map((w) => `${w.title} (${w.process})`).join('\n')
    },
  },
  {
    def: {
      name: 'close_app',
      description: 'Close a running program by its process name, e.g. "chrome.exe". Ask the user first if unsaved work could be lost.',
      parameters: { type: 'object', properties: { process: { type: 'string' } }, required: ['process'] },
    },
    when: desktop,
    run: async (a) => {
      const name = String(a.process).toLowerCase().endsWith('.exe') ? a.process : a.process + '.exe'
      return (await call<boolean>('sys_kill', { name })) ? 'closed' : 'not running or protected'
    },
  },
  {
    def: {
      name: 'remember',
      description: 'Save a short fact about the user for future chats (name, preferences, style). Stored only on this device.',
      parameters: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'] },
    },
    run: async (a) => {
      remember(a.fact)
      return `remembered (${memory.length} facts)`
    },
  },
  {
    def: {
      name: 'screenshot',
      description: 'Save a screenshot to the Pictures\\Screenshots folder.',
      parameters: { type: 'object', properties: {} },
    },
    when: desktop,
    run: async () => {
      const s = await tryCall<{ path: string }>('screenshot', { save: true, hide: true })
      return s ? `saved ${s.path}` : 'failed'
    },
  },
]

tools.push(...codeTools.map((c) => ({ def: c.def, when: codeAvailable, run: c.run })))
tools.push(...moreTools)

async function canSee() {
  const p = provider()
  if (p.id === 'pollinations') return !!(await keyFor('pollinations'))
  return !!p.visionModel || p.id === 'custom'
}

export function toolDefs(): ToolDef[] {
  return tools.filter((t) => !t.when || t.when()).map((t) => ({ type: 'function', function: t.def }))
}

export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<string> {
  const tool = tools.find((t) => t.def.name === name && (!t.when || t.when()))
  if (!tool) return `unknown tool ${name}`
  let args: any = {}
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {}
  } catch {
    return 'arguments were not valid JSON'
  }
  try {
    return await tool.run(args, ctx)
  } catch (e: any) {
    return `error: ${e?.message || e}`
  }
}
