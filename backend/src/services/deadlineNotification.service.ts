import { PrismaClient } from '@prisma/client';
import { createNotification } from './notification.service';
import { CLOSED_PROJECT_STATUSES } from '../utils/projectStatus';
import logger from '../utils/logger';

const prisma = new PrismaClient();

const DAY_MS = 24 * 60 * 60 * 1000;

// Reminders go out this many days before the due date
const REMINDERS: Record<number, string> = {
  3: 'còn 3 ngày nữa là đến hạn',
  1: 'đến hạn ngày mai',
  0: 'đến hạn hôm nay',
};

/**
 * Remind assignees of tasks that are nearly due
 * This should be called periodically (e.g., every hour)
 */
export async function checkApproachingDeadlines(): Promise<void> {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // Due dates are calendar days stored at midnight UTC
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

    const tasks = await prisma.task.findMany({
      where: {
        dueDate: { gte: new Date(today), lt: new Date(today + 4 * DAY_MS) },
        status: { in: ['TODO', 'IN_PROGRESS'] },
        project: { status: { notIn: CLOSED_PROJECT_STATUSES } },
      },
      select: { title: true, dueDate: true, assigneeId: true, projectId: true },
    });

    for (const task of tasks) {
      const reminder = REMINDERS[Math.floor((task.dueDate!.getTime() - today) / DAY_MS)];
      if (!reminder) continue;

      const notification = {
        userId: task.assigneeId,
        projectId: task.projectId,
        type: 'DEADLINE_APPROACHING' as const,
        message: `Task "${task.title}" ${reminder}`,
      };

      // shortcut: a reminder deleted by its reader comes back the same day, store the last reminder on the task if that bothers people
      const alreadySent = await prisma.notification.findFirst({
        where: { ...notification, createdAt: { gte: startOfToday } },
        select: { id: true },
      });

      if (!alreadySent) await createNotification({ ...notification, title: 'Deadline sắp đến' });
    }

    logger.info(`Checked approaching deadlines: ${tasks.length} tasks found`);
  } catch (error) {
    logger.error('Error checking approaching deadlines:', error);
  }
}
