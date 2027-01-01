// The date words on the home page and the task list. No server needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  daysUntilDue,
  formatDaysAgo,
  formatDue,
  getDaysLate,
  getDue,
} from '../../frontend/src/utils/taskUtils.ts';

const at = (offset, hour = 12) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour);
};
// Due dates are stored as midnight UTC of the chosen day
const due = (offset) => {
  const d = at(offset);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString();
};

test('due dates count calendar days', () => {
  for (const offset of [-400, -1, 0, 1, 7, 90]) assert.equal(daysUntilDue(due(offset)), offset);
  assert.equal(formatDue(due(-12)), 'Trễ 12 ngày');
  assert.equal(formatDue(due(0)), 'Hạn hôm nay');
  assert.equal(formatDue(due(1)), 'Hạn ngày mai');
  assert.match(formatDue(due(3)), /^(Thứ .+|Chủ [Nn]hật), \d\d\/\d\d$/);
  assert.match(formatDue(due(8)), /^Hạn \d\d\/\d\d\/\d{4}$/);
});

test('late last night is "hôm qua", not "hôm nay"', () => {
  assert.equal(formatDaysAgo(at(0, 0).toISOString()), 'hôm nay');
  assert.equal(formatDaysAgo(at(-1, 23).toISOString()), 'hôm qua');
  assert.equal(formatDaysAgo(at(-5).toISOString()), '5 ngày trước');
});

test('work that was handed in or finished is never late', () => {
  const task = { dueDate: due(-5), submittedAt: null, status: 'TODO' };
  assert.equal(getDue(task).tone, 'late');
  assert.equal(getDue({ ...task, dueDate: due(1) }).tone, 'soon');
  for (const change of [{ status: 'COMPLETED' }, { status: 'REVIEW' }, { submittedAt: due(-6) }])
    assert.match(getDue({ ...task, ...change }).when, /^Hạn \d/);
  assert.deepEqual(getDue({ ...task, dueDate: null }), {});
});

test('a hand-in after the due day is late, unless it answers a review', () => {
  const at = (offset, approved = null) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return { submittedAt: date.toISOString(), approved };
  };
  assert.equal(getDaysLate([at(0)], 0, due(0)), 0);
  assert.equal(getDaysLate([at(0)], 0, due(-2)), 2);
  assert.equal(getDaysLate([at(0)], 0, null), 0);
  const rounds = [at(0), at(-1, false), at(-4)];
  assert.deepEqual(
    rounds.map((_, index) => getDaysLate(rounds, index, due(-3))),
    [0, 2, 0],
  );
});
