import { $, api, action, getState, toast, selectTab } from './ui.js';
import { icon } from './icons.js';
let busy = false;
let chatEpoch = 0;
let lastBackend = '';
function compactSay(text) {
  document.dispatchEvent(new CustomEvent('portalus-compact-message', { detail: { text } }));
}
function resetMessages() { chatEpoch++; $('#messages').querySelectorAll('.message').forEach(node => node.remove()); $('#chat-empty').hidden = false; }
function addMessage(role, text) {
  $('#chat-empty').hidden = true;
  const node = document.createElement('article'); node.className = 'message ' + role;
  const label = document.createElement('div'); label.className = 'message-header'; label.textContent = role === 'user' ? 'ВЫ' : 'PORTALUS';
  const content = document.createElement('div'); content.className = 'message-content'; content.textContent = text;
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
    const backend = event.detail.prefs.ollamaEndpoint + '|' + event.detail.prefs.model;
    if (lastBackend && lastBackend !== backend) resetMessages();
    lastBackend = backend;
  });
}
