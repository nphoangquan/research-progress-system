// Who hears what, and what a closed project still allows. Same setup as security.test.mjs.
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
  const { body } = await call('POST', '/auth/login', null, { email, password });
  return { token: body.token, id: body.user.id };
};
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
// Calendar day as the server (same machine) sees it
const localDay = (offset) => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    .toISOString()
    .slice(0, 10);
};

let admin, lecturer, s1, s2, s3, project;
const users = [];
const newTask = async (extra) =>
  (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Flow task',
      assigneeId: s1.id,
      ...extra,
    })
  ).body.task;
const setTask = (id, body, who = lecturer) => call('PUT', `/tasks/${id}`, who.token, body);
const setProject = (body) => call('PUT', `/projects/${project.id}`, lecturer.token, body);
const submit = (taskId, who = s1) =>
  call('POST', '/tasks/submit', who.token, { taskId, content: '<p>x</p>' });
const comment = (taskId, who, content = 'hi') =>
  call('POST', `/comments/task/${taskId}`, who.token, { content });
const count = async (who, title) =>
  (await call('GET', '/notifications?limit=100', who.token)).body.notifications.filter(
    (n) => n.projectId === project.id && n.title === title,
  ).length;
const signUp = async (role) => {
  const res = await call('POST', '/admin/users', admin.token, {
    fullName: 'Flow Test',
    email: `flow-${role}-${Date.now()}@example.com`.toLowerCase(),
    password: 'Flow-test-123',
    role,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  users.push(res.body.user.id);
  return res.body.user.id;
};

before(async () => {
  admin = await login('admin@gmail.com', 'admin123');
  lecturer = await login('lecturer1@gmail.com', 'lecturer123');
  [s1, s2, s3] = await Promise.all(
    [1, 2, 3].map((n) => login(`student${n}@gmail.com`, 'student123')),
  );
  project = (
    await call('POST', '/projects', admin.token, {
      title: 'Flow test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [s1.id, s2.id],
      startDate: day(0),
    })
  ).body.project;
});

after(async () => {
  if (project) await call('DELETE', `/projects/${project.id}`, admin.token);
  for (const id of users) await call('DELETE', `/admin/users/${id}`, admin.token);
});

test('members hear that they joined, at creation and later', async () => {
  const title = 'Bạn được thêm vào dự án';
  for (const who of [lecturer, s1, s2]) assert.equal(await count(who, title), 1);
  assert.equal((await setProject({ studentIds: [s1.id, s2.id, s3.id] })).status, 200);
  assert.equal(await count(s3, title), 1);
  assert.equal(await count(s1, title), 1);
});

test('a comment reaches the lecturer, the assignee and earlier commenters, never its author', async () => {
  const task = await newTask();
  const heard = () => Promise.all([lecturer, s1, s2, s3].map((who) => count(who, 'Bình luận mới')));
  await comment(task.id, s2);
  assert.deepEqual(await heard(), [1, 1, 0, 0]);
  await comment(task.id, lecturer);
  assert.deepEqual(await heard(), [1, 2, 1, 0]);
  assert.equal((await comment(task.id, s1, 'x'.repeat(5000))).status, 201);
  assert.equal((await comment(task.id, s1, 'x'.repeat(5001))).status, 400);
});

test('only a submission puts work up for review, and it starts the project', async () => {
  const task = await newTask();
  assert.equal((await setTask(task.id, { status: 'REVIEW' }, s1)).status, 403);
  assert.equal((await submit(task.id, s2)).status, 200); // a teammate hands it in
  assert.equal(await count(s1, 'Thành viên nhóm đã nộp bài'), 1);
  assert.equal((await setTask(task.id, { status: 'TODO' }, s1)).status, 403);
  assert.equal(
    (await call('GET', `/projects/${project.id}`, s1.token)).body.project.status,
    'IN_PROGRESS',
  );

  assert.equal((await setTask(task.id, { status: 'COMPLETED' })).status, 200);
  for (const who of [s1, s2]) assert.equal(await count(who, 'Bài nộp đã được duyệt'), 1);
  assert.equal(await count(s2, 'Nhiệm vụ đã được duyệt'), 0);
  assert.equal(await count(s3, 'Nhiệm vụ đã được duyệt'), 1);
});

test('the assignee hears when the lecturer completes a task nobody submitted', async () => {
  const task = await newTask();
  await setTask(task.id, { status: 'COMPLETED' });
  assert.equal(await count(s1, 'Nhiệm vụ đã được duyệt'), 1);
});

test('late work is accepted and the lecturer hears how late it is', async () => {
  const messages = async (title) =>
    (await call('GET', '/notifications?limit=100', lecturer.token)).body.notifications
      .map((n) => n.message)
      .filter((message) => message.includes(`"${title}"`));

  const late = await newTask({ title: 'late work', dueDate: localDay(-3) });
  assert.equal((await submit(late.id)).status, 200);
  assert.match((await messages('late work'))[0], /, trễ 3 ngày$/);

  // A new round of work that was sent back is not late
  await setTask(late.id, { status: 'IN_PROGRESS' });
  assert.equal((await submit(late.id)).status, 200);
  assert.doesNotMatch((await messages('late work'))[0], /trễ/);

  const inTime = await newTask({ title: 'in time', dueDate: localDay(0) });
  assert.equal((await submit(inTime.id)).status, 200);
  assert.doesNotMatch((await messages('in time'))[0], /trễ/);
});

test('a project closes only when its tasks are done, and then takes no more work', async () => {
  assert.equal((await setProject({ status: 'COMPLETED' })).status, 409);
  const { tasks } = (await call('GET', `/tasks?projectId=${project.id}&limit=100`, lecturer.token))
    .body;
  for (const { id } of tasks) await setTask(id, { status: 'COMPLETED' });
  for (const status of ['COMPLETED', 'CANCELLED', 'ARCHIVED']) {
    assert.equal((await setProject({ status })).status, 200);
    assert.equal(await newTask(), undefined);
    assert.equal((await submit(tasks[0].id)).status, 409);
    assert.equal((await setTask(tasks[0].id, { status: 'TODO' })).status, 409);
    assert.equal((await call('DELETE', `/tasks/${tasks[0].id}`, lecturer.token)).status, 409);
  }
  assert.equal((await setProject({ status: 'IN_PROGRESS' })).status, 200);
  assert.ok(await newTask());
});

test("the lecturer filter takes several values and never shows a lecturer someone else's projects", async () => {
  const all = (await call('GET', '/projects?limit=100', admin.token)).body.projects;
  const ids = [...new Set(all.map((p) => p.lecturer.id))].slice(0, 2);
  assert.equal(ids.length, 2);
  const other = ids.find((id) => id !== lecturer.id);
  const seen = (await call('GET', `/projects?limit=100&lecturer=${other}`, lecturer.token)).body
    .projects;
  assert.ok(seen.every((p) => p.lecturer.id === lecturer.id));
  const both = (
    await call('GET', `/projects?limit=100&lecturer=${ids[0]}&lecturer=${ids[1]}`, admin.token)
  ).body.projects;
  assert.equal(both.length, all.filter((p) => ids.includes(p.lecturer.id)).length);
});

test('the last admin and people on projects keep their role', async () => {
  const setRole = (id, role) => call('PUT', `/admin/users/${id}`, admin.token, { role });
  assert.equal((await setRole(admin.id, 'LECTURER')).status, 400);
  assert.equal((await setRole(lecturer.id, 'STUDENT')).status, 400);
  assert.equal((await setRole(await signUp('STUDENT'), 'LECTURER')).status, 200);
});

test("deleting an account never takes other people's work with it", async () => {
  assert.equal((await call('DELETE', `/admin/users/${s1.id}`, admin.token)).status, 409); // has comments

  const leaver = await signUp('STUDENT');
  await setProject({ studentIds: [s1.id, s2.id, s3.id, leaver] });
  const task = await newTask({ assigneeId: leaver });
  const remove = (to) =>
    call('DELETE', `/admin/users/${leaver}?transferTasksTo=${to}`, admin.token);
  assert.equal((await remove(await signUp('LECTURER'))).status, 400); // not on the project
  assert.equal((await remove(s2.id)).status, 200);
  assert.equal(
    (await call('GET', `/tasks/${task.id}`, lecturer.token)).body.task.assigneeId,
    s2.id,
  );
});
