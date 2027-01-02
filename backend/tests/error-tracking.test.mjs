// Errors reach the log, and Sentry without what people typed. Starts its own server and a pretend
// Sentry; needs the backend built and the sample data.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { setTimeout as wait } from 'node:timers/promises';

const events = [];
const sentry = createServer(async (req, res) => {
  const lines = (await text(req)).split('\n').filter(Boolean).map(JSON.parse);
  lines.forEach((line, i) => line.type === 'event' && events.push(lines[i + 1]));
  res.end('{}');
});
const errors = () => events.flatMap((event) => event.exception.values);
const until = async (done) => {
  for (let i = 0; i < 100 && !done(); i++) await wait(50);
  assert.ok(done());
};

let server, base, token, logDir;
const call = (method, url, body, auth = token) =>
  fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth && { Authorization: `Bearer ${auth}` }),
    },
    body,
  });
const countErrors = async () =>
  (await (await call('GET', '/admin/settings/health')).json()).recentErrors;

before(async () => {
  logDir = await mkdtemp(path.join(tmpdir(), 'error-log-'));
  sentry.listen(0, '127.0.0.1');
  const spare = createServer().listen(0, '127.0.0.1');
  await Promise.all([once(sentry, 'listening'), once(spare, 'listening')]);
  const { port } = spare.address();
  spare.close();
  base = `http://127.0.0.1:${port}/api`;
  server = spawn(
    process.execPath,
    [
      '-e',
      "process.on('message', () => void Promise.reject(new Error('nobody waits for this'))); require('./dist/src/index.js')",
    ],
    {
      env: {
        JWT_SECRET: 'x',
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        LOG_DIR: logDir,
        SENTRY_DSN: `http://key@127.0.0.1:${sentry.address().port}/1`,
      },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    },
  );
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/health`).catch(() => null)) break;
    await wait(100);
  }
  const login = JSON.stringify({ email: 'admin@gmail.com', password: 'admin123' });
  ({ token } = await (await call('POST', '/auth/login', login, null)).json());
  assert.ok(token);
});
after(async () => {
  server.kill();
  sentry.close();
  await rm(logDir, { recursive: true, force: true });
});

const report = JSON.stringify({
  name: 'TypeError',
  message: 'no "Nguyễn Văn A" <a.nguyen@example.com> here',
  stack: 'TypeError: no\n    at Page (https://web.example/assets/index.js:1:200)',
  path: '/projects',
});

test('an error in the browser is logged in full, and sent without names', async () => {
  const before = await countErrors();
  assert.equal((await call('POST', '/client-errors', report)).status, 204);
  assert.equal((await call('POST', '/client-errors', report)).status, 204);
  await until(() => events.length > 0);
  await wait(200);

  assert.equal(await countErrors(), before + 2);
  assert.match(await readFile(path.join(logDir, 'error.log'), 'utf8'), /a\.nguyen@example\.com/);

  assert.equal(events.length, 1, 'the same error is sent once');
  const [error] = errors();
  assert.equal(error.type, 'Browser TypeError');
  assert.equal(error.value, 'no "…" <[email]> here');
  assert.equal(error.stacktrace.frames[0].function, 'Page');
  const [{ user, request, breadcrumbs, server_name }] = events;
  assert.deepEqual([user, request, breadcrumbs, server_name], Array(4).fill(undefined));
});

test('a stranger cannot write in the log', async () => {
  assert.equal((await call('POST', '/client-errors', report, null)).status, 401);
  assert.equal((await call('POST', '/client-errors', '{"name":"x"}')).status, 400);
});

test('a database error is sent without the query', async () => {
  events.length = 0;
  const secret = 'secret-title';
  const res = await call('GET', `/projects?search=${secret}%00`);
  assert.equal(res.status, 500);
  await until(() => events.length > 0);
  const sent = JSON.stringify(events);
  assert.match(sent, /invocation/);
  assert.ok(!sent.includes(secret), sent);
  assert.match(await readFile(path.join(logDir, 'error.log'), 'utf8'), /Get projects error/);
});

test('a request nobody can read is not an error of ours', async () => {
  const before = await countErrors();
  const res = await call('POST', '/auth/login', '{"email": broken', null);
  assert.equal(res.status, 400);
  assert.equal(await countErrors(), before);
});

test('a crash is reported before the server stops', async () => {
  const exited = once(server, 'exit');
  server.send('crash');
  assert.deepEqual(await exited, [1, null]);
  assert.ok(errors().some((error) => error.value === 'nobody waits for this'));
  assert.match(await readFile(path.join(logDir, 'error.log'), 'utf8'), /nobody waits for this/);
});
