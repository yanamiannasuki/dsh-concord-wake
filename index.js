import { normalizeConfig } from './src/config.js';
import { StateStore, stateDirFor } from './src/state-store.js';
import { Controller } from './src/controller.js';
import { registerRoutes } from './src/routes.js';
import { drainInbox, resolveConcord } from './src/concord-cli.js';

export const name = 'concord-wake';
export const inject = ['schedule'];

function makeLogger(ctx) {
  const logger = ctx && ctx.logger;
  const write = (level, args) => {
    const text = args.map((value) => (typeof value === 'string' ? value : String(value))).join(' ');
    try {
      if (logger && typeof logger[level] === 'function') logger[level](`[concord-wake] ${text}`);
      else console[level === 'warn' ? 'warn' : level === 'error' ? 'error' : 'log'](`[concord-wake] ${text}`);
    } catch {}
  };
  return {
    info: (...args) => write('info', args),
    warn: (...args) => write('warn', args),
    error: (...args) => write('error', args),
  };
}

function pickTitle(summary) {
  const values = summary && summary.projections && summary.projections.values;
  if (values && typeof values.title === 'string' && values.title) return values.title;
  if (summary && typeof summary.title === 'string' && summary.title) return summary.title;
  return '';
}

async function listSessions(ctx) {
  const service = typeof ctx.get === 'function' ? ctx.get('sessionController') : ctx.sessionController;
  if (!service || typeof service.list !== 'function') return { available: false, sessions: [] };
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout
    ? AbortSignal.timeout(5000)
    : undefined;
  const result = await service.list({}, signal);
  const items = result && Array.isArray(result.items) ? result.items : [];
  const sessions = items
    .filter((item) => item && typeof item.sessionId === 'string'
      && item.origin !== 'subagent' && !item.parentSessionId)
    .map((item) => ({
      sessionId: item.sessionId,
      title: pickTitle(item),
      cwd: typeof item.cwd === 'string' ? item.cwd : '',
      running: item.running === true,
      blank: item.blank === true,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : null,
    }));
  return { available: true, sessions };
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const store = new StateStore(stateDirFor(config));
  const loaded = store.load();
  const log = makeLogger(ctx);
  if (loaded.error) log.warn(loaded.error);
  const concord = resolveConcord(config);
  const controller = new Controller({
    config,
    store,
    state: loaded.state,
    log,
    getSchedule: () => (typeof ctx.get === 'function' ? ctx.get('schedule') : ctx.schedule),
    drain: (inbox) => drainInbox({ inbox, invocation: concord, timeoutMs: 20000 }),
    listSessions: () => listSessions(ctx),
    now: () => new Date(),
  });
  ctx.effect(() => {
    controller.start();
    return () => controller.stop();
  }, 'concord-wake controller');
  ctx.inject(['webServer'], (webCtx) => {
    registerRoutes(webCtx, controller, log);
  });
}
