import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { normalizeConfig } from '../src/config.js';
import { emptyState } from '../src/state-store.js';
import { Controller } from '../src/controller.js';

const silentLog = { info() {}, warn() {}, error() {} };

function tmpRepo() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cw-repo-'));
}

function makeHarness(overrides = {}) {
  const config = normalizeConfig(overrides.config || {});
  const state = overrides.state || emptyState();
  let saves = 0;
  const store = { save() { saves += 1; } };
  const tasks = new Map();
  let taskSeq = 0;
  const schedule = {
    created: [],
    submitted: [],
    async view({ id }) {
      const task = tasks.get(id);
      return task || { id, code: 'schedule_not_found' };
    },
    async create(request) {
      const id = `task-${++taskSeq}`;
      const task = { id, ...request, status: 'active' };
      tasks.set(id, task);
      schedule.created.push(task);
      return task;
    },
    async submit(id, candidate) {
      if (schedule.submitError) {
        const error = schedule.submitError;
        if (schedule.submitOnce) schedule.submitError = null;
        throw error;
      }
      schedule.submitted.push({ id, candidate });
    },
    async edit(request) {
      if (request.action === 'delete') tasks.delete(request.id);
      return { id: request.id, deleted: true };
    },
    tasks,
  };
  let drainQueue = overrides.messages ? [overrides.messages] : [];
  let drainCalls = 0;
  const drain = async () => {
    drainCalls += 1;
    if (overrides.drainError) throw overrides.drainError;
    if (drainQueue.length) return drainQueue.shift();
    return [];
  };
  const listSessions = async () => ({
    available: true,
    sessions: overrides.sessions || [
      { sessionId: 'session-abc', title: 'Test session', cwd: '/tmp', running: false, blank: false },
    ],
  });
  let current = new Date('2026-01-01T00:00:00.000Z');
  const controller = new Controller({
    config, store, state, log: silentLog,
    getSchedule: () => schedule,
    drain, listSessions,
    now: () => current,
  });
  return {
    controller, state, store, schedule, config,
    get drainCalls() { return drainCalls; },
    setMessages(messages) { drainQueue = [messages]; },
    advance(ms) { current = new Date(current.getTime() + ms); },
    saves: () => saves,
  };
}

function makeSub(overrides = {}) {
  return {
    id: 'sub_1',
    label: 'Demo',
    sessionId: 'session-abc',
    inbox: { provider: 'deepseek', agentId: 'kind:name', repoRoot: tmpRepo() },
    enabled: true,
    wakeCount: 0,
    maxWakeTurns: null,
    wakeLimitReached: false,
    scheduleTaskId: null,
    pending: [],
    seenMessageIds: [],
    lastPollAt: null,
    lastDeliveryAt: null,
    lastError: null,
    pausedReason: null,
    ...overrides,
  };
}

function message(id, content = 'hello') {
  return { messageId: id, senderAgentId: 'peer:1', content, expectsReply: true, messageKind: 'prompt' };
}

test('controller: master off does no drain and creates no task', async () => {
  const h = makeHarness({ messages: [message('m1')] });
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  assert.equal(h.drainCalls, 0);
  assert.equal(h.schedule.created.length, 0);
  assert.equal(h.schedule.submitted.length, 0);
});

test('controller: drains once, creates carrier task, submits one wake and counts it', async () => {
  const h = makeHarness({ messages: [message('m1'), message('m2', 'second')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  assert.equal(h.drainCalls, 1);
  assert.equal(h.schedule.created.length, 1);
  assert.equal(h.schedule.created[0].target.sessionId, 'session-abc');
  assert.equal(h.schedule.submitted.length, 1);
  const payload = JSON.parse(h.schedule.submitted[0].candidate.text);
  assert.equal(payload.wake.number, 1);
  assert.equal(payload.messages.length, 2);
  assert.equal(payload.messages[0].messageId, 'm1');
  const sub = h.state.subscriptions[0];
  assert.equal(sub.wakeCount, 1);
  assert.equal(sub.pending.length, 0);
  assert.deepEqual(sub.seenMessageIds.sort(), ['m1', 'm2']);
  assert.equal(sub.scheduleTaskId, h.schedule.created[0].id);
  assert.equal(sub.lastError, null);
});

test('controller: no new messages means no submit and polling timestamp updates', async () => {
  const h = makeHarness({ messages: [] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  assert.equal(h.drainCalls, 1);
  assert.equal(h.schedule.created.length, 1);
  assert.equal(h.schedule.submitted.length, 0);
  assert.equal(h.state.subscriptions[0].lastPollAt, '2026-01-01T00:00:00.000Z');
});

test('controller: duplicate message ids are ignored after delivery', async () => {
  const h = makeHarness({ messages: [message('m1')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  h.setMessages([message('m1')]);
  await h.controller.tick();
  assert.equal(h.schedule.submitted.length, 1);
  assert.equal(h.state.subscriptions[0].wakeCount, 1);
});

test('controller: per-subscription cap stops draining and reset re-enables', async () => {
  const h = makeHarness({ config: { maxWakeTurns: 1 }, messages: [message('m1')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  const sub = h.state.subscriptions[0];
  assert.equal(sub.wakeCount, 1);
  assert.equal(sub.pausedReason, 'max-wake-turns');
  assert.equal(sub.wakeLimitReached, true);
  const drainsBefore = h.drainCalls;
  await h.controller.tick();
  assert.equal(h.drainCalls, drainsBefore, 'must not drain at the limit');
  assert.equal(h.schedule.submitted.length, 1);
  await assert.rejects(() => h.controller.handleAction({ action: 'setEnabled', id: sub.id, enabled: true }),
    (error) => error.code === 'wake-limit-reached');
  await h.controller.handleAction({ action: 'reset', id: sub.id });
  assert.equal(sub.wakeCount, 0);
  assert.equal(sub.pausedReason, null);
  assert.equal(sub.wakeLimitReached, false);
  assert.equal(h.state.masterEnabled, true);
});

test('controller: maxWakeTurns 0 means unlimited', async () => {
  const h = makeHarness({ config: { maxWakeTurns: 0 }, messages: [message('m1')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub({ wakeCount: 9999 }));
  await h.controller.tick();
  const sub = h.state.subscriptions[0];
  assert.equal(sub.wakeCount, 10000);
  assert.equal(sub.pausedReason, null);
  assert.equal(h.schedule.submitted.length, 1);
});

test('controller: SOURCE_TASK_BUSY keeps pending and counts nothing', async () => {
  const h = makeHarness({ messages: [message('m1')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  h.schedule.submitError = Object.assign(new Error('busy'), { code: 'SOURCE_TASK_BUSY' });
  h.schedule.submitOnce = true;
  await h.controller.tick();
  const sub = h.state.subscriptions[0];
  assert.equal(sub.wakeCount, 0);
  assert.equal(sub.pending.length, 1);
  assert.equal(sub.lastError, null);
  await h.controller.tick();
  assert.equal(sub.wakeCount, 1);
  assert.equal(sub.pending.length, 0);
  assert.equal(h.schedule.submitted.length, 1);
});

test('controller: inactive task is recreated on the next delivery', async () => {
  const h = makeHarness({ messages: [message('m1')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  const oldTaskId = h.state.subscriptions[0].scheduleTaskId;
  h.setMessages([message('m2')]);
  h.schedule.submitError = Object.assign(new Error('inactive'), { code: 'SOURCE_TASK_INACTIVE' });
  h.schedule.submitOnce = true;
  await h.controller.tick();
  assert.equal(h.state.subscriptions[0].scheduleTaskId, null);
  assert.equal(h.state.subscriptions[0].pending.length, 1);
  h.advance(60_000);
  await h.controller.tick();
  assert.equal(h.schedule.created.length, 2);
  assert.notEqual(h.state.subscriptions[0].scheduleTaskId, oldTaskId);
  assert.equal(h.state.subscriptions[0].wakeCount, 2);
  assert.equal(h.state.subscriptions[0].pending.length, 0);
});

test('controller: batches respect maxMessagesPerWake across ticks', async () => {
  const h = makeHarness({ config: { maxMessagesPerWake: 2 }, messages: [message('a'), message('b'), message('c')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  const sub = h.state.subscriptions[0];
  assert.equal(sub.wakeCount, 1);
  assert.equal(sub.pending.length, 1);
  await h.controller.tick();
  assert.equal(sub.wakeCount, 2);
  assert.equal(sub.pending.length, 0);
  assert.equal(h.schedule.submitted.length, 2);
});

test('controller: archived target pauses instead of retrying forever', async () => {
  const h = makeHarness({ messages: [message('m1')] });
  h.state.masterEnabled = true;
  h.state.subscriptions.push(makeSub());
  await h.controller.tick();
  h.setMessages([message('m2')]);
  h.schedule.submitError = Object.assign(new Error('Session archived'), { code: 'schedule/target-archived' });
  h.schedule.submitOnce = true;
  await h.controller.tick();
  assert.equal(h.state.subscriptions[0].pausedReason, 'session-archived');
  const drains = h.drainCalls;
  await h.controller.tick();
  assert.equal(h.drainCalls, drains);
});

test('controller: subscribe validates session, duplicates and one inbox per session', async () => {
  const h = makeHarness();
  const inbox = { provider: 'deepseek', agentId: 'kind:name', repoRoot: tmpRepo() };
  const result = await h.controller.handleAction({
    action: 'subscribe', sessionId: 'session-abc', label: 'My session', inbox,
  });
  assert.equal(result.ok, true);
  assert.equal(h.state.subscriptions.length, 1);
  assert.equal(h.state.subscriptions[0].label, 'My session');
  await assert.rejects(() => h.controller.handleAction({
    action: 'subscribe', sessionId: 'session-abc', inbox,
  }), (error) => error.code === 'session-already-subscribed');
  await assert.rejects(() => h.controller.handleAction({
    action: 'subscribe', sessionId: 'session-other', inbox,
  }), (error) => error.code === 'session-not-found');
});

test('controller: unsubscribe with pending needs force', async () => {
  const h = makeHarness();
  const sub = makeSub({ pending: [{ messageId: 'm1', content: 'x' }] });
  h.state.subscriptions.push(sub);
  h.state.masterEnabled = true;
  await assert.rejects(() => h.controller.handleAction({ action: 'unsubscribe', id: sub.id }),
    (error) => error.code === 'pending-messages' && error.details.pending === 1);
  assert.equal(h.state.subscriptions.length, 1);
  const result = await h.controller.handleAction({ action: 'unsubscribe', id: sub.id, force: true });
  assert.equal(result.ok, true);
  assert.equal(h.state.subscriptions.length, 0);
});

test('controller: snapshot exposes counts and effective limits without pending bodies', async () => {
  const h = makeHarness();
  const sub = makeSub({ pending: [{ messageId: 'm1', content: 'secret body' }], wakeCount: 3 });
  h.state.subscriptions.push(sub);
  const snapshot = h.controller.snapshot();
  assert.equal(snapshot.masterEnabled, false);
  assert.equal(snapshot.subscriptions[0].pendingCount, 1);
  assert.equal(snapshot.subscriptions[0].effectiveMaxWakeTurns, 20);
  assert.equal(JSON.stringify(snapshot).includes('secret body'), false);
});
test('controller: setLimit supports higher, 0 unlimited and null inherit', async () => {
  const h = makeHarness({ config: { maxWakeTurns: 20 } });
  const sub = makeSub();
  h.state.subscriptions.push(sub);
  await h.controller.handleAction({ action: 'setLimit', id: sub.id, maxWakeTurns: 50 });
  assert.equal(sub.maxWakeTurns, 50);
  await h.controller.handleAction({ action: 'setLimit', id: sub.id, maxWakeTurns: 0 });
  assert.equal(sub.maxWakeTurns, 0);
  assert.equal(h.controller.snapshot().subscriptions[0].effectiveMaxWakeTurns, 0);
  await h.controller.handleAction({ action: 'setLimit', id: sub.id, maxWakeTurns: '' });
  assert.equal(sub.maxWakeTurns, null);
  assert.equal(h.controller.snapshot().subscriptions[0].effectiveMaxWakeTurns, 20);
  await assert.rejects(() => h.controller.handleAction({ action: 'setLimit', id: sub.id, maxWakeTurns: -1 }),
    (error) => error.code === 'invalid-limit');
});
