import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { CLOSED_PROJECT_STATUSES } from '../utils/projectStatus';
import { taskTrackOrder, taskTrackSelect } from '../utils/taskTrack';
import { ownWork, TaskQueue, taskQueueOrder, taskQueueWhere } from '../utils/taskQueue';

const MAX_ROWS = 10;
const MAX_SIDE_ROWS = 5;

/**
 * Home page: what the student has to hand in, or what the lecturer has to review
 */
export const getToday = async (req: Request, res: Response) => {
  try {
    const { userId, role } = req.user!;
    const isStudent = role === 'STUDENT';

    const projectAccess: Prisma.ProjectWhereInput = isStudent
      ? { students: { some: { studentId: userId } } }
      : role === 'LECTURER'
        ? { lecturerId: userId }
        : {};
    const openProject: Prisma.ProjectWhereInput = {
      AND: [projectAccess, { status: { notIn: CLOSED_PROJECT_STATUSES } }],
    };

    const queueWhere = (queue: TaskQueue): Prisma.TaskWhereInput => ({
      AND: [{ project: projectAccess }, isStudent ? ownWork(userId) : {}, taskQueueWhere(queue)],
    });

    const getQueue = async (queue: TaskQueue, extra: Prisma.TaskWhereInput = {}) => {
      const where: Prisma.TaskWhereInput = { AND: [queueWhere(queue), extra] };
      const [total, tasks] = await Promise.all([
        prisma.task.count({ where }),
        prisma.task.findMany({
          where,
          orderBy: taskQueueOrder(queue),
          take: MAX_ROWS,
          select: { ...taskTrackSelect, project: { select: { id: true, title: true } } },
        }),
      ]);
      return { total, tasks };
    };

    const getProjects = async () => {
      const [total, items] = await Promise.all([
        prisma.project.count({ where: openProject }),
        prisma.project.findMany({
          where: openProject,
          orderBy: { updatedAt: 'desc' },
          take: MAX_SIDE_ROWS,
          select: {
            id: true,
            title: true,
            status: true,
            progress: true,
            startDate: true,
            endDate: true,
            lecturer: { select: { id: true, fullName: true, email: true } },
            students: {
              select: {
                role: true,
                student: { select: { id: true, fullName: true, email: true } },
              },
            },
            tasks: { orderBy: taskTrackOrder, select: taskTrackSelect },
          },
        }),
      ]);
      return { total, items };
    };

    if (isStudent) {
      const [sentBack, dueSoon, overdue, toReview, projects] = await Promise.all([
        getQueue('sent_back'),
        getQueue('due_soon'),
        getQueue('overdue'),
        getQueue('to_review'),
        getProjects(),
      ]);
      return res.json({ sentBack, dueSoon, overdue, toReview, projects });
    }

    const getPendingDocuments = async () => {
      const where: Prisma.DocumentWhereInput = { status: 'PENDING', project: openProject };
      const [total, items] = await Promise.all([
        prisma.document.count({ where }),
        prisma.document.findMany({
          where,
          orderBy: { createdAt: 'asc' },
          take: MAX_SIDE_ROWS,
          select: {
            id: true,
            fileName: true,
            createdAt: true,
            project: { select: { title: true } },
            uploader: { select: { id: true, fullName: true, email: true } },
          },
        }),
      ]);
      return { total, items };
    };

    // Work that asks for more time waits for the lecturer, the rest for the student
    const askedForTime: Prisma.TaskWhereInput = { extensionRequests: { some: { approved: null } } };
    const [toReview, extensions, overdue, dueSoon, documents, projects] = await Promise.all([
      getQueue('to_review'),
      getQueue('extension'),
      getQueue('overdue', { NOT: askedForTime }),
      getQueue('due_soon', { NOT: askedForTime }),
      getPendingDocuments(),
      getProjects(),
    ]);
    res.json({ toReview, extensions, overdue, dueSoon, documents, projects });
  } catch (error) {
    console.error('Get today error:', error);
    res.status(500).json({ error: 'Không thể tải việc hôm nay' });
  }
};
