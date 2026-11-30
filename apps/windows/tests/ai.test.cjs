'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenAICompat } = require('../src/main/ai.cjs');

test('API model discovery does not require a model to be selected first', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, 'https://api.deepseek.com/models');
    assert.equal(options.method, 'GET');
    return new Response(JSON.stringify({ data: [{ id: 'deepseek-chat' }] }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  try {
    const models = await OpenAICompat.models({
      apiKey: 'test-key', apiEndpoint: 'https://api.deepseek.com', apiProvider: 'deepseek', model: ''
    });
    assert.deepEqual(models, ['deepseek-chat']);
  } finally { global.fetch = originalFetch; }
});
