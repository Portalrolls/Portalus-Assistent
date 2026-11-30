'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenAICompat, AGENT_TOOLS, normalizeToolCalls } = require('../src/main/ai.cjs');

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

test('OpenAI-compatible models can request validated structured tool calls', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    assert.ok(Array.isArray(body.tools));
    return new Response(JSON.stringify({ choices: [{ message: {
      content: null,
      tool_calls: [{ type: 'function', function: { name: 'set_timer', arguments: '{"seconds":90}' } }]
    } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await OpenAICompat.chat({
      apiKey: 'test-key', apiEndpoint: 'https://api.deepseek.com', apiProvider: 'deepseek', model: 'deepseek-chat'
    }, [{ role: 'user', content: 'Поставь таймер на 90 секунд' }], 1000, 10000, AGENT_TOOLS);
    assert.deepEqual(result.toolCalls, [{ name: 'set_timer', args: { seconds: 90 } }]);
  } finally { global.fetch = originalFetch; }
});
test('agent tool call parser rejects malformed arguments and caps tool calls', () => {
  const calls = normalizeToolCalls([
    { function: { name: 'set_timer', arguments: '{"seconds":30}' } },
    { function: { name: 'search_default_browser', arguments: '{"query":"weather"}' } },
    { function: { name: 'launch_app', arguments: '{bad json}' } },
    { function: { name: 'open_folder', arguments: '{"id":"desktop"}' } }
  ]);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { name: 'set_timer', args: { seconds: 30 } });
  assert.ok(AGENT_TOOLS.some(tool => tool.function.name === 'inspect_screen'));
  assert.ok(AGENT_TOOLS.some(tool => tool.function.name === 'set_cursor_control'));
  assert.ok(AGENT_TOOLS.some(tool => tool.function.name === 'click_cursor'));
  assert.ok(AGENT_TOOLS.some(tool => tool.function.name === 'set_cursor_control'));
  assert.ok(AGENT_TOOLS.some(tool => tool.function.name === 'click_cursor'));
});
