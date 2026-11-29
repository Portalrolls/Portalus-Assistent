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
function setChatModels(models, selected) {
  const select = $('#chat-model-select'); if (!select) return;
  select.replaceChildren();
  const names = [...new Set([...(models || []), ...(selected ? [selected] : [])])];
  if (!names.length) { const option = document.createElement('option'); option.value = ''; option.textContent = 'Модель'; select.append(option); }
  names.forEach(name => { const option = document.createElement('option'); option.value = name; option.textContent = name; select.append(option); });
  select.value = selected || '';
  $('#chat-model-mark').textContent = modelInitials(selected);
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
export function setupChat() {
  $('#chat-model-select').addEventListener('change', event => action(async () => {
    const current = getState(); if (!current) return;
    const saved = await api('settings.save', { ...current.prefs, model: event.target.value });
    applyState(saved); $('#chat-model-mark').textContent = modelInitials(saved.prefs.model); toast(saved.prefs.model ? 'Модель выбрана · ' + saved.prefs.model : 'Модель отключена');
  }, $('#chat-model-select')));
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
  $('#listen').addEventListener('click', () => action(async () => {
    $('#chat-input').placeholder = 'Слушаю одну фразу…';
    try {
      const result = await api('voice.listen');
      if (result.cancelled) return;
      if (!result.text) { toast('Речь не распознана. Попробуйте текстовый ввод.'); return; }
      $('#chat-input').value = result.text.slice(0, 8000); $('#chat-input').focus();
      toast('Диктовка завершена · ' + result.culture + '. Проверьте текст перед отправкой.');
    } finally { $('#chat-input').placeholder = 'Напишите сообщение…'; }
  }, $('#listen')));
  document.addEventListener('portalus-state', event => {
    const backend = event.detail.prefs.provider + '|' + event.detail.prefs.ollamaEndpoint + '|' + event.detail.prefs.apiEndpoint + '|' + event.detail.prefs.model;
    if (lastBackend && lastBackend !== backend) resetMessages();
    lastBackend = backend;
    setChatModels([...($('#model') ? [...$('#model').options].map(option => option.value).filter(Boolean) : [])], event.detail.prefs.model);
  });
  document.addEventListener('portalus-models', event => setChatModels(event.detail.models, event.detail.selected));
}
