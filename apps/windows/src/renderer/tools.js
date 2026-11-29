import { $, api, action, toast, getState } from './ui.js';
import { icon, applyIcons } from './icons.js';
import { qrDataUrl, wifiPayload } from './qr.js';

const value = name => $(`#${name}`).value;
const click = (name, callback) => $(`#${name}`).addEventListener('click', event => {
  action(callback, event.currentTarget);
});
const submit = (name, callback) => $(`#${name}`).addEventListener('submit', event => {
  event.preventDefault();
  action(callback, event.submitter);
});

// --- QR transfer -----------------------------------------------------------
let qrPayload = '';
function qrKind() { return value('qr-kind'); }
function renderQr() {
  const kind = qrKind();
  $('#qr-wifi-fields').hidden = kind !== 'wifi';
  $('#qr-extra').hidden = kind === 'wifi';
  let payload = '';
  if (kind === 'pair') payload = getState()?.pair?.link || '';
  else if (kind === 'text') payload = value('qr-text').trim();
  else payload = wifiPayload(value('qr-wifi-ssid'), value('qr-wifi-pass'));
  qrPayload = payload;
  const stage = $('#qr-image'); const status = $('#qr-status');
  $('#qr-open').hidden = true;
  if (!payload) {
    stage.hidden = true; stage.removeAttribute('src');
    status.textContent = kind === 'pair' ? 'Связка недоступна: ПК вне сети. Подключитесь к сети и откройте остров заново.'
      : kind === 'wifi' ? 'Введите имя сети и пароль.'
      : 'Введите текст или ссылку.';
    return;
  }
  try {
    stage.src = qrDataUrl(payload, { dark: '#111114', light: '#ffffff' });
    stage.hidden = false;
    const pair = getState()?.pair;
    status.textContent = kind === 'pair' && pair ? `Связка: устройство «${pair.device}», адрес ${pair.host}. Отсканируйте камерой телефона.`
      : 'Отсканируйте камерой телефона.';
    const isLink = /^https:\/\//i.test(payload);
    $('#qr-open').hidden = !isLink;
  } catch (error) {
    stage.hidden = true; status.textContent = error.message;
  }
}
function setupQr() {
  $('#qr-kind').addEventListener('change', renderQr);
  $('#qr-text').addEventListener('input', renderQr);
  $('#qr-wifi-ssid').addEventListener('input', renderQr);
  $('#qr-wifi-pass').addEventListener('input', renderQr);
  $('#qr-copy').addEventListener('click', () => action(async () => {
    if (!qrPayload) throw new Error('Пока нечего копировать.');
    await navigator.clipboard.writeText(qrPayload);
    toast('Содержимое скопировано');
  }, $('#qr-copy')));
  $('#qr-open').addEventListener('click', () => action(async () => {
    if (!/^https:\/\//i.test(qrPayload)) throw new Error('Открывать можно только HTTPS-ссылки.');
    await api('browser.open', { url: qrPayload });
  }, $('#qr-open')));
  renderQr();
}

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
    $('#process-status').textContent = `Найдено: ${list.length}. Защищённые процессы нельзя завершить.`;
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
    applyIcons($('#process-rows'));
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
    $('#device-list').replaceChildren(...devices.map(device => {
      const row = document.createElement('div');
      row.className = 'device-row';
      row.append(icon(device.kind === 'audioinput' ? 'mic' : 'headphones'), device.label || (device.kind === 'audioinput' ? 'Аудиовход' : 'Аудиовыход'));
      return row;
    }));
  }
  click('refresh-devices', refreshDevices);
  click('media-toggle-tool', async () => { await api('media.toggle'); toast('Состояние медиасессии обновлено'); });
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
  setupQr();
}
