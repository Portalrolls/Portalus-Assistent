import { icon } from './icons.js';
export const $ = selector => document.querySelector(selector);
let state = null;
let toastTimer;
export const getState = () => state;
export async function api(action, data = {}) {
  if (!window.portalus) throw new Error('Запустите приложение через Electron, не как веб-страницу.');
  return window.portalus.request(action, data);
}
export function toast(message, kind = '') {
  const node = $('#toast'); node.textContent = message; node.className = 'toast ' + kind; node.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { node.hidden = true; }, kind === 'error' ? 6500 : 4200);
}
export async function action(callback, button) {
  const disabled = button?.disabled;
  if (button) button.disabled = true;
  try { return await callback(); }
  catch (error) { toast(error.message || 'Операция не выполнена.', 'error'); return undefined; }
  finally { if (button) button.disabled = !!disabled; }
}
export function selectTab(tab) {
  if (!['home', 'chat', 'tools', 'settings'].includes(tab)) return;
  document.querySelectorAll('[data-tab]').forEach(button => {
    const active = button.dataset.tab === tab; button.classList.toggle('selected', active); button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== 'view-' + tab; });
  document.dispatchEvent(new CustomEvent('portalus-tab', { detail: tab }));
}
export function selectTool(tool) {
  if (!['timers', 'apps', 'processes', 'media', 'files', 'images'].includes(tool)) return;
  selectTab('tools');
  document.querySelectorAll('[data-tool]').forEach(button => button.classList.toggle('selected', button.dataset.tool === tool));
  document.querySelectorAll('.tool-section').forEach(section => { section.hidden = section.id !== 'tool-' + tool; });
  document.dispatchEvent(new CustomEvent('portalus-tool', { detail: tool }));
}
export function setConnection(connected, detail) {
  $('#connection-dot').classList.toggle('connected', connected);
  $('#compact-dot').classList.toggle('connected', connected);
  $('#connection-title').textContent = connected ? 'Сервер модели доступен' : 'Модель не подключена';
  $('#connection-detail').textContent = detail;
}
function reminderTime(item) {
  if (item.kind === 'alarm') return new Date(item.dueAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const seconds = Math.max(0, Math.ceil((item.dueAt - Date.now()) / 1000));
  const hours = Math.floor(seconds / 3600);
  return (hours ? String(hours).padStart(2, '0') + ':' : '') + String(Math.floor(seconds % 3600 / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
function renderReminders() {
  for (const selector of ['#home-reminders', '#tool-reminders']) {
    const list = $(selector); list.replaceChildren();
    if (!state.reminders.length) {
      const empty = document.createElement('p'); empty.className = 'empty-state'; empty.textContent = 'Нет активных напоминаний'; list.append(empty); continue;
    }
    state.reminders.forEach(item => {
      const row = document.createElement('div'); row.className = 'reminder-row';
      row.append(icon(item.kind === 'alarm' ? 'bell' : 'clock'));
      const info = document.createElement('div'); const label = document.createElement('strong'); label.textContent = item.label;
      const kind = document.createElement('small'); kind.textContent = item.kind === 'alarm' ? 'Одноразовый будильник' : 'Таймер'; info.append(label, kind);
      const time = document.createElement('time'); time.dataset.reminderId = item.id; time.textContent = reminderTime(item);
      const cancel = document.createElement('button'); cancel.className = 'icon-button'; cancel.title = 'Отменить «' + item.label + '»'; cancel.setAttribute('aria-label', cancel.title); cancel.append(icon('close'));
      cancel.addEventListener('click', () => action(() => api('reminders.cancel', { id: item.id }), cancel));
      row.append(info, time, cancel); list.append(row);
    });
  }
}
export function applyTheme(prefs) {
  document.body.dataset.theme = prefs.theme;
  document.documentElement.style.setProperty('--accent', prefs.accent);
  // Accent foreground stays readable even with a dark user-selected color.
  const rgb = [1, 3, 5].map(offset => parseInt(prefs.accent.slice(offset, offset + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const luminance = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  document.documentElement.style.setProperty('--accent-ink', luminance > .18 ? '#19131f' : '#ffffff');
  document.body.classList.toggle('glass', prefs.glass);
  document.body.classList.toggle('neumorphism', prefs.neumorphism);
  document.body.classList.toggle('reduced-motion', prefs.reducedMotion);
}
export function applyState(next) {
  state = next;
  applyTheme(next.prefs);
  $('#island').classList.toggle('expanded', next.expanded);
  $('#compact').hidden = next.expanded;
  $('#panel').hidden = !next.expanded;
  $('#footer-shortcut').textContent = next.shortcutStatus;
  $('#header-status').textContent = next.platform === 'win32' ? 'Локальный помощник · Windows' : 'Системные функции требуют Windows';
  $('#chat-model').textContent = next.prefs.model || 'Модель не выбрана';
  $('#workspace-path').textContent = next.workspace || 'Рабочая папка не выбрана.';
  $('#media-message').textContent = next.mediaMessage;
  const media = next.media || {};
  $('#media-track').textContent = media.available ? [media.title, media.artist].filter(Boolean).join(' · ') || 'Медиасессия Windows' : 'Медиасессия не найдена';
  $('#media-toggle').disabled = !media.available;
  $('#media-toggle-label').textContent = media.playing ? 'Пауза' : 'Играть';
  $('#autostart').disabled = !next.capabilities.autostart;
  $('#listen').disabled = !next.capabilities.voice;
  $('#speak-replies').disabled = !next.capabilities.voice;
  $('#autostart-hint').textContent = next.capabilities.autostart ? 'Windows или администратор могут отключить автозапуск в настройках системы.' : 'Автозапуск доступен только после установки Windows-сборки.';
  $('#provider-ollama').hidden = next.prefs.provider !== 'ollama';
  $('#provider-api').hidden = next.prefs.provider !== 'openai';
  $('#api-key-status').textContent = next.hasApiKey
    ? 'Ключ сохранён в шифрованном хранилище Windows. Он не показывается и не попадает в файл настроек.'
    : 'Ключ не задан. Вставьте ключ и сохраните настройки, чтобы вызвать облачную модель.';
  renderReminders();
  document.dispatchEvent(new CustomEvent('portalus-state', { detail: next }));
}
export function tickClock() {
  const now = new Date();
  const time = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  $('#compact-clock').textContent = time;
  $('#home-clock').firstChild.nodeValue = time;
  $('#clock-seconds').textContent = ':' + String(now.getSeconds()).padStart(2, '0');
  $('#home-date').textContent = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  if (state) document.querySelectorAll('[data-reminder-id]').forEach(node => {
    const item = state.reminders.find(row => row.id === node.dataset.reminderId);
    if (item) node.textContent = reminderTime(item);
  });
}
export function notifyReminder(item) {
  toast(item.label + (item.kind === 'alarm' ? ' · Наступило время' : ' · Таймер завершён'), 'alert');
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator(); const gain = context.createGain();
    oscillator.frequency.value = 660; gain.gain.value = .035;
    oscillator.connect(gain); gain.connect(context.destination); oscillator.start();
    oscillator.stop(context.currentTime + .28); oscillator.onended = () => context.close();
  } catch { /* Windows notification remains the primary alert. */ }
}
