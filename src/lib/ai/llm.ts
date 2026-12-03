// OpenAI-compatible chat with streaming and tool calls. Works for Pollinations, GLM, Groq,
// OpenRouter, DeepSeek, OpenAI, Mistral, Cerebras, Ollama and any custom endpoint.
import { httpStream, secretGet, errorText } from '../bridge'
import { provider, type ProviderConfig } from '../settings'

export type Content = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[]

export interface Msg {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: Content | null
  tool_calls?: ToolCall[]
  tool_call_id?: string
  name?: string
}

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface ToolDef {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

const keyCache = new Map<string, string>()

export async function keyFor(id: string): Promise<string> {
  if (keyCache.has(id)) return keyCache.get(id)!
  const k = (await secretGet('key-' + id)).trim()
  keyCache.set(id, k)
  return k
}

export function forgetKey(id: string) {
  keyCache.delete(id)
}

export interface ChatResult {
  content: string
  reasoning: string
  toolCalls: ToolCall[]
}

export async function chat(opts: {
  messages: Msg[]
  tools?: ToolDef[]
  vision?: boolean
  signal?: AbortSignal
  onDelta?: (text: string) => void
  onReasoning?: (text: string) => void
  provider?: ProviderConfig
  temperature?: number
}): Promise<ChatResult> {
  let p = opts.provider || provider()
  if (!p.baseUrl) throw new Error('provider-url')
  const key = await keyFor(p.id)
  let messages = opts.messages
  let tools = opts.tools
  if (p.id === 'pollinations') {
    if (key) {
      // A free key from enter.pollinations.ai unlocks the full API with vision and long context.
      p = { ...p, baseUrl: 'https://gen.pollinations.ai/v1', model: p.model === 'openai-fast' ? 'openai' : p.model, visionModel: 'openai' }
    } else {
      // Anonymous requests are capped at about 16k characters of messages and tools together.
      ;({ messages, tools } = fitBudget(messages, tools, 15000))
    }
  }
  if (p.needsKey && !key && p.id !== 'custom') throw new Error('provider-key')
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
  if (key) headers.Authorization = `Bearer ${key}`
  if (p.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/Portalrolls/Portalus-Assistent'
    headers['X-Title'] = 'Portalus'
  }
  const body: Record<string, unknown> = {
    model: opts.vision && p.visionModel ? p.visionModel : p.model,
    messages,
    stream: true,
    temperature: opts.temperature ?? 0.6,
  }
  if (tools?.length) {
    body.tools = tools
    body.tool_choice = 'auto'
  }
  if (p.id === 'pollinations') body.private = true

  const result: ChatResult = { content: '', reasoning: '', toolCalls: [] }
  const calls = new Map<number, ToolCall>()
  let buffer = ''
  let raw = ''
  const handleLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return
    const data = trimmed.slice(5).trim()
    if (!data || data === '[DONE]') return
    let j: any
    try {
      j = JSON.parse(data)
    } catch {
      return
    }
    if (j.error) throw new Error(typeof j.error === 'string' ? j.error : j.error.message || JSON.stringify(j.error))
    const delta = j.choices?.[0]?.delta || j.choices?.[0]?.message || {}
    const reasoning = delta.reasoning_content || delta.reasoning
    if (reasoning) {
      result.reasoning += reasoning
      opts.onReasoning?.(result.reasoning)
    }
    if (delta.content) {
      result.content += delta.content
      opts.onDelta?.(result.content)
    }
    for (const tc of delta.tool_calls || []) {
      const i = tc.index ?? calls.size
      const cur = calls.get(i) || { id: tc.id || `call_${i}_${Date.now()}`, type: 'function' as const, function: { name: '', arguments: '' } }
      if (tc.id) cur.id = tc.id
      if (tc.function?.name) cur.function.name += tc.function.name
      if (tc.function?.arguments) cur.function.arguments += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments)
      calls.set(i, cur)
    }
  }
  const status = await httpStream(
    { url: p.baseUrl.replace(/\/$/, '') + '/chat/completions', method: 'POST', headers, body: JSON.stringify(body), timeout: 180_000 },
    (chunk) => {
      raw += chunk.length < 4000 && raw.length < 4000 ? chunk : ''
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const l of lines) handleLine(l)
    },
    opts.signal,
  )
  if (buffer) handleLine(buffer)
  if (status >= 400) throw new Error(errorText(status, raw))
  // Some servers ignore stream=true and answer with one JSON object.
  if (!result.content && !calls.size && raw.trim().startsWith('{')) {
    try {
      const j = JSON.parse(raw)
      const m = j.choices?.[0]?.message
      if (m?.content) {
        result.content = m.content
        opts.onDelta?.(result.content)
      }
      for (const tc of m?.tool_calls || []) calls.set(calls.size, tc)
    } catch {
      /* not json */
    }
  }
  result.toolCalls = [...calls.values()].filter((c) => c.function.name)
  // Models that think inline in <think> tags.
  const think = result.content.match(/^\s*<think>([\s\S]*?)<\/think>\s*/)
  if (think) {
    result.reasoning += think[1]
    result.content = result.content.slice(think[0].length)
  }
  return result
}

const size = (x: unknown) => JSON.stringify(x).length

function clip(text: string, max: number) {
  return text.length > max ? text.slice(0, max) + ' …' : text
}

/** Shrinks a request to a character budget: short tool outputs, short tool docs, oldest turns dropped first. */
export function fitBudget(messages: Msg[], tools: ToolDef[] | undefined, limit: number): { messages: Msg[]; tools?: ToolDef[] } {
  let t = tools?.map((d) => ({
    ...d,
    function: { ...d.function, description: d.function.description.split(/(?<=\.)\s/)[0].slice(0, 120) },
  }))
  let m = messages.map((x) => {
    if (x.role === 'tool' && typeof x.content === 'string') return { ...x, content: clip(x.content, 2500) }
    if (Array.isArray(x.content)) {
      const text = x.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n')
      return { ...x, content: text }
    }
    return x
  })
  const system = m[0]?.role === 'system' ? m[0] : null
  let rest = system ? m.slice(1) : m
  const total = () => size(rest) + (system ? size(system) : 0) + (t ? size(t) : 0)
  while (total() > limit && rest.length > 1) {
    rest = rest.slice(1)
    // never start with orphan tool results
    while (rest.length > 1 && (rest[0].role === 'tool' || (rest[0].role === 'assistant' && rest[0].tool_calls))) rest = rest.slice(1)
  }
  if (total() > limit && t) t = t.slice(0, Math.max(4, Math.floor(t.length / 2)))
  if (total() > limit && system && typeof system.content === 'string') system.content = clip(system.content, 4000)
  if (total() > limit) rest = rest.map((x) => (typeof x.content === 'string' ? { ...x, content: clip(x.content, 1500) } : x))
  m = system ? [system, ...rest] : rest
  return { messages: m, tools: t }
}
