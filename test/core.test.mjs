import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { DEFAULT_CONFIG, normalizeConfig, effectiveCap } from '../src/config.js';
import { StateStore, emptyState, normalizeLoadedState, stateDirFor } from '../src/state-store.js';
import { buildWakeBatch, carrierPrompt, carrierTitle, truncateUtf8 } from '../src/delivery.js';
import {
  normalizeMessage, resolveConcord, validateInbox, drainInbox,
} from '../src/concord-cli.js';

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('config: defaults, limits and unlimited', () => {
  const config = normalizeConfig({});
  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.equal(normalizeConfig({ maxWakeTurns: 0 }).maxWakeTurns, 0);
  assert.equal(normalizeConfig({ maxWakeTurns: 500 }).maxWakeTurns, 500);
  assert.equal(normalizeConfig({ maxWakeTurns: -3 }).maxWakeTurns, 0);
  assert.equal(normalizeConfig({ pollIntervalSeconds: 1 }).pollIntervalSeconds, 5);
  assert.equal(normalizeConfig({ pollIntervalSeconds: 999 }).pollIntervalSeconds, 300);
  assert.ok(normalizeConfig({ maxPayloadBytes: 2048, maxMessageBytes: 999999 }).maxMessageBytes <= 1024);
});

test('config: effectiveCap uses subscription override or config default', () => {
  const config = { maxWakeTurns: 20 };
  assert.equal(effectiveCap({ maxWakeTurns: null }, config), 20);
  assert.equal(effectiveCap({ maxWakeTurns: 5 }, config), 5);
  assert.equal(effectiveCap({ maxWakeTurns: 0 }, config), 0);
  assert.equal(effectiveCap({ maxWakeTurns: 0 }, { maxWakeTurns: 0 }), 0);
});

test('delivery: truncateUtf8 stays within budget and marks truncation', () => {
  const long = '汉'.repeat(100);
  const result = truncateUtf8(long, 30);
  assert.equal(result.truncated, true);
  assert.ok(result.text.endsWith('…[truncated]'));
  assert.ok(Buffer.byteLength(result.text, 'utf8') <= 60);
  const short = truncateUtf8('hello', 30);
  assert.deepEqual(short, { text: 'hello', truncated: false });
});

test('delivery: buildWakeBatch respects message count, payload size and wake limit', () => {
  const config = normalizeConfig({ maxMessagesPerWake: 2, maxPayloadBytes: 4096, maxMessageBytes: 1024 });
  const sub = {
    wakeCount: 4,
    maxWakeTurns: null,
    pending: [
      { messageId: 'a', content: 'one', senderAgentId: 's', expectsReply: true },
      { messageId: 'b', content: 'two', senderAgentId: 's' },
      { messageId: 'c', content: 'three', senderAgentId: 's' },
    ],
  };
  const built = buildWakeBatch(sub, config, 20, '2026-01-01T00:00:00.000Z');
  assert.equal(built.batch.length, 2);
  assert.equal(built.payload.wake.number, 5);
  assert.equal(built.payload.wake.limit, 20);
  assert.equal(built.text, JSON.stringify(built.payload));
  assert.ok(Buffer.byteLength(built.text, 'utf8') <= config.maxPayloadBytes);

  const unlimited = buildWakeBatch(sub, config, 0, '2026-01-01T00:00:00.000Z');
  assert.equal(unlimited.payload.wake.limit, null);
});

test('delivery: carrier task text includes the inbox identity', () => {
  const sub = {
    label: 'demo', sessionId: '<SESSION_ID>', inbox: {
      provider: 'demo', agentId: '<AGENT_ID>', repoRoot: '<ROOT>',
    },
  };
  const title = carrierTitle(sub);
  const prompt = carrierPrompt(sub);
  assert.ok(title.includes('demo'));
  assert.ok(prompt.includes('<AGENT_ID>'));
  assert.ok(prompt.includes('<ROOT>'));
});

test('concord: validateInbox rejects malformed inputs', () => {
  assert.throws(() => validateInbox({ provider: 'bad provider', agentId: 'a', repoRoot: tmpDir('cw-') }));
  assert.throws(() => validateInbox({ provider: 'ok', agentId: 'bad id', repoRoot: tmpDir('cw-') }));
  assert.throws(() => validateInbox({ provider: 'ok', agentId: 'a', repoRoot: 'relative/path' }));
  const dir = tmpDir('cw-');
  assert.deepEqual(validateInbox({ provider: 'deepseek', agentId: 'kind:name', repoRoot: dir }),
    { provider: 'deepseek', agentId: 'kind:name', repoRoot: dir });
});

test('concord: resolveConcord supports configured JS entry', () => {
  const dir = tmpDir('cw-');
  const script = path.join(dir, 'cli.js');
  fs.writeFileSync(script, '');
  const resolved = resolveConcord({ concordCommand: script }, {}, 'linux');
  assert.equal(resolved.file, process.execPath);
  assert.deepEqual(resolved.prefixArgs, [script]);
});

test('concord: drainInbox invokes the CLI and parses messages', async () => {
  const dir = tmpDir('cw-');
  const script = path.join(dir, 'cli.js');
  fs.writeFileSync(script, [
    'process.stdout.write(JSON.stringify([',
    '  { messageId: "m1", senderAgentId: "peer:1", content: "hi", messageKind: "prompt", expectsReply: true, deliveryLatencyMs: 12 }',
    ']));',
  ].join('\n'));
  const messages = await drainInbox({
    inbox: { provider: 'deepseek', agentId: 'kind:name', repoRoot: dir },
    invocation: { file: process.execPath, prefixArgs: [script], env: {} },
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].messageId, 'm1');
  assert.equal(messages[0].expectsReply, true);
  assert.equal(messages[0].deliveryLatencyMs, 12);
});

test('concord: drainInbox treats empty output as no messages and rejects bad JSON', async () => {
  const dir = tmpDir('cw-');
  const empty = path.join(dir, 'empty.js');
  fs.writeFileSync(empty, '');
  const none = await drainInbox({
    inbox: { provider: 'deepseek', agentId: 'kind:name', repoRoot: dir },
    invocation: { file: process.execPath, prefixArgs: [empty], env: {} },
  });
  assert.deepEqual(none, []);
  const bad = path.join(dir, 'bad.js');
  fs.writeFileSync(bad, 'process.stdout.write("not json")');
  await assert.rejects(() => drainInbox({
    inbox: { provider: 'deepseek', agentId: 'kind:name', repoRoot: dir },
    invocation: { file: process.execPath, prefixArgs: [bad], env: {} },
  }), /不是有效 JSON/);
});

test('state-store: round trip, corrupt recovery, stateDirFor', () => {
  const dir = tmpDir('cw-');
  const store = new StateStore(dir);
  const state = emptyState();
  state.masterEnabled = true;
  state.subscriptions.push({
    id: 'sub_1', label: 'L', sessionId: 'session-abc', inbox: { provider: 'p', agentId: 'a', repoRoot: '<ROOT>' },
    enabled: true, wakeCount: 2, maxWakeTurns: null, wakeLimitReached: false, scheduleTaskId: 't',
    pending: [{ messageId: 'm1', content: 'x' }], seenMessageIds: ['m1'], lastPollAt: null,
    lastDeliveryAt: null, lastError: null, pausedReason: null,
  });
  store.save(state);
  const loaded = store.load();
  assert.equal(loaded.error, null);
  assert.equal(loaded.state.masterEnabled, true);
  assert.equal(loaded.state.subscriptions[0].wakeCount, 2);
  assert.equal(loaded.state.subscriptions[0].pending[0].messageId, 'm1');

  fs.writeFileSync(store.file, '{broken');
  const recovered = store.load();
  assert.match(recovered.error, /corrupt/);
  assert.deepEqual(recovered.state, emptyState());
  assert.ok(fs.readdirSync(dir).some((name) => name.startsWith('state.corrupt-')));

  assert.equal(stateDirFor({ stateDir: path.join(dir, 'custom') }, {}, dir), path.join(dir, 'custom'));
  assert.equal(stateDirFor({ stateDir: '' }, { DSH_HOME: path.join(dir, 'home') }, dir),
    path.join(dir, 'home', 'concord-wake'));
});

test('state-store: normalization drops malformed messages and keeps defaults', () => {
  const state = normalizeLoadedState({
    masterEnabled: 'yes',
    subscriptions: [{ sessionId: 's', pending: [null, { messageId: 'm' }], seenMessageIds: [1, 'x'] }],
  });
  assert.equal(state.masterEnabled, false);
  assert.equal(state.subscriptions.length, 1);
  assert.equal(state.subscriptions[0].pending.length, 1);
  assert.deepEqual(state.subscriptions[0].seenMessageIds, ['x']);
  assert.equal(normalizeMessage({ content: 5 }).content, '5');
});
