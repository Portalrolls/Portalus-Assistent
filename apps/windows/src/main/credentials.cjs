'use strict';
// API keys never enter preferences.json or the renderer. They are stored
// encrypted with Windows DPAPI (safeStorage) in userData and decrypted
// only inside the main process for outbound model requests.
const { safeStorage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

let cached = '';
let loaded = false;

function filePath(base) { return path.join(base, 'credentials.bin'); }

function encryptionReady() {
  if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== 'function') return false;
  return safeStorage.isEncryptionAvailable();
}

async function load(base) {
  if (loaded) return;
  loaded = true;
  cached = '';
  try {
    if (!encryptionReady()) return;
    const raw = await fs.readFile(filePath(base));
    const value = safeStorage.decryptString(raw);
    if (typeof value === 'string' && value.length <= 400) cached = value;
  } catch { cached = ''; }
}

async function persist(base) {
  if (!encryptionReady()) throw new Error('Шифрование Windows недоступно, ключ не сохраняется на диск.');
  await fs.mkdir(base, { recursive: true });
  const target = filePath(base);
  await fs.writeFile(target + '.tmp', safeStorage.encryptString(cached), { mode: 0o600 });
  await fs.rename(target + '.tmp', target);
}

async function set(base, key) {
  cached = key;
  await persist(base);
}

async function clear(base) {
  cached = '';
  await fs.rm(filePath(base), { force: true });
}

function get() { return cached; }
function has() { return cached.length > 0; }

module.exports = { load, set, clear, get, has };
