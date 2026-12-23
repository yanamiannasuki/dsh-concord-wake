/**
 * Durable plugin state (master switch, subscriptions, pending queue, counters).
 * All values are local user data and must never be committed to the repository.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const STATE_VERSION = 1;

export function emptyState() {
  return { schemaVersion: STATE_VERSION, masterEnabled: false, subscriptions: [] };
}

export function stateDirFor(config, env = process.env, home = os.homedir()) {
  if (config && typeof config.stateDir === 'string' && config.stateDir.trim()) {
    return path.resolve(config.stateDir.trim());
  }
  const dshHome = env && typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim()
    ? path.resolve(env.DSH_HOME.trim())
    : path.join(home, '.dsh');
  return path.join(dshHome, 'concord-wake');
}

function stringOr(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function optionalString(value) {
  return typeof value === 'string' && value ? value : null;
}

function normalizeMessage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const content = typeof raw.content === 'string' ? raw.content : JSON.stringify(raw.content ?? '');
  const message = {
    messageId: stringOr(raw.messageId),
    senderAgentId: stringOr(raw.senderAgentId),
    taskId: raw.taskId === null || raw.taskId === undefined ? null : String(raw.taskId),
    messageKind: stringOr(raw.messageKind, 'prompt'),
    expectsReply: raw.expectsReply === true,
    deliveryLatencyMs: typeof raw.deliveryLatencyMs === 'number' ? raw.deliveryLatencyMs : null,
    content,
    receivedAt: stringOr(raw.receivedAt),
  };
  if (raw.truncated === true) message.truncated = true;
  return message;
}

function normalizeInbox(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    provider: stringOr(r.provider),
    agentId: stringOr(r.agentId),
    repoRoot: stringOr(r.repoRoot),
  };
}

export function normalizeSubscription(raw, index = 0) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const pending = Array.isArray(r.pending)
    ? r.pending.map(normalizeMessage).filter(Boolean)
    : [];
  const seen = Array.isArray(r.seenMessageIds)
    ? r.seenMessageIds.filter((x) => typeof x === 'string').slice(-500)
    : [];
  const wakeCount = Number.isInteger(r.wakeCount) && r.wakeCount >= 0 ? r.wakeCount : 0;
  const maxWakeTurns = Number.isInteger(r.maxWakeTurns) && r.maxWakeTurns >= 0
    ? r.maxWakeTurns
    : null;
  const lastError = r.lastError && typeof r.lastError === 'object'
    ? {
        code: stringOr(r.lastError.code, 'error'),
        message: stringOr(r.lastError.message),
        at: stringOr(r.lastError.at),
      }
    : null;
  return {
    id: stringOr(r.id) || `sub_legacy_${index}`,
    label: stringOr(r.label),
    sessionId: stringOr(r.sessionId),
    inbox: normalizeInbox(r.inbox),
    enabled: r.enabled !== false,
    wakeCount,
    maxWakeTurns,
    wakeLimitReached: r.wakeLimitReached === true,
    scheduleTaskId: optionalString(r.scheduleTaskId),
    pending,
    seenMessageIds: seen,
    lastPollAt: optionalString(r.lastPollAt),
    lastDeliveryAt: optionalString(r.lastDeliveryAt),
    lastError,
    pausedReason: optionalString(r.pausedReason),
  };
}

export function normalizeLoadedState(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const subscriptions = Array.isArray(r.subscriptions)
    ? r.subscriptions.map((item, index) => normalizeSubscription(item, index))
    : [];
  return {
    schemaVersion: STATE_VERSION,
    masterEnabled: r.masterEnabled === true,
    subscriptions,
  };
}

export class StateStore {
  constructor(dir) {
    this.dir = path.resolve(dir);
    this.file = path.join(this.dir, 'state.json');
  }

  /**
   * @returns {{ state: object, error: string | null }}
   * A malformed file is preserved under a new name; the plugin then starts from
   * an empty state instead of overwriting the damaged data.
   */
  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') return { state: emptyState(), error: null };
      return { state: emptyState(), error: `cannot read state: ${error.message}` };
    }
    // A BOM (common when a state file is edited by Windows tools) is not JSON.
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    let parsed;
    try {
      parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('state root is not an object');
      }
    } catch (error) {
      let backup = null;
      try {
        backup = path.join(this.dir, `state.corrupt-${Date.now()}.json`);
        fs.renameSync(this.file, backup);
      } catch {
        backup = null;
      }
      return {
        state: emptyState(),
        error: `state file is corrupt (${error.message})${backup ? `; backup: ${path.basename(backup)}` : ''}`,
      };
    }
    if (parsed.schemaVersion !== STATE_VERSION) {
      return {
        state: normalizeLoadedState(parsed),
        error: `state schemaVersion ${String(parsed.schemaVersion)} differs from ${STATE_VERSION}; loaded with defaults`,
      };
    }
    return { state: normalizeLoadedState(parsed), error: null };
  }

  save(state) {
    fs.mkdirSync(this.dir, { recursive: true });
    const target = this.file;
    const temp = path.join(this.dir, `.state.${process.pid}.${Date.now()}.tmp`);
    const data = JSON.stringify(state, null, 2);
    let fd;
    try {
      fd = fs.openSync(temp, 'w', 0o600);
      fs.writeFileSync(fd, data, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(temp, target);
    } catch (error) {
      if (fd !== undefined) {
        try { fs.closeSync(fd); } catch {}
      }
      try { fs.unlinkSync(temp); } catch {}
      throw error;
    }
  }
}
