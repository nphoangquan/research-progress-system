// Word search: accents, word order, typos, visibility. Same setup as security.test.mjs.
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

let lecturer, member, outsider, project, task;

const search = (who, q, extra = '') =>
  call('GET', `/search?q=${encodeURIComponent(q)}${extra}`, who.token);
const finds = async (who, q, id, extra) =>
  (await search(who, q, extra)).body.results.some((result) => result.id === id);

before(async () => {
  lecturer = await login('lecturer1@gmail.com', 'lecturer123');
  member = await login('student1@gmail.com', 'student123');
  outsider = await login('student2@gmail.com', 'student123');
  project = (
    await call('POST', '/projects', lecturer.token, {
      title: 'Phát hiện đạo văn luận án',
      description: 'So sánh văn bản bằng đồ thị câu',
      lecturerId: lecturer.id,
      studentIds: [member.id],
      startDate: new Date().toISOString().slice(0, 10),
    })
  ).body.project;
  task = (
    await call('POST', '/tasks', lecturer.token, {
      projectId: project.id,
      title: 'Gán nhãn cặp câu trùng lặp',
      assigneeId: member.id,
      priority: 'HIGH',
    })
  ).body.task;
});
after(() => call('DELETE', `/projects/${project.id}`, lecturer.token));

for (const [name, q] of [
  ['exact phrase', 'đạo văn luận án'],
  ['no accents', 'phat hien dao van'],
  ['other word order, words from title and description', 'đồ thị câu đạo văn'],
  ['typo', 'phat hienn dao vann'],
]) {
  test(`finds a project by ${name}`, async () => {
    const { body } = await search(member, q);
    assert.equal(body.results[0]?.id, project.id);
  });
}

test('unrelated words find nothing from this project', async () => {
  assert.equal(await finds(member, 'kinh tế vĩ mô', project.id), false);
});

test('students outside the project do not see it', async () => {
  assert.equal(await finds(outsider, 'phat hien dao van', project.id), false);
  assert.equal(await finds(outsider, 'gan nhan cap cau', task.id), false);
});

test('type, status and priority filters apply together', async () => {
  const q = 'gan nhan cap cau';
  assert.equal(await finds(member, q, task.id, '&types=task&status=TODO&priority=HIGH'), true);
  assert.equal(await finds(member, q, task.id, '&types=task&priority=LOW'), false);
  // TODO is not a project status: no match, not an error
  assert.equal((await search(member, q, '&status=TODO')).status, 200);
  assert.equal(await finds(member, q, task.id, '&types=project'), false);
});

test('quotes, wildcards and blank queries are safe', async () => {
  assert.equal((await search(member, `'; DROP TABLE x; -- % \\ & | !`)).status, 200);
  assert.equal((await search(member, '   ')).status, 400);
  assert.equal((await search(member, 'a', '&types=nope')).status, 400);
});
