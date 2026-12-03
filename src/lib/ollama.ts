// Local models through Ollama: list, download with live progress, delete.
import { reactive } from 'vue'
import { http, httpStream } from './bridge'
import { pushActivity, updateActivity } from './activity'
import { t, formatBytes } from './i18n'

const BASE = 'http://127.0.0.1:11434'

export const CATALOG = [
  { name: 'qwen3:1.7b', size: 1.4e9, note: 'fast' },
  { name: 'qwen3:4b', size: 2.6e9, note: 'balanced' },
  { name: 'qwen3:8b', size: 5.2e9, note: 'smart' },
  { name: 'llama3.2:3b', size: 2.0e9, note: 'balanced' },
  { name: 'gemma3:4b', size: 3.3e9, note: 'vision' },
  { name: 'qwen2.5vl:3b', size: 3.2e9, note: 'vision' },
] as const

export const ollama = reactive({
  checked: false,
  running: false,
  installed: [] as { name: string; size: number }[],
  pulls: {} as Record<string, { done: number; total: number; status: string; error?: string }>,
})

export async function checkOllama() {
  try {
    const r = await http({ url: `${BASE}/api/tags`, timeout: 2500 })
    ollama.running = r.status === 200
    if (ollama.running) ollama.installed = (JSON.parse(r.body).models || []).map((m: any) => ({ name: m.name, size: m.size }))
  } catch {
    ollama.running = false
  }
  ollama.checked = true
}

const controllers = new Map<string, AbortController>()

export async function pull(name: string) {
  if (ollama.pulls[name]) return
  const ctrl = new AbortController()
  controllers.set(name, ctrl)
  ollama.pulls[name] = { done: 0, total: 0, status: 'starting' }
  const act = pushActivity({ id: 'pull-' + name, kind: 'model', state: 'progress', title: t('downloadingModel'), detail: name, progress: 0, sticky: true })
  let buf = ''
  let lastUpdate = 0
  try {
    const status = await httpStream(
      { url: `${BASE}/api/pull`, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: name, stream: true }), timeout: 0 },
      (chunk) => {
        buf += chunk
        let i
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (!line) continue
          try {
            const j = JSON.parse(line)
            const p = ollama.pulls[name]
            if (j.error) p.error = j.error
            p.status = j.status || p.status
            if (j.total) {
              p.total = j.total
              p.done = j.completed || 0
            }
            if (Date.now() - lastUpdate > 400 && p.total) {
              lastUpdate = Date.now()
              updateActivity(act, { progress: p.done / p.total, detail: `${name} · ${formatBytes(p.done)} / ${formatBytes(p.total)}` })
            }
          } catch {
            /* partial line */
          }
        }
      },
      ctrl.signal,
    )
    const p = ollama.pulls[name]
    if (status >= 400 || p.error) throw new Error(p.error || String(status))
    updateActivity(act, { state: 'done', title: t('modelReady'), detail: name, sticky: false, ttl: 4000, progress: 1 })
  } catch (e: any) {
    updateActivity(act, { state: 'fail', title: ctrl.signal.aborted ? t('stopped') : t('modelFailed'), detail: String(e?.message || e).slice(0, 80), sticky: false, ttl: 5000 })
  } finally {
    delete ollama.pulls[name]
    controllers.delete(name)
    checkOllama()
  }
}

export function cancelPull(name: string) {
  controllers.get(name)?.abort()
}

export async function remove(name: string) {
  await http({ url: `${BASE}/api/delete`, method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: name }) }).catch(() => {})
  checkOllama()
}
