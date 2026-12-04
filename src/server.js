import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

/**
 * In-memory task store. Deliberately dependency-free so the demo repo runs
 * with nothing but a Node runtime.
 * @type {Map<string, { id: string, title: string, status: string, createdAt: string }>}
 */
const tasks = new Map();

const STATUSES = new Set(['open', 'in_progress', 'done']);

/**
 * Origins allowed to call this API from a browser. The board runs on port
 * 3000, the API on 3001, so a cross-origin request is normal in development.
 * Kept as an explicit allowlist rather than `*` so this stays safe if the API
 * is ever exposed beyond localhost.
 */
const ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

/**
 * Echo the request's origin back when it is on the allowlist, and describe the
 * preflight surface. Returns nothing when the origin is absent or not allowed,
 * which makes the browser block the call.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return;
  res.setHeader('access-control-allow-origin', origin);
  res.setHeader('vary', 'origin');
  res.setHeader('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
  res.setHeader('access-control-max-age', '86400');
}

/** @param {import('node:http').ServerResponse} res */
function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/** @param {import('node:http').IncomingMessage} req */
async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) {
      throw new Error('Payload too large');
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/**
 * Build the HTTP server. Exported separately from the listen call so tests can
 * bind it to an ephemeral port.
 */
export function createApp() {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    applyCors(req, res);

    // The browser sends this before any PATCH/DELETE or JSON POST. Answering
    // with the headers above and no body is all it needs.
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    if (url.pathname === '/health') {
      return sendJson(res, 200, { status: 'ok', uptime: process.uptime() });
    }

    if (url.pathname === '/tasks' && req.method === 'GET') {
      return sendJson(res, 200, [...tasks.values()]);
    }

    if (url.pathname === '/tasks' && req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) {
        return sendJson(res, 422, { error: 'title is required' });
      }
      const status = body.status ?? 'open';
      if (!STATUSES.has(status)) {
        return sendJson(res, 422, { error: `unknown status: ${status}` });
      }
      const task = {
        id: randomUUID(),
        title,
        status,
        createdAt: new Date().toISOString(),
      };
      tasks.set(task.id, task);
      return sendJson(res, 201, task);
    }

    const taskMatch = url.pathname.match(/^\/tasks\/([^/]+)$/);
    if (taskMatch && req.method === 'GET') {
      const task = tasks.get(taskMatch[1]);
      if (!task) return sendJson(res, 404, { error: 'not found' });
      return sendJson(res, 200, task);
    }

    if (taskMatch && req.method === 'PATCH') {
      const task = tasks.get(taskMatch[1]);
      if (!task) return sendJson(res, 404, { error: 'not found' });
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
      if (body.status !== undefined) {
        if (!STATUSES.has(body.status)) {
          return sendJson(res, 422, { error: `unknown status: ${body.status}` });
        }
        task.status = body.status;
      }
      if (typeof body.title === 'string' && body.title.trim()) {
        task.title = body.title.trim();
      }
      return sendJson(res, 200, task);
    }

    if (taskMatch && req.method === 'DELETE') {
      const existed = tasks.delete(taskMatch[1]);
      if (!existed) return sendJson(res, 404, { error: 'not found' });
      res.writeHead(204).end();
      return;
    }

    return sendJson(res, 404, { error: 'not found' });
  });
}

// Only listen when executed directly, not when imported by tests.
const isEntryPoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  const port = Number(process.env.PORT ?? 3001);
  createApp().listen(port, () => {
    console.log(`orca-demo-api listening on http://localhost:${port}`);
  });
}
