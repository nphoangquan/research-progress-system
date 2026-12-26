// Library documents, read notifications, due dates, sign-up. Same setup as security.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL || 'http://localhost:3000/api';

async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const login = async (email, password) =>
  (await call('POST', '/auth/login', null, { email, password })).body;
const signUp = async (tag) =>
  call('POST', '/auth/register', null, {
    email: `small-${tag}-${Date.now()}@example.com`,
    password: 'Newcomer1!',
    fullName: 'Small Fixes Test',
  });

let admin, lecturer, newcomer, project;
const users = [];

before(async () => {
  admin = await login('admin@gmail.com', 'admin123');
  lecturer = await login('lecturer1@gmail.com', 'lecturer123');
  newcomer = await signUp('a');
  users.push(newcomer.body.user.id);
  const created = await call('POST', '/projects', lecturer.token, {
    title: 'Small fixes test',
    description: 'temporary',
    lecturerId: lecturer.user.id,
    studentIds: [newcomer.body.user.id],
    startDate: new Date().toISOString().slice(0, 10),
  });
  assert.equal(created.status, 201);
  project = created.body.project;
});

after(async () => {
  if (project) await call('DELETE', `/projects/${project.id}`, admin.token);
  for (const id of users) await call('DELETE', `/admin/users/${id}`, admin.token);
});

test('the sign-up token works straight away', async () => {
  assert.equal(newcomer.status, 201);
  assert.equal((await call('GET', '/auth/profile', newcomer.body.token)).status, 200);
});

test('sign-up gives no token while email verification is required', async () => {
  const path = '/admin/settings/security';
  const { requireEmailVerification } = (await call('GET', path, admin.token)).body.settings;
  assert.equal(
    (await call('PUT', path, admin.token, { requireEmailVerification: true })).status,
    200,
  );
  try {
    const res = await signUp('b');
    users.push(res.body.user.id);
    assert.equal(res.status, 201);
    assert.equal(res.body.token, undefined);
  } finally {
    await call('PUT', path, admin.token, { requireEmailVerification });
  }
});

test('everyone can open a library document, only admins can change it', async () => {
  const docs = (
    await call('GET', '/documents?projectId=system-library-project', newcomer.body.token)
  ).body.documents;
  assert.ok(docs.length > 0, 'seeded library is empty');
  const path = `/documents/${docs[0].id}`;
  assert.equal((await call('GET', path, newcomer.body.token)).status, 200);
  assert.equal((await call('GET', path, lecturer.token)).status, 200);
  assert.equal((await call('PUT', path, lecturer.token, { description: 'x' })).status, 403);
});

test('project documents stay private to their project', async () => {
  const docs = (await call('GET', '/documents?category=PROJECT&limit=100', admin.token)).body
    .documents;
  const other = docs.find((doc) => doc.projectId !== project.id);
  assert.ok(other, 'no seeded project document');
  assert.equal((await call('GET', `/documents/${other.id}`, newcomer.body.token)).status, 403);
});

test('a due date can be cleared, and is kept when other fields change', async () => {
  const task = (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Due date',
      assigneeId: newcomer.body.user.id,
      dueDate: '2030-01-15',
    })
  ).body.task;
  const put = async (body) =>
    (await call('PUT', `/tasks/${task.id}`, lecturer.token, body)).body.task.dueDate;
  assert.ok((await put({ title: 'Renamed' })).startsWith('2030-01-15'));
  assert.equal(await put({ dueDate: '' }), null);
  assert.ok((await put({ dueDate: '2030-02-01' })).startsWith('2030-02-01'));
  assert.equal(await put({ dueDate: null }), null);
});

test('deleting read notifications keeps the unread ones', async () => {
  const token = newcomer.body.token;
  const list = async () =>
    (await call('GET', '/notifications?limit=100', token)).body.notifications;
  for (const title of ['First', 'Second']) {
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title,
      assigneeId: newcomer.body.user.id,
    });
  }
  const before = await list();
  assert.ok(before.length >= 2);
  await call('PATCH', `/notifications/${before[0].id}/read`, token);
  const res = await call('DELETE', '/notifications/read', token);
  assert.equal(res.status, 200);
  assert.equal(res.body.deleted, 1);
  assert.equal((await list()).length, before.length - 1);
});
