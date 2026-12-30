// Editing a project's members, status and dates. Same setup as security.test.mjs.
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

let lecturer, s1, s2, s3, project;
const save = (body) => call('PUT', `/projects/${project.id}`, lecturer.token, body);
const members = async () =>
  Object.fromEntries(
    (await call('GET', `/projects/${project.id}`, lecturer.token)).body.project.students.map(
      (ps) => [ps.studentId, ps.role],
    ),
  );

before(async () => {
  lecturer = await login('lecturer1@gmail.com', 'lecturer123');
  [s1, s2, s3] = await Promise.all(
    [1, 2, 3].map((n) => login(`student${n}@gmail.com`, 'student123')),
  );
  project = (
    await call('POST', '/projects', lecturer.token, {
      title: 'Project test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [s1.id, s2.id],
      startDate: day(0),
    })
  ).body.project;
});

after(async () => {
  if (project) await call('DELETE', `/projects/${project.id}`, lecturer.token);
});

test('every status can be saved, including the one new projects start with', async () => {
  for (const status of [
    'NOT_STARTED',
    'UNDER_REVIEW',
    'CANCELLED',
    'ARCHIVED',
    'COMPLETED',
    'IN_PROGRESS',
  ]) {
    const res = await save({ status });
    assert.equal(res.status, 200, status);
    assert.equal(res.body.project.status, status);
  }
  assert.equal((await save({ status: 'NOPE' })).status, 400);
});

test('members are saved and there is always exactly one lead', async () => {
  assert.equal((await save({ studentIds: [s3.id, s1.id] })).status, 200);
  assert.deepEqual(await members(), { [s1.id]: 'LEAD', [s3.id]: 'MEMBER' });
  assert.equal((await call('GET', `/projects/${project.id}`, s2.token)).status, 403);

  assert.equal((await save({ studentIds: [s3.id] })).status, 200); // lead leaves
  assert.deepEqual(await members(), { [s3.id]: 'LEAD' });
  assert.equal((await save({ studentIds: [s1.id, s3.id] })).status, 200);
  assert.deepEqual(await members(), { [s3.id]: 'LEAD', [s1.id]: 'MEMBER' });

  assert.equal((await save({ title: 'Renamed' })).status, 200);
  assert.equal(Object.keys(await members()).length, 2);
});

test('invalid members are refused', async () => {
  assert.equal((await save({ studentIds: [] })).status, 400);
  assert.equal((await save({ studentIds: [lecturer.id] })).status, 400);
  assert.equal((await save({ lecturerId: s1.id })).status, 400);
});

test('a student with open tasks cannot be removed', async () => {
  await save({ studentIds: [s1.id, s2.id] });
  const { task } = (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Open',
      assigneeId: s2.id,
    })
  ).body;
  assert.equal((await save({ studentIds: [s1.id] })).status, 409);
  assert.equal(Object.keys(await members()).length, 2);
  await call('PUT', `/tasks/${task.id}`, lecturer.token, { status: 'COMPLETED' });
  assert.equal((await save({ studentIds: [s1.id] })).status, 200);
});

test('dates are saved, checked together, and the end date can be cleared', async () => {
  const saved = (await save({ startDate: day(5), endDate: day(9) })).body.project;
  assert.deepEqual([saved.startDate.slice(0, 10), saved.endDate.slice(0, 10)], [day(5), day(9)]);
  assert.equal((await save({ startDate: day(10), endDate: day(9) })).status, 400);
  assert.equal((await save({ endDate: '' })).body.project.endDate, null);
});

test('the overdue filter skips completed tasks and future ones', async () => {
  const add = async (title, dueDate) =>
    (
      await call('POST', '/tasks', lecturer.token, {
        projectId: project.id,
        title,
        assigneeId: s1.id,
        dueDate,
      })
    ).body.task;
  await add('late', day(-3));
  await add('later', day(1));
  const done = await add('done late', day(-3));
  await call('PUT', `/tasks/${done.id}`, lecturer.token, { status: 'COMPLETED' });
  const { tasks } = (
    await call('GET', `/tasks?projectId=${project.id}&dueDate=overdue`, lecturer.token)
  ).body;
  assert.deepEqual(
    tasks.map((t) => t.title),
    ['late'],
  );
});

test('archived projects can be searched, and a restored one leaves the list', async () => {
  const find = async (search) =>
    (await call('GET', `/projects/archived?search=${search}`, lecturer.token)).body.projects.map(
      (p) => p.id,
    );
  await save({ status: 'ARCHIVED' });
  assert.ok((await find('RENAM')).includes(project.id));
  assert.deepEqual(await find('khongcogi'), []);
  await save({ status: 'IN_PROGRESS' });
  assert.ok(!(await find('')).includes(project.id));
});

test('activity by day adds up everything done that day', async () => {
  const { body } = await call('GET', '/analytics/user-activity', lecturer.token);
  const days = body.activityByDay.map(({ date }) => date);
  assert.equal(new Set(days).size, days.length);
  assert.ok(body.activityByDay.at(-1).count > 1);
});

test('selectors get every project they may choose, in a short form', async () => {
  const { body } = await call('GET', '/projects?view=names', lecturer.token);
  const all = await call('GET', '/projects?limit=1', lecturer.token);
  assert.equal(body.projects.length, all.body.pagination.total);
  const own = body.projects.find(({ id }) => id === project.id);
  assert.deepEqual(Object.keys(own).sort(), ['id', 'lecturer', 'progress', 'status', 'title']);
});

test('the card over a name counts only what the viewer may see', async () => {
  const seenBy = async (viewer, id) => call('GET', `/users/${id}/summary`, viewer.token);
  const admin = await login('admin@gmail.com', 'admin123');
  const outsider = await login('lecturer2@gmail.com', 'lecturer123');

  const full = (await seenBy(admin, s1.id)).body.user;
  const mine = (await seenBy(lecturer, s1.id)).body.user;
  const other = (await seenBy(outsider, s1.id)).body.user;
  assert.ok(mine.projects >= 1);
  assert.ok(mine.projects + other.projects <= full.projects);
  assert.ok(mine.tasks.total + other.tasks.total <= full.tasks.total);
  assert.equal(full.passwordHash, undefined);

  // s1 and s2 share this project; nobody shares one with the admin
  assert.equal((await seenBy(s1, s2.id)).status, 200);
  assert.equal((await seenBy(s1, admin.id)).status, 404);
});
