import { applyIcons } from './icons.js';
import { $, api, action, applyState, tickClock, selectTab, selectTool, notifyReminder, toast } from './ui.js';
import { setupChat } from './chat.js';
import { setupTools } from './tools.js';
import { setupSettings, syncSettings } from './settings.js';
import { setupHome } from './home.js';
import { setupIsland, refreshCompact } from './island.js';

applyIcons();
setupChat(); setupTools(); setupSettings(); setupHome(); setupIsland();
$('#compact').addEventListener('click', () => action(() => api('toggle')));
$('#collapse').addEventListener('click', () => action(() => api('toggle')));
$('#hide').addEventListener('click', () => action(() => api('hide')));
document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.tab)));
document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.go)));
document.querySelectorAll('[data-tool]').forEach(button => button.addEventListener('click', () => selectTool(button.dataset.tool)));
document.querySelectorAll('[data-tool-go]').forEach(button => button.addEventListener('click', () => selectTool(button.dataset.toolGo)));
// In-panel accelerators, shown on the home shortcut tiles.
const CHORDS = {
  'c': () => selectTab('chat'), 't': () => { selectTool('timers'); $('#timer-minutes').focus(); },
  'b': () => { selectTool('timers'); $('#alarm-time').focus(); }, 'u': () => selectTool('media'),
  'q': () => { selectTool('qr'); $('#qr-text').focus(); }, 'f': () => selectTool('files'),
  'a': () => selectTool('apps'), 'p': () => selectTool('processes'), 'g': () => selectTab('settings')
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.defaultPrevented && !$('#panel').hidden) { event.preventDefault(); action(() => api('toggle')); return; }
  if (event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey) {
    const handler = CHORDS[event.key.toLowerCase()];
    if (handler) { event.preventDefault(); handler(); }
  }
});
if (window.portalus) {
  window.portalus.onState(applyState);
  window.portalus.onReminder(notifyReminder);
  action(async () => { const state = await api('state'); applyState(state); syncSettings(state.prefs); });
} else toast('Это приложение Electron. Запустите pnpm start.', 'error');
function renderTime() { tickClock(); refreshCompact(); }
renderTime(); setInterval(renderTime, 1000);
