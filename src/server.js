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
