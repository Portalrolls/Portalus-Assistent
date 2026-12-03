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
  const p = opts.provider || provider()
  if (!p.baseUrl) throw new Error('provider-url')
  const key = await keyFor(p.id)
  if (p.needsKey && !key && p.id !== 'custom') throw new Error('provider-key')
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
  if (key) headers.Authorization = `Bearer ${key}`
  if (p.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/Portalrolls/Portalus-Assistent'
    headers['X-Title'] = 'Portalus'
  }
  const body: Record<string, unknown> = {
    model: opts.vision && p.visionModel ? p.visionModel : p.model,
    messages: opts.messages,
    stream: true,
    temperature: opts.temperature ?? 0.6,
  }
  if (opts.tools?.length) {
    body.tools = opts.tools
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
