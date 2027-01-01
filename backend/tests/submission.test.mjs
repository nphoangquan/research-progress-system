// Submit -> review -> approve. Same setup as security.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL || 'http://localhost:3000/api';

async function call(method, path, token, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(!isForm && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const login = async (email, password) => {
  const { body } = await call('POST', '/auth/login', null, { email, password });
  return { token: body.token, id: body.user.id };
};

let lecturer, student, project;

const newTask = async () =>
  (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Submission task',
      assigneeId: student.id,
    })
  ).body.task;
const getTask = async (id) => (await call('GET', `/tasks/${id}`, lecturer.token)).body.task;
const progress = async () =>
  (await call('GET', `/projects/${project.id}`, lecturer.token)).body.project.progress;
const setStatus = (id, status, who = lecturer) =>
  call('PUT', `/tasks/${id}`, who.token, { status });
const day = (offset) => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    .toISOString()
    .slice(0, 10);
};
const submit = (taskId, content, files = []) => {
  const form = new FormData();
  form.append('taskId', taskId);
  form.append('content', content);
  files.forEach((name) =>
    form.append('files', new Blob(['data'], { type: 'application/pdf' }), name),
  );
  return call('POST', '/tasks/submit', student.token, form);
};

before(async () => {
  lecturer = await login('lecturer1@gmail.com', 'lecturer123');
  student = await login('student1@gmail.com', 'student123');
  project = (
    await call('POST', '/projects', lecturer.token, {
      title: 'Submission test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [student.id],
      startDate: new Date().toISOString().slice(0, 10),
    })
  ).body.project;
});

after(async () => {
  if (project) await call('DELETE', `/projects/${project.id}`, lecturer.token);
});

test('a submission waits for review and only approval completes the task', async () => {
  const task = await newTask();
  const other = await newTask();
  assert.equal((await submit(task.id, '<p>v1</p>')).status, 200);
  assert.equal((await getTask(task.id)).status, 'REVIEW');
  assert.equal(await progress(), 0);
  assert.equal((await setStatus(task.id, 'COMPLETED', student)).status, 403);

  assert.equal((await setStatus(task.id, 'IN_PROGRESS')).status, 200); // sent back
  assert.equal((await submit(task.id, '<p>v2</p>')).status, 200);
  assert.equal((await setStatus(task.id, 'COMPLETED')).status, 200);
  assert.equal(await progress(), 50);

  assert.equal((await submit(task.id, '<p>v3</p>')).status, 409);
  assert.equal((await setStatus(task.id, 'TODO', student)).status, 403);
  await call('PUT', `/tasks/${task.id}`, lecturer.token, { priority: 'HIGH' });
  const approved = await getTask(task.id);
  assert.equal(approved.submissionContent, '<p>v2</p>');
  assert.ok(approved.completedAt, 'editing another field keeps completedAt');

  await call('DELETE', `/tasks/${other.id}`, lecturer.token);
  assert.equal(await progress(), 100);
  await call('DELETE', `/tasks/${task.id}`, lecturer.token);
});

test('the student is told the review result, the lecturer about the submission', async () => {
  const task = await newTask();
  await submit(task.id, 'x');
  await setStatus(task.id, 'IN_PROGRESS');
  await submit(task.id, 'x');
  await setStatus(task.id, 'COMPLETED');
  const titles = async (who) =>
    (await call('GET', '/notifications?limit=50', who.token)).body.notifications
      .filter((n) => n.projectId === project.id)
      .map((n) => n.title);
  const got = await titles(student);
  assert.ok(got.includes('Bài nộp cần chỉnh sửa') && got.includes('Bài nộp đã được duyệt'));
  assert.ok((await titles(lecturer)).includes('Bài nộp chờ chấm'));
});

test('every hand-in is kept, with the feedback it was sent back with', async () => {
  const task = await newTask();
  await submit(task.id, '<p>v1</p>');
  await submit(task.id, '<p>v2</p>');
  const sendBack = { status: 'IN_PROGRESS', feedback: ' Thiếu phần kết luận ' };
  assert.equal(
    (await call('PUT', `/tasks/${task.id}`, student.token, { feedback: 'x' })).status,
    403,
  );
  assert.equal(
    (
      await call('PUT', `/tasks/${task.id}`, lecturer.token, {
        ...sendBack,
        feedback: 'x'.repeat(2001),
      })
    ).status,
    400,
  );
  assert.equal((await call('PUT', `/tasks/${task.id}`, lecturer.token, sendBack)).status, 200);
  await submit(task.id, '<p>v3</p>');
  await setStatus(task.id, 'COMPLETED');

  const { submissions } = (await call('GET', `/tasks/${task.id}`, student.token)).body.task;
  assert.deepEqual(
    submissions.map((s) => [s.content, s.approved, s.feedback, s.submitter.id, s.reviewer?.id]),
    [
      ['<p>v3</p>', true, null, student.id, lecturer.id],
      ['<p>v2</p>', false, 'Thiếu phần kết luận', student.id, lecturer.id],
      ['<p>v1</p>', null, null, student.id, undefined],
    ],
  );
  const { notifications } = (await call('GET', '/notifications?limit=50', student.token)).body;
  assert.ok(
    notifications.some(
      (n) => n.projectId === project.id && n.message.endsWith(': Thiếu phần kết luận'),
    ),
  );

  await setStatus(task.id, 'IN_PROGRESS'); // reopened: the approval no longer stands
  assert.equal((await getTask(task.id)).submissions[0].approved, false);
});

test('files stay with their own hand-in and cannot be removed once reviewed', async () => {
  const task = await newTask();
  await submit(task.id, 'x', ['v1.pdf']);
  await setStatus(task.id, 'IN_PROGRESS');
  await submit(task.id, 'x', ['v2.pdf']);
  const [second, first] = (await getTask(task.id)).submissions.map((s) => s.attachments);
  assert.deepEqual(
    [first, second].map((files) => files.map((f) => f.fileName)),
    [['v1.pdf'], ['v2.pdf']],
  );
  assert.equal(
    (await call('DELETE', `/task-attachments/${first[0].id}`, student.token)).status,
    409,
  );
  assert.equal(
    (await call('DELETE', `/task-attachments/${second[0].id}`, student.token)).status,
    200,
  );
});

test('an empty submission is refused', async () => {
  const task = await newTask();
  assert.equal((await submit(task.id, '')).status, 400);
  assert.equal((await submit(task.id, '<p></p>')).status, 400);
  assert.equal((await getTask(task.id)).status, 'TODO');
});

test('submitted files are stored, with or without text', async () => {
  const task = await newTask();
  assert.equal((await submit(task.id, '', ['báo cáo.pdf', 'b.pdf'])).status, 200);
  const { attachments } = (await call('GET', `/task-attachments/${task.id}`, lecturer.token)).body;
  assert.deepEqual(attachments.map((a) => a.fileName).sort(), ['b.pdf', 'báo cáo.pdf']);
  assert.equal((await getTask(task.id)).status, 'REVIEW');
});

test('a review of an older hand-in is refused once a newer one came in', async () => {
  const task = await newTask();
  const review = async (submissionId, extra) =>
    (await call('PUT', `/tasks/${task.id}`, lecturer.token, { submissionId, ...extra })).status;
  const latest = async () => (await getTask(task.id)).submissions[0].id;

  await submit(task.id, 'bản một');
  const first = await latest();
  await submit(task.id, 'bản hai');
  assert.equal(await review(first, { status: 'COMPLETED', score: 9 }), 409);
  assert.equal(await review(null, { status: 'COMPLETED' }), 409);
  assert.equal(await review(first, { status: 'IN_PROGRESS', feedback: 'x' }), 409);
  const untouched = await getTask(task.id);
  assert.equal(untouched.status, 'REVIEW');
  assert.equal(untouched.grade, null);

  assert.equal(await review(await latest(), { status: 'COMPLETED', score: 9 }), 200);
  assert.equal((await getTask(task.id)).status, 'COMPLETED');
});

test('a hand-in and an approval at the same moment never leave work approved unread', async () => {
  for (let round = 0; round < 8; round++) {
    const task = await newTask();
    await submit(task.id, 'bản một');
    const submissionId = (await getTask(task.id)).submissions[0].id;
    const [review, handIn] = await Promise.all([
      call('PUT', `/tasks/${task.id}`, lecturer.token, { status: 'COMPLETED', submissionId }),
      submit(task.id, 'bản hai'),
    ]);
    assert.deepEqual([review.status, handIn.status].sort(), [200, 409]);
    const after = await getTask(task.id);
    assert.equal(after.status, review.status === 200 ? 'COMPLETED' : 'REVIEW');
    assert.equal(after.submissions.length, review.status === 200 ? 1 : 2);
  }
});

test('the student hears about a new due date, and work that came in on time stays on time', async () => {
  const task = await newTask();
  const put = (body) => call('PUT', `/tasks/${task.id}`, lecturer.token, body);
  const told = async () =>
    (await call('GET', '/notifications?limit=100', student.token)).body.notifications.filter(
      ({ title, project: about }) => title === 'Hạn nộp đã đổi' && about?.id === project.id,
    ).length;

  assert.equal((await put({ dueDate: day(10) })).status, 200);
  assert.equal(await told(), 1);
  await put({ dueDate: day(10), title: 'same day' });
  assert.equal(await told(), 1, 'the day did not change');
  await put({ dueDate: '' });
  assert.equal(await told(), 2);

  await put({ dueDate: day(5) });
  await submit(task.id, 'đúng hạn');
  assert.equal((await put({ dueDate: day(-1) })).status, 409);
  assert.equal((await getTask(task.id)).dueDate.slice(0, 10), day(5));
  assert.equal((await put({ dueDate: day(0) })).status, 200);
});
