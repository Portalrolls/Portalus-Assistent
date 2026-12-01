'use strict';
const { normalizeMemory, cleanUrl } = require('./memory.cjs');

const APP_IDS = Object.freeze(['notepad', 'calculator', 'explorer', 'settings']);
const THEMES = Object.freeze(['black', 'white', 'lavender']);
const PROVIDERS = Object.freeze(['ollama', 'openai']);
const API_PROVIDERS = Object.freeze({
  glm: Object.freeze({ endpoint: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4.5-flash', 'glm-4.5', 'glm-4.6'], transcriptionModels: ['glm-asr'] }),
  openrouter: Object.freeze({ endpoint: 'https://openrouter.ai/api/v1', models: ['deepseek/deepseek-chat', 'qwen/qwen3-32b', 'meta-llama/llama-3.3-70b-instruct'], transcriptionModels: [] }),
  groq: Object.freeze({ endpoint: 'https://api.groq.com/openai/v1', models: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b'], transcriptionModels: ['whisper-large-v3'] }),
  deepseek: Object.freeze({ endpoint: 'https://api.deepseek.com', models: ['deepseek-chat', 'deepseek-reasoner'], transcriptionModels: [] }),
  siliconflow: Object.freeze({ endpoint: 'https://api.siliconflow.com/v1', models: ['Qwen/Qwen3-32B', 'deepseek-ai/DeepSeek-V3'], transcriptionModels: [] }),
  together: Object.freeze({ endpoint: 'https://api.together.xyz/v1', models: ['Qwen/Qwen3-Next-80B-A3B-Instruct', 'meta-llama/Llama-3.3-70B-Instruct-Turbo'], transcriptionModels: [] }),
  cerebras: Object.freeze({ endpoint: 'https://api.cerebras.ai/v1', models: ['llama-3.3-70b', 'gpt-oss-120b'], transcriptionModels: [] }),
  mistral: Object.freeze({ endpoint: 'https://api.mistral.ai/v1', models: ['mistral-small-latest', 'mistral-large-latest', 'codestral-latest'], transcriptionModels: [] }),
  custom: Object.freeze({ endpoint: '', models: [], transcriptionModels: ['whisper-1'] })
});
const KEY_PROVIDERS = new Set([...Object.keys(API_PROVIDERS), 'pollinations']);

const MOTIONS = Object.freeze(['springy', 'standard', 'calm']);
const DEFAULT_PREFS = Object.freeze({
  theme: 'black', accent: '#B8ACFF', glass: true, neumorphism: false,
  reducedMotion: false, autostart: false, shortcut: 'F8+G',
  motion: 'springy', liveBars: true, reminderSound: true,
  hotbar: true, hotbarMagnify: true, autoHide: true, weatherCity: 'Москва',
  provider: 'ollama', apiProvider: 'glm',
  ollamaEndpoint: 'http://127.0.0.1:11434',
  apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4',
  model: '', visionModel: '',
  imageProvider: 'pollinations', imageEndpoint: 'http://127.0.0.1:7860', speakReplies: false,
  memory: { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} }
});

function fail(message) { throw new Error(message); }
function object(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) fail('Ожидался объект параметров.');
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail('Недопустимый параметр: ' + key);
  return value;
}
function text(value, max, min = 1) {
  if (typeof value !== 'string' || value.length < min || value.length > max || value.includes('\0')) fail('Недопустимая длина текста.');
  return value;
}
function integer(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail('Недопустимое число.');
  return value;
}
function privateHost(host) {
  if (host === 'localhost' || host === '[::1]') return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  const parts = host.split('.').map(Number);
  if (parts.some(x => x > 255)) return false;
  return parts[0] === 127 || parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168);
}
function endpoint(value, localOnly = false) {
  text(value, 240);
  // Reject even empty userinfo/query/hash markers, encoded host tricks and whitespace.
  if (/[\s\\@?#]/.test(value)) fail('Адрес не может содержать пароль, query, hash или пробелы.');
  let url;
  try { url = new URL(value); } catch { fail('Некорректный адрес сервера.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') fail('Укажите только HTTP(S) origin: протокол, адрес и порт.');
  if (!privateHost(url.hostname) && (localOnly || url.protocol !== 'https:')) fail('HTTP разрешён только для loopback/частной сети; внешний сервер требует HTTPS.');
  return url.origin;
}
function fileName(value) {
  text(value, 100);
  if (!/^[A-Za-z0-9А-Яа-яЁё _.-]+\.(?:txt|md|html|css|js|json|svg)$/u.test(value) || value.startsWith('.') || /\.\./.test(value) || /[. ]$/.test(value)) fail('Укажите безопасное имя файла с расширением txt, md, html, css, js, json или svg.');
  const stem = value.split('.')[0].trim().toUpperCase();
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(stem)) fail('Это имя зарезервировано Windows.');
  return value;
}
function projectName(value) {
  text(value, 64);
  if (!/^[A-Za-z0-9А-Яа-яЁё][A-Za-z0-9А-Яа-яЁё _-]*$/u.test(value) || /[ ]$/.test(value)) fail('Используйте буквы, цифры, пробел, дефис или подчёркивание.');
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(value)) fail('Это имя зарезервировано Windows.');
  return value;
}
function webUrl(value) {
  text(value, 2000);
  let url; try { url = new URL(value); } catch { fail('Некорректный адрес страницы.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) fail('Браузер Portalus принимает только HTTPS-ссылки без credentials и hash.');
  return url.href;
}
// OpenAI-compatible base URL: HTTPS origin with an optional bounded path
// (https://open.bigmodel.cn/api/paas/v4, https://openrouter.ai/api/v1).
function apiEndpoint(value) {
  text(value, 240);
  if (/[\s\\@?#]/.test(value)) fail('Адрес API не может содержать пароль, query, hash или пробелы.');
  let url;
  try { url = new URL(value); } catch { fail('Некорректный адрес API.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) fail('Адрес API: только HTTPS, без credentials, query и hash.');
  if (!/^[A-Za-z0-9._-]{1,200}\.[A-Za-z]{2,24}$/.test(url.hostname)) fail('Некорректный хост API.');
  const pathName = url.pathname.replace(/\/+$/, '');
  if (pathName.length > 100 || (pathName && !/^\/[A-Za-z0-9._/-]*$/.test(pathName))) fail('Путь адреса API слишком длинный или содержит недопустимые символы.');
  return url.origin + pathName;
}
function cityName(value) {
  text(value, 64);
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ,.-]{0,63}$/u.test(value)) fail('Некорректное название города.');
  return value;
}
function prefs(value) {
  object(value, Object.keys(DEFAULT_PREFS));
  const next = { ...DEFAULT_PREFS, ...value };
  if (!THEMES.includes(next.theme)) fail('Неизвестная тема.');
  if (!/^#[0-9A-Fa-f]{6}$/.test(next.accent)) fail('Некорректный цвет.');
  for (const key of ['glass', 'neumorphism', 'reducedMotion', 'autostart', 'speakReplies', 'liveBars', 'reminderSound', 'hotbar', 'hotbarMagnify', 'autoHide']) if (typeof next[key] !== 'boolean') fail('Ожидалось логическое значение.');
  if (!['F8+G', 'Ctrl+Shift+Space'].includes(next.shortcut)) fail('Неизвестное сочетание.');
  if (!MOTIONS.includes(next.motion)) fail('Неизвестный стиль анимации.');
  next.weatherCity = cityName(next.weatherCity);
  if (!PROVIDERS.includes(next.provider)) fail('Неизвестный провайдер модели.');
  if (!Object.hasOwn(API_PROVIDERS, next.apiProvider)) fail('Неизвестный API-сервис.');
  next.ollamaEndpoint = endpoint(next.ollamaEndpoint);
  next.apiEndpoint = apiEndpoint(next.apiEndpoint);
  if (!['pollinations', 'automatic1111'].includes(next.imageProvider)) fail('Неизвестный генератор изображений.');
  next.imageEndpoint = endpoint(next.imageEndpoint, true);
  text(next.model, 120, 0);
  if (/[\r\n]/.test(next.model)) fail('Некорректное имя модели.');
  text(next.visionModel, 120, 0);
  if (/[\r\n]/.test(next.visionModel)) fail('Некорректное имя vision-модели.');
  next.memory = normalizeMemory(next.memory);
  return next;
}
const SCHEMAS = Object.freeze({
  'state': value => object(value, []),
  'toggle': value => object(value, []),
  'compact.chat.open': value => object(value, []),
  'compact.chat.close': value => object(value, []),
  'compact.chat.resize': value => { object(value, ['height']); integer(value.height, 76, 164); return value; },
  'compact.tools.toggle': value => object(value, []),
  'hide': value => object(value, []),
  'settings.save': value => prefs(value),
  'apps.launch': value => { object(value, ['id']); if (!APP_IDS.includes(value.id)) fail('Приложение не входит в белый список.'); return value; },
  'folder.open': value => { object(value, ['id']); if (!['downloads', 'documents', 'desktop', 'music'].includes(value.id)) fail('Папка не входит в белый список.'); return value; },
  'memory.addFavorite': value => { object(value, ['url']); const url = cleanUrl(value.url); if (!url) fail('Нужна HTTPS-ссылка без credentials.'); return { url }; },
  'browser.open': value => { object(value, ['url']); return { url: webUrl(value.url) }; },
  'browser.read': value => { object(value, ['question']); text(value.question, 2000, 0); return value; },
  'processes.list': value => object(value, []),
  'processes.terminate': value => { object(value, ['pid', 'started']); integer(value.pid, 5, 2147483647); if (!/^\d{10,22}$/.test(text(value.started, 22))) fail('Некорректная идентичность процесса.'); return value; },
  'timers.add': value => { object(value, ['seconds', 'label']); integer(value.seconds, 1, 86400); text(value.label, 80, 0); return value; },
  'alarms.add': value => { object(value, ['time', 'label']); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text(value.time, 5))) fail('Укажите время HH:MM.'); text(value.label, 80, 0); return value; },
  'reminders.cancel': value => { object(value, ['id']); text(value.id, 50); return value; },
  'media.snapshot': value => object(value, []),
  'media.toggle': value => object(value, []),
  'media.next': value => object(value, []),
  'media.prev': value => object(value, []),
  'ollama.models': value => object(value, []),
  'chat.send': value => { object(value, ['text']); text(value.text, 8000); return value; },
  'chat.clear': value => object(value, []),
  'voice.transcribe': value => {
    object(value, ['audio', 'mime']);
    const audio = text(value.audio, 16 * 1024 * 1024);
    if (!/^[A-Za-z0-9+/=]+$/.test(audio)) fail('Некорректный формат аудиозаписи.');
    const mime = text(value.mime, 60);
    if (!/^(audio\/(webm|ogg|mp4|mpeg|wav|aac|flac))/.test(mime)) fail('Неподдерживаемый формат аудио.');
    return { audio, mime };
  },
  'screen.capture': value => { object(value, ['question']); text(value.question, 2000, 0); return value; },
  'image.generate': value => { object(value, ['prompt']); text(value.prompt, 2000); return value; },
  'api.key.set': value => { object(value, ['key', 'providerId']); const key = text(value.key, 400, 8); if (/\s/.test(key)) fail('Ключ не может содержать пробелы и переводы строк.'); if (value.providerId !== undefined && !KEY_PROVIDERS.has(value.providerId)) fail('Неизвестный API-сервис.'); return value.providerId === undefined ? { key } : { key, providerId: value.providerId }; },
  'api.key.clear': value => { object(value, ['providerId']); if (value.providerId !== undefined && !KEY_PROVIDERS.has(value.providerId)) fail('Неизвестный API-сервис.'); return value; },
  'workspace.choose': value => object(value, []),
  'file.attach': value => object(value, []),
  'voice.call.state': value => { object(value, ['active', 'listening']); if (typeof value.active !== 'boolean' || typeof value.listening !== 'boolean') fail('Некорректное состояние голосового разговора.'); return value; },
  'cursor.control.set': value => { object(value, ['enabled']); if (typeof value.enabled !== 'boolean') fail('Некорректное состояние управления курсором.'); return value; },
  'cursor.perform': value => { object(value, ['action', 'x', 'y']); if (!['move', 'click'].includes(value.action) || !Number.isSafeInteger(value.x) || !Number.isSafeInteger(value.y) || value.x < 0 || value.y < 0 || value.x > 32767 || value.y > 32767) fail('Некорректные координаты указателя.'); return value; },
  'file.create': value => { object(value, ['name', 'content']); fileName(value.name); text(value.content, 200000, 0); return value; },
  'site.create': value => { object(value, ['name', 'title', 'content']); projectName(value.name); text(value.title, 120); text(value.content, 20000, 0); return value; },
  'external.open': value => { object(value, ['url']); text(value.url, 2000); const u = new URL(value.url); if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) fail('Разрешены только HTTP(S) ссылки без credentials.'); return { url: u.href }; },
  'weather.fetch': value => { object(value, ['city']); if (value.city !== undefined) value.city = cityName(value.city); return value; },
  'pair.info': value => object(value, [])
});
function validateRequest(request) {
  object(request, ['action', 'data']);
  if (typeof request.action !== 'string' || !Object.hasOwn(SCHEMAS, request.action)) fail('Операция не разрешена.');
  return { action: request.action, data: SCHEMAS[request.action](request.data) };
}
module.exports = { APP_IDS, DEFAULT_PREFS, privateHost, endpoint, apiEndpoint, fileName, projectName, webUrl, cityName, prefs, validateRequest, PROVIDERS, API_PROVIDERS, KEY_PROVIDERS };
