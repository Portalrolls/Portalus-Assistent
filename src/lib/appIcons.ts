// Icons and readable names of running apps, taken from their .exe on Windows.
// Fetched in batches and cached for the session; nothing is stored on disk.
import { reactive } from 'vue'
import { isWindows, tryCall } from './bridge'

export interface AppInfo {
  icon: string
  name: string
}

export const appInfo = reactive(new Map<string, AppInfo>())
const pending = new Set<string>()

export async function loadAppInfo(paths: string[]) {
  if (!isWindows()) return
  const need = [...new Set(paths)].filter((p) => p && !appInfo.has(p) && !pending.has(p))
  if (!need.length) return
  need.forEach((p) => pending.add(p))
  const got = (await tryCall<Record<string, AppInfo>>('app_info', { paths: need })) || {}
  for (const p of need) {
    appInfo.set(p, got[p] || { icon: '', name: '' })
    pending.delete(p)
  }
}

/** Stable colour for apps without an icon, so the same app always gets the same tile. */
export function tileColor(name: string): string {
  const palette = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ff375f', '#5e5ce6', '#ffd60a', '#ac8e68']
  let h = 0
  for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}
