/**
 * The polling + wake controller. Pure Node except for the injected services
 * (schedule, drain, sessions), so it can be tested without a real DSH Host.
 */
import crypto from 'node:crypto';
import { effectiveCap } from './config.js';
import {
  buildWakeBatch, carrierPrompt, carrierTitle, CARRIER_TTL_SECONDS, shortSessionId,
} from './delivery.js';
import { normalizeMessage, validateInbox } from './concord-cli.js';

const SEEN_LIMIT = 500;
const RESET_BACKOFF_STATUS = 409;

export class ActionError extends Error {
  constructor(code, message, status = 400, details = undefined) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function cleanMessage(error) {
  const text = error && error.message ? error.message : String(error ?? '');
  return text.slice(0, 500);
}

function errorCode(error) {
  return error && typeof error.code === 'string' && error.code ? error.code : '';
}

function inboxKey(inbox) {
  return `${inbox.provider}\u0000${inbox.agentId}\u0000${inbox.repoRoot}`;
}

function asTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export class Controller {
  /**
   * @param {object} deps
   * @param {object} deps.config  normalized config
   * @param {object} deps.store   StateStore-like ({ save(state) })
   * @param {object} deps.state   loaded state object (mutated in place)
   * @param {{info:Function,warn:Function,error:Function}} deps.log
   * @param {() => object|undefined} deps.getSchedule
   * @param {(inbox:object) => Promise<object[]>} deps.drain
   * @param {() => Promise<{available:boolean, sessions:object[]}>} [deps.listSessions]
   * @param {() => Date} [deps.now]
   */
  constructor({ config, store, state, log, getSchedule, drain, listSessions, now = () => new Date() }) {
    this.config = config;
    this.store = store;
    this.state = state;
    this.log = log;
    this.getSchedule = getSchedule;
    this.drain = drain;
    this.listSessionsFn = listSessions;
    this.now = now;
    this._timer = null;
    this._queue = Promise.resolve();
    this._backoffs = new Map();
    this._failures = new Map();
    this._stopped = false;
  }

  start() {
    if (this._timer || this._stopped) return;
    const periodMs = Math.max(1, this.config.pollIntervalSeconds) * 1000;
    this._timer = setInterval(() => {
      this.tick().catch((error) => this.log.warn(`tick failed: ${cleanMessage(error)}`));
    }, periodMs);
    if (this._timer && typeof this._timer.unref === 'function') this._timer.unref();
  }

  stop() {
    this._stopped = true;
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
  }

  _serial(fn) {
    const run = this._queue.then(fn, fn);
    this._queue = run.then(() => undefined, () => undefined);
    return run;
  }

  _kick() {
    if (this._stopped) return;
    const timer = setTimeout(() => {
      this.tick().catch((error) => this.log.warn(`tick failed: ${cleanMessage(error)}`));
    }, 25);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  _save() {
    try {
      this.store.save(this.state);
    } catch (error) {
      this.log.error(`state save failed: ${cleanMessage(error)}`);
    }
  }

  _nowIso() {
    return this.now().toISOString();
  }

  _resetFailure(subscription) {
    this._failures.delete(subscription.id);
    this._backoffs.delete(subscription.id);
  }

  _bumpFailure(subscription) {
    const count = (this._failures.get(subscription.id) || 0) + 1;
    this._failures.set(subscription.id, count);
    const delay = Math.min(15_000 * (2 ** (count - 1)), 300_000);
    this._backoffs.set(subscription.id, this.now().getTime() + delay);
  }

  _setError(subscription, error, fallbackCode) {
    subscription.lastError = {
      code: errorCode(error) || fallbackCode || 'error',
      message: cleanMessage(error),
      at: this._nowIso(),
    };
  }

  /** Apply a failure of schedule operations (create/view/submit). */
  _handleScheduleError(subscription, error) {
    const code = errorCode(error);
    const message = cleanMessage(error);
    if (code === 'SOURCE_TASK_BUSY') return; // normal; retry on the next tick
    if (code === 'SOURCE_TASK_UNAVAILABLE' || code === 'SOURCE_TASK_INACTIVE') {
      subscription.scheduleTaskId = null;
    }
    if (code === 'schedule/target-archived' || /archived/i.test(message)) {
      subscription.pausedReason = 'session-archived';
    }
    this._setError(subscription, error, 'schedule-error');
    this._bumpFailure(subscription);
    this._save();
  }

  async _tick() {
    if (this._stopped || !this.state.masterEnabled) return;
    for (const subscription of this.state.subscriptions.slice()) {
      if (!subscription.enabled) continue;
      if (subscription.pausedReason) continue;
      const cap = effectiveCap(subscription, this.config);
      if (cap > 0 && subscription.wakeCount >= cap) {
        subscription.wakeLimitReached = true;
        subscription.pausedReason = 'max-wake-turns';
        this._save();
        continue;
      }
      const until = this._backoffs.get(subscription.id);
      if (until && until > this.now().getTime()) continue;
      try {
        await this._process(subscription, cap);
      } catch (error) {
        this._handleScheduleError(subscription, error);
      }
    }
  }

  async _process(subscription, cap) {
    await this._ensureCarrierTask(subscription);
    if (subscription.pending.length === 0) {
      let messages;
      try {
        messages = await this.drain(subscription.inbox);
      } catch (error) {
        this._setError(subscription, error, 'concord-drain-failed');
        this._bumpFailure(subscription);
        this._save();
        return;
      }
      this._resetFailure(subscription);
      subscription.lastPollAt = this._nowIso();
      subscription.lastError = null;
      const appended = this._appendMessages(subscription, messages);
      this._save();
      if (appended.length === 0) return;
    }
    await this._deliver(subscription, cap);
  }

  _appendMessages(subscription, rawMessages) {
    const existing = new Set(subscription.seenMessageIds);
    for (const item of subscription.pending) existing.add(item.messageId);
    const appended = [];
    for (const raw of rawMessages || []) {
      const message = normalizeMessage(raw);
      if (!message.messageId) {
        message.messageId = 'synth-' + crypto
          .createHash('sha256').update(JSON.stringify(raw)).digest('hex').slice(0, 32);
      }
      if (existing.has(message.messageId)) continue;
      existing.add(message.messageId);
      message.receivedAt = this._nowIso();
      appended.push(message);
    }
    if (appended.length) subscription.pending.push(...appended);
    return appended;
  }

  async _ensureCarrierTask(subscription) {
    const schedule = this.getSchedule();
    if (!schedule || typeof schedule.view !== 'function'
      || typeof schedule.create !== 'function' || typeof schedule.submit !== 'function') {
      throw Object.assign(new Error('schedule 服务不可用'), { code: 'SCHEDULE_UNAVAILABLE' });
    }
    if (subscription.scheduleTaskId) {
      let entry;
      try {
        entry = await schedule.view({ id: subscription.scheduleTaskId });
      } catch {
        entry = null;
      }
      if (entry && !entry.code && entry.status === 'active'
        && entry.target && entry.target.kind === 'session'
        && entry.target.sessionId === subscription.sessionId) {
        return entry;
      }
      subscription.scheduleTaskId = null;
    }
    const task = await schedule.create({
      title: carrierTitle(subscription),
      prompt: carrierPrompt(subscription),
      timing: { kind: 'after', after_seconds: CARRIER_TTL_SECONDS },
      target: { kind: 'session', sessionId: subscription.sessionId },
    }, subscription.sessionId);
    if (!task || typeof task.id !== 'string' || !task.id) {
      throw Object.assign(new Error('创建 schedule 载波任务失败'), { code: 'SCHEDULE_CREATE_FAILED' });
    }
    subscription.scheduleTaskId = task.id;
    this._save();
    return task;
  }

  async _deleteCarrierTask(subscription) {
    const schedule = this.getSchedule();
    if (!schedule || !subscription.scheduleTaskId) return;
    try {
      if (typeof schedule.edit === 'function') {
        await schedule.edit({ id: subscription.scheduleTaskId, action: 'delete' });
      }
    } catch (error) {
      this.log.warn(`carrier task delete failed: ${cleanMessage(error)}`);
    }
    subscription.scheduleTaskId = null;
  }

  async _deliver(subscription, cap) {
    const built = buildWakeBatch(subscription, this.config, cap, this._nowIso());
    if (!built) {
      if (subscription.pending.length) {
        this._setError(subscription, new Error('无法构造唤醒载荷：单条消息超出限制'), 'payload-too-large');
        this._bumpFailure(subscription);
        this._save();
      }
      return;
    }
    const schedule = this.getSchedule();
    try {
      await schedule.submit(subscription.scheduleTaskId, { text: built.text });
    } catch (error) {
      this._handleScheduleError(subscription, error);
      return;
    }
    const deliveredIds = new Set(built.batch.map((message) => message.messageId));
    subscription.pending = subscription.pending.filter((message) => !deliveredIds.has(message.messageId));
    subscription.seenMessageIds.push(...deliveredIds);
    while (subscription.seenMessageIds.length > SEEN_LIMIT) subscription.seenMessageIds.shift();
    subscription.wakeCount += 1;
    subscription.lastDeliveryAt = this._nowIso();
    subscription.lastError = null;
    subscription.wakeLimitReached = cap > 0 && subscription.wakeCount >= cap;
    if (subscription.wakeLimitReached) subscription.pausedReason = 'max-wake-turns';
    this._resetFailure(subscription);
    this._save();
  }

  snapshot() {
    return {
      masterEnabled: this.state.masterEnabled === true,
      config: {
        pollIntervalSeconds: this.config.pollIntervalSeconds,
        maxWakeTurns: this.config.maxWakeTurns,
      },
      subscriptions: this.state.subscriptions.map((subscription) => {
        const cap = effectiveCap(subscription, this.config);
        const atCap = cap > 0 && subscription.wakeCount >= cap;
        const pausedReason = subscription.pausedReason || (atCap ? 'max-wake-turns' : null);
        return {
          id: subscription.id,
          label: subscription.label || shortSessionId(subscription.sessionId),
          sessionId: subscription.sessionId,
          inbox: { ...subscription.inbox },
          enabled: subscription.enabled === true,
          wakeCount: subscription.wakeCount,
          maxWakeTurns: subscription.maxWakeTurns,
          effectiveMaxWakeTurns: cap,
          wakeLimitReached: subscription.wakeLimitReached === true || atCap,
          pausedReason,
          pendingCount: subscription.pending.length,
          scheduleTaskReady: Boolean(subscription.scheduleTaskId),
          lastPollAt: subscription.lastPollAt,
          lastDeliveryAt: subscription.lastDeliveryAt,
          lastError: subscription.lastError ? { ...subscription.lastError } : null,
        };
      }),
    };
  }

  async listSessions() {
    if (typeof this.listSessionsFn !== 'function') return { available: false, sessions: [] };
    try {
      const result = await this.listSessionsFn();
      const sessions = Array.isArray(result && result.sessions) ? result.sessions : [];
      return { available: result ? result.available !== false : false, sessions };
    } catch (error) {
      return { available: false, sessions: [], error: cleanMessage(error) };
    }
  }

  _findSubscription(id) {
    const subscription = this.state.subscriptions.find((item) => item.id === id);
    if (!subscription) throw new ActionError('subscription-not-found', '找不到该订阅', 404);
    return subscription;
  }

  async _subscribe(payload) {
    const sessionId = asTrimmedString(payload.sessionId);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{2,199}$/.test(sessionId)) {
      throw new ActionError('invalid-session-id', '会话 ID 格式无效', 400);
    }
    let inbox;
    try {
      inbox = validateInbox(payload.inbox);
    } catch (error) {
      throw new ActionError('invalid-inbox', cleanMessage(error), 400);
    }
    const info = await this.listSessions();
    if (!info.available) {
      throw new ActionError('sessions-unavailable', '无法读取 DSH 会话列表，暂时不能注册新会话', 503);
    }
    const session = info.sessions.find((item) => item.sessionId === sessionId);
    if (!session) throw new ActionError('session-not-found', '找不到该会话（可能不存在或不可见）', 404);
    if (this.state.subscriptions.some((item) => item.sessionId === sessionId)) {
      throw new ActionError('session-already-subscribed', '该会话已经注册过了', 409);
    }
    const key = inboxKey(inbox);
    if (this.state.subscriptions.some((item) => inboxKey(item.inbox) === key)) {
      throw new ActionError('inbox-already-bound', '该收件箱已绑定其他会话，请先移除旧订阅', 409);
    }
    let label = asTrimmedString(payload.label) || asTrimmedString(session.title) || shortSessionId(sessionId);
    if (label.length > 120) label = label.slice(0, 120);
    const subscription = {
      id: `sub_${crypto.randomUUID()}`,
      label,
      sessionId,
      inbox: { ...inbox },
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
    };
    this.state.subscriptions.push(subscription);
    this._save();
    if (this.state.masterEnabled) this._kick();
    return subscription;
  }

  async handleAction(payload) {
    const input = payload && typeof payload === 'object' ? payload : {};
    return this._serial(async () => {
      const action = asTrimmedString(input.action);
      switch (action) {
        case 'setMaster': {
          this.state.masterEnabled = input.enabled === true;
          this._save();
          if (this.state.masterEnabled) this._kick();
          break;
        }
        case 'setEnabled': {
          const subscription = this._findSubscription(asTrimmedString(input.id));
          const enabled = input.enabled === true;
          if (enabled) {
            const cap = effectiveCap(subscription, this.config);
            if ((cap > 0 && subscription.wakeCount >= cap)
              || subscription.pausedReason === 'max-wake-turns'
              || subscription.wakeLimitReached) {
              throw new ActionError('wake-limit-reached', '已达唤醒上限，请重置计数并重新开启', RESET_BACKOFF_STATUS);
            }
            subscription.enabled = true;
            subscription.pausedReason = null;
            subscription.lastError = null;
            this._resetFailure(subscription);
          } else {
            subscription.enabled = false;
          }
          this._save();
          if (enabled && this.state.masterEnabled) this._kick();
          break;
        }
        case 'reset': {
          const subscription = this._findSubscription(asTrimmedString(input.id));
          subscription.wakeCount = 0;
          subscription.wakeLimitReached = false;
          subscription.pausedReason = null;
          subscription.enabled = true;
          subscription.lastError = null;
          this._resetFailure(subscription);
          this.state.masterEnabled = true;
          this._save();
          this._kick();
          break;
        }
        case 'setLimit': {
          const subscription = this._findSubscription(asTrimmedString(input.id));
          let value = null;
          if (input.maxWakeTurns !== null && input.maxWakeTurns !== undefined && input.maxWakeTurns !== '') {
            const number = Number(input.maxWakeTurns);
            if (!Number.isInteger(number) || number < 0 || number > 100000) {
              throw new ActionError('invalid-limit', '上限必须是 0 到 100000 的整数（0 表示无上限）', 400);
            }
            value = number;
          }
          subscription.maxWakeTurns = value;
          const cap = effectiveCap(subscription, this.config);
          const atCap = cap > 0 && subscription.wakeCount >= cap;
          subscription.wakeLimitReached = atCap;
          if (atCap) {
            subscription.pausedReason = 'max-wake-turns';
          } else if (subscription.pausedReason === 'max-wake-turns') {
            subscription.pausedReason = null;
          }
          this._save();
          if (!atCap && this.state.masterEnabled) this._kick();
          break;
        }
        case 'subscribe': {
          await this._subscribe(input);
          break;
        }
        case 'unsubscribe': {
          const subscription = this._findSubscription(asTrimmedString(input.id));
          if (subscription.pending.length > 0 && input.force !== true) {
            throw new ActionError(
              'pending-messages',
              `该订阅还有 ${subscription.pending.length} 条待投递消息，确认移除将丢弃它们`,
              409,
              { pending: subscription.pending.length },
            );
          }
          await this._deleteCarrierTask(subscription);
          this.state.subscriptions = this.state.subscriptions
            .filter((item) => item.id !== subscription.id);
          this._failures.delete(subscription.id);
          this._backoffs.delete(subscription.id);
          this._save();
          break;
        }
        default:
          throw new ActionError('unknown-action', `未知操作：${action || '(空)'}`, 400);
      }
      return { ok: true, state: this.snapshot() };
    });
  }

  tick() {
    return this._serial(() => this._tick());
  }
}
