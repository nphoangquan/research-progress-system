// A database that does not answer must not log anyone out. Needs the backend built, no database.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';

let verifyToken, WebSocketService, isDatabaseUp, token;

before(async () => {
  process.env.DATABASE_URL = 'postgresql://x:x@127.0.0.1:1/x?connect_timeout=1';
  process.env.JWT_SECRET = 'only-for-this-test';
  ({ verifyToken } = await import('../dist/src/middleware/auth.middleware.js'));
  ({ WebSocketService } = await import('../dist/src/services/websocket.service.js'));
  ({ isDatabaseUp } = await import('../dist/src/utils/prisma.js'));
  token = jwt.sign({ userId: 'u', role: 'STUDENT', email: 'u@example.com' }, 'only-for-this-test');
});

const statusFor = (bearer) =>
  new Promise((resolve) => {
    const res = { status: (code) => ({ json: () => resolve(code) }) };
    verifyToken({ headers: { authorization: `Bearer ${bearer}` }, path: '/' }, res, () =>
      resolve('let in'),
    );
  });

test('the API answers 503, not the 401 that makes the web app log out', async () => {
  assert.equal(await statusFor(token), 503);
  assert.equal(await statusFor('not a token'), 401);
});

test('the health check sees that the database is gone', async () => {
  assert.equal(await isDatabaseUp(), false);
});

test('a realtime connection is cut, so the client tries again, and only a bad token is refused', async (t) => {
  // Without the periodic session check, which would keep this process alive
  const interval = t.mock.method(globalThis, 'setInterval', () => 0);
  const server = createServer();
  const service = new WebSocketService(server);
  interval.mock.restore();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const outcome = (bearer) =>
    new Promise((resolve) => {
      const ws = new WebSocket(
        `ws://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=websocket`,
      );
      ws.onmessage = ({ data }) => {
        if (data[0] === '0') ws.send(`40${JSON.stringify({ token: bearer })}`);
        else if (data.startsWith('4')) {
          resolve(data.startsWith('44') ? 'refused' : 'let in');
          ws.close();
        }
      };
      ws.onclose = () => resolve('cut');
    });
  assert.equal(await outcome(token), 'cut');
  assert.equal(await outcome('not a token'), 'refused');
  await service.io.close();
});
