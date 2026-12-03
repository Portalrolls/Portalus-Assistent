// Small system events the island reacts to: Caps/Num Lock, keyboard layout, clipboard, power.
// Each one can be switched off in Settings → Activities.
import { markRaw } from 'vue'
import { ArrowBigUpDash, Hash, Languages, Copy, BatteryCharging, Battery, BatteryLow } from '@lucide/vue'
import { on, isWindows } from './bridge'
import { pushActivity } from './activity'
import { settings, type ActivityKey } from './settings'
import { t, locale } from './i18n'
import { react } from './mascot'

const allowed = (k: ActivityKey) => settings.activities[k] !== false

function flash(key: ActivityKey, title: string, icon: unknown, detail?: string, state: 'idle' | 'done' = 'idle') {
  if (!allowed(key)) return
  pushActivity({ id: 'sys-' + key, kind: 'info', state, title, detail, ttl: 1700, data: { icon: markRaw(icon as object), compact: true } })
}

export function capsChanged(on: boolean) {
  flash('caps', on ? t('capsOn') : t('capsOff'), ArrowBigUpDash)
}

const PRIMARY: Record<number, string> = { 0x19: 'ru', 0x09: 'en', 0x22: 'uk', 0x23: 'be', 0x3f: 'kk', 0x07: 'de', 0x0c: 'fr', 0x0a: 'es', 0x10: 'it', 0x15: 'pl', 0x12: 'ko', 0x11: 'ja', 0x04: 'zh', 0x1f: 'tr', 0x2b: 'hy', 0x37: 'ka', 0x43: 'uz' }

export function layoutName(langid: number): string {
  const code = PRIMARY[langid & 0x3ff]
  if (!code) return '0x' + langid.toString(16)
  try {
    const n = new Intl.DisplayNames([locale()], { type: 'language' }).of(code) || code
    return n[0].toUpperCase() + n.slice(1)
  } catch {
    return code.toUpperCase()
  }
}

export async function startSystemEvents() {
  if (!isWindows()) return
  await on<null>('clipboard', () => {
    if (!allowed('clipboard')) return
    flash('clipboard', t('copied'), Copy, undefined, 'done')
  })
  await on<boolean>('numlock', (v) => flash('numlock', v ? t('numOn') : t('numOff'), Hash))
  await on<number>('layout', (id) => flash('layout', layoutName(id), Languages))
  await on<{ charging: boolean; percent: number; plugged: boolean }>('power', (p) => {
    if (p.plugged) {
      if (!allowed('power')) return
      react('happy', 1200)
      flash('power', t('charging'), BatteryCharging, `${p.percent}%`, 'done')
    } else if (p.percent <= 20) {
      if (!allowed('battery')) return
      react('sleepy', 2500)
      flash('battery', t('batteryLow'), BatteryLow, `${p.percent}%`)
    } else flash('power', t('onBattery'), Battery, `${p.percent}%`)
  })
}
