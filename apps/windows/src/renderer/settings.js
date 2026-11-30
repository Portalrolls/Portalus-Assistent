import { API_PROVIDER_PRESETS } from './api-providers.js';
import { $, api, action, applyState, applyTheme, getState, setConnection, toast, renderWeather } from './ui.js';

let models = [];
// Fields the user touched but that are not saved yet. State ticks (media poll
// every 2 s) must never wipe them, and they auto-save shortly after editing.
const dirty = new Set();
let saveTimer = null;
let saving = false;

function setModels(list, selected, visionSelected = '') {
  const select = $('#model'); select.replaceChildren();
  const empty = document.createElement('option'); empty.value = ''; empty.textContent = 'Не выбрана'; select.append(empty);
  const names = [...new Set([...list, ...(selected ? [selected] : [])])];
  names.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; select.append(option); });
  select.value = selected;
  const vision = $('#vision-model');
  if (vision) {
    vision.replaceChildren();
    const automatic = document.createElement('option'); automatic.value = ''; automatic.textContent = 'Использовать модель чата'; vision.append(automatic);
    names.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; vision.append(option); });
    vision.value = visionSelected || '';
  }
  document.dispatchEvent(new CustomEvent('portalus-models', { detail: { models: names, selected: selected || '' } }));
}

const CONTROL_SELECTORS = ['[name="theme"]', '[name="provider"]', '#accent', '#glass', '#neumorphism', '#reduced-motion', '#motion', '#live-bars', '#reminder-sound', '#hotbar', '#hotbar-magnify', '#auto-hide', '#autostart', '#shortcut', '#ollama-endpoint', '#api-endpoint', '#api-provider', '#image-provider', '#image-endpoint', '#model', '#vision-model', '#speak-replies', '#weather-city-input'];

function isProtected(input) {
  // Being edited right now, or holding unsaved changes: leave it alone.
  return dirty.has(input) || input === document.activeElement || input.contains?.(document.activeElement);
}

export function syncSettings(prefs) {
  if (!dirty.has($('#accent')) && document.activeElement !== $('#accent')) $('#accent').value = prefs.accent;
  document.querySelectorAll('[name="theme"]').forEach(input => { if (!isProtected(input)) input.checked = input.value === prefs.theme; });
  document.querySelectorAll('[name="provider"]').forEach(input => { if (!isProtected(input)) input.checked = input.value === prefs.provider; });
  for (const [id, value] of [['glass', prefs.glass], ['neumorphism', prefs.neumorphism], ['reduced-motion', prefs.reducedMotion],
    ['live-bars', prefs.liveBars], ['reminder-sound', prefs.reminderSound], ['hotbar', prefs.hotbar], ['hotbar-magnify', prefs.hotbarMagnify],
    ['autostart', prefs.autostart], ['auto-hide', prefs.autoHide], ['speak-replies', prefs.speakReplies]]) {
    const input = $('#' + id); if (input && !isProtected(input)) input.checked = value;
  }
  if ($('#api-provider') && !isProtected($('#api-provider'))) $('#api-provider').value = prefs.apiProvider || 'glm';
  if ($('#image-provider') && !isProtected($('#image-provider'))) $('#image-provider').value = prefs.imageProvider || 'pollinations';
  $('#pollinations-settings').hidden = (prefs.imageProvider || 'pollinations') !== 'pollinations';
  $('#automatic1111-settings').hidden = (prefs.imageProvider || 'pollinations') !== 'automatic1111';
  for (const [id, value] of [['motion', prefs.motion], ['shortcut', prefs.shortcut], ['ollama-endpoint', prefs.ollamaEndpoint],
    ['api-endpoint', prefs.apiEndpoint], ['image-endpoint', prefs.imageEndpoint], ['model', prefs.model], ['vision-model', prefs.visionModel || '']]) {
    const input = $('#' + id); if (input && !isProtected(input)) input.value = value;
  }
  const city = $('#weather-city-input');
  if (!city.value && !isProtected(city)) city.value = prefs.weatherCity;
  $('#provider-ollama').hidden = prefs.provider !== 'ollama';
  $('#provider-api').hidden = prefs.provider !== 'openai';
  setModels(models, prefs.model, prefs.visionModel || '');
}

function readSettings() {
  const prefs = getState()?.prefs || {};
  const theme = document.querySelector('[name="theme"]:checked');
  const provider = document.querySelector('[name="provider"]:checked');
  return {
    theme: theme ? theme.value : prefs.theme || 'black',
    accent: $('#accent').value, glass: $('#glass').checked,
    neumorphism: $('#neumorphism').checked, reducedMotion: $('#reduced-motion').checked,
    motion: $('#motion').value, liveBars: $('#live-bars').checked, reminderSound: $('#reminder-sound').checked,
    hotbar: $('#hotbar').checked, hotbarMagnify: $('#hotbar-magnify').checked,
    weatherCity: $('#weather-city-input').value.trim() || prefs.weatherCity || 'Москва',
    autostart: $('#autostart').checked, autoHide: $('#auto-hide').checked, shortcut: $('#shortcut').value,
    provider: provider ? provider.value : prefs.provider || 'ollama',
    apiProvider: $('#api-provider').value || prefs.apiProvider || 'glm',
    imageProvider: $('#image-provider').value || prefs.imageProvider || 'pollinations',
    ollamaEndpoint: $('#ollama-endpoint').value.trim(), apiEndpoint: $('#api-endpoint').value.trim(),
    model: $('#model').value, visionModel: $('#vision-model')?.value || '',
    imageEndpoint: $('#image-endpoint').value.trim(), speakReplies: $('#speak-replies').checked,
    memory: prefs.memory || { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} }
  };
}

export async function checkConnection() {
  try {
    models = await api('ollama.models');
    const selected = getState().prefs.model;
    setModels(models, selected, getState().prefs.visionModel || '');
    setConnection(true, models.length ? models.length + ' доступных моделей' + (selected ? ' · ' + selected : ' · выберите модель в настройках') : 'Сервер работает, но моделей нет.');
    $('#models-status').textContent = models.length ? 'Найдено моделей: ' + models.length : 'Моделей нет. Для Ollama скачайте модель вручную, для API проверьте ключ и адрес.';
    return models;
  } catch (error) {
    setConnection(false, error.message); $('#models-status').textContent = error.message; throw error;
  }
}

// Debounced auto-save: edits survive cursor moves, tab switches and state ticks.
async function flushSettings() {
  if (saving || !dirty.size || !window.portalus) return;
  saving = true;
  const saved = [...dirty];
  try {
    const next = await api('settings.save', readSettings());
    applyState(next); syncSettings(next.prefs);
    saved.forEach(key => dirty.delete(key));
  } catch (error) {
    toast(error.message, 'error');
  } finally { saving = false; }
}

function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(flushSettings, 700); }

// API key: saved to the encrypted store separately, never through preferences.
async function submitApiKey(input) {
  const key = input.value.trim();
  if (!key) return;
  await action(async () => {
    await api('api.key.set', { key });
    input.value = '';
    const state = await api('state'); applyState(state);
    toast('API-ключ сохранён в шифрованном хранилище');
  });
}

export function setupSettings() {
  $('#settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const button = event.submitter;
    action(async () => {
      const next = await api('settings.save', readSettings());
      dirty.clear(); clearTimeout(saveTimer);
      applyState(next); syncSettings(next.prefs);
      await submitApiKey($('#api-key'));
      toast('Настройки сохранены');
    }, button);
  });
  $('#api-key').addEventListener('change', () => submitApiKey($('#api-key')));
  $('#pollinations-key').addEventListener('change', () => action(async () => {
    const key = $('#pollinations-key').value.trim(); if (!key) return;
    await api('api.key.set', { key, providerId: 'pollinations' });
    $('#pollinations-key').value = ''; const state = await api('state'); applyState(state); toast('Pollinations API-ключ сохранён.');
  }, $('#pollinations-key')));
  $('#pollinations-key-clear').addEventListener('click', () => action(async () => {
    await api('api.key.clear', { providerId: 'pollinations' }); const state = await api('state'); applyState(state); toast('Pollinations API-ключ удалён.');
  }, $('#pollinations-key-clear')));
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
    if (next) { next.prefs.weatherCity = city; dirty.delete($('#weather-city-input')); }
    renderWeather(value);
    toast('Погода для «' + value.city + '» обновлена');
  }, $('#weather-apply')));
  $('#load-models').addEventListener('click', () => action(async () => {
    // The changed endpoint must be validated/persisted before the native client uses it.
    const next = await api('settings.save', readSettings());
    dirty.clear(); applyState(next); syncSettings(next.prefs);
    await checkConnection(); toast('Список моделей обновлён');
  }, $('#load-models')));
  $('#check-connection').addEventListener('click', () => action(checkConnection, $('#check-connection')));

  for (const selector of CONTROL_SELECTORS) {
    document.querySelectorAll(selector).forEach(input => {
      const onChange = () => {
        dirty.add(input);
        applyTheme(readSettings());
        if (input.id === 'image-provider') {
          $('#pollinations-settings').hidden = input.value !== 'pollinations';
          $('#automatic1111-settings').hidden = input.value !== 'automatic1111';
        }
        if (input.id === 'api-provider') {
          const preset = API_PROVIDER_PRESETS[input.value];
          if (preset?.endpoint) { $('#api-endpoint').value = preset.endpoint; dirty.add($('#api-endpoint')); }
          $('#model').value = ''; dirty.add($('#model'));
        }
        if (input.name === 'provider') {
          $('#provider-ollama').hidden = input.value !== 'ollama';
          $('#provider-api').hidden = input.value !== 'openai';
        }
        scheduleSave();
      };
      input.addEventListener('input', onChange);
      input.addEventListener('change', onChange);
      // Leaving the page or the app must not lose an unsaved edit.
      input.addEventListener('blur', () => { if (dirty.has(input)) scheduleSave(); });
    });
  }
  document.addEventListener('portalus-tab', () => { if (dirty.size) scheduleSave(); });
  window.addEventListener('beforeunload', () => { if (dirty.size) flushSettings(); });

  let backend = '';
  document.addEventListener('portalus-state', event => {
    const next = event.detail.prefs.provider + '|' + event.detail.prefs.ollamaEndpoint + '|' + event.detail.prefs.apiEndpoint + '|' + event.detail.prefs.model;
    if (backend && next !== backend) setConnection(false, 'Настройки изменены. Проверьте подключение.');
    backend = next;
  });
}
