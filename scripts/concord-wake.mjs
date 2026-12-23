#!/usr/bin/env node
/**
 * Offline state helper for dsh-concord-wake (for AIs and power users).
 * It edits the same state file the plugin uses; the running plugin must be
 * reloaded after a change so it reads the new state.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { StateStore, stateDirFor } from '../src/state-store.js';
import { validateInbox } from '../src/concord-cli.js';

const USAGE = `Usage:
  node scripts/concord-wake.mjs [--state-dir <DIR>] list
  node scripts/concord-wake.mjs [--state-dir <DIR>] add --session-id <ID> --provider <NAME> --agent-id <ID> --repo-root <PATH> [--label <TEXT>] [--limit <N|0|default>] [--no-enable]
  node scripts/concord-wake.mjs [--state-dir <DIR>] master <on|off>
  node scripts/concord-wake.mjs [--state-dir <DIR>] enable --id <SUB_ID>
  node scripts/concord-wake.mjs [--state-dir <DIR>] disable --id <SUB_ID>
  node scripts/concord-wake.mjs [--state-dir <DIR>] set-limit --id <SUB_ID> --limit <N|0|default>
  node scripts/concord-wake.mjs [--state-dir <DIR>] reset --id <SUB_ID>
  node scripts/concord-wake.mjs [--state-dir <DIR>] remove --id <SUB_ID> [--force]

After changing state, reload dsh-concord-wake in DSH if it is running
(Plugins page toggle, or plugin_manager set_plugin include:concord-wake enabled:true).`;

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function parseLimit(raw) {
  if (raw === undefined) return null;
  const value = String(raw).trim().toLowerCase();
  if (value === '' || value === 'default' || value === 'inherit') return null;
  if (value === 'unlimited' || value === 'inf' || value === 'infinity' || value === '∞') return 0;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 100000) {
    fail('limit must be an integer 0..100000 (0 = unlimited) or "default"');
  }
  return number;
}

function snapshot(store, state) {
  return {
    ok: true,
    stateFile: store.file,
    masterEnabled: state.masterEnabled === true,
    subscriptions: state.subscriptions.map((sub) => ({
      id: sub.id,
      label: sub.label,
      sessionId: sub.sessionId,
      inbox: sub.inbox,
      enabled: sub.enabled === true,
      wakeCount: sub.wakeCount,
      maxWakeTurns: sub.maxWakeTurns,
      wakeLimitReached: sub.wakeLimitReached === true,
      pausedReason: sub.pausedReason,
      pendingCount: sub.pending ? sub.pending.length : 0,
      scheduleTaskId: sub.scheduleTaskId,
      lastPollAt: sub.lastPollAt,
      lastDeliveryAt: sub.lastDeliveryAt,
      lastError: sub.lastError,
    })),
  };
}

function main() {
  const raw = process.argv.slice(2);
  let stateDirOverride = null;
  const args = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] === '--state-dir') {
      stateDirOverride = raw[i + 1] || '';
      i += 1;
    } else {
      args.push(raw[i]);
    }
  }
  const command = args.shift();
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(USAGE);
    return;
  }
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positional.push(arg);
    }
  }
  const dir = stateDirOverride ? path.resolve(stateDirOverride) : stateDirFor({});
  const store = new StateStore(dir);
  const loaded = store.load();
  if (loaded.error) console.error(`warning: ${loaded.error}`);
  const state = loaded.state;
  const find = (id) => {
    if (!id || typeof id !== 'string') fail('--id is required');
    const subscription = state.subscriptions.find((sub) => sub.id === id);
    if (!subscription) fail(`no subscription with id ${id}`);
    return subscription;
  };
  const save = (message) => {
    store.save(state);
    console.log(JSON.stringify(snapshot(store, state), null, 2));
    console.error(`saved ${store.file}`);
    if (message) console.error(message);
    console.error('If the dsh-concord-wake plugin is running, reload it now (Plugins page toggle or plugin_manager set_plugin include:concord-wake enabled:true).');
  };

  switch (command) {
    case 'list':
      console.log(JSON.stringify(snapshot(store, state), null, 2));
      return;
    case 'master': {
      const value = String(positional[0] ?? '').toLowerCase();
      if (!['on', 'off', 'true', 'false', '1', '0'].includes(value)) fail('master expects on or off');
      state.masterEnabled = value === 'on' || value === 'true' || value === '1';
      save();
      return;
    }
    case 'add': {
      const sessionId = typeof flags['session-id'] === 'string' ? flags['session-id'].trim() : '';
      if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{2,199}$/.test(sessionId)) fail('--session-id is missing or malformed');
      let inbox;
      try {
        inbox = validateInbox({
          provider: flags.provider,
          agentId: flags['agent-id'],
          repoRoot: flags['repo-root'],
        });
      } catch (error) {
        fail(error.message);
      }
      if (state.subscriptions.some((sub) => sub.sessionId === sessionId)) {
        fail('this session already has a subscription; remove it first');
      }
      const key = `${inbox.provider}\0${inbox.agentId}\0${inbox.repoRoot}`;
      if (state.subscriptions.some((sub) => `${sub.inbox.provider}\0${sub.inbox.agentId}\0${sub.inbox.repoRoot}` === key)) {
        fail('this inbox is already bound to another session; remove the old subscription first');
      }
      const limit = parseLimit(flags.limit);
      const subscription = {
        id: `sub_${crypto.randomUUID()}`,
        label: typeof flags.label === 'string' && flags.label.trim() ? flags.label.trim().slice(0, 120) : sessionId,
        sessionId,
        inbox,
        enabled: flags['no-enable'] !== true,
        wakeCount: 0,
        maxWakeTurns: limit,
        wakeLimitReached: false,
        scheduleTaskId: null,
        pending: [],
        seenMessageIds: [],
        lastPollAt: null,
        lastDeliveryAt: null,
        lastError: null,
        pausedReason: null,
      };
      state.subscriptions.push(subscription);
      save(`added ${subscription.id}`);
      return;
    }
    case 'enable':
    case 'disable': {
      const subscription = find(flags.id);
      subscription.enabled = command === 'enable';
      if (command === 'enable' && subscription.pausedReason && subscription.pausedReason !== 'max-wake-turns') {
        subscription.pausedReason = null;
        subscription.lastError = null;
      }
      save();
      return;
    }
    case 'set-limit': {
      const subscription = find(flags.id);
      if (flags.limit === undefined) fail('--limit is required');
      const limit = parseLimit(flags.limit);
      subscription.maxWakeTurns = limit;
      const cap = typeof limit === 'number' ? limit : 20;
      const atCap = cap > 0 && subscription.wakeCount >= cap;
      subscription.wakeLimitReached = atCap;
      if (atCap) {
        subscription.pausedReason = 'max-wake-turns';
      } else if (subscription.pausedReason === 'max-wake-turns') {
        subscription.pausedReason = null;
      }
      save();
      return;
    }
    case 'reset': {
      const subscription = find(flags.id);
      subscription.wakeCount = 0;
      subscription.wakeLimitReached = false;
      subscription.pausedReason = null;
      subscription.enabled = true;
      subscription.lastError = null;
      state.masterEnabled = true;
      save();
      return;
    }
    case 'remove':
    case 'unsubscribe': {
      const subscription = find(flags.id);
      if (subscription.pending.length > 0 && flags.force !== true) {
        fail(`subscription has ${subscription.pending.length} pending message(s); use --force to discard them`);
      }
      state.subscriptions = state.subscriptions.filter((sub) => sub.id !== subscription.id);
      save();
      return;
    }
    default:
      fail(`unknown command: ${command}`);
  }
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
