import type { Prisma, Task } from '@prisma/client';
import { CLOSED_PROJECT_STATUSES } from './projectStatus';

const DAY_MS = 24 * 60 * 60 * 1000;

export const TASK_QUEUES = ['sent_back', 'due_soon', 'overdue', 'to_review', 'extension'] as const;
export type TaskQueue = (typeof TASK_QUEUES)[number];

export const isTaskQueue = (value: unknown): value is TaskQueue =>
  TASK_QUEUES.includes(value as TaskQueue);

/** Due dates are calendar days stored at midnight UTC */
export const startOfToday = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

/**
 * What needs doing next. The home page and the task list share this, so their numbers agree,
 * and no task is in two queues: work that was sent back was handed in before, so it is never
 * "overdue". Only 'extension', open requests for more time, overlaps with the others.
 */
export const taskQueueWhere = (queue: TaskQueue): Prisma.TaskWhereInput => {
  const today = startOfToday();
  const project: Prisma.ProjectWhereInput = { status: { notIn: CLOSED_PROJECT_STATUSES } };
  const status: Prisma.EnumTaskStatusFilter = { in: ['TODO', 'IN_PROGRESS'] };

  switch (queue) {
    case 'to_review':
      return { project, status: 'REVIEW' };
    case 'sent_back':
      return { project, status, submittedAt: { not: null } };
    case 'extension':
      return { project, status, extensionRequests: { some: { approved: null } } };
    case 'overdue':
      return { project, status, submittedAt: null, dueDate: { lt: today } };
    case 'due_soon':
      return {
        project,
        status,
        submittedAt: null,
        dueDate: { gte: today, lte: new Date(today.getTime() + 7 * DAY_MS) },
      };
  }
};

/** The "overdue" of taskQueueWhere for a task already loaded */
export const isLate = (task: Pick<Task, 'status' | 'submittedAt' | 'dueDate'>) =>
  ['TODO', 'IN_PROGRESS'].includes(task.status) &&
  !task.submittedAt &&
  task.dueDate !== null &&
  task.dueDate < startOfToday();

/** A student's own work: given to them, or handed in by them */
export const ownWork = (userId: string): Prisma.TaskWhereInput => ({
  OR: [{ assigneeId: userId }, { submittedBy: userId }],
});

/** The one that has waited longest comes first */
export const taskQueueOrder = (queue: TaskQueue): Prisma.TaskOrderByWithRelationInput[] => [
  queue === 'to_review' ? { submittedAt: 'asc' } : { dueDate: 'asc' },
  { id: 'asc' },
];
