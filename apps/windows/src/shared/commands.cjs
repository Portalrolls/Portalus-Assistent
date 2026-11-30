'use strict';

const aliases = Object.freeze({ 'блокнот': 'notepad', 'notepad': 'notepad', 'калькулятор': 'calculator', 'calculator': 'calculator', 'проводник': 'explorer', 'explorer': 'explorer', 'настройки windows': 'settings' });
const folders = Object.freeze({ 'загрузки': 'downloads', 'downloads': 'downloads', 'документы': 'documents', 'documents': 'documents', 'рабочий стол': 'desktop', 'desktop': 'desktop', 'музыка': 'music', 'music': 'music' });
function parseCommand(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim().toLowerCase().replace(/^portalus[,:]?\s+/, '');
  const image = /^(?:сгенерируй|создай|нарисуй|сделай)\s+(?:мне\s+)?(?:изображение|картинку|рисунок)\s+(.+)$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (image) return { type: 'image-generate', prompt: image[1].slice(0, 2000) };
  const cursorOn = /^(?:включи|разреши|активируй)\s+управление курсором$/iu.test(text);
  if (cursorOn) return { type: 'cursor-control', enabled: true };
  const cursorOff = /^(?:выключи|запрети|останови)\s+управление курсором$/iu.test(text);
  if (cursorOff) return { type: 'cursor-control', enabled: false };
  const screen = /^(?:посмотри|проанализируй|прочитай)\s+(?:мой\s+)?экран(?:\s+(.+))?$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (screen) return { type: 'screen-read', question: (screen[1] || 'Что происходит на экране?').slice(0, 500) };
  if (/^(?:открой|запусти)\s+браузер$/.test(text)) return { type: 'browser' };
  if (/^(?:прочитай|проанализируй|посмотри)\s+(?:текущую\s+)?(?:страницу|сайт)$/.test(text)) return { type: 'browser-read', question: '' };
  const tab = /^(?:открой|запусти)\s+(?:вкладку|сайт)\s+(https:\/\/[^\s]+)$/i.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (tab) return { type: 'tab', url: tab[1] };
  if (/^(?:открой|запусти|покажи)\s+(?:мои\s+)?(?:любимые\s+треки|любимую\s+музыку)$/.test(text)) return { type: 'favorites' };
  if (/^(?:запусти|открой)\s+(?:мой\s+)?(?:рабочий набор|всё сегодня|все приложения за сегодня)$/.test(text)) return { type: 'bundle' };
  const rememberTrack = /^(?:запомни|добавь в избранное)\s+(?:любимый трек\s+)?(https:\/\/[^\s]+)$/i.exec(input.trim());
  if (rememberTrack) return { type: 'remember-favorite', url: rememberTrack[1] };
  const userName = /^(?:запомни,?\s+)?(?:меня зовут|называй меня)\s+([\p{L}\p{N} _-]{1,60})$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (userName) return { type: 'profile-name', field: 'userName', value: userName[1].trim() };
  const assistantName = /^(?:запомни,?\s+)?(?:называй себя|тебя зовут)\s+([\p{L}\p{N} _-]{1,60})$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (assistantName) return { type: 'profile-name', field: 'assistantName', value: assistantName[1].trim() };
  if (/^(?:что ты помнишь|покажи память|покажи профиль)$/.test(text)) return { type: 'memory-summary' };
  if (/^(?:забудь всё|очисти долговременную память|удали мою память)$/.test(text)) return { type: 'memory-clear' };
  const routine = /^(?:запомни|сохрани)\s+(?:правило|шаблон|предпочтение)\s+(.{1,240})$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (routine) return { type: 'remember-note', kind: 'routines', value: routine[1].trim() };
  const important = /^(?:запомни|сохрани)\s+(?:важно|важный процесс)\s+(.{1,240})$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (important) return { type: 'remember-note', kind: 'important', value: important[1].trim() };
  const preference = /^(?:запомни|сохрани)\s+(?:что я люблю|моё предпочтение)\s+(.{1,240})$/iu.exec(input.trim().replace(/^portalus[,:]?\s+/i, ''));
  if (preference) return { type: 'remember-note', kind: 'preferences', value: preference[1].trim() };
  const rememberApp = /^(?:запомни|добавь)\s+приложение\s+([\p{L}\p{N} _-]{1,40})$/iu.exec(input.trim());
  if (rememberApp) return { type: 'remember-app', name: rememberApp[1].trim() };
  const folder = /^(?:открой|покажи)\s+(?:папку\s+)?(.+)$/i.exec(text);
  if (folder && Object.hasOwn(folders, folder[1])) return { type: 'folder', id: folders[folder[1]] };
  const gameLaunch = /^(?:открой|запусти)\s+(?:игру|приложение)\s+([\p{L}\p{N} _-]{1,40})$/iu.exec(text);
  if (gameLaunch) return { type: 'named-launch', name: gameLaunch[1].trim() };
  const namedLaunch = /^(?:открой|запусти|open|launch)\s+([\p{L}\p{N} _-]{1,40})$/iu.exec(text);
  if (namedLaunch && !Object.hasOwn(aliases, namedLaunch[1])) return { type: 'named-launch', name: namedLaunch[1].trim() };
  const launch = /^(?:открой|запусти|open|launch)\s+(.+)$/.exec(text);
  if (launch && Object.hasOwn(aliases, launch[1])) return { type: 'launch', id: aliases[launch[1]] };
  const timer = /^(?:таймер|timer)\s+(\d{1,5})\s*(сек(?:унд[аы]?)?|с|s|мин(?:ут[аы]?)?|м|min)?$/.exec(text);
  if (timer) {
    const unit = timer[2] || 'мин';
    const seconds = Number(timer[1]) * (/^(с|сек|s)/.test(unit) ? 1 : 60);
    if (seconds >= 1 && seconds <= 86400) return { type: 'timer', seconds };
  }
  if (/^(?:настройки|settings)$/.test(text)) return { type: 'settings' };
  if (/^(?:очистить чат|clear chat)$/.test(text)) return { type: 'clear' };
  const search = /^(?:найди|поиск|search)\s+(.{1,500})$/.exec(input.trim());
  if (search) return { type: 'search', url: 'https://duckduckgo.com/?q=' + encodeURIComponent(search[1]) };
  return null;
}
module.exports = { parseCommand };
