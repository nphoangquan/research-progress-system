// Sessions: logout, realtime connections, client IPs. Same setup as security.test.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL || 'http://localhost:3000/api';
const ORIGIN = new URL(API).origin;

async function call(method, path, token, body, headers) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const login = async (email, password) =>
  (await call('POST', '/auth/login', null, { email, password })).body;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Minimal Socket.IO client over WebSocket, so the backend needs no extra dependency
const connect = (token) =>
  new Promise((resolve) => {
    const ws = new WebSocket(
      `${ORIGIN.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`,
    );
    const state = { ok: false, closed: false, close: () => ws.close() };
    ws.onmessage = ({ data }) => {
      if (data[0] === '0') ws.send(`40${JSON.stringify({ token })}`);
      else if (data === '2') ws.send('3');
      else if (data.startsWith('40')) {
        state.ok = true;
        resolve(state);
      } else if (data.startsWith('44')) {
        ws.close();
        resolve(state);
      }
    };
    ws.onclose = () => {
      state.closed = true;
      resolve(state);
    };
  });

let admin;
before(async () => {
  admin = await login('admin@gmail.com', 'admin123');
});

test('logout ends the session for the API and for new realtime connections', async () => {
  const { token } = await login('student2@gmail.com', 'student123');
  const open = await connect(token);
  assert.equal(open.ok, true);
  open.close();
  assert.equal((await call('POST', '/auth/logout', token)).status, 200);
  assert.equal((await call('GET', '/projects', token)).status, 401);
  assert.equal((await connect(token)).ok, false);
});

test('an open realtime connection is closed after logout, others stay', async () => {
  const gone = await login('student2@gmail.com', 'student123');
  const stays = await login('student4@gmail.com', 'student123');
  const [a, b] = [await connect(gone.token), await connect(stays.token)];
  assert.ok(a.ok && b.ok);
  await call('POST', '/auth/logout', gone.token);
  for (let i = 0; i < 40 && !a.closed; i++) await sleep(500);
  assert.equal(a.closed, true);
  assert.equal(b.closed, false);
  b.close();
});

test('a forwarded IP cannot pass the maintenance whitelist unless a trusted proxy added it', async () => {
  const student = await login('student2@gmail.com', 'student123');
  const set = (body) => call('PUT', '/admin/settings/maintenance', admin.token, body);
  const original = (await call('GET', '/admin/settings/maintenance', admin.token)).body.settings;
  assert.equal(
    (await set({ enabled: true, message: 'test', allowedIPs: ['203.0.113.7'] })).status,
    200,
  );
  try {
    // One trusted hop reads the last entry, no trusted hop reads none: the client-sent first entry never counts
    const res = await call('GET', '/projects', student.token, undefined, {
      'X-Forwarded-For': '203.0.113.7, 198.51.100.1',
    });
    assert.equal(res.status, 503);
    assert.equal((await call('POST', '/auth/logout', student.token)).status, 200);
  } finally {
    await set({
      enabled: original.enabled,
      message: original.message,
      allowedIPs: original.allowedIPs,
    });
  }
});

test("a profile cannot take someone else's email", async () => {
  const { token, user } = await login('student3@gmail.com', 'student123');
  const save = (email) => call('PUT', `/users/${user.id}`, token, { email });
  assert.equal((await save('student4@gmail.com')).status, 409);
  assert.equal((await save('student3@gmail.com')).status, 200);
});
