import { $, api, action, renderWeather, toast, selectTool, selectTab } from './ui.js';
import { applyIcons } from './icons.js';

// In-panel accelerators shown in the shortcut grid; work while the panel is open.
const SHORTCUTS = [
  { id: 'chat', label: 'Помощник', glyph: 'chat', chord: 'Ctrl+Alt+C' },
  { id: 'timers', label: 'Таймер', glyph: 'clock', chord: 'Ctrl+Alt+T' },
  { id: 'alarm', label: 'Будильник', glyph: 'bell', chord: 'Ctrl+Alt+B' },
  { id: 'media', label: 'Аудио', glyph: 'headphones', chord: 'Ctrl+Alt+U' },
  { id: 'qr', label: 'QR', glyph: 'qr', chord: 'Ctrl+Alt+Q' },
  { id: 'files', label: 'Файлы', glyph: 'file', chord: 'Ctrl+Alt+F' },
  { id: 'apps', label: 'Приложения', glyph: 'apps', chord: 'Ctrl+Alt+A' },
  { id: 'processes', label: 'Процессы', glyph: 'process', chord: 'Ctrl+Alt+P' }
];

function renderShortcuts() {
  const grid = $('#home-shortcuts'); grid.replaceChildren();
  for (const item of SHORTCUTS) {
    const button = document.createElement('button');
    button.className = 'shortcut-tile';
    button.title = item.chord;
    const glyph = document.createElement('span'); glyph.dataset.icon = item.glyph;
    const label = document.createElement('strong'); label.textContent = item.label;
    const key = document.createElement('small'); key.textContent = item.chord;
    button.append(glyph, label, key);
    button.addEventListener('click', () => {
      if (item.id === 'alarm') { selectTool('timers'); $('#alarm-time').focus(); return; }
      if (['chat'].includes(item.id)) { selectTab(item.id); return; }
      selectTool(item.id);
    });
    grid.append(button);
  }
  applyIcons(grid);
}

export function setupHome() {
  renderShortcuts();
  $('#media-toggle').addEventListener('click', () => action(async () => { await api('media.toggle'); toast('Состояние медиасессии обновлено'); }, $('#media-toggle')));
  $('#media-prev').addEventListener('click', () => action(() => api('media.prev'), $('#media-prev')));
  $('#media-next').addEventListener('click', () => action(() => api('media.next'), $('#media-next')));
  document.querySelectorAll('.timer-quick').forEach(button => button.addEventListener('click', () => action(async () => {
    const seconds = Number(button.dataset.seconds);
    await api('timers.add', { seconds, label: seconds === 1500 ? 'Фокус' : 'Таймер' });
    toast('Таймер ' + Math.round(seconds / 60) + ' мин запущен');
  }, button)));
  // Weather: cached value from state first, live fetch right after.
  document.addEventListener('portalus-state', event => { if (event.detail.weather) renderWeather(event.detail.weather); });
  $('#weather-card').addEventListener('click', () => action(async () => {
    $('#weather-text').textContent = 'Обновляю…';
    const value = await api('weather.fetch');
    renderWeather(value);
  }, $('#weather-card')));
  action(async () => {
    if (!window.portalus) return;
    const value = await api('weather.fetch').catch(() => null);
    if (value) renderWeather(value);
    else { $('#weather-text').textContent = 'Погода недоступна'; $('#weather-temp').textContent = '--°'; }
  });
}
