import { $, api, action, applyState, applyTheme, getState, setConnection, toast } from './ui.js';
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
  $('#accent').value = prefs.accent;
  $('#glass').checked = prefs.glass;
  $('#neumorphism').checked = prefs.neumorphism;
  $('#reduced-motion').checked = prefs.reducedMotion;
  $('#autostart').checked = prefs.autostart;
  $('#shortcut').value = prefs.shortcut;
  $('#ollama-endpoint').value = prefs.ollamaEndpoint;
  $('#image-endpoint').value = prefs.imageEndpoint;
  $('#speak-replies').checked = prefs.speakReplies;
  setModels(models, prefs.model);
}
function readSettings() {
  return {
    theme: document.querySelector('[name="theme"]:checked').value,
    accent: $('#accent').value, glass: $('#glass').checked,
    neumorphism: $('#neumorphism').checked, reducedMotion: $('#reduced-motion').checked,
    autostart: $('#autostart').checked, shortcut: $('#shortcut').value,
    ollamaEndpoint: $('#ollama-endpoint').value.trim(), model: $('#model').value,
    imageEndpoint: $('#image-endpoint').value.trim(), speakReplies: $('#speak-replies').checked,
    memory: getState()?.prefs?.memory || { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} }
  };
}
export async function checkConnection() {
  try {
    models = await api('ollama.models');
    const selected = getState().prefs.model;
    setModels(models, selected);
    setConnection(true, models.length ? models.length + ' установленных моделей' + (selected ? ' · ' + selected : ' · выберите модель в настройках') : 'Сервер работает, но модели не установлены.');
    $('#models-status').textContent = models.length ? 'Найдено моделей: ' + models.length : 'Моделей нет. Скачайте модель через Ollama вручную.';
    return models;
  } catch (error) {
    setConnection(false, error.message); $('#models-status').textContent = error.message; throw error;
  }
}
export function setupSettings() {
  $('#settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const button = event.submitter;
    action(async () => { const next = await api('settings.save', readSettings()); applyState(next); syncSettings(next.prefs); toast('Настройки сохранены'); }, button);
  });
  $('#load-models').addEventListener('click', () => action(async () => {
    // The changed endpoint must be validated/persisted before the native client uses it.
    const next = await api('settings.save', readSettings()); applyState(next); syncSettings(next.prefs);
    await checkConnection(); toast('Список моделей обновлён');
  }, $('#load-models')));
  $('#check-connection').addEventListener('click', () => action(checkConnection, $('#check-connection')));
  for (const selector of ['[name="theme"]', '#accent', '#glass', '#neumorphism', '#reduced-motion']) {
    document.querySelectorAll(selector).forEach(input => input.addEventListener('input', () => applyTheme(readSettings())));
  }
  let backend = '';
  document.addEventListener('portalus-state', event => {
    const next = event.detail.prefs.ollamaEndpoint + '|' + event.detail.prefs.model;
    if (backend && next !== backend) setConnection(false, 'Настройки изменены. Проверьте подключение.');
    backend = next;
  });
}
