import { applyIcons } from './icons.js';
import { $, api, action, applyState, tickClock, selectTab, selectTool, notifyReminder, toast } from './ui.js';
import { setupChat } from './chat.js';
import { setupTools } from './tools.js';
import { setupSettings, syncSettings } from './settings.js';
import { setupIsland, refreshCompact } from './island.js';

applyIcons();
setupChat(); setupTools(); setupSettings(); setupIsland();
$('#compact').addEventListener('click', () => action(() => api('toggle')));
$('#collapse').addEventListener('click', () => action(() => api('toggle')));
$('#hide').addEventListener('click', () => action(() => api('hide')));
document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.tab)));
document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.go)));
document.querySelectorAll('[data-tool]').forEach(button => button.addEventListener('click', () => selectTool(button.dataset.tool)));
document.querySelectorAll('[data-tool-go]').forEach(button => button.addEventListener('click', () => selectTool(button.dataset.toolGo)));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('#panel').hidden) { event.preventDefault(); action(() => api('toggle')); }
});
if (window.portalus) {
  window.portalus.onState(applyState);
  window.portalus.onReminder(notifyReminder);
  action(async () => { const state = await api('state'); applyState(state); syncSettings(state.prefs); });
} else toast('Это приложение Electron. Запустите pnpm start.', 'error');
function renderTime() { tickClock(); refreshCompact(); }
renderTime(); setInterval(renderTime, 1000);
