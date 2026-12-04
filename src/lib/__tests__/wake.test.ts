import { describe, expect, it } from 'vitest'
import { wakePattern } from '../voice'

describe('wake pattern', () => {
  const said = (text: string) => !!text.match(wakePattern)

  it('hears the name in ru and en, anywhere in the phrase', () => {
    expect(said('портал')).toBe(true)
    expect(said('Порталус, какая погода')).toBe(true)
    expect(said('эй портал расскажи шутку')).toBe(true)
    expect(said('Portal, what time is it')).toBe(true)
    expect(said('portalus')).toBe(true)
    expect(said('порта лус')).toBe(true)
  })

  it('ignores phrases without the name and similar words', () => {
    expect(said('какая погода')).toBe(false)
    expect(said('открой браузер')).toBe(false)
    expect(said('порт')).toBe(false)
    expect(said('транспорт поехал')).toBe(false)
    expect(said('important note')).toBe(false)
  })

  it('leaves the command after the name in place', () => {
    const text = 'портал поставь таймер на пять минут'
    const match = text.match(wakePattern)!
    expect(text.slice((match.index || 0) + match[0].length).trim()).toBe('поставь таймер на пять минут')
  })
})
