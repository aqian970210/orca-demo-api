import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

/**
 * Spin up the app on an ephemeral port and return a fetch bound to it.
 */
async function withServer(fn) {
  const server = createApp();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('health endpoint reports ok', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
  });
});

test('creates a task and reads it back', async () => {
  await withServer(async (base) => {
    const created = await fetch(`${base}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Write the demo' }),
    });
    assert.equal(created.status, 201);
    const task = await created.json();
    assert.equal(task.title, 'Write the demo');
    assert.equal(task.status, 'open');
    assert.ok(task.id);

    const fetched = await fetch(`${base}/tasks/${task.id}`);
    assert.equal(fetched.status, 200);
    assert.equal((await fetched.json()).id, task.id);
  });
});

test('rejects a task without a title', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(res.status, 422);
  });
});

test('rejects an unknown status on create', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'x', status: 'archived' }),
    });
    assert.equal(res.status, 422);
  });
});

test('patches status and list reflects the change', async () => {
  await withServer(async (base) => {
    const created = await fetch(`${base}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Toggle me' }),
    });
    const task = await created.json();

    const patched = await fetch(`${base}/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'done' }),
    });
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).status, 'done');

    const list = await (await fetch(`${base}/tasks`)).json();
    assert.equal(list.find((t) => t.id === task.id).status, 'done');
  });
});

test('deletes a task and returns 404 afterwards', async () => {
  await withServer(async (base) => {
    const created = await fetch(`${base}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Delete me' }),
    });
    const task = await created.json();

    const deleted = await fetch(`${base}/tasks/${task.id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 204);

    const missing = await fetch(`${base}/tasks/${task.id}`);
    assert.equal(missing.status, 404);
  });
});

test('answers the browser preflight with CORS headers for an allowed origin', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/tasks`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:3000' },
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.match(res.headers.get('access-control-allow-methods') ?? '', /PATCH/);
  });
});

test('echoes the origin on a normal request from an allowed origin', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/tasks`, {
      headers: { origin: 'http://127.0.0.1:3000' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://127.0.0.1:3000');
    assert.equal(res.headers.get('vary'), 'origin');
  });
});

test('sends no CORS headers to an origin that is not allowed', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/tasks`, {
      headers: { origin: 'http://evil.example.com' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
});
