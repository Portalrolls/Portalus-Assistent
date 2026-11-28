export type AppName = 'settings' | 'browser' | 'calendar' | 'calculator' | 'maps';
export type Command = { kind: 'launch'; app: AppName } | { kind: 'search'; query: string } | { kind: 'timer'; seconds: number } | { kind: 'chat'; text: string };

const aliases: Record<string, AppName> = {
  настройки: 'settings', settings: 'settings', браузер: 'browser', browser: 'browser',
  календарь: 'calendar', calendar: 'calendar', калькулятор: 'calculator', calculator: 'calculator',
  карты: 'maps', maps: 'maps',
};

export function parseCommand(raw: string): Command {
  const text = raw.trim().replace(/^(?:portalus|порталус)[,:\s]+/i, '').trim();
  const launch = /^(?:запусти|открой|open|launch)\s+(.+)$/i.exec(text);
  if (launch && aliases[launch[1].trim().toLowerCase()]) return { kind: 'launch', app: aliases[launch[1].trim().toLowerCase()] };
  const search = /^(?:найди|поиск|search)\s+(.+)$/i.exec(text);
  if (search) return { kind: 'search', query: search[1].slice(0, 2000) };
  const timer = /^(?:таймер|timer)(?:\s+на)?\s+(\d{1,4})\s*(секунд[уы]?|сек|seconds?|s|минут[уы]?|мин|minutes?|m)?$/i.exec(text);
  if (timer) {
    const seconds = Number(timer[1]) * (/^(?:м|m)/i.test(timer[2] ?? 'мин') ? 60 : 1);
    if (seconds > 0 && seconds <= 86400) return { kind: 'timer', seconds };
  }
  return { kind: 'chat', text };
}

/** No embedded tokens; plaintext HTTP only to a user's loopback/private LAN. */
export function validateEndpoint(input: string): string {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error('Укажите полный адрес сервера: http://127.0.0.1:11434'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Адрес должен быть HTTP/HTTPS, без пароля, параметров и фрагмента.');
  }
  const host = url.hostname.toLowerCase();
  const parts = host.split('.').map(Number);
  const ipv4 = parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255);
  const privateHost = host === 'localhost' || host === '[::1]' || (ipv4 && (parts[0] === 127 || parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)));
  if (host === '169.254.169.254' || host === '0.0.0.0' || host === '[::]' || (url.protocol === 'http:' && !privateHost)) {
    throw new Error('Открытый HTTP разрешён только для localhost или частной сети. Для внешнего сервера нужен HTTPS.');
  }
  if (url.pathname !== '/' && url.pathname !== '') throw new Error('Укажите корневой адрес сервера, без /api и других путей.');
  return url.origin;
}

export function remainingSeconds(deadline: number | null, paused: number, now = Date.now()): number {
  return deadline === null ? Math.max(0, paused) : Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function formatDuration(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(value / 60);
  return `${String(minutes).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
export function nextAlarm(hour: number, minute: number, now = new Date()): Date {
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) throw new Error('Время будильника: от 00:00 до 23:59.');
  const date = new Date(now);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= now.getTime()) date.setDate(date.getDate() + 1);
  return date;
}
