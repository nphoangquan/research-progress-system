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
  ['a half typed last word', 'phát hiện đạo v'],
  ['a whole question', 'có đề tài nào về phát hiện đạo văn trong luận án không'],
]) {
  test(`finds a project by ${name}`, async () => {
    const { body } = await search(member, q);
    assert.equal(body.results[0]?.id, project.id);
  });
}

test('results show why they matched', async () => {
  const { body } = await search(member, 'do thi cau');
  const result = body.results.find(({ id }) => id === project.id);
  assert.equal(result.snippet, 'So sánh văn bản bằng đồ thị câu');
  assert.deepEqual(result.matches.sort(), ['cau', 'do', 'thi']);
});

test('unrelated words find nothing from this project', async () => {
  assert.equal(await finds(member, 'kinh tế vĩ mô', project.id), false);
});

test('students outside the project do not see it', async () => {
  assert.equal(await finds(outsider, 'phat hien dao van', project.id), false);
  assert.equal(await finds(outsider, 'gan nhan cap cau', task.id), false);
});

test('an edited or deleted task is found by its new text only', async () => {
  const create = await call('POST', '/tasks', lecturer.token, {
    projectId: project.id,
    title: 'Viết chương mở đầu',
    assigneeId: member.id,
  });
  const { id } = create.body.task;
  await call('PUT', `/tasks/${id}`, lecturer.token, { title: 'Dựng biểu mẫu khảo nghiệm' });
  assert.equal(await finds(member, 'viet chuong mo dau', id), false);
  assert.equal(await finds(member, 'bieu mau khao nghiem', id), true);
  await call('DELETE', `/tasks/${id}`, lecturer.token);
  assert.equal(await finds(member, 'bieu mau khao nghiem', id), false);
});

test('everyone finds library documents, as everyone may open them', async () => {
  const names = (await search(outsider, 'research paper template')).body.results.map(
    ({ title }) => title,
  );
  assert.ok(names.includes('Research_Paper_Template.docx'), names.join());
});

test('type, status and priority filters apply together', async () => {
  const q = 'gan nhan cap cau';
  assert.equal(await finds(member, q, task.id, '&types=task&status=TODO&priority=HIGH'), true);
  assert.equal(await finds(member, q, task.id, '&types=task&priority=LOW'), false);
  // TODO is not a project status: no match, not an error
  assert.equal((await search(member, q, '&status=TODO')).status, 200);
  assert.equal(await finds(member, q, task.id, '&types=project'), false);
});

test('odd queries are safe', async () => {
  for (const q of [`'; DROP TABLE x; -- % \\ & | ! <-> :*`, '???', '😀', 'a', 'x '.repeat(100)]) {
    assert.equal((await search(member, q)).status, 200, q);
  }
  assert.equal((await search(member, '   ')).status, 400);
  assert.equal((await search(member, 'a', '&types=nope')).status, 400);
});

test(
  'an uploaded file is found by its content, by members only, until it is deleted',
  { skip: process.env.TEST_UPLOADS !== '1' && 'set TEST_UPLOADS=1' },
  async () => {
    const form = new FormData();
    form.append('projectId', project.id);
    const content = `${'Mở đầu. '.repeat(400)}Thuật toán bầy ong xếp thời khóa biểu.`;
    form.append('file', new Blob([content], { type: 'text/plain' }), 'BaoCaoThucTap.txt');
    const upload = await fetch(`${API}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${member.token}` },
      body: form,
    });
    const { document } = await upload.json();
    assert.equal(upload.status, 201);

    let result;
    for (let i = 0; i < 20 && !result; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const { body } = await search(member, 'thuat toan bay ong');
      result = body.results.find(({ id }) => id === document.id);
    }
    assert.equal(result?.inContent, true);
    assert.match(result.snippet, /bầy ong/);
    assert.equal(await finds(member, 'bao cao thuc tap', document.id), true);
    const read = async () =>
      (await call('GET', `/documents/${document.id}`, lecturer.token)).body.document;
    assert.equal((await read()).indexStatus, 'INDEXED');
    assert.equal((await read()).updatedAt, document.updatedAt, 'indexing is not an edit');
    await call('PUT', `/documents/${document.id}`, lecturer.token, { description: 'Bản nộp cuối' });
    assert.ok((await read()).updatedAt > document.updatedAt, 'an edit is');
    assert.equal(await finds(outsider, 'thuat toan bay ong', document.id), false);

    await call('DELETE', `/documents/${document.id}`, lecturer.token);
    assert.equal(await finds(member, 'thuat toan bay ong', document.id), false);
  },
);
