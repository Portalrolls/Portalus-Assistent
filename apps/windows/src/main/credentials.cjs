'use strict';
const { safeStorage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const PROVIDERS = new Set(['glm', 'openrouter', 'groq', 'deepseek', 'siliconflow', 'together', 'cerebras', 'mistral', 'custom', 'pollinations']);
const cache = new Map();
let loaded = false;
function normalizeProvider(value = 'glm') {
  if (typeof value !== 'string' || !PROVIDERS.has(value)) throw new Error('Неизвестный API-сервис.');
  return value;
}
function filePath(base, provider) { return path.join(base, 'credentials.' + normalizeProvider(provider) + '.bin'); }
function encryptionReady() {
  return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable());
}
async function readKey(target) {
  try {
    const raw = await fs.readFile(target);
    const value = safeStorage.decryptString(raw);
    return typeof value === 'string' && value.length <= 400 ? value : '';
  } catch { return ''; }
}
async function persist(base, provider) {
  if (!encryptionReady()) throw new Error('Шифрование Windows недоступно, ключ не сохраняется на диск.');
  await fs.mkdir(base, { recursive: true });
  const target = filePath(base, provider);
  await fs.writeFile(target + '.tmp', safeStorage.encryptString(cache.get(provider) || ''), { mode: 0o600 });
  await fs.rename(target + '.tmp', target);
}
async function load(base) {
  if (loaded) return;
  loaded = true; cache.clear();
  if (!encryptionReady()) return;
  for (const provider of PROVIDERS) {
    const value = await readKey(filePath(base, provider));
    if (value) cache.set(provider, value);
  }
  if (!cache.has('glm')) {
    const legacy = await readKey(path.join(base, 'credentials.bin'));
    if (legacy) {
      cache.set('glm', legacy);
      await persist(base, 'glm').catch(() => {});
      await fs.rm(path.join(base, 'credentials.bin'), { force: true }).catch(() => {});
    }
  }
}
async function set(base, key, provider = 'glm') {
  const id = normalizeProvider(provider);
  cache.set(id, key);
  await persist(base, id);
}
async function clear(base, provider = 'glm') {
  const id = normalizeProvider(provider);
  cache.delete(id);
  await fs.rm(filePath(base, id), { force: true });
}
function get(provider = 'glm') { return cache.get(normalizeProvider(provider)) || ''; }
function has(provider = 'glm') { return get(provider).length > 0; }
module.exports = { load, set, clear, get, has };
