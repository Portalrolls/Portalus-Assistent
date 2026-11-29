import { $, api, action, applyState, getState, toast, selectTab } from './ui.js';
import { icon } from './icons.js';
let busy = false;
let chatEpoch = 0;
let lastBackend = '';
function compactSay(text) {
  document.dispatchEvent(new CustomEvent('portalus-compact-message', { detail: { text } }));
}
function escapeHtml(text) { return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function modelInitials(name) {
  const value = String(name || '').toLowerCase();
  if (!value) return '—';
  const known = [['deepseek', 'DS'], ['mistral', 'MI'], ['qwen', 'QW'], ['llama', 'LL'], ['gemma', 'GE'], ['phi', 'PH'], ['command', 'CO'], ['glm', 'GL'], ['gpt', 'GPT']];
  return (known.find(([key]) => value.includes(key))?.[1] || value.split(/[-_:./]/)[0].slice(0, 3)).toUpperCase();
}
function renderRich(content, text) {
  content.replaceChildren();
  const lines = String(text || '').split('\n');
  let index = 0;
  while (index < lines.length) {
    if (lines[index].trim().startsWith('```')) {
      const language = lines[index].trim().slice(3) || 'code'; index += 1; const code = [];
      while (index < lines.length && !lines[index].trim().startsWith('```')) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      const pre = document.createElement('pre'); pre.className = 'code-block';
      const label = document.createElement('small'); label.textContent = language; pre.append(label);
      const codeNode = document.createElement('code'); codeNode.innerHTML = escapeHtml(code.join('\n')).replace(/(\/\/.*|#.*)$/gm, '<span class="code-comment">$1</span>').replace(/\b(const|let|function|return|import|from|class|async|await|if|else)\b/g, '<span class="code-keyword">$1</span>');
      pre.append(codeNode); content.append(pre); continue;
    }
    if (lines[index].includes('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[index + 1])) {
      const table = document.createElement('table'); table.className = 'response-table';
      const parseRow = line => line.split('|').map(cell => cell.trim()).filter(Boolean);
      const head = document.createElement('thead'); const row = document.createElement('tr');
      parseRow(lines[index++]).forEach(cell => { const th = document.createElement('th'); th.textContent = cell; row.append(th); }); head.append(row); table.append(head); index += 1;
      const body = document.createElement('tbody');
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) { const tr = document.createElement('tr'); parseRow(lines[index++]).forEach(cell => { const td = document.createElement('td'); td.textContent = cell; tr.append(td); }); body.append(tr); }
      table.append(body); content.append(table); continue;
    }
    const paragraph = document.createElement('p'); paragraph.textContent = lines[index++]; content.append(paragraph);
  }
}
let modelList = [];
function setChatModels(models, selected) {
  modelList = [...new Set([...(models || []), ...(selected ? [selected] : [])])];
  $('#chat-model-mark').textContent = modelInitials(selected);
  $('#chat-model-name').textContent = selected || 'Модель';
  renderModelList(selected);
}
function renderModelList(selected) {
  const box = $('#mp-models'); if (!box) return;
  box.replaceChildren();
  if (!modelList.length) {
    const empty = document.createElement('p'); empty.className = 'hint mp-empty'; empty.textContent = 'Список пуст. Обновите после выбора провайдера и ключа.'; box.append(empty);
    return;
  }
  for (const name of modelList) {
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'mp-model' + (name === selected ? ' selected' : '');
    row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(name === selected));
    const mark = document.createElement('span'); mark.className = 'mp-model-mark'; mark.textContent = modelInitials(name);
    const label = document.createElement('span'); label.className = 'mp-model-name'; label.textContent = name;
    const check = document.createElement('span'); check.className = 'mp-model-check'; if (name === selected) check.append(icon('check'));
    row.append(mark, label, check);
    row.addEventListener('click', () => saveModel(name));
    box.append(row);
  }
}
async function savePrefs(partial, message) {
  const current = getState(); if (!current) return;
  const saved = await api('settings.save', { ...current.prefs, ...partial });
  applyState(saved);
  if (message) toast(message);
  return saved;
}
async function saveModel(name) {
  await savePrefs({ model: name }, name ? 'Модель выбрана · ' + name : 'Модель отключена');
}
async function reloadModels() {
  const state = getState(); if (!state) return;
  try {
    const list = await api('ollama.models');
    modelList = list;
    document.dispatchEvent(new CustomEvent('portalus-models', { detail: { models: modelList, selected: state.prefs.model || '' } }));
    renderModelList(state.prefs.model || '');
    toast(list.length ? 'Моделей найдено: ' + list.length : 'Модели не найдены. Проверьте адрес, ключ и провайдера.');
  } catch (error) { toast(error.message, 'error'); }
}
function resetMessages() { chatEpoch++; $('#messages').querySelectorAll('.message').forEach(node => node.remove()); $('#chat-empty').hidden = false; }
function addMessage(role, text) {
  $('#chat-empty').hidden = true;
  const node = document.createElement('article'); node.className = 'message ' + role;
  const label = document.createElement('div'); label.className = 'message-header'; label.textContent = role === 'user' ? 'ВЫ' : 'PORTALUS';
  const content = document.createElement('div'); content.className = 'message-content';
  if (role === 'assistant') renderRich(content, text); else content.textContent = text;
  node.append(label, content);
  if (role === 'assistant') {
    const controls = document.createElement('div'); controls.className = 'message-tools';
    const copy = document.createElement('button'); copy.className = 'icon-button'; copy.title = 'Скопировать текст'; copy.setAttribute('aria-label', copy.title); copy.append(icon('copy'));
    copy.addEventListener('click', () => action(async () => { await navigator.clipboard.writeText(text); toast('Текст скопирован'); }, copy));
    const speak = document.createElement('button'); speak.className = 'icon-button'; speak.title = 'Озвучить через Windows SAPI'; speak.setAttribute('aria-label', speak.title); speak.disabled = !getState().capabilities.voice; speak.append(icon('volume'));
    speak.addEventListener('click', () => action(() => api('voice.speak', { text: text.slice(0, 8000) }), speak));
    controls.append(copy, speak); node.append(controls);
  }
  $('#messages').append(node);
  // Bound RAM/DOM history as well as backend history.
  while ($('#messages').querySelectorAll('.message').length > 40) $('#messages').querySelector('.message').remove();
  $('#messages').scrollTop = $('#messages').scrollHeight;
  return content;
}
function openPopover(open) {
  const popover = $('#model-popover'); const chip = $('#model-picker-button');
  if (!popover || !chip) return;
  if (!open && popover.hidden) return;
  popover.hidden = !open;
  chip.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const state = getState();
  if (state) {
    $('#mp-provider').value = state.prefs.provider;
    $('#mp-endpoint').value = state.prefs.provider === 'openai' ? state.prefs.apiEndpoint : state.prefs.ollamaEndpoint;
    $('#mp-key').value = '';
    $('#mp-key-state').textContent = state.hasApiKey ? 'Ключ сохранён в шифрованном хранилище.' : 'Ключ не задан. Облачным сервисам нужен ключ.';
    $('#mp-key-row').hidden = state.prefs.provider !== 'openai';
    $('#mp-endpoint-row').hidden = state.prefs.provider !== 'openai';
    renderModelList(state.prefs.model || '');
  }
  // Anchor above the chip, fixed to the window; clamp inside the viewport.
  const rect = chip.getBoundingClientRect();
  popover.style.visibility = 'hidden';
  requestAnimationFrame(() => {
    const size = popover.getBoundingClientRect();
    const right = Math.max(8, Math.min(window.innerWidth - rect.right, window.innerWidth - size.width - 8));
    let bottom = window.innerHeight - rect.top + 10;
    if (window.innerHeight - bottom < size.height + 8) bottom = Math.max(8, window.innerHeight - size.height - 8);
    popover.style.right = right + 'px';
    popover.style.bottom = bottom + 'px';
    popover.style.visibility = '';
  });
}
function setupModelPicker() {
  $('#model-picker-button').addEventListener('click', () => openPopover($('#model-popover').hidden));
  document.addEventListener('click', event => {
    if ($('#model-popover').hidden) return;
    if (event.target.closest('#model-picker')) return;
    openPopover(false);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#model-popover').hidden) openPopover(false); });
  $('#mp-provider').addEventListener('change', () => action(async () => {
    const provider = $('#mp-provider').value;
    const saved = await savePrefs({ provider });
    $('#mp-key-row').hidden = provider !== 'openai';
    $('#mp-endpoint-row').hidden = provider !== 'openai';
    $('#mp-endpoint').value = provider === 'openai' ? saved.prefs.apiEndpoint : saved.prefs.ollamaEndpoint;
    await reloadModels();
  }, $('#mp-provider')));
  let endpointTimer = null;
  $('#mp-endpoint').addEventListener('change', () => {
    clearTimeout(endpointTimer);
    endpointTimer = setTimeout(() => action(async () => {
      const value = $('#mp-endpoint').value.trim();
      if (!value) return;
      const key = getState().prefs.provider === 'openai' ? 'apiEndpoint' : 'ollamaEndpoint';
      await savePrefs({ [key]: value });
    }, $('#mp-endpoint')), 500);
  });
  $('#mp-key').addEventListener('change', () => action(async () => {
    const key = $('#mp-key').value.trim();
    if (!key) return;
    await api('api.key.set', { key });
    $('#mp-key').value = '';
    const state = await api('state'); applyState(state);
    $('#mp-key-state').textContent = 'Ключ сохранён в шифрованном хранилище.';
    toast('API-ключ сохранён');
  }, $('#mp-key')));
  $('#mp-refresh').addEventListener('click', () => action(async () => {
    // Persist whatever is typed so the request uses the current provider data.
    const state = getState();
    const provider = $('#mp-provider').value;
    const endpoint = $('#mp-endpoint').value.trim();
    const partial = { provider };
    if (endpoint) partial[provider === 'openai' ? 'apiEndpoint' : 'ollamaEndpoint'] = endpoint;
    if (state) await savePrefs(partial);
    await reloadModels();
  }, $('#mp-refresh')));
}
export function setupChat() {
  setupModelPicker();
  $('#chat-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const text = $('#chat-input').value.trim(); if (!text) return;
    busy = true;
    const epoch = chatEpoch;
    $('#chat-input').value = ''; addMessage('user', text);
    const pending = addMessage('assistant', 'Отвечаю…');
    $('#send-chat').disabled = true;
    try {
      const result = await api('chat.send', { text });
      if (epoch !== chatEpoch) return;
      if (result.clear) { resetMessages(); addMessage('assistant', result.text); }
      else pending.textContent = result.text;
      compactSay(result.text);
      if (result.navigate) selectTab(result.navigate);
      if (getState().prefs.speakReplies && getState().capabilities.voice) action(() => api('voice.speak', { text: result.text.slice(0, 8000) }));
    } catch (error) { if (epoch === chatEpoch) pending.textContent = error.message; toast(error.message, 'error'); }
    finally { busy = false; $('#send-chat').disabled = false; }
  });
  $('#chat-input').addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $('#chat-form').requestSubmit(); }
  });
  $('#clear-chat').addEventListener('click', () => action(async () => { await api('chat.clear'); resetMessages(); toast('История очищена'); }, $('#clear-chat')));
  $('#see-screen').addEventListener('click', () => action(async () => {
    const question = $('#chat-input').value.trim();
    const pending = addMessage('assistant', 'Смотрю один снимок экрана…');
    const result = await api('screen.capture', { question });
    if (result.cancelled) { pending.textContent = 'Анализ экрана отменён.'; return; }
    pending.textContent = result.text;
    compactSay(result.text);
    if (getState().prefs.speakReplies && getState().capabilities.voice) action(() => api('voice.speak', { text: result.text.slice(0, 8000) }));
  }, $('#see-screen')));
  $('#read-page').addEventListener('click', () => action(async () => {
    const question = $('#chat-input').value.trim();
    const pending = addMessage('assistant', 'Читаю видимую страницу…');
    const result = await api('browser.read', { question });
    pending.textContent = result.text;
    compactSay(result.text);
    if (getState().prefs.speakReplies && getState().capabilities.voice) action(() => api('voice.speak', { text: result.text.slice(0, 8000) }));
  }, $('#read-page')));
  // Dictation: record in the renderer, transcribe on the configured provider
  // (OpenAI-compatible /audio/transcriptions), fall back to Windows SAPI.
  let recorder = null;
  let recordStream = null;
  let recordChunks = [];
  let recordTimer = null;
  const listenButton = $('#listen');
  function setRecording(active) {
    listenButton.classList.toggle('recording', active);
    listenButton.title = active ? 'Остановить запись' : 'Продиктовать сообщение голосом';
    listenButton.setAttribute('aria-label', listenButton.title);
    $('#chat-input').placeholder = active ? 'Запись… нажмите кнопку, чтобы остановить' : 'Напишите сообщение…';
  }
  async function startDictation() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('Запись звука недоступна в этом окружении.');
    recordStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type)) || '';
    recorder = new MediaRecorder(recordStream, mime ? { mimeType: mime } : undefined);
    recordChunks = [];
    recorder.ondataavailable = event => { if (event.data && event.data.size) recordChunks.push(event.data); };
    recorder.start();
    setRecording(true);
    // Hard cap: 60 s of dictation, then stop automatically.
    recordTimer = setTimeout(() => { finishDictation().catch(() => {}); }, 60000);
  }
  function stopRecording() {
    return new Promise(resolve => {
      if (!recorder || recorder.state === 'inactive') return resolve(null);
      const timeout = setTimeout(() => resolve(null), 1500);
      recorder.onstop = () => { clearTimeout(timeout); resolve(true); };
      recorder.stop();
    });
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(new Error('Не удалось прочитать аудиозапись.'));
      reader.readAsDataURL(blob);
    });
  }
  async function finishDictation() {
    clearTimeout(recordTimer);
    setRecording(false);
    const stopped = await stopRecording();
    recordStream?.getTracks().forEach(track => track.stop());
    recordStream = null;
    if (!stopped || !recordChunks.length) { recorder = null; return; }
    const blob = new Blob(recordChunks, { type: recorder?.mimeType || 'audio/webm' });
    recorder = null; recordChunks = [];
    if (blob.size < 1200) { toast('Запись слишком короткая.'); return; }
    if (blob.size > 12 * 1024 * 1024) { toast('Запись длиннее 60 секунд не поддерживается.', 'error'); return; }
    listenButton.disabled = true;
    try {
      const audio = await blobToBase64(blob);
      const result = await api('voice.transcribe', { audio, mime: blob.type || 'audio/webm' });
      if (!result.text) { toast('Речь не распознана.'); return; }
      const input = $('#chat-input');
      input.value = ((input.value ? input.value + ' ' : '') + result.text).slice(0, 8000);
      input.focus();
      toast('Диктовка готова. Проверьте текст перед отправкой.');
    } catch (error) {
      if (getState()?.capabilities.voice) {
        toast('Сервис распознавания недоступен, пробую Windows SAPI…');
        const sapi = await api('voice.listen').catch(() => null);
        if (sapi?.cancelled) return;
        if (sapi?.text) { $('#chat-input').value = sapi.text.slice(0, 8000); $('#chat-input').focus(); toast('Диктовка SAPI готова. Проверьте текст.'); return; }
      }
      throw error;
    } finally { listenButton.disabled = false; }
  }
  listenButton.addEventListener('click', () => action(async () => {
    if (listenButton.classList.contains('recording')) return finishDictation();
    await startDictation();
  }, listenButton));
  document.addEventListener('portalus-state', event => {
    const backend = event.detail.prefs.provider + '|' + event.detail.prefs.ollamaEndpoint + '|' + event.detail.prefs.apiEndpoint + '|' + event.detail.prefs.model;
    if (lastBackend && lastBackend !== backend) resetMessages();
    lastBackend = backend;
    setChatModels(modelList, event.detail.prefs.model);
  });
  document.addEventListener('portalus-models', event => setChatModels(event.detail.models, event.detail.selected));
}
