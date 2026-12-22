import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import register from '../index.js';

// Optional checkout-based integration test; neither extension imports the other at runtime.
const helper = new URL('../../pi-discovery/test/helpers.mjs', import.meta.url);
const carrier = (id, timestamp) => ({
  role: 'custom', customType: 'capability-prefetch', timestamp,
  details: { prefetch: { rounds: [{
    toolsAdded: [{ name: 'read' }],
    messages: [
      { role: 'assistant', timestamp, content: [{ type: 'toolCall', id, name: 'read' }] },
      { role: 'toolResult', timestamp, toolCallId: id, content: id },
    ],
  }] } },
});
for (const first of ['context', 'discovery']) {
  test(`preserve only current prefetch, calls and schemas (${first} first)`, {
    skip: !existsSync(helper) && 'requires adjacent pi-discovery checkout',
  }, async () => {
    const { setup } = await import(helper.href);
    const settings = { contextManagement: { idle: { enabled: true, maxMessages: 1, maxCharsPerMessage: 120 } } };
    const discovery = setup({ settings, tools: [{ name: 'read', parameters: {} }] }).handlers.context;
    let context;
    register({ getSettings: () => settings, on: (_, fn) => { context = fn; } });
    let messages = [
      { role: 'user', timestamp: 0, content: 'original' }, carrier('old', 5),
      { role: 'user', timestamp: 10, content: 'A'.repeat(500) },
      { role: 'user', timestamp: 300000, content: 'continue' }, carrier('new', 300001),
    ];
    for (const fn of first === 'context' ? [context, discovery] : [discovery, context]) {
      messages = (await fn({ messages }, {}))?.messages ?? messages;
    }
    const systems = messages.filter(m => m.role === 'system');
    assert.deepEqual(systems.flatMap(m => m.toolsAdded.map(t => t.name)), ['read']);
    messages = messages.filter(m => m.role !== 'system');
    assert.deepEqual(messages.map(m => m.role), ['user', 'custom', 'assistant', 'toolResult']);
    assert.doesNotMatch(messages[0].content, /original|A{121}/);
    assert.match(messages[0].content, /AAA/);
    assert.equal(messages[2].content[0].id, 'new');
    assert.equal(messages[3].toolCallId, 'new');
  });
}
