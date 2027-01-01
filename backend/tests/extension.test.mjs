// Asking for a later due date. Same setup as security.test.mjs.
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
// Calendar day as the server (same machine) sees it
const day = (offset) => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    .toISOString()
    .slice(0, 10);
};

let admin, lecturer, otherLecturer, student, teammate, outsider, project;

const newTask = async (title, dueDate = day(-5)) =>
  (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title,
      dueDate,
      assigneeId: student.id,
    })
  ).body.task.id;
const ask = (taskId, body = {}, who = student) =>
  call('POST', `/tasks/${taskId}/extensions`, who.token, {
    requestedDate: day(3),
    reason: 'Bị ốm',
    ...body,
  });
const decide = (taskId, requestId, body, who = lecturer) =>
  call('PUT', `/tasks/${taskId}/extensions/${requestId}`, who.token, body);
const getTask = async (id) => (await call('GET', `/tasks/${id}`, student.token)).body.task;
const submit = (taskId) =>
  call('POST', '/tasks/submit', student.token, { taskId, content: '<p>x</p>' });
const notices = async (who) =>
  (await call('GET', '/notifications?limit=100', who.token)).body.notifications
    .filter((n) => n.project?.id === project.id)
    .map((n) => `${n.title} | ${n.message}`);

before(async () => {
  [admin, lecturer, otherLecturer, student, teammate, outsider] = await Promise.all([
    login('admin@gmail.com', 'admin123'),
    login('lecturer1@gmail.com', 'lecturer123'),
    login('lecturer2@gmail.com', 'lecturer123'),
    login('student1@gmail.com', 'student123'),
    login('student2@gmail.com', 'student123'),
    login('student3@gmail.com', 'student123'),
  ]);
  project = (
    await call('POST', '/projects', lecturer.token, {
      title: 'Extension test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [student.id, teammate.id],
      startDate: day(0),
    })
  ).body.project;
});

after(() => project && call('DELETE', `/projects/${project.id}`, admin.token));

test('approving moves the due date', async () => {
  const task = await newTask('approve');
  const asked = await ask(task, { reason: '  Bị ốm  ' });
  assert.equal(asked.status, 201);
  assert.equal(asked.body.extensionRequest.reason, 'Bị ốm');
  assert.ok((await notices(lecturer)).some((n) => n.startsWith('Yêu cầu gia hạn |')));

  const { id } = asked.body.extensionRequest;
  assert.equal((await decide(task, id, { approved: true })).status, 200);
  const after = await getTask(task);
  assert.equal(after.dueDate.slice(0, 10), day(3));
  assert.equal(after.extensionRequests[0].approved, true);
  assert.equal(after.extensionRequests[0].decider.id, lecturer.id);
  assert.ok((await notices(student)).some((n) => n.includes('Hạn mới của task "approve"')));

  assert.equal((await decide(task, id, { approved: false })).status, 409, 'one answer only');
  assert.equal((await submit(task)).status, 200);
});

test('rejecting keeps the due date and the student can ask again', async () => {
  const task = await newTask('reject');
  const { id } = (await ask(task)).body.extensionRequest;
  assert.equal(
    (await decide(task, id, { approved: false, response: 'Đã gia hạn một lần' })).status,
    200,
  );
  const after = await getTask(task);
  assert.equal(after.dueDate.slice(0, 10), day(-5));
  assert.equal(after.extensionRequests[0].response, 'Đã gia hạn một lần');
  assert.ok((await notices(student)).some((n) => n.endsWith(': Đã gia hạn một lần')));
  assert.equal((await ask(task, {}, teammate)).status, 201, 'a group member may ask too');
});

test('only students of the project ask, only its lecturer or an admin decides', async () => {
  const task = await newTask('access');
  assert.equal((await ask(task, {}, outsider)).status, 403);
  assert.equal((await ask(task, {}, lecturer)).status, 403);
  assert.equal((await call('POST', `/tasks/${task}/extensions`, null, {})).status, 401);

  const { id } = (await ask(task)).body.extensionRequest;
  for (const who of [student, teammate, otherLecturer]) {
    assert.equal((await decide(task, id, { approved: true }, who)).status, 403);
  }
  const other = await newTask('other');
  assert.equal((await decide(other, id, { approved: true })).status, 404, 'wrong task');
  assert.equal((await getTask(task)).dueDate.slice(0, 10), day(-5));
  assert.equal((await decide(task, id, { approved: true }, admin)).status, 200);
});

test('bad requests are refused', async () => {
  const task = await newTask('invalid');
  for (const body of [
    { requestedDate: day(-1) },
    { requestedDate: '2030-02-31' },
    { requestedDate: undefined },
    { reason: '   ' },
    { reason: 'x'.repeat(1001) },
  ]) {
    assert.equal((await ask(task, body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal((await ask('missing')).status, 404);
  const notDue = await newTask('not due yet', day(5));
  for (const offset of [3, 5]) {
    assert.equal((await ask(notDue, { requestedDate: day(offset) })).status, 400, 'not later');
  }
  assert.equal((await ask(await newTask('no date', ''))).status, 409, 'nothing to extend');

  const sentBack = await newTask('sent back');
  await submit(sentBack);
  await call('PUT', `/tasks/${sentBack}`, lecturer.token, { status: 'IN_PROGRESS', feedback: 'x' });
  assert.equal((await ask(sentBack)).status, 409, 'sent back work needs no extension');
});

test('a student asks before the due date, and the lecturer finds the request', async () => {
  const task = await newTask('early', day(20));
  const asked = await ask(task, { requestedDate: day(25) });
  assert.equal(asked.status, 201);

  const isIn = (tasks) => tasks.some((t) => t.id === task);
  const home = async () => (await call('GET', '/tasks/today', lecturer.token)).body;
  const listed = async () =>
    (await call('GET', `/tasks?queue=extension&projectId=${project.id}&limit=100`, lecturer.token))
      .body.tasks;
  assert.ok(isIn((await home()).extensions.tasks) || (await home()).extensions.total > 10);
  assert.ok(isIn(await listed()));

  // Saving the task without moving the date, or an earlier one, is no answer
  for (const offset of [20, 18]) {
    await call('PUT', `/tasks/${task}`, lecturer.token, { dueDate: day(offset) });
    assert.equal((await getTask(task)).extensionRequests[0].approved, null);
  }
  const { id } = asked.body.extensionRequest;
  assert.equal((await decide(task, id, { approved: true })).status, 200);
  assert.equal((await getTask(task)).dueDate.slice(0, 10), day(25));
  assert.ok(!isIn(await listed()));
});

test('an open request can still be answered once the work is in, until it is approved', async () => {
  const late = await newTask('late and asked');
  const first = (await ask(late)).body.extensionRequest;
  assert.equal((await submit(late)).status, 200);
  assert.equal((await ask(late)).status, 409, 'handed in');
  assert.equal((await decide(late, first.id, { approved: true })).status, 200);
  assert.equal((await getTask(late)).dueDate.slice(0, 10), day(3));

  const done = await newTask('approved and asked');
  const second = (await ask(done)).body.extensionRequest;
  await submit(done);
  await call('PUT', `/tasks/${done}`, lecturer.token, { status: 'COMPLETED' });
  assert.equal((await decide(done, second.id, { approved: true })).status, 409);

  // Reopening does not bring the old request back
  await call('PUT', `/tasks/${done}`, lecturer.token, { status: 'TODO' });
  assert.equal((await getTask(done)).extensionRequests[0].approved, false);
  assert.equal((await decide(done, second.id, { approved: true })).status, 409);
});

test('two clicks at once open one request', async () => {
  const task = await newTask('race');
  const results = await Promise.all(
    [1, 2, 3, 4].map((n) => ask(task, {}, n % 2 ? student : teammate)),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409]);
});

test('moving the due date by hand answers the open request', async () => {
  const task = await newTask('by hand');
  await ask(task);
  await call('PUT', `/tasks/${task}`, lecturer.token, { title: 'by hand 2', dueDate: day(-5) });
  assert.equal((await getTask(task)).extensionRequests[0].approved, null, 'still overdue');

  await call('PUT', `/tasks/${task}`, lecturer.token, { dueDate: day(10) });
  const [request] = (await getTask(task)).extensionRequests;
  assert.equal(request.approved, true);
  assert.ok((await notices(student)).some((n) => n.includes('đã dời hạn của task "by hand 2"')));
});

test('the home page lists open requests for the lecturer and marks them for the student', async () => {
  const task = await newTask('home');
  const today = async (who) => (await call('GET', '/tasks/today', who.token)).body;
  const { id } = (await ask(task)).body.extensionRequest;

  const isIn = (queue) => queue.tasks.some((t) => t.id === task);
  const home = await today(lecturer);
  assert.ok(isIn(home.extensions));
  assert.ok(!isIn(home.overdue), 'in one place only');
  const listed = async (who) =>
    (
      await call('GET', `/tasks?queue=overdue&projectId=${project.id}&limit=100`, who.token)
    ).body.tasks.some((t) => t.id === task);
  assert.equal(await listed(lecturer), false, 'the list agrees with the home page');
  assert.equal(await listed(student), true);
  assert.ok(!isIn((await today(otherLecturer)).extensions));
  const row = (await today(student)).overdue.tasks.find((t) => t.id === task);
  assert.equal(row.extensionRequests.length, 1);

  await decide(task, id, { approved: true });
  assert.ok(!isIn((await today(lecturer)).extensions));
});

test('a request nobody answered in time makes room for a new one', async (t) => {
  // The API takes no day that has passed, so the request is made old in the database
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  t.after(() => prisma.$disconnect());
  const task = await newTask('unanswered');
  const { id } = (await ask(task)).body.extensionRequest;
  await prisma.extensionRequest.update({
    where: { id },
    data: { requestedDate: new Date(day(-1)) },
  });

  const results = await Promise.all([ask(task), ask(task, {}, teammate)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const old = await prisma.extensionRequest.findUnique({ where: { id } });
  assert.equal(old.approved, false);
  const [latest] = (await getTask(task)).extensionRequests;
  assert.equal(latest.approved, null);
  assert.equal(latest.requestedDate.slice(0, 10), day(3));
});

test('nobody asks for a day after the project ends', async () => {
  const task = await newTask('project end');
  const setEnd = (endDate) => call('PUT', `/projects/${project.id}`, lecturer.token, { endDate });
  assert.equal((await setEnd(day(6))).status, 200);
  try {
    assert.equal((await ask(task, { requestedDate: day(7) })).status, 400);
    assert.equal((await ask(task, { requestedDate: day(6) })).status, 201);
  } finally {
    await setEnd('');
  }
});

test('a closed project takes no requests', async () => {
  const task = await newTask('closed');
  const { id } = (await ask(task)).body.extensionRequest;
  await call('PUT', `/projects/${project.id}`, lecturer.token, { status: 'CANCELLED' });
  assert.equal((await ask(task)).status, 409);
  assert.equal((await decide(task, id, { approved: true })).status, 409);
});
