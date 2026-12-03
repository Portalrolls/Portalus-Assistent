import { describe, it, expect } from 'vitest'
import { stripMood } from '../mascot'
import { fitBudget, type Msg } from '../ai/llm'
import { kindFromCode } from '../fx'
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

  it('maps weather codes to effects', () => {
    expect(kindFromCode(73)).toBe('snow')
    expect(kindFromCode(63)).toBe('rain')
    expect(kindFromCode(99)).toBe('hail')
    expect(kindFromCode(0)).toBe(null)
  })
})
