'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ChordDetector } = require('../src/shared/chord.cjs');
const { endpoint, apiEndpoint, validateRequest, prefs, API_PROVIDERS, KEY_PROVIDERS } = require('../src/shared/security.cjs');
const { scriptArgs } = require('../src/main/windows.cjs');
const { readFileSync } = require('node:fs');
const path = require('node:path');

test('F8+G triggers only on overlapping fresh hold and release', () => {
  const chord = new ChordDetector({ debounceMs: 180 });
  assert.equal(chord.sample(false, false, 1), false);
  assert.equal(chord.sample(true, false, 2), false);
  assert.equal(chord.sample(true, true, 3), true);
  assert.equal(chord.sample(true, true, 4), false);
  assert.equal(chord.sample(false, false, 5), false);
  assert.equal(chord.sample(false, true, 6), false);
  assert.equal(chord.sample(false, false, 7), false);
});

test('endpoint accepts private HTTP and rejects public HTTP or credentials', () => {
  assert.equal(endpoint('http://127.0.0.1:11434/'), 'http://127.0.0.1:11434');
  assert.throws(() => endpoint('http://public.example/'));
  assert.throws(() => endpoint('https://user:pass@example.com/'));
  assert.throws(() => endpoint('https://example.com/api'));
});

test('api endpoint accepts HTTPS bases with bounded paths only', () => {
  assert.equal(apiEndpoint('https://open.bigmodel.cn/api/paas/v4/'), 'https://open.bigmodel.cn/api/paas/v4');
  assert.equal(apiEndpoint('https://openrouter.ai/api/v1'), 'https://openrouter.ai/api/v1');
  assert.throws(() => apiEndpoint('http://open.bigmodel.cn/api/paas/v4'));
  assert.throws(() => apiEndpoint('https://user:pass@open.bigmodel.cn/api/v1'));
  assert.throws(() => apiEndpoint('https://open.bigmodel.cn/api/v4?key=x'));
  assert.throws(() => apiEndpoint('https://127.0.0.1/api'));
});

test('provider prefs accept both backends and reject unknown ones', () => {
  const base = { ...require('../src/shared/security.cjs').DEFAULT_PREFS, memory: { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} } };
  assert.equal(prefs({ ...base, provider: 'openai', apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4' }).provider, 'openai');
  assert.throws(() => prefs({ ...base, provider: 'shell' }));
  assert.throws(() => validateRequest({ action: 'api.key.set', data: { key: 'short' } }));
  assert.throws(() => validateRequest({ action: 'api.key.set', data: { key: 'with space key' } }));
  assert.deepEqual(validateRequest({ action: 'api.key.set', data: { key: 'abcd1234efgh5678' } }), { action: 'api.key.set', data: { key: 'abcd1234efgh5678' } });
  assert.deepEqual(validateRequest({ action: 'api.key.clear', data: {} }), { action: 'api.key.clear', data: {} });
});

test('request schema rejects arbitrary operations and shell-like process values', () => {
  assert.throws(() => validateRequest({ action: 'child_process', data: {} }));
  assert.throws(() => validateRequest({ action: 'processes.terminate', data: { pid: 'taskkill', started: '1234567890' } }));
  assert.deepEqual(validateRequest({ action: 'apps.launch', data: { id: 'notepad' } }), { action: 'apps.launch', data: { id: 'notepad' } });
});

test('visible browser accepts only safe HTTPS pages', () => {
  assert.deepEqual(validateRequest({ action: 'browser.open', data: { url: 'https://example.com/page' } }), { action: 'browser.open', data: { url: 'https://example.com/page' } });
  assert.throws(() => validateRequest({ action: 'browser.open', data: { url: 'http://example.com' } }));
  assert.throws(() => validateRequest({ action: 'browser.open', data: { url: 'https://user:pass@example.com' } }));
  assert.throws(() => validateRequest({ action: 'browser.open', data: { url: 'https://example.com/#private' } }));
});

test('media bridge exposes only fixed snapshot and toggle operations', () => {
  assert.deepEqual(validateRequest({ action: 'media.snapshot', data: {} }), { action: 'media.snapshot', data: {} });
  assert.deepEqual(validateRequest({ action: 'media.toggle', data: {} }), { action: 'media.toggle', data: {} });
  assert.throws(() => validateRequest({ action: 'media.toggle', data: { command: 'powershell' } }));
  assert.match(scriptArgs('media').join(' '), /media\.ps1/);
  assert.throws(() => scriptArgs('media', ['toggle']));
});

test('appearance prefs accept three motion styles and a sane city', () => {
  const base = { ...require('../src/shared/security.cjs').DEFAULT_PREFS, memory: { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} } };
  for (const motion of ['springy', 'standard', 'calm']) {
    assert.equal(prefs({ ...base, motion }).motion, motion);
  }
  assert.throws(() => prefs({ ...base, motion: 'wobbly' }));
  assert.equal(prefs({ ...base, weatherCity: 'Санкт-Петербург' }).weatherCity, 'Санкт-Петербург');
  assert.throws(() => prefs({ ...base, weatherCity: '' }));
  assert.throws(() => prefs({ ...base, weatherCity: '<script>' }));
  assert.throws(() => prefs({ ...base, hotbar: 'yes' }));
  assert.equal(prefs({ ...base, hotbar: false, liveBars: false, reminderSound: false }).hotbar, false);
});

test('weather and pair operations validate city bounds and empty payloads', () => {
  assert.deepEqual(validateRequest({ action: 'weather.fetch', data: { city: 'Москва' } }), { action: 'weather.fetch', data: { city: 'Москва' } });
  assert.deepEqual(validateRequest({ action: 'weather.fetch', data: {} }), { action: 'weather.fetch', data: {} });
  assert.throws(() => validateRequest({ action: 'weather.fetch', data: { city: 'A'.repeat(65) } }));
  assert.throws(() => validateRequest({ action: 'weather.fetch', data: { city: 'bad\ncity' } }));
  assert.deepEqual(validateRequest({ action: 'pair.info', data: {} }), { action: 'pair.info', data: {} });
});

test('voice transcribe accepts bounded audio payloads and rejects junk', () => {
  const audio = Buffer.from('webmaudio').toString('base64');
  assert.deepEqual(validateRequest({ action: 'voice.transcribe', data: { audio, mime: 'audio/webm;codecs=opus' } }),
    { action: 'voice.transcribe', data: { audio, mime: 'audio/webm;codecs=opus' } });
  assert.throws(() => validateRequest({ action: 'voice.transcribe', data: { audio: '<img>', mime: 'audio/webm' } }));
  assert.throws(() => validateRequest({ action: 'voice.transcribe', data: { audio, mime: 'text/html' } }));
  assert.throws(() => validateRequest({ action: 'voice.transcribe', data: { audio: 'A'.repeat(17 * 1024 * 1024), mime: 'audio/webm' } }));
  assert.throws(() => validateRequest({ action: 'voice.transcribe', data: {} }));
});

test('autoHide is a validated boolean and defaults on', () => {
  const base = { ...require('../src/shared/security.cjs').DEFAULT_PREFS, memory: { recentApps: [], recentUrls: [], favoriteTracks: [], aliases: {} } };
  assert.equal(base.autoHide, true);
  assert.equal(prefs({ ...base, autoHide: false }).autoHide, false);
  assert.throws(() => prefs({ ...base, autoHide: 'always' }));
});

test('API provider presets use unique ids and valid HTTPS endpoints', () => {
  const ids = Object.keys(API_PROVIDERS);
  assert.equal(new Set(ids).size, ids.length);
  for (const [id, provider] of Object.entries(API_PROVIDERS)) {
    if (id === 'custom') { assert.equal(provider.endpoint, ''); continue; }
    assert.equal(apiEndpoint(provider.endpoint), provider.endpoint);
    assert.ok(provider.models.length > 0);
  }
  assert.equal(prefs({ ...require('../src/shared/security.cjs').DEFAULT_PREFS, apiProvider: 'deepseek' }).apiProvider, 'deepseek');
  assert.throws(() => prefs({ ...require('../src/shared/security.cjs').DEFAULT_PREFS, apiProvider: 'unknown' }));
});

test('Pollinations is a separately allowed encrypted key slot and image provider', () => {
  const base = require('../src/shared/security.cjs').DEFAULT_PREFS;
  assert.equal(prefs({ ...base, imageProvider: 'pollinations' }).imageProvider, 'pollinations');
  assert.equal(prefs({ ...base, imageProvider: 'automatic1111' }).imageProvider, 'automatic1111');
  assert.throws(() => prefs({ ...base, imageProvider: 'unknown' }));
  assert.ok(KEY_PROVIDERS.has('pollinations'));
  assert.equal(validateRequest({ action: 'api.key.set', data: { key: 'pollinations-secret-key', providerId: 'pollinations' } }).data.providerId, 'pollinations');
  assert.equal(validateRequest({ action: 'api.key.clear', data: { providerId: 'pollinations' } }).data.providerId, 'pollinations');
});

test('preload exposes only the compact chat actions used by the island', () => {
  const preload = readFileSync(path.join(__dirname, '../src/main/preload.cjs'), 'utf8');
  for (const action of ['compact.chat.open', 'compact.chat.close', 'compact.tools.toggle']) {
    assert.ok(preload.includes("'" + action + "'"));
  }
});

test('file attach and voice-call status IPC are schema-validated', () => {
  assert.equal(validateRequest({ action: 'file.attach', data: {} }).action, 'file.attach');
  assert.deepEqual(validateRequest({ action: 'voice.call.state', data: { active: true, listening: false } }).data, { active: true, listening: false });
  assert.throws(() => validateRequest({ action: 'voice.call.state', data: { active: 'yes', listening: false } }));
  const preload = readFileSync(path.join(__dirname, '../src/main/preload.cjs'), 'utf8');
  assert.ok(preload.includes("'file.attach'"));
  assert.ok(preload.includes("'voice.call.state'"));
});

test('cursor control requires explicit state and bounded coordinates', () => {
  assert.deepEqual(validateRequest({ action: 'cursor.control.set', data: { enabled: true } }).data, { enabled: true });
  assert.deepEqual(validateRequest({ action: 'cursor.perform', data: { action: 'move', x: 100, y: 200 } }).data, { action: 'move', x: 100, y: 200 });
  assert.throws(() => validateRequest({ action: 'cursor.perform', data: { action: 'delete', x: 100, y: 200 } }));
  assert.throws(() => validateRequest({ action: 'cursor.perform', data: { action: 'click', x: 40000, y: 10 } }));
  assert.ok(scriptArgs('pointer').some(value => value.endsWith('pointer.ps1')));
  assert.throws(() => scriptArgs('pointer', ['-Command', 'calc.exe']));
});

test('legacy Windows SAPI actions are no longer exposed', () => {
  assert.throws(() => validateRequest({ action: 'voice.speak', data: { text: 'hello' } }));
  assert.throws(() => validateRequest({ action: 'voice.listen', data: {} }));
  const preload = readFileSync(path.join(__dirname, '../src/main/preload.cjs'), 'utf8');
  assert.ok(!preload.includes("'voice.speak'"));
  assert.ok(!preload.includes("'voice.listen'"));
});

test('settings accept an optional vision model and reject multiline IDs', () => {
  const defaults = require('../src/shared/security.cjs').DEFAULT_PREFS;
  const valid = validateRequest({ action: 'settings.save', data: { ...defaults, visionModel: 'qwen/qwen2.5-vl-72b-instruct' } });
  assert.equal(valid.data.visionModel, 'qwen/qwen2.5-vl-72b-instruct');
  assert.throws(() => validateRequest({ action: 'settings.save', data: { ...defaults, visionModel: 'model' + String.fromCharCode(10) + 'other' } }));
});

test('Windows adapter no longer contains legacy SAPI speech paths', () => {
  const source = readFileSync(path.join(__dirname, '../src/main/windows.cjs'), 'utf8');
  assert.ok(!source.includes('SAPI'));
});

test('compact chat resize accepts a safe dynamic height only', () => {
  assert.equal(validateRequest({ action: 'compact.chat.resize', data: { height: 76 } }).data.height, 76);
  assert.equal(validateRequest({ action: 'compact.chat.resize', data: { height: 164 } }).data.height, 164);
  assert.throws(() => validateRequest({ action: 'compact.chat.resize', data: { height: 165 } }));
  assert.throws(() => validateRequest({ action: 'compact.chat.resize', data: { height: 'auto' } }));
});

test('Windows island always registers a reliable fallback shortcut', () => {
  const source = readFileSync(path.join(__dirname, '../src/main/index.cjs'), 'utf8');
  assert.ok(source.includes("globalShortcut.register('CommandOrControl+Shift+Space', toggleIslandFromShortcut)"));
  assert.ok(source.includes('function toggleIslandFromShortcut()'));
  assert.ok(source.includes("case 'compact.chat.resize':"));
});
