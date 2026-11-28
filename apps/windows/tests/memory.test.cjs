'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../src/shared/commands.cjs');
const { addFavorite, recordApp, normalizeMemory, rememberProfile, rememberNote } = require('../src/shared/memory.cjs');
test('understands favorite tracks, folders and daily bundle', () => {
  assert.deepEqual(parseCommand('Portalus, открой мои любимые треки'), { type: 'favorites' });
  assert.deepEqual(parseCommand('открой папку загрузки'), { type: 'folder', id: 'downloads' });
  assert.deepEqual(parseCommand('запусти всё сегодня'), { type: 'bundle' });
  assert.deepEqual(parseCommand('запусти геншин'), { type: 'named-launch', name: 'геншин' });
  assert.deepEqual(parseCommand('Portalus, прочитай текущую страницу'), { type: 'browser-read', question: '' });
});
test('stores only HTTPS favorites and bounded app history', () => {
  const first = addFavorite({}, 'https://music.youtube.com/watch?v=abc');
  assert.equal(first.favoriteTracks.length, 1);
  assert.throws(() => addFavorite({}, 'http://bad.example/track'));
  const memory = recordApp(recordApp({}, 'notepad'), 'calculator');
  assert.deepEqual(memory.recentApps, ['notepad', 'calculator']);
  assert.deepEqual(normalizeMemory({ recentUrls: ['https://example.org/a?x=1#fragment'] }).recentUrls, []);
});
test('keeps explicit profile memory bounded and rejects secrets', () => {
  const profile = rememberProfile({}, 'userName', 'Дела');
  const withRule = rememberNote(profile, 'routines', 'Открывай музыку через подтверждённую ссылку');
  assert.equal(withRule.profile.userName, 'Дела');
  assert.equal(withRule.profile.routines.length, 1);
  assert.throws(() => rememberNote(withRule, 'important', 'мой password hunter2'));
  assert.equal(normalizeMemory({ profile: { userName: 'A\nB', assistantName: 'Portalus', routines: ['token=abc'] } }).profile.routines.length, 0);
});
