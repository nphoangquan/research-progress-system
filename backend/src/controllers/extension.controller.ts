import { Request, Response } from 'express';
import { prisma } from '../utils/prisma';
import logger from '../utils/logger';
import { wsService } from '../index';
import ActivityService from '../services/activity.service';
import { createNotification, createNotificationsForUsers } from '../services/notification.service';
import { isProjectClosed, PROJECT_CLOSED_ERROR } from '../utils/projectStatus';
import { formatDay, startOfToday } from '../utils/taskQueue';

const findTask = (id: string) =>
  prisma.task.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      status: true,
      dueDate: true,
      submittedAt: true,
      projectId: true,
      assigneeId: true,
      project: {
        select: {
          status: true,
          lecturerId: true,
          endDate: true,
          students: { select: { studentId: true } },
        },
      },
    },
  });

/**
 * A student asks for a later due date
 */
export const requestExtension = async (req: Request, res: Response) => {
  try {
    const { userId, role } = req.user!;
    const reason: string = req.body.reason.trim();
    const requestedDate = new Date(req.body.requestedDate);

    if (role !== 'STUDENT') {
      return res.status(403).json({ error: 'Chỉ sinh viên mới gửi yêu cầu gia hạn' });
    }
    const task = await findTask(req.params.id);
    if (!task) {
      return res.status(404).json({ error: 'Không tìm thấy nhiệm vụ' });
    }
    // Whoever may hand the work in may also ask for more time
    if (
      task.assigneeId !== userId &&
      !task.project.students.some(({ studentId }) => studentId === userId)
    ) {
      return res.status(403).json({ error: 'Bạn không có quyền với nhiệm vụ này' });
    }
    if (isProjectClosed(task.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }
    if (!task.dueDate || task.submittedAt || !['TODO', 'IN_PROGRESS'].includes(task.status)) {
      return res
        .status(409)
        .json({ error: 'Chỉ xin gia hạn được khi nhiệm vụ có hạn nộp và chưa nộp bài' });
    }
    if (requestedDate < startOfToday()) {
      return res.status(400).json({ error: 'Hạn mới phải từ hôm nay trở đi' });
    }
    if (requestedDate <= task.dueDate) {
      return res.status(400).json({ error: 'Hạn mới phải sau hạn hiện tại' });
    }
    const { endDate } = task.project;
    if (endDate && requestedDate > endDate) {
      return res.status(400).json({
        error: `Dự án kết thúc ngày ${formatDay(endDate)}, hạn mới không thể sau ngày đó`,
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      // Lock the task, so two group members cannot both open a request
      await tx.$queryRaw`SELECT 1 FROM tasks WHERE id = ${task.id} FOR UPDATE`;
      // A request nobody answered in time makes room for a new one
      await tx.extensionRequest.updateMany({
        where: { taskId: task.id, approved: null, requestedDate: { lt: startOfToday() } },
        data: { approved: false, response: 'Ngày xin đã qua', decidedAt: new Date() },
      });
      if (await tx.extensionRequest.count({ where: { taskId: task.id, approved: null } })) {
        return null;
      }
      return tx.extensionRequest.create({
        data: { taskId: task.id, requestedBy: userId, requestedDate, reason },
        include: { requester: { select: { fullName: true } } },
      });
    });
    if (!created) {
      return res.status(409).json({ error: 'Đã có yêu cầu gia hạn đang chờ giảng viên duyệt' });
    }

    await createNotification({
      userId: task.project.lecturerId,
      projectId: task.projectId,
      type: 'PROJECT_STATUS_CHANGED',
      title: 'Yêu cầu gia hạn',
      message: `${created.requester.fullName} xin dời hạn task "${task.title}" đến ${formatDay(requestedDate)}`,
    });
    wsService.emitTaskUpdated(task.id, task.projectId, [], req.get('X-Socket-Id'));

    res.status(201).json({ extensionRequest: created });
  } catch (error) {
    logger.error('Request extension error:', error);
    res.status(500).json({ error: 'Không thể gửi yêu cầu gia hạn' });
  }
};

/**
 * The lecturer approves (the due date moves) or rejects a request
 */
export const decideExtension = async (req: Request, res: Response) => {
  try {
    const { userId, role } = req.user!;
    const { approved } = req.body;
    const response: string | null = req.body.response?.trim() || null;

    const task = await findTask(req.params.id);
    const request =
      task &&
      (await prisma.extensionRequest.findFirst({
        where: { id: req.params.requestId, taskId: task.id },
      }));
    if (!request) {
      return res.status(404).json({ error: 'Không tìm thấy yêu cầu gia hạn' });
    }
    if (role !== 'ADMIN' && task.project.lecturerId !== userId) {
      return res.status(403).json({ error: 'Chỉ giảng viên của dự án mới duyệt được gia hạn' });
    }
    if (isProjectClosed(task.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }
    if (request.approved !== null || task.status === 'COMPLETED') {
      return res.status(409).json({ error: 'Yêu cầu gia hạn này không còn chờ duyệt' });
    }
    // Work that is already in can still be excused with a day that has passed
    if (approved && !task.submittedAt && request.requestedDate < startOfToday()) {
      return res.status(409).json({
        error: 'Ngày xin gia hạn đã qua. Hãy từ chối hoặc sửa hạn chót của nhiệm vụ',
      });
    }

    const decided = await prisma.$transaction(async (tx) => {
      // Only the first answer counts when two people decide at once
      const { count } = await tx.extensionRequest.updateMany({
        where: { id: request.id, approved: null },
        data: { approved, response, decidedAt: new Date(), decidedBy: userId },
      });
      if (count > 0 && approved) {
        await tx.task.update({ where: { id: task.id }, data: { dueDate: request.requestedDate } });
      }
      return count > 0;
    });
    if (!decided) {
      return res.status(409).json({ error: 'Yêu cầu gia hạn này không còn chờ duyệt' });
    }

    const newDueDate = formatDay(request.requestedDate);
    await createNotificationsForUsers([...new Set([request.requestedBy, task.assigneeId])], {
      projectId: task.projectId,
      type: 'PROJECT_STATUS_CHANGED',
      title: approved ? 'Đã được gia hạn' : 'Yêu cầu gia hạn bị từ chối',
      message:
        (approved
          ? `Hạn mới của task "${task.title}" là ${newDueDate}`
          : `Hạn của task "${task.title}" không được dời đến ${newDueDate}`) +
        (response ? `: ${response.length > 200 ? response.slice(0, 200) + '...' : response}` : ''),
    });
    wsService.emitTaskUpdated(task.id, task.projectId, [], req.get('X-Socket-Id'));
    if (approved) {
      await ActivityService.logActivity({
        userId,
        type: 'TASK_UPDATED',
        description: `Gia hạn nhiệm vụ "${task.title}" đến ${newDueDate}`,
        projectId: task.projectId,
        taskId: task.id,
      });
    }

    res.json({ message: approved ? 'Đã gia hạn' : 'Đã từ chối gia hạn' });
  } catch (error) {
    logger.error('Decide extension error:', error);
    res.status(500).json({ error: 'Không thể duyệt yêu cầu gia hạn' });
  }
};
