import { settings } from './settings'
import { ru, en } from './locales'

export type Key = keyof typeof ru

export function t(key: Key, vars?: Record<string, string | number>): string {
  const dict = settings.lang === 'en' ? en : ru
  let s: string = (dict as Record<string, string>)[key] ?? ru[key] ?? key
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}

export function plural(n: number, forms: [string, string, string]): string {
  if (settings.lang === 'en') return n === 1 ? forms[0] : forms[1]
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return forms[0]
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1]
  return forms[2]
}

export function formatBytes(n: number): string {
  const units = settings.lang === 'en' ? ['B', 'KB', 'MB', 'GB', 'TB'] : ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}

export function formatDuration(sec: number): string {
  sec = Math.max(0, Math.round(sec))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`
}

export const locale = () => (settings.lang === 'en' ? 'en-US' : 'ru-RU')
