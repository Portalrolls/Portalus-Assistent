// Phone <-> PC link. The PC hosts a tiny LAN server (Rust); the phone scans its QR code once.
// Desktop: shows phone notifications and calls on the island, replies, sends files.
// Mobile: forwards notifications, long-polls commands, uploads and downloads files.
import { reactive } from 'vue'
import { call, on, native, http, httpBytes, httpUpload, platform, isWindows } from './bridge'
import { pushActivity, dismissActivity, updateActivity } from './activity'
import { t } from './i18n'
import { react } from './mascot'
import { formatBytes } from './i18n'

export interface PhoneNotice {
  id: string
  app: string
  title: string
  text: string
  kind: 'message' | 'call' | 'info'
  canReply: boolean
}

export const link = reactive({
  paired: false,
  device: '' as string,
  qr: '' as string,
  url: '' as string,
  host: '' as string,
  busy: false,
  error: '',
  files: [] as { name: string; path?: string; size?: number; dir: 'in' | 'out'; state: 'progress' | 'done' | 'fail' }[],
})

// ---------------- desktop ----------------
export async function startDesktopLink() {
  if (!isWindows()) return
  const s = await call<{ paired: boolean; device?: string }>('pair_state').catch(() => null)
  if (s) {
    link.paired = s.paired
    link.device = s.device || ''
  }
  // A saved pairing restarts the server silently so the phone can reconnect.
  if (localStorage.getItem('portalus.paired') === '1') showPairing().catch(() => {})
  on<{ paired: boolean; device?: string }>('phone-link', (e) => {
    link.paired = e.paired
    link.device = e.device || ''
    localStorage.setItem('portalus.paired', e.paired ? '1' : '0')
    pushActivity({ id: 'phone-link', kind: 'phone', state: e.paired ? 'done' : 'fail', title: e.paired ? t('phoneConnected') : t('phoneDisconnected'), detail: e.device })
    if (e.paired) react('happy')
    else link.qr = ''
  })
  on<PhoneNotice & { canReply: any }>('phone-notify', (n) => {
    const notice = { ...n, canReply: !!n.canReply }
    if (notice.kind === 'call') {
      pushActivity({ id: 'call-' + n.id, kind: 'call', state: 'ringing', title: n.title || t('incomingCall'), detail: n.app, sticky: true, data: { notice, startedAt: 0 } })
      react('surprised', 2000)
    } else if (notice.kind === 'message') {
      pushActivity({ id: 'msg-' + n.id, kind: 'message', state: 'idle', title: n.title, detail: n.text, ttl: 9000, data: { notice, app: n.app } })
    } else {
      pushActivity({ id: 'note-' + n.id, kind: 'info', state: 'idle', title: n.title || n.app, detail: n.text, ttl: 5000 })
    }
  })
  on<{ name: string; path?: string; size?: number; error?: string }>('phone-file', (f) => {
    link.files.unshift({ name: f.name, path: f.path, size: f.size, dir: 'in', state: f.error ? 'fail' : 'done' })
    pushActivity({ kind: 'file', state: f.error ? 'fail' : 'done', title: f.error ? t('fileFailed') : t('fileReceived'), detail: f.name + (f.size ? ' · ' + formatBytes(f.size) : ''), data: { path: f.path } })
  })
}

export async function showPairing() {
  link.error = ''
  try {
    const info = await call<{ url: string; host: string; paired: boolean; device?: string }>('pair_start')
    link.url = info.url
    link.host = info.host
    link.paired = info.paired
    link.device = info.device || ''
    const QR = await import('qrcode')
    link.qr = await QR.toString(info.url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
  } catch (e: any) {
    link.error = String(e?.message || e)
  }
}

export async function unpairDesktop() {
  await call('pair_stop').catch(() => {})
  localStorage.setItem('portalus.paired', '0')
  link.paired = false
  link.device = ''
  link.qr = ''
}

export async function replyToPhone(id: string, text: string) {
  await call('phone_send', { command: { type: 'reply', id, text } })
}
export async function callAction(id: string, action: 'answer' | 'end') {
  await call('phone_send', { command: { type: 'call', id, action } }).catch(() => {})
  if (action === 'end') dismissActivity('call-' + id)
  else updateActivity('call-' + id, { state: 'live', data: { notice: { id }, startedAt: Date.now() } })
}
export async function dismissOnPhone(id: string) {
  await call('phone_send', { command: { type: 'dismiss', id } }).catch(() => {})
}

export async function sendFilesToPhone(paths?: string[]) {
  let list = paths
  if (!list) {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const picked = await open({ multiple: true, directory: false })
    if (!picked) return
    list = Array.isArray(picked) ? picked : [picked]
  }
  for (const p of list) {
    const name = p.split(/[\\/]/).pop() || p
    try {
      await call('phone_offer_file', { path: p })
      link.files.unshift({ name, path: p, dir: 'out', state: 'done' })
      pushActivity({ kind: 'file', state: 'done', title: t('fileSent'), detail: name })
    } catch (e: any) {
      link.files.unshift({ name, path: p, dir: 'out', state: 'fail' })
      pushActivity({ kind: 'file', state: 'fail', title: t('fileFailed'), detail: String(e) })
    }
  }
}

// ---------------- mobile ----------------
interface Saved {
  host: string
  port: string
  token: string
  pc: string
}

let saved: Saved | null = JSON.parse(localStorage.getItem('portalus.link') || 'null')
let polling = false
let forwardTimer = 0
const sent = new Set<string>()

const base = () => (saved ? `http://${saved.host}:${saved.port}` : '')

export async function startMobileLink() {
  if (platform() !== 'android' && platform() !== 'ios') return
  if (saved) {
    link.paired = true
    link.device = saved.pc
    loop()
  }
}

export async function scanAndPair() {
  link.error = ''
  link.busy = true
  try {
    const scanner = await import('@tauri-apps/plugin-barcode-scanner')
    const perm = await scanner.checkPermissions()
    if (perm !== 'granted' && (await scanner.requestPermissions()) !== 'granted') throw new Error(t('cameraDenied'))
    const res = await scanner.scan({ windowed: false, formats: [scanner.Format.QRCode] })
    await pairWith(res.content)
  } catch (e: any) {
    link.error = String(e?.message || e)
  } finally {
    link.busy = false
  }
}

export async function pairWith(url: string) {
  const u = new URL(url.replace('portalus://', 'http://x/'))
  const host = u.searchParams.get('h')
  const port = u.searchParams.get('p')
  const token = u.searchParams.get('t')
  if (!host || !port || !token) throw new Error(t('badQr'))
  const name = platform() === 'ios' ? 'iPhone' : 'Android'
  const r = await http({ url: `http://${host}:${port}/pair?t=${encodeURIComponent(token)}&name=${encodeURIComponent(name)}`, timeout: 8000 })
  if (r.status !== 200) throw new Error(t('pairFailed'))
  saved = { host, port, token, pc: JSON.parse(r.body).pc || 'PC' }
  localStorage.setItem('portalus.link', JSON.stringify(saved))
  link.paired = true
  link.device = saved.pc
  react('happy')
  loop()
}

function dropLink() {
  saved = null
  localStorage.removeItem('portalus.link')
  link.paired = false
  link.device = ''
  polling = false
  clearInterval(forwardTimer)
  forwardTimer = 0
}

export async function unpairMobile() {
  if (saved) await http({ url: `${base()}/unpair?t=${saved.token}`, method: 'POST', timeout: 4000 }).catch(() => {})
  dropLink()
}

async function loop() {
  if (polling) return
  polling = true
  if (platform() === 'android' && !forwardTimer) forwardTimer = window.setInterval(forward, 3000)
  let failures = 0
  while (polling && saved) {
    try {
      const r = await http({ url: `${base()}/inbox?t=${saved.token}`, timeout: 30000 })
      if (r.status === 401) {
        dropLink()
        break
      }
      failures = 0
      for (const cmd of JSON.parse(r.body).items || []) await handle(cmd)
    } catch {
      failures++
      await new Promise((res) => setTimeout(res, Math.min(30000, 2000 * failures)))
    }
  }
  polling = false
}

async function handle(cmd: any) {
  switch (cmd.type) {
    case 'unpair':
      dropLink()
      break
    case 'reply':
      await native('reply', { id: cmd.id, text: cmd.text }).catch(() => {})
      break
    case 'dismiss':
      await native('dismiss', { id: cmd.id }).catch(() => {})
      break
    case 'call':
      await native('call', { kind: cmd.action }).catch(() => {})
      break
    case 'file': {
      const entry = reactive({ name: cmd.name as string, size: cmd.size as number, dir: 'in' as const, state: 'progress' as 'progress' | 'done' | 'fail' })
      link.files.unshift(entry)
      try {
        const r = await httpBytes({ url: `${base()}/file?id=${cmd.id}&t=${saved!.token}`, timeout: 600000 })
        if (r.status !== 200) throw new Error(String(r.status))
        await native('saveFile', { name: cmd.name, base64: r.dataUrl.split(',')[1] })
        entry.state = 'done'
      } catch {
        entry.state = 'fail'
      }
      break
    }
  }
}

async function forward() {
  if (!saved) return
  const r = await native<{ items: any[] }>('notifications').catch(() => null)
  for (const n of r?.items || []) {
    const key = `${n.id}|${n.title}|${n.text}`
    if (sent.has(key)) continue
    sent.add(key)
    if (sent.size > 400) sent.delete(sent.values().next().value!)
    // Skip the backlog present at pairing time: only fresh notifications go to the PC.
    if (Date.now() - Number(n.time || 0) > 60000) continue
    http({
      url: `${base()}/notify?t=${saved.token}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: n.id, app: n.app, title: n.title, text: n.text, kind: n.kind, canReply: !!n.canReply }),
      timeout: 5000,
    }).catch(() => {})
  }
}

export async function sendFileFromPhone(file: File) {
  if (!saved) return
  const entry = reactive({ name: file.name, size: file.size, dir: 'out' as const, state: 'progress' as 'progress' | 'done' | 'fail' })
  link.files.unshift(entry)
  try {
    const data = new Uint8Array(await file.arrayBuffer())
    const r = await httpUpload({ url: `${base()}/upload?t=${saved.token}&name=${encodeURIComponent(file.name)}`, raw: true }, data)
    entry.state = r.status === 200 ? 'done' : 'fail'
  } catch {
    entry.state = 'fail'
  }
}
