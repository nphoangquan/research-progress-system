// Live updates: who hears about a change, and how often. Same setup as security.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL || 'http://localhost:3000/api';
const ORIGIN = new URL(API).origin;

async function call(method, path, token, body, socketId) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(socketId && { 'X-Socket-Id': socketId }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const login = async (email, password) => {
  const { body } = await call('POST', '/auth/login', null, { email, password });
  return { token: body.token, id: body.user.id };
};

// Minimal Socket.IO client over WebSocket, so the backend needs no extra dependency
const tabs = [];
const openTab = ({ token }) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${ORIGIN.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`,
    );
    const tab = { events: [], ws };
    ws.onmessage = ({ data }) => {
      if (data[0] === '0') ws.send(`40${JSON.stringify({ token })}`);
      else if (data === '2') ws.send('3');
      else if (data.startsWith('40')) {
        tab.id = JSON.parse(data.slice(2)).sid;
        tabs.push(tab);
        resolve(tab);
      } else if (data.startsWith('42')) tab.events.push(JSON.parse(data.slice(2)));
      else reject(new Error(data));
    };
  });

/** What each tab received while `action` ran */
const during = async (action) => {
  for (const tab of tabs) tab.events = [];
  const result = await action();
  assert.ok(result.status < 300, JSON.stringify(result));
  await new Promise((resolve) => setTimeout(resolve, 150));
  return result.body;
};
const names = (tab) => tab.events.map(([name]) => name).sort();

let lecturer, student, outsider, admin, project, task;
let desk, sending, phone, other, adminTab;

before(async () => {
  [lecturer, student, outsider, admin] = await Promise.all([
    login('lecturer2@gmail.com', 'lecturer123'),
    login('student5@gmail.com', 'student123'),
    login('student6@gmail.com', 'student123'),
    login('admin@gmail.com', 'admin123'),
  ]);
  // Connected before the project exists
  desk = await openTab(lecturer);
  sending = await openTab(student);
  phone = await openTab(student);
  other = await openTab(outsider);
  adminTab = await openTab(admin);
  project = (
    await call('POST', '/projects', lecturer.token, {
      title: 'Realtime test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [student.id],
      startDate: new Date().toISOString().slice(0, 10),
    })
  ).body.project;
});

after(async () => {
  for (const { ws } of tabs) ws.close();
  if (project) await call('DELETE', `/projects/${project.id}`, lecturer.token);
});

test('a new task reaches its project and admins, also in a project made after they connected', async () => {
  ({ task } = await during(() =>
    call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Live',
      assigneeId: student.id,
    }),
  ));
  assert.deepEqual(names(phone), ['notification-count', 'task-created']);
  assert.deepEqual(names(adminTab), ['task-created']);
  assert.deepEqual(names(other), []);
});

test('a hand-in is one event each, and none for the tab that sent it', async () => {
  await during(() =>
    call('POST', '/tasks/submit', student.token, { taskId: task.id, content: 'x' }, sending.id),
  );
  assert.deepEqual(names(desk), ['notification-count', 'task-updated']);
  assert.deepEqual(names(phone), ['task-updated']);
  assert.deepEqual(names(sending), []);
  const [, data] = desk.events.find(([name]) => name === 'task-updated');
  assert.deepEqual(data, { taskId: task.id, changed: ['status'] }, 'no content in the event');
});

test('an edit that changes nothing visible is not announced as a change', async () => {
  await during(() =>
    call('PUT', `/tasks/${task.id}`, lecturer.token, { title: 'Live', priority: 'HIGH' }, desk.id),
  );
  assert.deepEqual(
    phone.events.map(([, data]) => data.changed),
    [[]],
  );
});

test('only the id of an open tab is left out, never a whole room', async () => {
  await during(() =>
    call('PUT', `/tasks/${task.id}`, lecturer.token, { title: 'Live 2' }, `project:${project.id}`),
  );
  assert.deepEqual(names(phone), ['task-updated']);
});

test('comments and read notifications reach the other tabs', async () => {
  await during(() =>
    call('POST', `/comments/task/${task.id}`, student.token, { content: 'hi' }, sending.id),
  );
  assert.deepEqual(names(phone), ['comments-changed']);
  assert.deepEqual(names(sending), []);
  assert.deepEqual(names(desk), ['comments-changed', 'notification-count']);

  await during(() =>
    call('PATCH', '/notifications/read-all', student.token, undefined, sending.id),
  );
  assert.deepEqual(phone.events, [['notification-count', { count: 0 }]]);
  assert.deepEqual(names(sending), []);
  assert.deepEqual(names(desk), []);
});
