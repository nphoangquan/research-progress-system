// Stopping the server while it works. Starts its own; needs the backend built and the sample data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { text } from 'node:stream/consumers';
import { setTimeout as wait } from 'node:timers/promises';

const freePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  return port;
};

test('a request being worked on gets its answer, and nobody is told to stay away', async (t) => {
  const port = await freePort();
  // Windows has no SIGTERM to send, so the server raises its own when it gets a message
  const server = spawn(
    process.execPath,
    [
      '-e',
      "process.on('message', () => process.emit('SIGTERM', 'SIGTERM')); require('./dist/src/index.js')",
    ],
    {
      env: { JWT_SECRET: 'x', ...process.env, PORT: String(port), HOST: '127.0.0.1' },
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    },
  );
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/health`).catch(() => null)) break;
    await wait(100);
  }

  const body = JSON.stringify({ email: 'student1@gmail.com', password: 'student123' });
  const { token } = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).then((res) => res.json());

  const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  const frames = [];
  ws.onmessage = ({ data }) => {
    frames.push(data);
    if (data[0] === '0') ws.send(`40${JSON.stringify({ token })}`);
  };
  const cut = new Promise((resolve) => (ws.onclose = resolve));
  while (!frames.some((frame) => frame.startsWith('40'))) await wait(20);

  // Half a request, the stop, then the rest
  const slow = connect(port, '127.0.0.1');
  const answer = text(slow);
  slow.write(
    `POST /api/auth/login HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`,
  );
  await wait(200);
  const exited = once(server, 'exit');
  server.send('stop');
  await cut;
  await wait(200);
  await assert.rejects(fetch(`${base}/health`), 'no new requests');
  assert.equal(server.exitCode, null, 'still waiting for the slow request');
  slow.write(body.slice(10));

  assert.match(await answer, /^HTTP\/1\.1 200 /);
  assert.deepEqual(await exited, [0, null]);
  // 41 is "disconnected by the server": a client that gets it does not come back by itself
  assert.ok(!frames.includes('41'));
});
