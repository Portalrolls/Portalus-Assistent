'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../src/shared/commands.cjs');

test('image generation requests are recognized without swallowing normal chat', () => {
  assert.deepEqual(parseCommand('Сгенерируй картинку красной лисы в снегу'), {
    type: 'image-generate',
    prompt: 'красной лисы в снегу'
  });
  assert.equal(parseCommand('Расскажи, как рисовать лису'), null);
});

test('screen inspection and saved game launches are recognized', () => {
  assert.deepEqual(parseCommand('Посмотри экран'), {
    type: 'screen-read',
    question: 'Что происходит на экране?'
  });
  assert.deepEqual(parseCommand('Запусти игру Minecraft'), {
    type: 'named-launch',
    name: 'minecraft'
  });
});
