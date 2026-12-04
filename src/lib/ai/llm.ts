// OpenAI-compatible chat with streaming and tool calls. Works for Pollinations, GLM, Groq,
// OpenRouter, DeepSeek, OpenAI, Mistral, Cerebras and any custom endpoint.
// When a provider answers 400 the request degrades step by step: tool history is flattened to
// text, then tools are dropped, then the vision model, then images — and the provider's limits
// are remembered, so later turns go straight to the working shape.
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

export function hasToolHistory(messages: Msg[]): boolean {
  return messages.some((m) => m.role === 'tool' || (m.role === 'assistant' && m.tool_calls?.length))
}

export function hasImages(messages: Msg[]): boolean {
  return messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === 'image_url'))
}

/** Removes image parts, keeping the text. Used when a model cannot see pictures at all. */
export function stripImages(messages: Msg[]): Msg[] {
  return messages.map((m) => {
    if (!Array.isArray(m.content)) return m
    const text = m.content
      .filter((c) => c.type === 'text')
      .map((c) => (c as { text: string }).text)
      .join(' ')
    return { ...m, content: text + ' [image removed]' }
  })
}

/**
 * Rewrites a tool exchange (assistant with tool_calls + tool results) into plain
 * user/assistant text. Providers that reject the tool message format, and models that cannot
 * call functions at all (many vision models), still see what happened.
 */
export function flattenToolHistory(messages: Msg[]): Msg[] {
  const out: Msg[] = []
  const results: string[] = []
  const flush = () => {
    if (!results.length) return
    const text = results.join('\n\n')
    const prev = out[out.length - 1]
    if (prev?.role === 'user' && typeof prev.content === 'string') prev.content = `${prev.content}\n\n${text}`
    else out.push({ role: 'user', content: text })
    results.length = 0
  }
  for (const m of messages) {
    if (m.role === 'assistant' && m.tool_calls?.length) {
      flush()
      const names = m.tool_calls.map((c) => c.function.name).join(', ')
      const text = [typeof m.content === 'string' ? m.content : '', `[tools used: ${names}]`].filter(Boolean).join(' ')
      out.push({ role: 'assistant', content: text || '' })
      continue
    }
    if (m.role === 'tool') {
      results.push(`${m.name ? m.name + ': ' : ''}${m.content || '(empty)'}`)
      continue
    }
    flush()
    out.push(m)
  }
  flush()
  return out
}

/** What the provider proved it cannot handle. Learned from 400 answers, kept for the session. */
interface Caps {
  toolMsgs?: boolean
  tools?: boolean
  visionModel?: boolean
  images?: boolean
}
const caps = new Map<string, Caps>()

const size = (x: unknown) => JSON.stringify(x).length
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Pulls the real HTTP code out of an error body that arrived with a 200 status. */
function errorCodeOf(raw: string): number {
  try {
    const j = JSON.parse(raw)
    const c = Number(j?.error?.code ?? j?.error?.status ?? j?.error?.statusCode)
    if (Number.isFinite(c) && c >= 400) return c
  } catch {
    /* not json */
  }
  return 400
}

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

async function requestOnce(opts: {
  url: string
  headers: Record<string, string>
  body: string
  signal?: AbortSignal
  onDelta?: (text: string) => void
  onReasoning?: (text: string) => void
}): Promise<{ status: number; raw: string; result: ChatResult }> {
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
    if (j.error) {
      // Streamed error objects carry their real HTTP code (429 rate limit, 401 auth); keep it,
      // so the degradation ladder does not treat a rate limit as a broken request shape.
      const code = Number(j.error?.code ?? j.error?.status ?? j.error?.statusCode)
      const real = Number.isFinite(code) && code >= 400 ? code : 400
      const err: any = new Error(errorText(real, trimmed.slice(5)))
      err.status = real
      throw err
    }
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
  const onChunk = (chunk: string) => {
    raw += chunk.length < 4000 && raw.length < 4000 ? chunk : ''
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const l of lines) handleLine(l)
  }
  // Free providers often reset the connection mid-stream. Whatever already streamed is kept as
  // the answer; when nothing arrived the request quietly goes out again (up to three tries).
  let status = 0
  for (let tries = 1; ; tries++) {
    try {
      status = await httpStream({ url: opts.url, method: 'POST', headers: opts.headers, body: opts.body, timeout: 180_000 }, onChunk, opts.signal)
      break
    } catch (e: any) {
      if (opts.signal?.aborted || e?.name === 'AbortError') throw e
      // An error object the server actually sent (429 rate limit, 401…) is not a dead
      // connection: give up at once, keeping whatever had streamed before it.
      if (e?.status) {
        if (result.content || calls.size) break
        throw e
      }
      if (result.content || calls.size) break
      if (tries >= 3) throw new Error('provider-stream')
      buffer = ''
      raw = ''
    }
  }
  if (buffer) handleLine(buffer)
  // Some servers ignore stream=true and answer with one JSON object.
  if (!result.content && !calls.size && raw.trim().startsWith('{')) {
    try {
      const j = JSON.parse(raw)
      if (j.error) return { status, raw, result: { ...result } }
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
  return { status, raw, result }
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
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
  if (key) headers.Authorization = `Bearer ${key}`
  if (p.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/Portalrolls/Portalus-Assistent'
    headers['X-Title'] = 'Portalus'
  }
  if (p.id === 'pollinations' && key) {
    // A free key from enter.pollinations.ai unlocks the full API with vision and long context.
    p = { ...p, baseUrl: 'https://gen.pollinations.ai/v1', model: p.model === 'openai-fast' ? 'openai' : p.model, visionModel: 'openai' }
  }

  let c = caps.get(p.id) || {}
  let messages = opts.messages
  let tools = opts.tools
  let vision = !!opts.vision
  // One request attempt; on a 400 the shape degrades and the limit is remembered.
  for (let attempt = 0; attempt < 6; attempt++) {
    let msgs = messages
    if (c.toolMsgs && hasToolHistory(msgs)) msgs = flattenToolHistory(msgs)
    const useTools = !!tools?.length && !c.tools
    const useVisionModel = vision && !!p.visionModel && !c.visionModel && !c.images
    if (p.id === 'pollinations' && !key) {
      // Anonymous requests are capped at about 16k characters of messages and tools together.
      ;({ messages: msgs, tools: tools } = fitBudget(msgs, tools?.length && !c.tools ? tools : undefined, 15000))
    }
    if (p.needsKey && !key && p.id !== 'custom') throw new Error('provider-key')
    const body: Record<string, unknown> = {
      model: useVisionModel ? p.visionModel : p.model,
      messages: msgs,
      stream: true,
      temperature: opts.temperature ?? 0.6,
    }
    if (tools?.length && useTools) {
      body.tools = tools
      body.tool_choice = 'auto'
    }
    if (p.id === 'pollinations') body.private = true
    let out: Awaited<ReturnType<typeof requestOnce>>
    try {
      out = await requestOnce({
        url: p.baseUrl.replace(/\/$/, '') + '/chat/completions',
        headers,
        body: JSON.stringify(body),
        signal: opts.signal,
        onDelta: opts.onDelta,
        onReasoning: opts.onReasoning,
      })
    } catch (e: any) {
      if (e?.name === 'AbortError') throw e
      // A dead connection is not a request-shape problem: no point in degrading the shape.
      if (e?.message === 'provider-stream') throw e
      const status = Number(e?.status) || 0
      // Rate limits and server errors say nothing about the request shape: pause and retry,
      // and never learn capabilities from them.
      if (status === 429 || status >= 500) {
        if (attempt >= 5) throw e
        await pause(Math.min(8000, 1000 * 2 ** attempt))
        if (opts.signal?.aborted) throw new DOMException('aborted', 'AbortError')
        continue
      }
      if (status === 401 || status === 403) throw e
      // An error object streamed mid-answer is treated as a 400 so the ladder still applies.
      if (c && attempt > 0) throw e
      c = { ...c, toolMsgs: c.toolMsgs || hasToolHistory(messages) }
      caps.set(p.id, c)
      if (!c.tools && (hasToolHistory(messages) || tools?.length)) continue
      throw e
    }
    if (out.status < 400 && (out.result.content || out.result.toolCalls.length || !out.raw.includes('"error"'))) return out.result
    if (out.status < 400) out.status = errorCodeOf(out.raw)
    // Rate limit or a busy server: wait and repeat the same request, the shape was fine.
    if (out.status === 429 || out.status >= 500) {
      if (attempt >= 5) throw new Error(errorText(out.status, out.raw))
      await pause(Math.min(8000, 1000 * 2 ** attempt))
      if (opts.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      continue
    }
    // Wrong key or no access: no retry or degradation will help.
    if (out.status === 401 || out.status === 403) throw new Error(errorText(out.status, out.raw))
    const learn = (v: Caps) => {
      c = { ...c, ...v }
      caps.set(p.id, c)
    }
    // Step 1: providers picky about the tool message format.
    if (!c.toolMsgs && hasToolHistory(messages)) {
      learn({ toolMsgs: true })
      continue
    }
    // Step 2: models that cannot call functions at all.
    if (!c.tools && tools?.length) {
      learn({ tools: true })
      continue
    }
    // Step 3: a vision model that rejects tools or the request shape.
    if (vision && p.visionModel && !c.visionModel) {
      learn({ visionModel: true })
      continue
    }
    // Step 4: a base model that cannot see pictures.
    if (!c.images && hasImages(messages)) {
      learn({ images: true })
      messages = stripImages(messages)
      continue
    }
    throw new Error(errorText(out.status, out.raw))
  }
  throw new Error(errorText(500, 'the provider kept rejecting the request'))
}
