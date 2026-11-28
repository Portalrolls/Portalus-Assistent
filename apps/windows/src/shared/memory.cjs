'use strict';

const DEFAULT_MEMORY = Object.freeze({ recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {}, profile: { userName: '', assistantName: 'Portalus', preferences: [], routines: [], important: [] } });
const SECRET_WORDS = /парол|password|token|api[_ -]?key|cookie|секрет|private[_ -]?key|кредитн|банковск/i;
function cleanName(value) { return String(value || '').trim().toLocaleLowerCase('ru-RU').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40); }
function cleanDisplayName(value) { const name = String(value || '').replace(/[\r\n]/g, ' ').trim().slice(0, 60); if (!name || SECRET_WORDS.test(name)) throw new Error('Имя не сохранено: память не принимает секреты.'); return name; }
function cleanNote(value) { const note = String(value || '').replace(/[\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240); if (!note || SECRET_WORDS.test(note) || /(?:^|\s)(?:sk|ghp|xoxb|bearer)[-_a-z0-9]{12,}/i.test(note)) throw new Error('Память не принимает пароли, токены и секреты.'); return note; }
function cleanUrl(value) {
  try { const url = new URL(String(value)); if (url.protocol !== 'https:' || url.username || url.password || url.hash) return null; return url.href.slice(0, 2000); } catch { return null; }
}
function cleanList(value, max = 20) { return Array.isArray(value) ? [...new Set(value.map(item => { try { return cleanNote(item); } catch { return null; } }).filter(Boolean))].slice(-max) : []; }
function normalizeMemory(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const recentApps = Array.isArray(source.recentApps) ? [...new Set(source.recentApps.filter(v => typeof v === 'string' && /^[a-z0-9_-]{1,40}$/i.test(v)))] .slice(-20) : [];
  const recentUrls = Array.isArray(source.recentUrls) ? source.recentUrls.map(cleanUrl).filter(Boolean).slice(-20) : [];
  const favoriteTracks = Array.isArray(source.favoriteTracks) ? source.favoriteTracks.map(cleanUrl).filter(Boolean).slice(-30) : [];
  const aliases = {};
  if (source.aliases && typeof source.aliases === 'object' && !Array.isArray(source.aliases)) for (const [key, valuePath] of Object.entries(source.aliases).slice(0, 30)) {
    const name = cleanName(key); const filePath = typeof valuePath === 'string' ? valuePath.trim() : '';
    if (name && /^[A-Za-z]:\\[^*?"<>|\r\n]+\.exe$/i.test(filePath) && filePath.length <= 520) aliases[name] = filePath;
  }
  const profileSource = source.profile && typeof source.profile === 'object' ? source.profile : {};
  let userName = ''; let assistantName = 'Portalus';
  try { userName = cleanDisplayName(profileSource.userName || ''); } catch {}
  try { assistantName = cleanDisplayName(profileSource.assistantName || 'Portalus'); } catch {}
  return { recentApps, recentUrls, favoriteTracks, aliases, profile: { userName, assistantName, preferences: cleanList(profileSource.preferences), routines: cleanList(profileSource.routines), important: cleanList(profileSource.important) } };
}
function recordApp(memory, id) { const next = normalizeMemory(memory); next.recentApps = [...next.recentApps.filter(item => item !== id), id].slice(-20); return next; }
function recordUrl(memory, value) { const url = cleanUrl(value); const next = normalizeMemory(memory); if (url) next.recentUrls = [...next.recentUrls.filter(item => item !== url), url].slice(-20); return next; }
function addFavorite(memory, value) { const url = cleanUrl(value); if (!url) throw new Error('Избранный трек должен быть безопасной HTTPS-ссылкой без пароля.'); const next = normalizeMemory(memory); next.favoriteTracks = [...new Set([...next.favoriteTracks, url])].slice(-30); return next; }
function addAlias(memory, name, filePath) { const key = cleanName(name); if (!key) throw new Error('Название приложения пустое.'); if (!/^[A-Za-z]:\\[^*?"<>|\r\n]+\.exe$/i.test(filePath) || filePath.length > 520) throw new Error('Разрешается только выбранный EXE-файл Windows.'); const next = normalizeMemory(memory); next.aliases[key] = filePath; return next; }
function rememberProfile(memory, field, value) { if (!['userName', 'assistantName'].includes(field)) throw new Error('Поле профиля не разрешено.'); const next = normalizeMemory(memory); next.profile[field] = cleanDisplayName(value); return next; }
function rememberNote(memory, kind, value) { if (!['preferences', 'routines', 'important'].includes(kind)) throw new Error('Тип шаблона не разрешён.'); const next = normalizeMemory(memory); next.profile[kind] = [...new Set([...next.profile[kind], cleanNote(value)])].slice(-20); return next; }
function clearProfileMemory(memory) { const next = normalizeMemory(memory); return { ...DEFAULT_MEMORY, recentApps: next.recentApps, recentUrls: next.recentUrls, favoriteTracks: next.favoriteTracks, aliases: next.aliases }; }
module.exports = { DEFAULT_MEMORY, normalizeMemory, recordApp, recordUrl, addFavorite, addAlias, rememberProfile, rememberNote, clearProfileMemory, cleanUrl, cleanName, cleanNote };
