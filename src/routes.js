/**
 * Authenticated Host routes used by the sidebar UI.
 * Routes are registered with `auth: 'required'` (the WebServer default) and
 * only accept the owner principal; no anonymous endpoint exists.
 */
function sendJson(res, status, body) {
  if (res.headersSent) return;
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > maxBytes) {
        failed = true;
        reject(Object.assign(new Error('请求体过大'), { status: 413, code: 'body-too-large' }));
        try { req.destroy(); } catch {}
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('JSON body must be an object');
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('JSON 请求体无效'), { status: 400, code: 'bad-json' }));
      }
    });
    req.on('error', (error) => {
      if (failed) return;
      failed = true;
      reject(Object.assign(error, { status: 400, code: 'bad-request' }));
    });
  });
}

export function registerRoutes(webCtx, controller, log) {
  const specs = [
    { method: 'GET', path: '/concord-wake/state', run: async () => controller.snapshot() },
    { method: 'GET', path: '/concord-wake/sessions', run: async () => controller.listSessions() },
    {
      method: 'POST',
      path: '/concord-wake/action',
      run: async (body) => controller.handleAction(body),
      body: true,
    },
  ];
  webCtx.effect(() => {
    const disposers = [];
    for (const spec of specs) {
      disposers.push(webCtx.webServer.register({
        kind: 'exact',
        path: spec.path,
        auth: 'required',
        handler: async (req, res, peer) => {
          try {
            if (!peer || !peer.principal || peer.principal.kind !== 'owner') {
              sendJson(res, 403, { error: 'forbidden', code: 'forbidden' });
              return;
            }
            const method = String(req.method || 'GET').toUpperCase();
            if (method !== spec.method) {
              res.setHeader('Allow', spec.method);
              sendJson(res, 405, { error: 'method not allowed', code: 'method-not-allowed' });
              return;
            }
            const body = spec.body ? await readJsonBody(req, 64 * 1024) : undefined;
            const result = await spec.run(body);
            sendJson(res, 200, result);
          } catch (error) {
            const status = error && Number.isInteger(error.status) ? error.status : 500;
            const code = error && error.code ? String(error.code) : 'internal-error';
            const message = error && error.message ? String(error.message) : 'internal error';
            if (status >= 500) log.error(`route error: ${message}`);
            sendJson(res, status, { error: message, code });
          }
        },
      }));
    }
    return () => {
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
    };
  }, 'concord-wake routes');
}
