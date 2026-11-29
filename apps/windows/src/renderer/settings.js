import { $, api, action, applyState, applyTheme, getState, setConnection, toast, renderWeather } from './ui.js';
let models = [];
function setModels(list, selected) {
  const select = $('#model'); select.replaceChildren();
  const empty = document.createElement('option'); empty.value = ''; empty.textContent = 'Не выбрана'; select.append(empty);
  const names = [...new Set([...list, ...(selected ? [selected] : [])])];
  names.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; select.append(option); });
  select.value = selected;
  document.dispatchEvent(new CustomEvent('portalus-models', { detail: { models: names, selected: selected || '' } }));
}
export function syncSettings(prefs) {
  document.querySelectorAll('[name="theme"]').forEach(input => { input.checked = input.value === prefs.theme; });
  document.querySelectorAll('[name="provider"]').forEach(input => { input.checked = input.value === prefs.provider; });
  $('#accent').value = prefs.accent;
  $('#glass').checked = prefs.glass;
  $('#neumorphism').checked = prefs.neumorphism;
  $('#reduced-motion').checked = prefs.reducedMotion;
  $('#motion').value = prefs.motion;
  $('#live-bars').checked = prefs.liveBars;
  $('#reminder-sound').checked = prefs.reminderSound;
  $('#hotbar').checked = prefs.hotbar;
  $('#hotbar-magnify').checked = prefs.hotbarMagnify;
  $('#autostart').checked = prefs.autostart;
  $('#shortcut').value = prefs.shortcut;
  $('#ollama-endpoint').value = prefs.ollamaEndpoint;
  $('#api-endpoint').value = prefs.apiEndpoint;
  $('#provider-ollama').hidden = prefs.provider !== 'ollama';
  $('#provider-api').hidden = prefs.provider !== 'openai';
  $('#image-endpoint').value = prefs.imageEndpoint;
  $('#speak-replies').checked = prefs.speakReplies;
  if (!$('#weather-city-input').value) $('#weather-city-input').value = prefs.weatherCity;
  setModels(models, prefs.model);
}
function readSettings() {
  return {
    theme: document.querySelector('[name="theme"]:checked').value,
    accent: $('#accent').value, glass: $('#glass').checked,
    neumorphism: $('#neumorphism').checked, reducedMotion: $('#reduced-motion').checked,
    motion: $('#motion').value, liveBars: $('#live-bars').checked, reminderSound: $('#reminder-sound').checked,
    hotbar: $('#hotbar').checked, hotbarMagnify: $('#hotbar-magnify').checked,
    weatherCity: $('#weather-city-input').value.trim() || getState()?.prefs?.weatherCity || 'Москва',
    autostart: $('#autostart').checked, shortcut: $('#shortcut').value,
    provider: document.querySelector('[name="provider"]:checked').value,
    ollamaEndpoint: $('#ollama-endpoint').value.trim(), apiEndpoint: $('#api-endpoint').value.trim(),
    model: $('#model').value,
    imageEndpoint: $('#image-endpoint').value.trim(), speakReplies: $('#speak-replies').checked,
    memory: getState()?.prefs?.memory || { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} }
  };
}
export async function checkConnection() {
  try {
    models = await api('ollama.models');
    const selected = getState().prefs.model;
    setModels(models, selected);
    setConnection(true, models.length ? models.length + ' доступных моделей' + (selected ? ' · ' + selected : ' · выберите модель в настройках') : 'Сервер работает, но моделей нет.');
    $('#models-status').textContent = models.length ? 'Найдено моделей: ' + models.length : 'Моделей нет. Для Ollama скачайте модель вручную, для API проверьте ключ и адрес.';
    return models;
  } catch (error) {
    setConnection(false, error.message); $('#models-status').textContent = error.message; throw error;
  }
}
export function setupSettings() {
  $('#settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const button = event.submitter;
    action(async () => {
      const next = await api('settings.save', readSettings());
      applyState(next); syncSettings(next.prefs);
      const key = $('#api-key').value.trim();
      if (key) {
        await api('api.key.set', { key });
        $('#api-key').value = '';
        toast('API-ключ сохранён в шифрованном хранилище');
      }
      toast('Настройки сохранены');
    }, button);
  });
  $('#api-key-clear').addEventListener('click', () => action(async () => {
    await api('api.key.clear');
    $('#api-key').value = '';
    toast('API-ключ удалён');
  }, $('#api-key-clear')));
  $('#weather-apply').addEventListener('click', () => action(async () => {
    const city = $('#weather-city-input').value.trim();
    if (!city) throw new Error('Введите название города.');
    const value = await api('weather.fetch', { city });
    const next = getState();
    if (next) { next.prefs.weatherCity = city; }
    renderWeather(value);
    toast('Погода для «' + value.city + '» обновлена');
  }, $('#weather-apply')));
  $('#load-models').addEventListener('click', () => action(async () => {
    // The changed endpoint must be validated/persisted before the native client uses it.
    const next = await api('settings.save', readSettings()); applyState(next); syncSettings(next.prefs);
    await checkConnection(); toast('Список моделей обновлён');
  }, $('#load-models')));
  $('#check-connection').addEventListener('click', () => action(checkConnection, $('#check-connection')));
  for (const selector of ['[name="theme"]', '[name="provider"]', '#accent', '#glass', '#neumorphism', '#reduced-motion', '#motion', '#live-bars', '#reminder-sound', '#hotbar-magnify']) {
    document.querySelectorAll(selector).forEach(input => input.addEventListener('input', () => {
      applyTheme(readSettings());
      if (input.name === 'provider') {
        $('#provider-ollama').hidden = input.value !== 'ollama';
        $('#provider-api').hidden = input.value !== 'openai';
      }
    }));
  }
  let backend = '';
  document.addEventListener('portalus-state', event => {
    const next = event.detail.prefs.provider + '|' + event.detail.prefs.ollamaEndpoint + '|' + event.detail.prefs.apiEndpoint + '|' + event.detail.prefs.model;
    if (backend && next !== backend) setConnection(false, 'Настройки изменены. Проверьте подключение.');
    backend = next;
  });
}
