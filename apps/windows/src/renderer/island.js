import { $, api, action, selectTab, selectTool, getState, toast } from './ui.js';
import { icon } from './icons.js';

let timerLabel;
let voice;
let activeTimer;
let latestMedia = null;
let compactNode;
let assistantLine = '';
let assistantLineUntil = 0;
let musicWave;
let ringTimer;

function greetingForTime() {
  const hour = new Date().getHours();
  return hour < 6 ? 'Не спится? Чем помочь?' : hour < 12 ? 'Доброе утро! Чем помочь?' : hour < 18 ? 'Привет! Что делаем?' : 'Добрый вечер! Я на связи.';
}

export function setupIsland() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./island.css', import.meta.url).href;
  document.head.append(link);

  const compact = $('#compact');
  const shell = $('#island');
  compactNode = compact;
  musicWave = document.createElement('div');
  musicWave.className = 'music-wave';
  musicWave.setAttribute('aria-hidden', 'true');
  musicWave.hidden = true;
  musicWave.replaceChildren(...Array.from({ length: 8 }, () => document.createElement('i')));
  compact.parentElement.insertBefore(musicWave, compact.nextSibling);
  compact.setAttribute('aria-controls', 'panel');
  compact.setAttribute('aria-expanded', 'false');
  const context = $('#agent-greeting');
  context.textContent = greetingForTime();
  const avatar = $('#agent-avatar');
  const compactForm = $('#compact-chat-form');
  const compactInput = $('#compact-input');
  let compactBusy = false;
  let lastCompactWindowHeight = 76;
  function resizeCompactInput() {
    compactInput.style.height = 'auto';
    const fieldHeight = Math.min(124, Math.max(36, compactInput.scrollHeight));
    compactInput.style.height = fieldHeight + 'px';
    const windowHeight = fieldHeight + 40;
    if (windowHeight !== lastCompactWindowHeight) {
      lastCompactWindowHeight = windowHeight;
      api('compact.chat.resize', { height: windowHeight }).catch(error => toast(error.message, 'error'));
    }
  }
  function setMood(emoji, message) { avatar.textContent = emoji; if (message) context.textContent = message.slice(0, 110); }
  avatar.addEventListener('click', () => action(async () => {
    await api('compact.chat.open'); shell.classList.add('mini-chat'); compactForm.hidden = false;
    $('#compact-tools').hidden = true; compactInput.focus(); resizeCompactInput();
  }));
  $('#compact-expand').addEventListener('click', () => action(() => api('toggle')));
  $('#compact-plus').addEventListener('click', () => action(() => api('compact.tools.toggle')));
  $('#compact-file').addEventListener('click', () => action(async () => {
    await api('compact.tools.toggle');
    const file = await api('file.attach');
    if (file.cancelled) return;
    const newline = String.fromCharCode(10);
    const label = '[Файл: ' + file.name + (file.truncated ? ' · показана первая часть' : '') + ']' + newline;
    compactInput.value = [compactInput.value.trim(), label + file.content].filter(Boolean).join(newline + newline).slice(-8000);
    compactInput.focus(); resizeCompactInput(); toast('Файл прикреплён. Нажмите отправить, чтобы передать его модели.');
  }));
  $('#compact-voice').addEventListener('click', () => {
    action(() => api('compact.tools.toggle'));
    document.dispatchEvent(new CustomEvent('portalus-voice-call-toggle'));
  });
  $('#compact-screen').addEventListener('click', () => action(async () => {
    await api('compact.tools.toggle'); await api('compact.chat.close'); shell.classList.remove('mini-chat'); compactForm.hidden = true;
    selectTab('chat'); $('#see-screen').click();
  }));
  $('#compact-reminder').addEventListener('click', () => action(async () => {
    await api('compact.tools.toggle'); await api('compact.chat.close'); shell.classList.remove('mini-chat'); compactForm.hidden = true;
    selectTool('timers');
  }));
  compactForm.addEventListener('submit', async event => {
    event.preventDefault(); const text = compactInput.value.trim(); if (!text || compactBusy) return;
    compactBusy = true; compactInput.value = ''; resizeCompactInput(); setMood('🤔', 'Думаю…'); $('#compact-send').disabled = true;
    try {
      const result = await api('chat.send', { text });
      if (result.imageDataUrl) { await api('toggle'); document.dispatchEvent(new CustomEvent('portalus-compact-image', { detail: result })); }
      setMood(result.imageDataUrl ? '🎨' : '😊', result.text || 'Готово');
      document.dispatchEvent(new CustomEvent('portalus-compact-message', { detail: { text: result.text, image: Boolean(result.imageDataUrl) } }));
    } catch (error) { setMood('😕', error.message); toast(error.message, 'error'); }
    finally { compactBusy = false; $('#compact-send').disabled = false; compactInput.focus(); resizeCompactInput(); }
  });
  compactInput.addEventListener('input', resizeCompactInput);
  compactInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); compactForm.requestSubmit(); return; }
    if (event.key === 'Escape') {
      event.preventDefault(); action(() => api('compact.chat.close')); shell.classList.remove('mini-chat');
      compactForm.hidden = true; $('#compact-tools').hidden = true; compactInput.value = ''; compactInput.style.height = '36px'; lastCompactWindowHeight = 76;
    }
  });

  function button(label, glyph, callback) {
    const node = document.createElement('button');
    node.type = 'button';
    node.append(icon(glyph), label);
    node.addEventListener('click', callback);
    return node;
  }
  voice = button('Голос', 'mic', () => {
    selectTab('chat');
    $('#listen').focus();
    $('#listen').click();
  });
  const quick = $('.quick-actions');
  if (quick) quick.replaceChildren(voice,
    button('Таймер', 'clock', () => focusTool('timers', '#timer-minutes')),
    button('Будильник', 'bell', () => focusTool('timers', '#alarm-time')),
    button('QR', 'qr', () => focusTool('qr', '#qr-text')));
  $('#tool-timers h2').textContent = 'Таймеры и будильники';
  $('#open-sound-settings').title = 'Открыть параметры Windows';

  document.addEventListener('portalus-state', event => {
    const { expanded, miniChatOpen, miniToolsOpen, reminders, capabilities, media, chatBusy, cursorControlActive, voiceCallActive, voiceCallListening } = event.detail;
    const changed = compact.getAttribute('aria-expanded') !== String(expanded);
    compact.setAttribute('aria-expanded', String(expanded));
    shell.classList.toggle('mini-chat', Boolean(miniChatOpen));
    compactForm.hidden = !miniChatOpen;
    $('#compact-tools').hidden = !miniToolsOpen;
    if (cursorControlActive) setMood('🖱️', 'Управление курсором включено');
    else if (voiceCallActive) setMood(voiceCallListening ? '🎧' : '🤖', voiceCallListening ? 'Слушаю вас…' : 'Отвечаю…');
    else if (chatBusy) setMood('🤔', 'Думаю…');
    if (changed && document.hasFocus()) (expanded ? $('#collapse') : compact).focus({ preventScroll: true });
    voice.disabled = !capabilities.voice;
    activeTimer = reminders.reduce((soonest, row) => row.kind === 'timer' && (!soonest || row.dueAt < soonest.dueAt) ? row : soonest, null);
    latestMedia = media || null;
    if (!cursorControlActive && !voiceCallActive && !chatBusy && !miniChatOpen) setMood('🙂', greetingForTime());
    refreshCompact(latestMedia);
  });
  document.addEventListener('portalus-voice-state', event => {
    const active = Boolean(event.detail?.active);
    if (getState()?.cursorControlActive) { setMood('🖱️', 'Управление курсором включено'); return; }
    setMood(active ? (event.detail?.listening ? '🎧' : '🤖') : '🙂', active ? (event.detail?.listening ? 'Слушаю вас…' : 'Отвечаю…') : greetingForTime());
    $('#compact-voice').textContent = active ? 'Завершить разговор' : 'Голосовой разговор';
  });
  document.addEventListener('portalus-compact-message', event => {
    const text = String(event.detail?.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    assistantLine = text.slice(0, 150);
    setMood(event.detail?.image ? '🎨' : '😊', assistantLine);
    assistantLineUntil = Date.now() + 9000;
    refreshCompact(latestMedia);
  });
  // Call effect: the pill pulses like an incoming call for a few seconds.
  document.addEventListener('portalus-ring', () => {
    compactNode.setAttribute('data-ring', 'true');
    clearTimeout(ringTimer);
    ringTimer = setTimeout(() => compactNode.removeAttribute('data-ring'), 4500);
  });
}

function focusTool(tool, selector) {
  selectTool(tool);
  $(selector).focus();
}

export function refreshCompact(media = latestMedia) {
  const seconds = activeTimer ? Math.max(0, Math.ceil((activeTimer.dueAt - Date.now()) / 1000)) : 0;
  const playingTitle = media?.available ? [media.title, media.artist].filter(Boolean).join(' · ') || 'Медиасессия Windows' : '';
  const hasMedia = Boolean(playingTitle);
  const showAssistant = assistantLine && assistantLineUntil > Date.now();
  if (!showAssistant) assistantLine = '';
  const liveBars = getState()?.prefs.liveBars !== false;
  const playing = Boolean(media?.playing && hasMedia);
  const text = showAssistant ? assistantLine : greetingForTime();
  if (!$('#compact-chat-form').hidden && $('#compact-input') === document.activeElement) return;
  const state = getState();
  if (!state?.chatBusy && !state?.voiceCallActive && !state?.cursorControlActive && $('#agent-greeting').textContent !== text) $('#agent-greeting').textContent = text;
  compactNode?.setAttribute('data-state', showAssistant ? 'assistant' : hasMedia ? 'music' : seconds ? 'timer' : 'idle');
  if (musicWave) musicWave.hidden = !playing || showAssistant || !liveBars;
}
