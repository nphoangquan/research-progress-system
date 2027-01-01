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

test('only admins can add to the library, by category or by project id', async () => {
  const list = async () =>
    (await call('GET', '/documents?projectId=system-library-project', admin.token)).body.pagination
      .totalCount;
  const upload = async (who, fields) => {
    const form = new FormData();
    Object.entries(fields).forEach(([name, value]) => form.append(name, value));
    form.append('file', new Blob(['x'], { type: 'text/plain' }), 'x.txt');
    const res = await fetch(`${API}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${who.token}` },
      body: form,
    });
    return { status: res.status, id: (await res.json()).document?.id };
  };
  const before = await list();
  for (const who of [newcomer.body, lecturer]) {
    for (const category of ['REFERENCE', 'TEMPLATE', 'GUIDELINE', 'SYSTEM'])
      assert.equal((await upload(who, { category })).status, 403, category);
    const byId = { category: 'PROJECT', projectId: 'system-library-project' };
    assert.equal((await upload(who, byId)).status, 403);
    // Their own project still works
    assert.equal((await upload(who, { projectId: project.id })).status, 201);
  }
  assert.equal(await list(), before);

  const { status, id } = await upload(admin, { category: 'SYSTEM' });
  assert.equal(status, 201);
  await call('DELETE', `/documents/${id}`, admin.token);
});

test('a library document for lecturers is hidden from students everywhere', async () => {
  const upload = async (accessLevel) => {
    const form = new FormData();
    form.append('category', 'REFERENCE');
    form.append('accessLevel', accessLevel);
    form.append('description', 'dapanzyx');
    form.append(
      'file',
      new Blob(['dap an'], { type: 'text/plain' }),
      `dapanzyx-${accessLevel}.txt`,
    );
    const res = await fetch(`${API}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.token}` },
      body: form,
    });
    return (await res.json()).document;
  };
  const [secret, open] = [await upload('LECTURER'), await upload('STUDENT')];
  const student = newcomer.body;
  const get = (path, who) => call('GET', path, who.token);
  const listed = async (who) =>
    (
      await get('/documents?projectId=system-library-project&search=dapanzyx', who)
    ).body.documents.map(({ id }) => id);
  const searched = async (who) =>
    (await get('/search?q=dapanzyx', who)).body.results.map(({ id }) => id);
  const both = [open.id, secret.id].sort();
  try {
    assert.equal((await get(`/documents/${secret.id}`, student)).status, 403);
    assert.equal((await get(`/documents/${secret.id}/file`, student)).status, 403);
    assert.equal((await get(`/documents/${open.id}/file`, student)).status, 200);
    assert.deepEqual(await listed(student), [open.id]);
    assert.deepEqual(await searched(student), [open.id]);

    assert.equal((await get(`/documents/${secret.id}/file`, lecturer)).status, 200);
    assert.deepEqual((await listed(lecturer)).sort(), both);
    assert.deepEqual((await searched(lecturer)).sort(), both);
  } finally {
    for (const id of both) await call('DELETE', `/documents/${id}`, admin.token);
  }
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

test('forms can tell the password length the server asks for', async () => {
  const { passwordMinLength } = (await call('GET', '/settings/general')).body.settings;
  const register = (length) =>
    call('POST', '/auth/register', null, {
      email: `small-${length}-${Date.now()}@example.com`,
      password: 'Aa1!'.repeat(40).slice(0, length),
      fullName: 'Small Fixes Test',
    });
  const refused = await register(passwordMinLength - 1);
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, new RegExp(`${passwordMinLength} ký tự`));
  const accepted = await register(passwordMinLength);
  assert.equal(accepted.status, 201);
  users.push(accepted.body.user.id);
});

test('the library is not a project anyone can list, change or delete', async () => {
  const { projects } = (await call('GET', '/projects?limit=100', admin.token)).body;
  assert.ok(!projects.some(({ id }) => id === 'system-library-project'));
  const path = '/projects/system-library-project';
  assert.equal((await call('PUT', path, admin.token, { status: 'ARCHIVED' })).status, 403);
  assert.equal((await call('DELETE', path, admin.token)).status, 403);
  const docs = await call('GET', '/documents?projectId=system-library-project', admin.token);
  assert.ok(docs.body.documents.length > 0);
});

test('a list never gives more rows than its cap, whatever is asked for', async () => {
  const limitOf = async (path, query) => {
    const { status, body } = await call('GET', `${path}?${query}`, admin.token);
    assert.equal(status, 200, `${path}?${query}`);
    return body.pagination.limit;
  };
  const caps = {
    '/tasks': 300,
    '/projects': 100,
    '/projects/archived': 100,
    '/documents': 100,
    '/admin/users': 100,
    '/notifications': 100,
  };
  for (const [path, cap] of Object.entries(caps)) {
    assert.equal(await limitOf(path, 'limit=1000000'), cap, path);
    assert.equal(await limitOf(path, 'limit=-5&page=0'), 1, path);
    assert.ok((await limitOf(path, 'limit=abc&page=abc')) >= 10, path);
  }
});

test('the health check is open to a monitor and says nothing but the state', async () => {
  const { status, body } = await call('GET', '/health');
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body).sort(), ['status', 'timestamp']);
});

test('an exported file holds no formulas', async () => {
  const name = '=HYPERLINK("http://x.example","Bấm")';
  const email = `+small-csv-${Date.now()}@example.com`;
  const created = await call('POST', '/admin/users', admin.token, {
    fullName: name,
    email,
    password: 'Newcomer1!',
    role: 'STUDENT',
    studentId: `+${Date.now()}`,
  });
  assert.equal(created.status, 201);
  users.push(created.body.user.id);
  await call('POST', '/auth/login', null, { email, password: 'wrong' });

  const csv = async (path) =>
    (await fetch(API + path, { headers: { Authorization: `Bearer ${admin.token}` } })).text();
  const exported = await csv('/admin/users/export?search=small-csv');
  assert.ok(exported.includes(`"'${name.replaceAll('"', '""')}"`));
  // Anyone can write in this one, without an account
  const attempts = await csv('/admin/logs/export?type=login-attempts');
  assert.ok(attempts.includes(`"'${email}"`));
  for (const file of [exported, attempts]) assert.doesNotMatch(file, /(^|,|\n)"[=+@-]/);
  assert.match(exported, /^Họ tên,Email/); // text() takes the byte order mark off
});
