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
