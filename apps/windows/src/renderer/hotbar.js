import { api, action, toast, applyTheme } from './ui.js';
import { applyIcons, icon } from './icons.js';
import { renderWeatherTo } from './hotbar-weather.js';

const ITEMS = [
  { id: 'island', glyph: 'portal', label: 'Открыть остров', run: () => api('toggle') },
  { id: 'notepad', glyph: 'file', label: 'Блокнот', run: () => api('apps.launch', { id: 'notepad' }) },
  { id: 'calculator', glyph: 'calculator', label: 'Калькулятор', run: () => api('apps.launch', { id: 'calculator' }) },
  { id: 'explorer', glyph: 'folder', label: 'Проводник', run: () => api('apps.launch', { id: 'explorer' }) },
  { id: 'media', glyph: 'play', label: 'Играть или пауза', run: () => api('media.toggle') },
  { id: 'timer', glyph: 'clock', label: 'Таймер 5 минут', run: () => api('timers.add', { seconds: 300, label: 'Таймер' }) },
  { id: 'settings', glyph: 'settings', label: 'Параметры Windows', run: () => api('apps.launch', { id: 'settings' }) }
];

const itemsNode = document.getElementById('hb-items');
const nodes = new Map();
let magnify = true;
let playing = false;
let timerSeconds = 0;

function buildItems() {
  for (const item of ITEMS) {
    const button = document.createElement('button');
    button.className = 'hb-item';
    button.type = 'button';
    button.setAttribute('aria-label', item.label);
    button.append(icon(item.glyph));
    const tip = document.createElement('span');
    tip.className = 'hb-tip';
    tip.textContent = item.label;
    button.append(tip);
    if (item.id === 'timer') {
      const badge = document.createElement('span');
      badge.className = 'hb-badge';
      badge.hidden = true;
      button.append(badge);
    }
    button.addEventListener('click', () => action(item.run, button));
    itemsNode.append(button);
    nodes.set(item.id, button);
  }
  applyIcons(itemsNode);
}

// macOS-style dock magnification: gaussian falloff from the cursor, lerped in rAF.
const FALLOUT = 95;
const BOOST = .45;
const LIFT = 9;
let pointerX = -1;
const current = new Map();
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let magnifyFrame = 0;
function scheduleMagnify() { if (!magnifyFrame) magnifyFrame = requestAnimationFrame(magnifyTick); }
function magnifyTick() {
  magnifyFrame = 0;
  let moving = false;
  for (const [id, node] of nodes) {
    const rect = node.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const distance = pointerX < 0 ? FALLOUT * 4 : Math.abs(pointerX - center);
    const noMotion = !magnify || motionPreference.matches;
    const influence = !noMotion && pointerX >= 0 ? Math.exp(-(distance * distance) / (2 * FALLOUT * FALLOUT)) : 0;
    const targetScale = 1 + BOOST * influence;
    const targetLift = LIFT * influence;
    const previous = current.get(id) || { scale: 1, lift: 0 };
    const scale = noMotion ? 1 : previous.scale + (targetScale - previous.scale) * .28;
    const lift = noMotion ? 0 : previous.lift + (targetLift - previous.lift) * .28;
    if (Math.abs(scale - targetScale) > .002 || Math.abs(lift - targetLift) > .08) moving = true;
    current.set(id, { scale, lift });
    node.style.transform = `translateY(${-lift.toFixed(2)}px) scale(${scale.toFixed(3)})`;
    node.style.zIndex = influence > .35 ? '2' : '';
    node.style.willChange = pointerX >= 0 && !noMotion ? 'transform' : 'auto';
  }
  if (moving) scheduleMagnify();
}

function applyState(state) {
  if (!state) return;
  if (state.prefs) applyTheme(state.prefs);
  magnify = state.prefs?.hotbarMagnify !== false && !state.prefs?.reducedMotion;
  if (!magnify) { pointerX = -1; scheduleMagnify(); }
  const media = state.media || {};
  playing = Boolean(media.available && media.playing);
  const mediaButton = nodes.get('media');
  if (mediaButton) {
    mediaButton.replaceChildren(icon(playing ? 'pause' : 'play'), mediaButton.querySelector('.hb-tip'));
    mediaButton.classList.toggle('playing', playing);
    mediaButton.setAttribute('aria-label', playing ? 'Пауза' : 'Играть');
    mediaButton.querySelector('.hb-tip').textContent = playing ? 'Пауза' : 'Играть';
  }
  const soonest = (state.reminders || []).reduce((acc, row) => row.kind === 'timer' && (!acc || row.dueAt < acc.dueAt) ? row : acc, null);
  timerSeconds = soonest ? Math.max(0, Math.ceil((soonest.dueAt - Date.now()) / 1000)) : 0;
  const badge = nodes.get('timer')?.querySelector('.hb-badge');
  if (badge) {
    badge.hidden = !timerSeconds;
    if (timerSeconds) badge.textContent = `${Math.floor(timerSeconds / 60)}:${String(timerSeconds % 60).padStart(2, '0')}`;
  }
  if (state.weather) renderWeatherTo(state.weather);
}

document.getElementById('hb-weather').addEventListener('click', () => action(async () => {
  const value = await api('weather.fetch');
  renderWeatherTo(value);
  toast(value.city + ' · ' + value.text);
}, document.getElementById('hb-weather')));

document.addEventListener('mousemove', event => {
  const rect = itemsNode.getBoundingClientRect();
  pointerX = event.clientY >= rect.top - 14 && event.clientY <= rect.bottom + 14 ? event.clientX : -1;
  scheduleMagnify();
}, { passive: true });
document.addEventListener('mouseleave', () => { pointerX = -1; scheduleMagnify(); });
motionPreference.addEventListener?.('change', () => scheduleMagnify());

buildItems();
setInterval(() => {
  if (!timerSeconds) return;
  const badge = nodes.get('timer')?.querySelector('.hb-badge');
  if (badge) badge.textContent = `${Math.floor(timerSeconds / 60)}:${String(Math.max(0, timerSeconds) % 60).padStart(2, '0')}`;
  timerSeconds -= 1;
}, 1000);

if (window.portalus) {
  window.portalus.onState(applyState);
  action(async () => { const state = await api('state'); applyState(state); });
}
