import { describe, it, expect } from 'vitest'
import { stripMood } from '../mascot'
import { fitBudget, flattenToolHistory, hasToolHistory, hasImages, stripImages, type Msg } from '../ai/llm'
import { parseName } from '../ai/agent'

describe('agent helpers', () => {
  it('strips mood tags and keeps the last one', () => {
    expect(stripMood('[[mood:angry]] Эй, так нельзя.')).toEqual({ text: 'Эй, так нельзя.', mood: 'angry' })
    expect(stripMood('Привет [[mood:happy]]').mood).toBe('happy')
    expect(stripMood('[[mo').text).toBe('')
    expect(stripMood('[[mood:banana]] ok').mood).toBe(null)
  })

  it('reads a name from the first answer', () => {
    expect(parseName('меня зовут Аня')).toBe('Аня')
    expect(parseName('Я дима')).toBe('Дима')
    expect(parseName('Kirill')).toBe('Kirill')
    expect(parseName('call me alex!')).toBe('Alex')
    expect(parseName('поставь таймер на 5 минут')).toBe('')
  })

  it('fits a request into the anonymous budget', () => {
    const msgs: Msg[] = [{ role: 'system', content: 'sys' }]
    for (let i = 0; i < 60; i++) msgs.push({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(800) })
    const out = fitBudget(msgs, undefined, 15000)
    expect(JSON.stringify(out.messages).length).toBeLessThanOrEqual(15000)
    expect(out.messages[0].role).toBe('system')
    expect(out.messages[out.messages.length - 1]).toEqual(msgs[msgs.length - 1])
  })
})

describe('tool history degradation', () => {
  const exchange: Msg[] = [
    { role: 'user', content: 'кликни по иконке' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'a1', type: 'function', function: { name: 'look_at_screen', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'a1', content: 'screenshot attached (400x300)' },
    { role: 'user', content: [{ type: 'text', text: 'Screenshot' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }] },
  ]

  it('detects tool history and images', () => {
    expect(hasToolHistory(exchange)).toBe(true)
    expect(hasImages(exchange)).toBe(true)
    expect(hasToolHistory([{ role: 'user', content: 'hi' }])).toBe(false)
    expect(hasImages([{ role: 'user', content: 'hi' }])).toBe(false)
  })

  it('flattens a tool exchange into plain text, keeping results', () => {
    const out = flattenToolHistory(exchange)
    expect(out.some((m) => m.role === 'tool')).toBe(false)
    expect(out.some((m) => m.tool_calls)).toBe(false)
    const joined = out.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')
    expect(joined).toContain('look_at_screen')
    expect(joined).toContain('screenshot attached')
    expect(out[0]).toEqual(exchange[0])
    expect(out[out.length - 1]).toEqual(exchange[3])
  })

  it('merges consecutive tool results into one user message', () => {
    const msgs: Msg[] = [
      { role: 'assistant', content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'click', arguments: '{"x":1}' } }] },
      { role: 'tool', tool_call_id: 'a', content: '' },
      { role: 'tool', tool_call_id: 'b', content: 'clicked' },
      { role: 'assistant', content: 'готово' },
    ]
    const out = flattenToolHistory(msgs)
    const users = out.filter((m) => m.role === 'user')
    expect(users.length).toBe(1)
    expect(users[0].content).toContain('click')
    expect(out[out.length - 1].content).toBe('готово')
  })

  it('strips images but keeps text', () => {
    const out = stripImages(exchange)
    expect(hasImages(out)).toBe(false)
    expect(out[3].content).toContain('Screenshot')
  })
})
