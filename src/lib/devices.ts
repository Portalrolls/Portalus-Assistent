// Privacy indicators and audio devices: mic/camera in use (Windows), headphones (Android).
import { reactive } from 'vue'
import { tryCall, native, isWindows, platform } from './bridge'
import { pushActivity } from './activity'
import { t } from './i18n'
import { capsChanged } from './events'
import { settings } from './settings'

export const devices = reactive({ mic: false, camera: false, micApp: '', cameraApp: '', micPath: '', cameraPath: '', call: '', callSince: 0, capsLock: false, layout: '', headphones: '' })
let timer = 0
let paused = false

async function poll() {
  if (isWindows()) {
    const d = await tryCall<{ mic_in_use: boolean; camera_in_use: boolean; mic_app: string; camera_app: string; mic_path?: string; camera_path?: string; call: string; caps_lock: boolean; layout: string }>('sys_devices')
    if (d) {
      if (d.caps_lock !== devices.capsLock && timer) capsChanged(d.caps_lock)
      devices.mic = d.mic_in_use
      devices.camera = d.camera_in_use
      devices.micApp = d.mic_app
      devices.cameraApp = d.camera_app
      devices.micPath = d.mic_path || ''
      devices.cameraPath = d.camera_path || ''
      if (d.call !== devices.call) {
        devices.callSince = d.call ? Date.now() : 0
        if (d.call && timer && settings.activities.calls) pushActivity({ id: 'pc-call', kind: 'info', state: 'done', title: t('callOnPc'), detail: d.call, ttl: 4000 })
      }
      devices.call = d.call
      devices.capsLock = d.caps_lock
      devices.layout = d.layout
    }
  } else if (platform() === 'android') {
    const r = await native<{ items: { name: string; type: string }[] }>('audioDevices').catch(() => null)
    const hp = r?.items.find((x) => /headphone|headset|bluetooth|usb/i.test(x.type))?.name || ''
    if (hp !== devices.headphones && timer && settings.activities.headphones) pushActivity({ id: 'hp', kind: 'info', state: 'done', title: hp ? t('headphonesOn') : t('headphonesOff'), detail: hp })
    devices.headphones = hp
  }
  timer = window.setTimeout(poll, paused ? 15000 : 2500)
}

export function startDevices() {
  if (!timer) poll()
}

export function setDevicesPaused(p: boolean) {
  paused = p
}
