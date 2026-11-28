'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../src/shared/commands.cjs');
const { addFavorite, recordApp, normalizeMemory } = require('../src/shared/memory.cjs');
test('understands favorite tracks, folders and daily bundle', () => {
  assert.deepEqual(parseCommand('Portalus, открой мои любимые треки'), { type: 'favorites' });
  assert.deepEqual(parseCommand('открой папку загрузки'), { type: 'folder', id: 'downloads' });
  assert.deepEqual(parseCommand('запусти всё сегодня'), { type: 'bundle' });
  assert.deepEqual(parseCommand('запусти геншин'), { type: 'named-launch', name: 'геншин' });
});
test('stores only HTTPS favorites and bounded app history', () => {
  const first = addFavorite({}, 'https://music.youtube.com/watch?v=abc');
  assert.equal(first.favoriteTracks.length, 1);
  assert.throws(() => addFavorite({}, 'http://bad.example/track'));
  const memory = recordApp(recordApp({}, 'notepad'), 'calculator');
  assert.deepEqual(memory.recentApps, ['notepad', 'calculator']);
  assert.deepEqual(normalizeMemory({ recentUrls: ['https://example.org/a?x=1#fragment'] }).recentUrls, []);
});
