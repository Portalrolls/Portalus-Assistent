import { inTauri } from './bridge'

let granted: boolean | null = null

/** System notification, used when the island itself may be hidden. */
export async function notify(title: string, body: string) {
  if (!inTauri) return
  try {
    const n = await import('@tauri-apps/plugin-notification')
    if (granted === null) granted = (await n.isPermissionGranted()) || (await n.requestPermission()) === 'granted'
    if (granted) n.sendNotification({ title, body })
  } catch {
    /* notifications unavailable */
  }
}
