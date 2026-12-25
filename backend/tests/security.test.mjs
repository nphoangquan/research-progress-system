// Permission regressions. Needs the API running on a seeded dev database:
//   npm run dev   (other terminal)   then   npm test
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
const login = async (email, password) => {
  const res = await call('POST', '/auth/login', null, { email, password });
  assert.equal(res.status, 200, `login ${email}`);
  return { token: res.body.token, id: res.body.user.id };
};

let admin, lecturer, student, outsider, registered, project, task;

before(async () => {
  admin = await login('admin@gmail.com', 'admin123');
  lecturer = await login('lecturer1@gmail.com', 'lecturer123');
  student = await login('student1@gmail.com', 'student123');

  const email = `sec-${Date.now()}@example.com`;
  registered = await call('POST', '/auth/register', null, {
    email,
    password: 'Outsider1!',
    fullName: 'Security Test',
    role: 'ADMIN',
  });
  outsider = await login(email, 'Outsider1!');

  const created = await call('POST', '/projects', lecturer.token, {
    title: 'Security test',
    description: 'temporary',
    lecturerId: lecturer.id,
    studentIds: [student.id],
    startDate: new Date().toISOString().slice(0, 10),
  });
  assert.equal(created.status, 201);
  project = created.body.project;
  task = (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Security task',
      assigneeId: student.id,
    })
  ).body.task;
});

after(async () => {
  if (project) await call('DELETE', `/projects/${project.id}`, lecturer.token);
  if (outsider) await call('DELETE', `/admin/users/${outsider.id}`, admin.token);
});

test('public sign-up cannot choose a role', async () => {
  assert.equal(registered.body.user.role, 'STUDENT');
  assert.equal((await call('GET', '/admin/users', outsider.token)).status, 403);
});

test('a role change applies to tokens already issued', async () => {
  const setRole = (role) => call('PUT', `/admin/users/${outsider.id}`, admin.token, { role });
  assert.equal((await setRole('LECTURER')).status, 200);
  assert.equal((await call('GET', '/users', outsider.token)).status, 200);
  assert.equal((await setRole('STUDENT')).status, 200);
  assert.equal((await call('GET', '/users', outsider.token)).status, 403);
});

test('students cannot edit projects; their lecturer can', async () => {
  assert.equal(
    (await call('PUT', `/projects/${project.id}`, student.token, { progress: 100 })).status,
    403,
  );
  assert.equal(
    (await call('PUT', `/projects/${project.id}`, lecturer.token, { status: 'IN_PROGRESS' }))
      .status,
    200,
  );
});

test('students can move a task but not edit or delete it', async () => {
  const path = `/tasks/${task.id}`;
  assert.equal((await call('PUT', path, student.token, { status: 'IN_PROGRESS' })).status, 200);
  assert.equal(
    (await call('PUT', path, student.token, { status: 'TODO', title: 'x' })).status,
    403,
  );
  assert.equal((await call('DELETE', path, student.token)).status, 403);
  assert.equal((await call('PUT', path, outsider.token, { status: 'TODO' })).status, 403);
  assert.equal((await call('PUT', path, lecturer.token, { title: 'Renamed' })).status, 200);
  assert.equal((await call('PUT', path, student.token, { status: 'COMPLETED' })).status, 403);
});

test('students cannot approve, delete or re-index documents', async () => {
  const path = '/documents/00000000-0000-4000-8000-000000000000';
  assert.equal((await call('PUT', path, student.token, { status: 'APPROVED' })).status, 403);
  assert.equal((await call('DELETE', path, student.token)).status, 403);
  assert.equal(
    (await call('PUT', `${path}/index-status`, student.token, { indexStatus: 'INDEXED' })).status,
    403,
  );
  assert.equal(
    (await call('PUT', `${path}/index-status`, lecturer.token, { indexStatus: 'INDEXED' })).status,
    403,
  );
  assert.equal((await call('PUT', path, lecturer.token, { status: 'APPROVED' })).status, 404);
});

test('activity feed only shows projects the user belongs to', async () => {
  const feed = async (who) => (await call('GET', '/analytics/user-activity', who.token)).body;
  const seen = (body) => body.recentActivities.some((a) => a.projectId === project.id);
  const mine = await feed(outsider);
  assert.ok(mine.recentActivities.every((a) => a.userId === outsider.id));
  assert.ok(mine.topActiveUsers.every((u) => u.userId === outsider.id));
  assert.ok(seen(await feed(student)));
  assert.ok(seen(await feed(lecturer)));
  assert.ok(seen(await feed(admin)));
});
