// Uploaded files: who may download them, and what happens when they go. Same setup as security.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL || 'http://localhost:3000/api';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function call(method, path, who, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body && !isForm && { 'Content-Type': 'application/json' }),
      ...(who && { Authorization: `Bearer ${who.token}` }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  const data = Buffer.from(await res.arrayBuffer());
  const isJson = res.headers.get('content-type')?.includes('json');
  return { status: res.status, headers: res.headers, data, body: isJson ? JSON.parse(data) : {} };
}
const login = async (email, password) => {
  const { body } = await call('POST', '/auth/login', null, { email, password });
  return { token: body.token, id: body.user.id };
};
const form = (field, content, type, name, extra = {}) => {
  const data = new FormData();
  Object.entries(extra).forEach(([key, value]) => data.append(key, value));
  data.append(field, new Blob([content], { type }), name);
  return data;
};

let admin, lecturer, member, outsider, project;
const newProject = async () =>
  (
    await call('POST', '/projects', lecturer, {
      title: 'File test',
      description: 'temporary',
      lecturerId: lecturer.id,
      studentIds: [member.id],
      startDate: new Date().toISOString().slice(0, 10),
    })
  ).body.project;
const upload = (who, projectId, content = 'nội dung', name = 'Báo cáo "cuối".txt') =>
  call('POST', '/documents/upload', who, form('file', content, 'text/plain', name, { projectId }));

before(async () => {
  [admin, lecturer, member, outsider] = await Promise.all([
    login('admin@gmail.com', 'admin123'),
    login('lecturer1@gmail.com', 'lecturer123'),
    login('student1@gmail.com', 'student123'),
    login('student2@gmail.com', 'student123'),
  ]);
  project = await newProject();
});
after(() => call('DELETE', `/projects/${project.id}`, lecturer));

const refusedOutside = async (path) => {
  assert.equal((await call('GET', path)).status, 401);
  assert.equal((await call('GET', path, outsider)).status, 403);
  const other = await login('lecturer2@gmail.com', 'lecturer123');
  assert.equal((await call('GET', path, other)).status, 403);
};

test('a document is downloaded unchanged by its project, and by nobody else', async () => {
  const { document } = (await upload(member, project.id)).body;
  const path = `/documents/${document.id}/file`;
  for (const who of [member, lecturer, admin]) {
    const file = await call('GET', path, who);
    assert.equal(file.status, 200);
    assert.equal(file.data.toString(), 'nội dung');
    assert.match(file.headers.get('content-type'), /^text\/plain/);
    assert.match(file.headers.get('cache-control'), /private/);
    const name = file.headers.get('content-disposition');
    assert.ok(name.startsWith('attachment') && name.includes(encodeURIComponent('Báo cáo ')));
  }
  await refusedOutside(path);

  await call('DELETE', `/documents/${document.id}`, lecturer);
  assert.equal((await call('GET', path, lecturer)).status, 404);
});

test('an attachment is downloaded by its project, and by nobody else', async () => {
  const { task } = (
    await call('POST', '/tasks', lecturer, {
      projectId: project.id,
      title: 'Attachment task',
      assigneeId: member.id,
    })
  ).body;
  const sent = form('file', 'dữ liệu', 'text/plain', 'a.txt');
  const { attachment } = (await call('POST', `/task-attachments/${task.id}/upload`, member, sent))
    .body;
  const path = `/task-attachments/${attachment.id}/file`;
  assert.equal((await call('GET', path, lecturer)).data.toString(), 'dữ liệu');
  assert.equal((await call('GET', path, member)).status, 200);
  await refusedOutside(path);
  await call('DELETE', `/tasks/${task.id}`, lecturer);
  assert.equal((await call('GET', path, lecturer)).status, 404);
});

test('someone removed from the project can no longer download its files', async () => {
  const other = await newProject();
  const { document } = (await upload(lecturer, other.id)).body;
  const path = `/documents/${document.id}/file`;
  assert.equal((await call('GET', path, member)).status, 200);
  const update = { studentIds: [outsider.id] };
  assert.equal((await call('PUT', `/projects/${other.id}`, lecturer, update)).status, 200);
  assert.equal((await call('GET', path, member)).status, 403);
  await call('DELETE', `/projects/${other.id}`, lecturer);
});

test('a refused upload is not listed', async () => {
  assert.equal((await upload(outsider, project.id)).status, 403);
  const { documents } = (await call('GET', `/documents?projectId=${project.id}`, lecturer)).body;
  assert.equal(documents.length, 0);
});

test('an avatar is public, replaces the old one and must be a real image type', async () => {
  const send = (type) =>
    call('POST', `/users/${outsider.id}/avatar`, outsider, form('avatar', PNG, type, 'a.png'));
  const first = (await send('image/png')).body.user.avatarUrl;
  const image = await call('GET', first);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(image.data, PNG);

  const second = (await send('image/png')).body.user.avatarUrl;
  assert.equal((await call('GET', first)).status, 404);
  assert.equal((await call('GET', second)).status, 200);
  assert.equal((await send('image/svg+xml')).status, 400);
  // Saving a name must not touch the picture
  await call('PUT', '/auth/profile', outsider, { fullName: 'Student Two', avatarUrl: '' });
  assert.equal((await call('GET', '/auth/profile', outsider)).body.user.avatarUrl, second);
});

test('a file that exhausts the memory is marked failed, and the server keeps answering', async () => {
  // Not a real PDF: the reader searches it byte by byte and needs over 500 MB
  const damaged = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(24 * 1024 * 1024, 'a')]);
  const send = (content, type, name) =>
    call(
      'POST',
      '/documents/upload',
      member,
      form('file', content, type, name, { projectId: project.id }),
    );
  const bad = (await send(damaged, 'application/pdf', 'hong.pdf')).body.document;
  const good = (await send('sau tệp hỏng', 'text/plain', 'tot.txt')).body.document;

  const read = async ({ id }) => (await call('GET', `/documents/${id}`, member)).body.document;
  let slowest = 0;
  let documents;
  for (let i = 0; i < 200; i++) {
    const start = Date.now();
    documents = [await read(bad), await read(good)];
    slowest = Math.max(slowest, Date.now() - start);
    if (documents.every((d) => ['INDEXED', 'FAILED'].includes(d.indexStatus))) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.deepEqual(
    documents.map((d) => d.indexStatus),
    ['FAILED', 'INDEXED'],
  );
  assert.match(documents[0].errorMessage, /Tệp bị hỏng/);
  assert.ok(slowest < 1000, `requests waited ${slowest} ms while the file was read`);
});
