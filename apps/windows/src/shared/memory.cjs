'use strict';

const DEFAULT_MEMORY = Object.freeze({ recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} });
function cleanName(value) { return String(value || '').trim().toLocaleLowerCase('ru-RU').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40); }
function cleanUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) return null;
    return url.href.slice(0, 2000);
  } catch { return null; }
}
function normalizeMemory(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const recentApps = Array.isArray(source.recentApps) ? [...new Set(source.recentApps.filter(v => typeof v === 'string' && /^[a-z0-9_-]{1,40}$/i.test(v)))] .slice(-20) : [];
  const recentUrls = Array.isArray(source.recentUrls) ? source.recentUrls.map(cleanUrl).filter(Boolean).slice(-20) : [];
  const favoriteTracks = Array.isArray(source.favoriteTracks) ? source.favoriteTracks.map(cleanUrl).filter(Boolean).slice(-30) : [];
  const aliases = {};
  if (source.aliases && typeof source.aliases === 'object' && !Array.isArray(source.aliases)) {
    for (const [key, valuePath] of Object.entries(source.aliases).slice(0, 30)) {
      const name = cleanName(key);
      if (!name || typeof valuePath !== 'string') continue;
      const path = valuePath.trim();
      if (/^[A-Za-z]:\\[^*?"<>|\r\n]+\.exe$/i.test(path) && path.length <= 520) aliases[name] = path;
    }
  }
  return { recentApps, recentUrls, favoriteTracks, aliases };
}
function recordApp(memory, id) { const next = normalizeMemory(memory); next.recentApps = [...next.recentApps.filter(item => item !== id), id].slice(-20); return next; }
function recordUrl(memory, value) { const url = cleanUrl(value); const next = normalizeMemory(memory); if (url) next.recentUrls = [...next.recentUrls.filter(item => item !== url), url].slice(-20); return next; }
function addFavorite(memory, value) { const url = cleanUrl(value); if (!url) throw new Error('Избранный трек должен быть безопасной HTTPS-ссылкой без пароля.'); const next = normalizeMemory(memory); next.favoriteTracks = [...new Set([...next.favoriteTracks, url])].slice(-30); return next; }
function addAlias(memory, name, path) { const key = cleanName(name); if (!key) throw new Error('Название приложения пустое.'); if (!/^[A-Za-z]:\\[^*?"<>|\r\n]+\.exe$/i.test(path) || path.length > 520) throw new Error('Разрешается только выбранный EXE-файл Windows.'); const next = normalizeMemory(memory); next.aliases[key] = path; return next; }
module.exports = { DEFAULT_MEMORY, normalizeMemory, recordApp, recordUrl, addFavorite, addAlias, cleanUrl, cleanName };
