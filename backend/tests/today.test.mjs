// Home page, task queues and approving with a grade. Same setup as security.test.mjs.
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

let admin, lecturer, otherLecturer, student, teammate, project;
const tasks = {};

const newTask = async (title, dueDate, assignee = student) =>
  (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title,
      dueDate,
      assigneeId: assignee.id,
    })
  ).body.task;
const setTask = (id, body, who = lecturer) => call('PUT', `/tasks/${id}`, who.token, body);
const submit = (taskId, who = student) =>
  call('POST', '/tasks/submit', who.token, { taskId, content: '<p>x</p>' });
const today = async (who) => (await call('GET', '/tasks/today', who.token)).body;
const mine = (queue) => queue.tasks.filter((t) => t.project.id === project.id).map((t) => t.title);
const listed = async (who, queue) =>
  (
    await call('GET', `/tasks?projectId=${project.id}&queue=${queue}&limit=100`, who.token)
  ).body.tasks.map((t) => t.title);

before(async () => {
  [admin, lecturer, otherLecturer, student, teammate] = await Promise.all([
    login('admin@gmail.com', 'admin123'),
    login('lecturer1@gmail.com', 'lecturer123'),
    login('lecturer2@gmail.com', 'lecturer123'),
    login('student1@gmail.com', 'student123'),
    login('student2@gmail.com', 'student123'),
  ]);
  project = (
    await call('POST', '/projects', lecturer.token, {
      title: 'Today test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [student.id, teammate.id],
      startDate: day(0),
    })
  ).body.project;

  tasks.late = await newTask('late', day(-1));
  tasks.dueToday = await newTask('due today', day(0));
  tasks.dueIn7 = await newTask('due in 7', day(7));
  await newTask('due in 8', day(8));
  await newTask('no date', undefined);
  await newTask('teammate late', day(-400), teammate);
  tasks.sentBack = await newTask('sent back', day(1));
  await submit(tasks.sentBack.id);
  await setTask(tasks.sentBack.id, { status: 'IN_PROGRESS', feedback: 'Thiếu sơ đồ' });
  await setTask(tasks.sentBack.id, { dueDate: day(-3) }); // past due, still open to hand in
  tasks.waiting = await newTask('waiting', day(1));
  await submit(tasks.waiting.id);
});

after(async () => {
  if (project) await call('DELETE', `/projects/${project.id}`, lecturer.token);
});

test('a student sees their own work, each task in one place', async () => {
  const home = await today(student);
  assert.deepEqual(mine(home.sentBack), ['sent back']);
  assert.deepEqual(mine(home.dueSoon), ['due today', 'due in 7']);
  assert.deepEqual(mine(home.overdue), ['late']);
  assert.deepEqual(mine(home.toReview), ['waiting']);
  const [{ submissions }] = home.sentBack.tasks.filter((t) => t.id === tasks.sentBack.id);
  assert.equal(submissions[0].feedback, 'Thiếu sơ đồ');
  assert.ok(submissions[0].reviewer.fullName);
  assert.equal(home.extensions, undefined);
  assert.equal(home.documents, undefined);
});

test('a lecturer sees work to review and late work, only from their projects', async () => {
  const home = await today(lecturer);
  assert.ok(mine(home.toReview).includes('waiting') || home.toReview.total > 10);
  assert.ok(mine(home.overdue).includes('teammate late'));
  assert.ok(mine(home.dueSoon).includes('due today') || home.dueSoon.total > 10);

  const other = await today(otherLecturer);
  for (const queue of ['toReview', 'extensions', 'overdue', 'dueSoon'])
    assert.deepEqual(mine(other[queue]), []);
  assert.ok(!other.projects.items.some((p) => p.id === project.id));

  const all = await today(admin);
  assert.ok(all.toReview.total >= home.toReview.total + other.toReview.total);
  assert.equal((await call('GET', '/tasks/today')).status, 401);
});

test('the list filters match the home page, and combine with the others', async () => {
  assert.deepEqual(await listed(lecturer, 'sent_back'), ['sent back']);
  assert.deepEqual(await listed(lecturer, 'due_soon'), ['due today', 'due in 7']);
  assert.deepEqual(await listed(lecturer, 'overdue'), ['teammate late', 'late']);
  assert.deepEqual(await listed(lecturer, 'to_review'), ['waiting']);
  assert.deepEqual(await listed(lecturer, `overdue&search=teammate`), ['teammate late']);
  assert.deepEqual(await listed(lecturer, `overdue&assignee=${student.id}`), ['late']);
  assert.equal((await listed(lecturer, 'nonsense')).length, 8);
  // Without a project the student still gets nothing from other people's projects
  const { body } = await call('GET', '/tasks?queue=overdue&limit=100', student.token);
  assert.ok(body.tasks.some((t) => t.id === tasks.late.id));
});

test('a student filters their own work, and still sees the whole group in the full list', async () => {
  const home = await today(student);
  assert.deepEqual(await listed(student, 'overdue'), mine(home.overdue));
  assert.deepEqual(await listed(student, 'due_soon'), mine(home.dueSoon));
  const { totalCount } = (await call('GET', '/tasks?queue=overdue', student.token)).body.pagination;
  assert.equal(totalCount, home.overdue.total);
  assert.ok((await listed(student, '')).includes('teammate late'));
});

test('projects carry their tasks for the progress track, only when asked', async () => {
  const find = async (who, query) =>
    (await call('GET', `/projects?limit=100${query}`, who.token)).body.projects.find(
      ({ id }) => id === project.id,
    );
  assert.equal((await find(lecturer, '')).tasks, undefined);
  assert.equal(await find(otherLecturer, '&withTasks=true'), undefined);

  const { tasks: onTrack } = await find(student, '&withTasks=true');
  assert.equal(onTrack.length, 8);
  assert.equal(onTrack[0].title, 'teammate late'); // Earliest due date first
  const sentBack = onTrack.find(({ id }) => id === tasks.sentBack.id);
  assert.equal(sentBack.submissions[0].feedback, 'Thiếu sơ đồ');
  assert.equal(sentBack._count.submissions, 1);

  const { items } = (await today(student)).projects;
  assert.equal(items.find(({ id }) => id === project.id).tasks.length, 8);
  const detail = (await call('GET', `/projects/${project.id}`, student.token)).body.project;
  assert.equal(detail.tasks.find(({ id }) => id === sentBack.id)._count.submissions, 1);
});

test('the list search ignores accents and letter case', async () => {
  const task = await newTask('Thiết kế GIAO DIỆN 50%');
  const found = async (path, text, key) =>
    (await call('GET', `${path}${encodeURIComponent(text)}`, lecturer.token)).body[key];
  const inTasks = async (text) =>
    (await found(`/tasks?projectId=${project.id}&search=`, text, 'tasks')).map(({ id }) => id);
  for (const text of ['giao dien', 'Giao Diện', 'thiết kế', '50%', 'dien'.normalize('NFD')])
    assert.deepEqual(await inTasks(text), [task.id], text);
  assert.deepEqual(await inTasks('giao_dien'), []);
  const projects = await found('/projects?search=', 'TODAY tést', 'projects');
  assert.ok(projects.some(({ id }) => id === project.id));
  await call('DELETE', `/tasks/${task.id}`, lecturer.token);
});

test('approving can carry a grade and a comment', async () => {
  const task = await newTask('graded', day(2));
  await submit(task.id);
  const approve = (score, extra) =>
    setTask(task.id, { status: 'COMPLETED', score, feedback: 'Tốt', ...extra });

  for (const score of [-1, 10.5, '9', null]) assert.equal((await approve(score)).status, 400);
  assert.equal((await setTask(task.id, { score: 9 })).status, 400);
  assert.equal((await approve(9, { status: 'IN_PROGRESS' })).status, 400);
  assert.equal((await setTask(task.id, { status: 'REVIEW', score: 9 }, student)).status, 403);
  assert.equal((await approve(8.5)).status, 200);

  const read = async () => (await call('GET', `/tasks/${task.id}`, student.token)).body.task;
  let saved = await read();
  assert.equal(saved.status, 'COMPLETED');
  assert.equal(Number(saved.grade.score), 8.5);
  assert.equal(saved.grade.grader.id, lecturer.id);
  assert.deepEqual([saved.submissions[0].approved, saved.submissions[0].feedback], [true, 'Tốt']);
  const { notifications } = (await call('GET', '/notifications?limit=50', student.token)).body;
  assert.ok(
    notifications.some((n) => n.message === 'Task "graded" đã được duyệt, điểm 8.5/10: Tốt'),
  );

  // Reopened and approved again: a new grade replaces the old one, no grade keeps it
  await setTask(task.id, { status: 'IN_PROGRESS' });
  assert.equal((await approve(10)).status, 200);
  assert.equal(Number((await read()).grade.score), 10);
  await setTask(task.id, { status: 'IN_PROGRESS' });
  assert.equal((await approve(undefined)).status, 200);
  saved = await read();
  assert.equal(Number(saved.grade.score), 10);
});

test('analytics counts as overdue only what nobody handed in, like the task lists', async () => {
  const overdue = async () => (await call('GET', '/analytics', lecturer.token)).body.tasks.overdue;
  const before = await overdue();
  const { id } = await newTask('handed in, then late', day(3));
  await setTask(id, { dueDate: day(-2) });
  assert.equal(await overdue(), before + 1);
  await setTask(id, { dueDate: day(3) });
  await submit(id);
  await setTask(id, { dueDate: day(-2) });
  assert.equal(await overdue(), before);
});

test('a closed project asks nothing of anyone', async () => {
  await call('PUT', `/projects/${project.id}`, lecturer.token, { status: 'CANCELLED' });
  const home = await today(student);
  for (const queue of ['sentBack', 'dueSoon', 'overdue', 'toReview'])
    assert.deepEqual(mine(home[queue]), []);
  assert.ok(!home.projects.items.some((p) => p.id === project.id));
  assert.deepEqual(await listed(lecturer, 'overdue'), []);
});
