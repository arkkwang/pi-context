import test from 'node:test';
import assert from 'node:assert/strict';
import register from '../index.js';
import { idleContextOptions } from '../config.js';

function setup({ settings }) {
  const handlers = {};
  register({ getSettings: () => settings, on: (event, fn) => { handlers[event] = fn; } });
  return { handlers };
}

function load(seconds = 270, file = 'test.jsonl', overrides = {}) {
  const idleContext = { enabled: true, ...(seconds === null ? {} : { thresholdSeconds: seconds }), ...overrides };
  const { handlers } = setup({ settings: { contextManagement: { idle: idleContext } } });
  const sessionManager = { getSessionId: () => 'test-id', getSessionFile: () => file };
  return async messages => (await handlers.context({ messages }, { sessionManager, cwd: process.cwd() }))?.messages ?? messages;
}
const user = (timestamp, content = '继续') => ({ role: 'user', timestamp, content });
const old = user(0, '原始目标');
const huge = { role: 'toolResult', content: 'SENSITIVE'.repeat(100000) };

test('strict threshold, configuration and no timer during tool runs', async () => {
  const project = load(null);
  for (const input of [[old], [old, huge, user(270000)], [old, user(undefined)],
    [old, { role: 'assistant', timestamp: 500000, content: [] }, huge]]) {
    assert.deepEqual(await project(input), input);
  }
  const input = [old, huge, user(270001)];
  assert.equal((await project(input)).length, 1);
  assert.deepEqual(await load(270, undefined, { enabled: false })(input), input);
  assert.deepEqual(await load(271)(input), input);
  assert.deepEqual(await load(270, undefined, { disableForCwd: [process.cwd()] })(input), input);
  for (const options of [{ enabled: 1 }, { thresholdSeconds: 0 }, { maxMessages: 1.5 },
    { maxCharsPerMessage: 4001 }, { disableForCwd: [null] }, { unknown: true }]) {
    assert.throws(() => idleContextOptions(options), /contextManagement.idle/);
  }
});

test('bounded prose only; current blocks, injected context and original transcript survive', async () => {
  const answer = { role: 'assistant', content: [
    { type: 'thinking', thinking: 'private' }, { type: 'toolCall', arguments: 'secret' },
    { type: 'text', text: 'start' + 'x'.repeat(5000) + 'end' }] };
  const blocks = [{ type: 'text', text: '新问题' }, { type: 'image', data: 'current' }];
  const extra = { role: 'custom', content: 'fresh' };
  const input = [old, ...Array(20).fill(answer), huge, user(300000, blocks), extra];
  const snapshot = structuredClone(input);
  const [first, second] = await load()(input);
  const prefix = first.content[0].text;
  assert.match(prefix, /pi-snap test-id .*原始目标.*start.*end/s);
  assert.doesNotMatch(prefix, /SENSITIVE|private|secret/);
  assert.ok(prefix.length < 3000);
  assert.deepEqual(first.content.slice(1), blocks);
  assert.equal(second, extra);
  assert.deepEqual(input, snapshot);
});

test('stable prefix on retries, tool calls, warm follow-ups and reload; latest gap wins', async () => {
  const project = load();
  const input = [old, huge, user(300000, '任务二')];
  const tail = [{ role: 'assistant', content: [{ type: 'toolCall', id: 'x' }] },
    { role: 'toolResult', toolCallId: 'x', content: 'result' }, user(301000)];
  const expected = [...await project(input), ...tail];
  assert.deepEqual(await load()([...input, ...tail]), expected);
  assert.deepEqual(await project(expected), expected);
  const next = await project([...input, ...tail, user(600000)]);
  assert.equal(next.length, 1);
  assert.match(next[0].content, /任务二/);
  assert.doesNotMatch(next[0].content, /result/);
  assert.deepEqual(await project([old, user(10)]), [old, user(10)]);
});

test('compacted history and in-memory session', async () => {
  const summary = { role: 'compactionSummary', summary: '完成第一步', timestamp: 1 };
  const [first] = await load(270, null)([summary, huge, user(300000)]);
  assert.match(first.content, /完成第一步/);
  assert.doesNotMatch(first.content, /pi-snap|SENSITIVE/);
});

test('long assistant requests and tools count as activity, not user idle time', async () => {
  const project = load();
  const response = { role: 'assistant', timestamp: 1000, durationMs: 900000, content: 'done' };
  for (const activity of [response, { ...huge, timestamp: 901000 }]) {
    const input = [old, activity, user(1171000)];
    assert.deepEqual(await project(input), input);
    assert.equal((await project([old, activity, user(1171001)])).length, 1);
  }
});

test('live configuration changes, disabled by default and fail open on errors', async () => {
  const settings = {};
  const { handlers } = setup({ settings });
  const messages = [old, huge, user(300000)];
  const warnings = [];
  const run = () => handlers.context({ messages }, { hasUI: true, ui: { notify: msg => warnings.push(msg) } });
  assert.equal(await run(), undefined);
  settings.contextManagement = { idle: { enabled: true } };
  assert.equal((await run()).messages.length, 1);
  settings.contextManagement = { unknown: true };
  assert.equal(await run(), undefined);
  assert.equal(await run(), undefined);
  assert.equal(warnings.length, 1);
});
