import { Prisma } from '@prisma/client';

/** What a task's mark and hover card need besides its own fields */
export const taskTrackRelations = {
  assignee: { select: { id: true, fullName: true, email: true } },
  grade: { select: { score: true, feedback: true, gradedAt: true } },
  // The last feedback, which may be about an earlier round than the one waiting now
  submissions: {
    where: { feedback: { not: null } },
    orderBy: { submittedAt: 'desc' },
    take: 1,
    select: {
      feedback: true,
      reviewedAt: true,
      reviewer: { select: { fullName: true } },
    },
  },
  extensionRequests: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { requestedDate: true, reason: true, approved: true },
  },
  _count: { select: { submissions: true } },
} satisfies Prisma.TaskInclude;

export const taskTrackSelect = {
  id: true,
  title: true,
  status: true,
  dueDate: true,
  submittedAt: true,
  completedAt: true,
  ...taskTrackRelations,
} satisfies Prisma.TaskSelect;

export const taskTrackOrder: Prisma.TaskOrderByWithRelationInput[] = [
  { dueDate: 'asc' },
  { createdAt: 'asc' },
];
