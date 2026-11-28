'use strict';

const aliases = Object.freeze({ 'блокнот': 'notepad', 'notepad': 'notepad', 'калькулятор': 'calculator', 'calculator': 'calculator', 'проводник': 'explorer', 'explorer': 'explorer', 'настройки windows': 'settings' });
function parseCommand(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim().toLowerCase();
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
