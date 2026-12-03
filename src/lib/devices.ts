// Privacy indicators and audio devices: mic/camera in use (Windows), headphones (Android).
import { reactive } from 'vue'
import { tryCall, native, isWindows, platform } from './bridge'
import { pushActivity } from './activity'
import { t } from './i18n'
import { capsChanged } from './events'
import { settings } from './settings'

export const devices = reactive({ mic: false, camera: false, capsLock: false, layout: '', headphones: '' })
let timer = 0
let paused = false

async function poll() {
  if (isWindows()) {
    const d = await tryCall<{ mic_in_use: boolean; camera_in_use: boolean; caps_lock: boolean; layout: string }>('sys_devices')
    if (d) {
      if (d.caps_lock !== devices.capsLock && timer) capsChanged(d.caps_lock)
      devices.mic = d.mic_in_use
      devices.camera = d.camera_in_use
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
