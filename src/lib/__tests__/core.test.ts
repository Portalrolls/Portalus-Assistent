import { describe, expect, it } from 'vitest'
import { ru, en } from '../locales'
import { plural, formatBytes } from '../i18n'
import { md as renderMarkdown } from '../markdown'
import { settings } from '../settings'

describe('locales', () => {
  it('english mirrors every russian key', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ru).sort())
    for (const v of Object.values(en)) expect(v.length).toBeGreaterThan(0)
  })
})

describe('i18n helpers', () => {
  it('russian plural forms', () => {
    settings.lang = 'ru'
    const f: [string, string, string] = ['минута', 'минуты', 'минут']
    expect(plural(1, f)).toBe('минута')
    expect(plural(3, f)).toBe('минуты')
    expect(plural(11, f)).toBe('минут')
    expect(plural(21, f)).toBe('минута')
  })
  it('bytes', () => {
    expect(formatBytes(512)).toMatch(/512/)
    expect(formatBytes(1536)).toMatch(/1\.5/)
  })
})

describe('markdown', () => {
  it('escapes html', () => {
    expect(renderMarkdown('<img src=x onerror=alert(1)>')).not.toContain('<img')
  })
})
