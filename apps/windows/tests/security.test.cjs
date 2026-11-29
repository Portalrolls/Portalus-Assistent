'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ChordDetector } = require('../src/shared/chord.cjs');
const { endpoint, validateRequest } = require('../src/shared/security.cjs');
const { scriptArgs } = require('../src/main/windows.cjs');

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
