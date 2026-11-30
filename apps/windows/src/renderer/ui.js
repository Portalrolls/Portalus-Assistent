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
  const node = $('#toast'); if (!node) return;
  node.textContent = message; node.className = 'toast ' + kind; node.hidden = false;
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
  if (!['timers', 'apps', 'processes', 'media', 'files', 'images', 'qr'].includes(tool)) return;
  selectTab('tools');
  document.querySelectorAll('[data-tool]').forEach(button => button.classList.toggle('selected', button.dataset.tool === tool));
  document.querySelectorAll('.tool-section').forEach(section => { section.hidden = section.id !== 'tool-' + tool; });
  document.dispatchEvent(new CustomEvent('portalus-tool', { detail: tool }));
}
export function setConnection(connected, detail) {
  $('#connection-dot').classList.toggle('connected', connected);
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
      const kind = document.createElement('small'); kind.textContent = item.kind === 'alarm' ? 'Будильник' : 'Таймер'; info.append(label, kind);
      const time = document.createElement('time'); time.dataset.reminderId = item.id; time.textContent = reminderTime(item);
      const cancel = document.createElement('button'); cancel.className = 'icon-button'; cancel.title = 'Отменить «' + item.label + '»'; cancel.setAttribute('aria-label', cancel.title); cancel.append(icon('close'));
      cancel.addEventListener('click', () => action(() => api('reminders.cancel', { id: item.id }), cancel));
      row.append(info, time, cancel); list.append(row);
    });
  }
}
function timerCard() {
  if (!state) return;
  const soonest = state.reminders.reduce((acc, row) => row.kind === 'timer' && (!acc || row.dueAt < acc.dueAt) ? row : acc, null);
  const badge = $('#timer-card-state'); const timeNode = $('#timer-card-time'); const label = $('#timer-card-label');
  if (!soonest) {
    timeNode.textContent = '00:00'; timeNode.classList.remove('running');
    label.hidden = true; badge.textContent = ''; return;
  }
  timeNode.textContent = reminderTime(soonest); timeNode.classList.add('running');
  label.textContent = soonest.label || 'Таймер идёт'; label.hidden = false; badge.textContent = '';
}
function weatherIcon(kind) {
  const node = $('#weather-icon');
  const name = { clear: 'sun', partly: 'cloud', cloud: 'cloud', rain: 'cloud', snow: 'cloud', storm: 'zap' }[kind] || 'cloud';
  node.replaceChildren(icon(name));
}
export function renderWeather(value) {
  if (!value) return;
  $('#weather-temp').textContent = value.temperature != null ? String(value.temperature) + '°' : '--°';
  $('#weather-text').textContent = value.text || '';
  const tooltip = [
    [value.city, value.country].filter(Boolean).join(', ') || '',
    value.text || '',
    value.min != null && value.max != null ? value.min + '…' + value.max + '°' : '',
    value.wind != null ? value.wind + ' км/ч' : ''
  ].filter(Boolean).join(' · ');
  const chip = $('#weather-card');
  chip.title = tooltip || 'Обновить погоду';
  chip.setAttribute('aria-label', 'Погода: ' + tooltip);
  $('#weather-city').textContent = value.city || '';
  $('#weather-minmax').textContent = value.min != null ? value.min + '° … ' + value.max + '°' : '';
  $('#weather-wind').textContent = value.wind != null ? value.wind + ' км/ч' : '';
  weatherIcon(value.kind);
}
export function applyTheme(prefs) {
  document.body.dataset.theme = prefs.theme;
  document.body.dataset.motion = prefs.reducedMotion ? 'calm' : prefs.motion;
  document.documentElement.style.setProperty('--accent', prefs.accent);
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
  $('#header-status').hidden = next.platform === 'win32';
  $('#header-status').textContent = 'Системные функции требуют Windows';
  const chatModelName = $('#chat-model-name');
  if (chatModelName) chatModelName.textContent = next.prefs.model || 'Модель';
  $('#workspace-path').textContent = next.workspace || 'Рабочая папка не выбрана.';
  const media = next.media || {};
  const track = media.available ? [media.title, media.artist].filter(Boolean).join(' · ') || 'Медиасессия Windows' : 'Ничего не играет';
  $('#media-track').textContent = track;
  $('#media-track-tool').textContent = media.available ? track : 'Медиасессия не найдена';
  $('#media-message').textContent = media.available ? (media.playing ? 'Играет сейчас' : 'На паузе') : 'Запустите музыку в любом приложении';
  $('#media-message-tool').textContent = next.mediaMessage;
  $('#media-toggle').disabled = !media.available;
  $('#media-toggle-tool').disabled = !media.available;
  $('#media-toggle-label').textContent = media.playing ? 'Пауза' : 'Играть';
  $('#media-toggle-icon').replaceChildren(icon(media.playing ? 'pause' : 'play'));
  $('#media-state').textContent = media.available ? (media.playing ? 'Играет' : 'Пауза') : '';
  $('#autostart').disabled = !next.capabilities.autostart;
  const browserRecognition = typeof window.SpeechRecognition !== 'undefined' || typeof window.webkitSpeechRecognition !== 'undefined';
  $('#listen').disabled = !(next.hasTranscription || browserRecognition);
  $('#speak-replies').disabled = !('speechSynthesis' in window);
  if ($('#pollinations-key-status')) $('#pollinations-key-status').textContent = next.hasPollinationsKey ? 'Ключ Pollinations сохранён в зашифрованном хранилище.' : 'Ключ Pollinations не задан.';
  $('#autostart-hint').textContent = next.capabilities.autostart ? 'Windows или администратор могут отключить автозапуск в настройках системы.' : 'Автозапуск доступен только после установки Windows-сборки.';
  $('#provider-ollama').hidden = next.prefs.provider !== 'ollama';
  $('#provider-api').hidden = next.prefs.provider !== 'openai';
  $('#api-key-status').textContent = next.hasApiKey
    ? 'Ключ сохранён в шифрованном хранилище Windows. Он не показывается и не попадает в файл настроек.'
    : 'Ключ не задан. Вставьте ключ и сохраните настройки, чтобы вызвать облачную модель.';
  $('#weather-city-input').placeholder = next.prefs.weatherCity;
  if (next.weather) renderWeather(next.weather);
  renderReminders();
  timerCard();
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
  timerCard();
}
function chime() {
  // Soft two-tone bell, WebAudio only, no files, 300 ms total.
  try {
    const context = new AudioContext();
    const now = context.currentTime;
    for (const [frequency, delay] of [[880, 0], [1174.7, .12]]) {
      const oscillator = context.createOscillator(); const gain = context.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + delay);
      gain.gain.linearRampToValueAtTime(.05, now + delay + .015);
      gain.gain.exponentialRampToValueAtTime(.0001, now + delay + .3);
      oscillator.connect(gain); gain.connect(context.destination);
      oscillator.start(now + delay); oscillator.stop(now + delay + .32);
    }
    setTimeout(() => context.close(), 700);
  } catch { /* System notification remains the primary alert. */ }
}
export function notifyReminder(item) {
  toast(item.label + (item.kind === 'alarm' ? ' · Наступило время' : ' · Таймер завершён'), 'alert');
  document.dispatchEvent(new CustomEvent('portalus-ring', { detail: item }));
  if (state?.prefs.reminderSound !== false) chime();
}
