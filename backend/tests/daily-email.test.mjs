// The morning email, sent to a small mail server in this file. Needs the backend built and its
// database, besides the setup of security.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

const API = process.env.API_URL || 'http://localhost:3000/api';
const stamp = Date.now();
const address = (name) => `daily-${name}-${stamp}@example.com`;
const day = (offset) => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset));
};

// Just enough SMTP: takes every message, except for refused addresses, or while it is down or the
// day's quota is used up
const inbox = [];
let isDown = false;
let isQuotaUsed = false;
let refusals = 0;
const mailServer = net.createServer((socket) => {
  let buffer = '';
  let message = null;
  let to = '';
  const say = (line) => socket.write(`${line}\r\n`);
  say('220 test');
  socket.on('error', () => {});
  socket.on('data', (chunk) => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf('\r\n')) >= 0;) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (message !== null) {
        if (line !== '.') {
          message += `${line}\n`;
          continue;
        }
        const isRefused = to.includes('spam');
        if (!isRefused) inbox.push({ to, message });
        message = null;
        say(isRefused ? '552 5.7.0 refused' : '250 ok');
      } else if (/^EHLO/i.test(line)) socket.write('250-test\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH/i.test(line)) say(isDown ? '535 no' : '235 ok');
      else if (/^RCPT/i.test(line)) {
        to = line.match(/<(.*)>/)[1];
        if (isQuotaUsed) refusals++;
        if (isQuotaUsed) say('550 5.4.5 Daily user sending limit exceeded');
        else say(to.includes('refused') ? '550 5.1.1 no such user' : '250 ok');
      } else if (/^DATA/i.test(line)) {
        message = '';
        say('354 go');
      } else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
      else say('250 ok');
    }
  });
});

let prisma, sendDailyEmails;
const people = {};
const mailTo = (name) => inbox.filter(({ to }) => to === address(name));
const decode = ({ message }) => {
  const part = (type) => message.split(`Content-Type: ${type}`)[1].split('\n--')[0];
  const body = (raw) => {
    const [head, ...rest] = raw.split('\n\n');
    const text = rest.join('\n\n');
    return /base64/.test(head)
      ? Buffer.from(text, 'base64').toString()
      : Buffer.from(
          text
            .replace(/=\n/g, '')
            .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
          'latin1',
        ).toString();
  };
  return { text: body(part('text/plain')), html: body(part('text/html')) };
};

before(async () => {
  await new Promise((resolve) => mailServer.listen(0, '127.0.0.1', resolve));
  Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(mailServer.address().port),
    SMTP_SECURE: 'false',
    SMTP_USER: 'test@example.com',
    SMTP_PASS: 'test',
    FRONTEND_URL: 'https://rps.example',
  });
  ({ prisma } = await import('../dist/src/utils/prisma.js'));
  ({ sendDailyEmails } = await import('../dist/src/services/dailyEmail.service.js'));

  const add = async (name, role, extra = {}) => {
    people[name] = await prisma.user.create({
      data: {
        email: address(name),
        fullName: `Daily ${name}`,
        passwordHash: 'none',
        role,
        emailVerified: true,
        ...extra,
      },
    });
  };
  await add('lecturer', 'LECTURER');
  await add('student', 'STUDENT');
  await add('idle', 'STUDENT');
  await add('off', 'STUDENT', { preferences: { dailyEmail: false } });
  await add('unverified', 'STUDENT', { emailVerified: false });
  await add('inactive', 'STUDENT', { isActive: false });
  for (const n of [1, 2, 3, 4]) await add(`refused${n}`, 'STUDENT');
  await add('spam', 'STUDENT');
  await add('last', 'STUDENT');

  const task = (name, extra) => ({ title: `${name} <b>"task"</b>`, ...extra });
  const late = { dueDate: day(-3) };
  await prisma.project.create({
    data: {
      title: 'Daily & project',
      description: 'temporary',
      lecturerId: people.lecturer.id,
      startDate: day(0),
      students: {
        create: Object.values(people)
          .filter(({ role }) => role === 'STUDENT')
          .map(({ id }) => ({ studentId: id })),
      },
      tasks: {
        create: [
          ...Object.keys(people)
            .filter((name) => !['lecturer', 'idle'].includes(name))
            .map((name) => task(name, { ...late, assigneeId: people[name].id })),
          task('today', { dueDate: day(0), assigneeId: people.student.id }),
          task('far', { dueDate: day(30), assigneeId: people.student.id }),
          task('waiting', {
            dueDate: day(2),
            assigneeId: people.student.id,
            status: 'REVIEW',
            submittedAt: new Date(),
          }),
          task('asking', {
            dueDate: day(20),
            assigneeId: people.idle.id,
            extensionRequests: {
              create: { requestedBy: people.idle.id, requestedDate: day(25), reason: 'x' },
            },
          }),
        ],
      },
    },
  });
});

after(async () => {
  const ids = Object.values(people).map(({ id }) => id);
  await prisma.project.deleteMany({ where: { lecturerId: people.lecturer.id } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
  mailServer.close();
});

test('while the mail server is down nobody is marked, so the next try reaches them', async () => {
  isDown = true;
  await assert.rejects(sendDailyEmails());
  isDown = false;
  assert.equal(inbox.length, 0);
  const marked = await prisma.user.count({
    where: { email: address('student'), dailyEmailSentOn: { not: null } },
  });
  assert.equal(marked, 0);
});

test('a used up quota stops the run early, and the next try reaches everyone', async () => {
  isQuotaUsed = true;
  await assert.rejects(sendDailyEmails());
  isQuotaUsed = false;
  assert.equal(inbox.length, 0);
  assert.equal(refusals, 3);
  const marked = await prisma.user.count({
    where: {
      email: { in: [address('student'), address('last')] },
      dailyEmailSentOn: { not: null },
    },
  });
  assert.equal(marked, 0);
});

// Four addresses that do not exist and one refused message must not hold up the people after them
test('everyone with work waiting gets one email, even when two servers send at once', async () => {
  await Promise.all([sendDailyEmails(), sendDailyEmails()]);
  await sendDailyEmails();
  assert.equal(mailTo('student').length, 1);
  assert.equal(mailTo('lecturer').length, 1);
  assert.equal(mailTo('last').length, 1);
  for (const name of ['idle', 'off', 'unverified', 'inactive', 'refused1', 'spam']) {
    assert.equal(mailTo(name).length, 0, name);
  }
});

test('the email lists the work, says when, and links to it', () => {
  const student = decode(mailTo('student')[0]);
  assert.match(
    student.text,
    /Quá hạn \(1\)\n- student <b>"task"<\/b> \(Daily & project, trễ 3 ngày\)/,
  );
  assert.match(student.text, /Đến hạn 7 ngày \(1\)\n- today .*hạn hôm nay/);
  assert.match(student.text, /https:\/\/rps\.example\/tasks\/[0-9a-f-]{36}/);
  assert.doesNotMatch(student.text, /far|waiting|asking/);
  assert.ok(!student.html.includes('<b>'), 'titles are escaped');
  assert.ok(student.html.includes('https://rps.example/profile'), 'how to stop it');

  const lecturer = decode(mailTo('lecturer')[0]).text;
  assert.match(lecturer, /Chờ chấm \(1\)\n- waiting .*mới nộp/);
  assert.match(lecturer, /Xin gia hạn \(1\)\n- asking .*xin đến \d\d\/\d\d\)/);
  assert.match(lecturer, /Quá hạn \(10\)/);
});

test('the next day brings a new email', async () => {
  await prisma.user.update({
    where: { id: people.student.id },
    data: { dailyEmailSentOn: day(-1) },
  });
  await sendDailyEmails();
  assert.equal(mailTo('student').length, 2);
  assert.equal(mailTo('lecturer').length, 1);
});

test('people turn it off themselves, and other preferences stay', async () => {
  const call = async (method, path, token, body) => {
    const res = await fetch(API + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const login = async (email) =>
    (await call('POST', '/auth/login', null, { email, password: 'student123' })).body;
  const me = await login('student8@gmail.com');
  const other = await login('student7@gmail.com');
  const path = `/users/${me.user.id}/preferences`;
  const { preferences: before } = (await call('GET', path, me.token)).body;

  const on = await call('PUT', path, me.token, { dailyEmail: true });
  assert.deepEqual(on.body.preferences, { ...before, dailyEmail: true });
  assert.equal((await call('PUT', path, me.token, { dailyEmail: 'no' })).status, 400);
  assert.equal((await call('PUT', path, other.token, { dailyEmail: false })).status, 403);
  const off = await call('PUT', path, me.token, { dailyEmail: false });
  assert.deepEqual(off.body.preferences, { ...before, dailyEmail: false });
});
