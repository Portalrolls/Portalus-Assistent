import { $, api, action, toast } from './ui.js';
import { icon } from './icons.js';

const value = name => $(`#${name}`).value;
const click = (name, callback) => $(`#${name}`).addEventListener('click', event => {
  action(callback, event.currentTarget);
});
const submit = (name, callback) => $(`#${name}`).addEventListener('submit', event => {
  event.preventDefault();
  action(callback, event.submitter);
});

export function setupTools() {
  submit('timer-form', async () => {
    await api('timers.add', { seconds: Math.round(Number(value('timer-minutes')) * 60), label: value('timer-label') });
    toast('Таймер запущен');
  });
  submit('alarm-form', async () => {
    await api('alarms.add', { time: value('alarm-time'), label: value('alarm-label') });
    toast('Будильник установлен');
  });
  for (const [id, name, glyph] of [
    ['notepad', 'Блокнот', 'file'], ['calculator', 'Калькулятор', 'calculator'],
    ['explorer', 'Проводник', 'folder'], ['settings', 'Параметры Windows', 'settings']
  ]) {
    const button = document.createElement('button');
    button.className = 'app-launch';
    button.append(icon(glyph), name);
    button.addEventListener('click', () => action(() => api('apps.launch', { id }), button));
    $('#apps-list').append(button);
  }

  let processes = [];
  function renderProcesses() {
    const query = value('process-filter').trim().toLowerCase();
    const list = processes.filter(p => `${p.name} ${p.pid}`.toLowerCase().includes(query));
    $('#process-status').textContent = `Найдено: ${list.length}`;
    $('#process-rows').replaceChildren(...list.map(p => {
      const row = document.createElement('tr');
      row.insertCell().textContent = `${p.name} · ${p.pid}`;
      row.insertCell().textContent = p.memoryMB == null ? '—' : `${Math.round(p.memoryMB)} МБ`;
      row.insertCell().textContent = p.cpuSeconds?.toFixed(1) ?? '—';
      if (p.canTerminate) {
        const button = document.createElement('button');
        button.title = `Завершить ${p.name}`;
        button.setAttribute('aria-label', button.title);
        button.append(icon('close'));
        button.addEventListener('click', () => action(async () => {
          if ((await api('processes.terminate', { pid: p.pid, started: p.started })).ok) await refreshProcesses();
        }, button));
        row.insertCell().append(button);
      } else row.insertCell();
      return row;
    }));
  }
  async function refreshProcesses() { processes = await api('processes.list'); renderProcesses(); }
  click('refresh-processes', refreshProcesses);
  $('#process-filter').addEventListener('input', renderProcesses);
  document.addEventListener('portalus-state', event => {
    $('#refresh-processes').disabled = !event.detail.capabilities.processes;
    $('#open-sound-settings').disabled = event.detail.platform !== 'win32';
  });

  async function refreshDevices() {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind !== 'videoinput');
    $('#device-status').textContent = devices.length ? `Аудиоустройств: ${devices.length}` : 'Аудиоустройства не найдены.';
    $('#device-list').replaceChildren(...devices.map(device => {
      const row = document.createElement('div');
      row.className = 'device-row';
      row.append(icon(device.kind === 'audioinput' ? 'mic' : 'headphones'), device.label || (device.kind === 'audioinput' ? 'Аудиовход' : 'Аудиовыход'));
      return row;
    }));
  }
  click('refresh-devices', refreshDevices);
  click('media-toggle', async () => { await api('media.toggle'); toast('Состояние медиасессии обновлено'); });
  click('grant-mic', async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try { await refreshDevices(); } finally { stream.getTracks().forEach(track => track.stop()); }
  });
  click('open-sound-settings', () => api('apps.launch', { id: 'settings' }));

  click('choose-workspace', async () => {
    const result = await api('workspace.choose');
    if (result.path) toast('Рабочая папка выбрана');
  });
  $('#file-kind').addEventListener('change', () => { $('#site-title-row').hidden = value('file-kind') !== 'site'; });
  submit('file-form', async () => {
    const data = { name: value('file-name'), content: value('file-content') };
    const result = value('file-kind') === 'site'
      ? await api('site.create', { ...data, title: value('site-title') })
      : await api('file.create', data);
    if (!result.cancelled) toast('Сохранено');
  });
  submit('image-form', async () => {
    const result = await api('image.generate', { prompt: value('image-prompt') });
    const image = document.createElement('img');
    image.alt = 'Локально созданное изображение';
    image.src = result.dataUrl;
    $('#image-result').replaceChildren(image);
  });
}
