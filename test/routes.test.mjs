import test from 'node:test';
import assert from 'node:assert/strict';

import { registerRoutes } from '../src/routes.js';

function makeWebCtx() {
  const routes = [];
  const effects = [];
  const webCtx = {
    webServer: {
      register(route) {
        routes.push(route);
        return () => {
          const index = routes.indexOf(route);
          if (index >= 0) routes.splice(index, 1);
        };
      },
    },
    effect(fn) {
      const dispose = fn();
      effects.push(dispose);
      return dispose;
    },
  };
  return { webCtx, routes, effects };
}

function makeRes() {
  const res = {
    headersSent: false,
    statusCode: 0,
    headers: {},
    body: '',
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers || {};
    },
    setHeader(name, value) { this.headers[name] = value; },
    end(chunk) { this.body += chunk ? String(chunk) : ''; },
  };
  return res;
}

test('routes: registers authenticated endpoints and no anonymous routes', () => {
  const { webCtx, routes } = makeWebCtx();
  const controller = {
    snapshot: () => ({ masterEnabled: false, subscriptions: [] }),
    listSessions: async () => ({ available: true, sessions: [] }),
    handleAction: async () => ({ ok: true, state: { masterEnabled: false, subscriptions: [] } }),
  };
  const log = { info() {}, warn() {}, error() {} };
  registerRoutes(webCtx, controller, log);
  assert.equal(routes.length, 3);
  for (const route of routes) {
    assert.equal(route.kind, 'exact');
    assert.equal(route.auth, 'required');
  }
  assert.deepEqual(routes.map((route) => route.path).sort(), [
    '/concord-wake/action', '/concord-wake/sessions', '/concord-wake/state',
  ]);
});

test('routes: rejects non-owner peers and wrong methods', async () => {
  const { webCtx, routes } = makeWebCtx();
  const controller = {
    snapshot: () => ({ masterEnabled: true, subscriptions: [] }),
    listSessions: async () => ({ available: true, sessions: [] }),
    handleAction: async () => ({ ok: true }),
  };
  const log = { info() {}, warn() {}, error() {} };
  registerRoutes(webCtx, controller, log);
  const stateRoute = routes.find((route) => route.path === '/concord-wake/state');

  let res = makeRes();
  await stateRoute.handler({ method: 'GET', headers: {} }, res, { principal: { kind: 'other' } });
  assert.equal(res.statusCode, 403);

  res = makeRes();
  await stateRoute.handler({ method: 'POST', headers: {} }, res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 405);

  res = makeRes();
  await stateRoute.handler({ method: 'GET', headers: {} }, res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).masterEnabled, true);
});

test('routes: POST action validates JSON body and returns controller errors', async () => {
  const { webCtx, routes } = makeWebCtx();
  const controller = {
    snapshot: () => ({}),
    listSessions: async () => ({ available: true, sessions: [] }),
    handleAction: async (body) => {
      if (body.action === 'boom') {
        throw Object.assign(new Error('bad action'), { status: 409, code: 'conflict' });
      }
      return { ok: true, state: {} };
    },
  };
  const log = { info() {}, warn() {}, error() {} };
  registerRoutes(webCtx, controller, log);
  const actionRoute = routes.find((route) => route.path === '/concord-wake/action');
  assert.ok(actionRoute);

  const { Readable } = await import('node:stream');
  const makeReq = (body) => {
    const req = Readable.from([Buffer.from(body)]);
    req.method = 'POST';
    req.headers = {};
    return req;
  };

  let res = makeRes();
  await actionRoute.handler(makeReq('{"action":"ok"}'), res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 200);

  res = makeRes();
  await actionRoute.handler(makeReq('{bad'), res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 400);
  assert.equal(JSON.parse(res.body).code, 'bad-json');

  res = makeRes();
  await actionRoute.handler(makeReq('{"action":"boom"}'), res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 409);
  assert.equal(JSON.parse(res.body).code, 'conflict');
});
