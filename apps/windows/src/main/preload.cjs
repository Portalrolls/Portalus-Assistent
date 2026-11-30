'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const actions = new Set(['state', 'toggle', 'hide', 'voice.call.state', 'cursor.control.set', 'cursor.perform', 'compact.chat.open', 'compact.chat.close', 'compact.tools.toggle', 'settings.save', 'apps.launch', 'folder.open', 'processes.list', 'processes.terminate', 'timers.add', 'alarms.add', 'reminders.cancel', 'media.snapshot', 'media.toggle', 'media.next', 'media.prev', 'ollama.models', 'chat.send', 'chat.clear', 'voice.speak', 'voice.listen', 'voice.transcribe', 'screen.capture', 'browser.open', 'browser.read', 'image.generate', 'workspace.choose', 'file.attach', 'file.create', 'site.create', 'external.open', 'api.key.set', 'api.key.clear', 'weather.fetch', 'pair.info']);
contextBridge.exposeInMainWorld('portalus', Object.freeze({
  request: async (action, data = {}) => {
    if (!actions.has(action)) throw new Error('Операция не разрешена.');
    const result = await ipcRenderer.invoke('portalus:request', { action, data });
    if (!result || !result.ok) throw new Error(result?.error || 'Операция не выполнена.');
    return result.value;
  },
  onState: callback => {
    if (typeof callback !== 'function') throw new Error('Ожидался обработчик.');
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('portalus:state', listener);
    return () => ipcRenderer.removeListener('portalus:state', listener);
  },
  onReminder: callback => {
    if (typeof callback !== 'function') throw new Error('Ожидался обработчик.');
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('portalus:reminder', listener);
    return () => ipcRenderer.removeListener('portalus:reminder', listener);
  }
}));
