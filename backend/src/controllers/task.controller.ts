import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { idsContaining } from '../utils/idsContaining';
import { prisma } from '../utils/prisma';
import { wsService } from '../index';
import ActivityService from '../services/activity.service';
import { createNotification, createNotificationsForUsers } from '../services/notification.service';
import { findStoredFiles, removeFiles, storeFile } from '../utils/storage';
import { isProjectClosed, PROJECT_CLOSED_ERROR } from '../utils/projectStatus';
import {
  dayOf,
  formatDay,
  isTaskQueue,
  ownWork,
  startOfToday,
  taskQueueOrder,
  taskQueueWhere,
} from '../utils/taskQueue';
import { taskTrackRelations } from '../utils/taskTrack';

const NEWER_HAND_IN_ERROR = 'Sinh viên vừa nộp bản mới. Hãy xem bản mới rồi chấm lại.';
const APPROVED_ERROR = 'Nhiệm vụ đã được duyệt, không thể nộp lại';

/** Until the transaction ends, no hand-in or review of this task can come in between */
const lockTask = async (tx: Prisma.TransactionClient, id: string) => {
  await tx.$queryRaw`SELECT 1 FROM tasks WHERE id = ${id} FOR UPDATE`;
};

const taskListRelations = {
  ...taskTrackRelations,
  labels: {
    include: {
      label: {
        include: {
          creator: { select: { id: true, fullName: true } },
          project: { select: { id: true, title: true } },
        },
      },
    },
  },
} satisfies Prisma.TaskInclude;

const recalculateProjectProgress = async (projectId: string) => {
  const [completedTasks, totalTasks] = await Promise.all([
    prisma.task.count({ where: { projectId, status: 'COMPLETED' } }),
    prisma.task.count({ where: { projectId } }),
  ]);

  await prisma.project.update({
    where: { id: projectId },
    data: { progress: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0 },
  });

  // The project starts with its first task
  await prisma.project.updateMany({
    where: { id: projectId, status: 'NOT_STARTED', tasks: { some: { status: { not: 'TODO' } } } },
    data: { status: 'IN_PROGRESS' },
  });
};

/**
 * Create a new task
 */
export const createTask = async (req: Request, res: Response) => {
  try {
    const { projectId, title, description, assigneeId, priority = 'MEDIUM', dueDate } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Input length validation
    if (title && title.length > 200) {
      return res.status(400).json({
        error: 'Task title must be 200 characters or less',
      });
    }

    if (description && description.length > 2000) {
      return res.status(400).json({
        error: 'Task description must be 2000 characters or less',
      });
    }

    // Validation
    if (!projectId || !title) {
      return res.status(400).json({
        error: 'Project ID and title are required',
      });
    }

    // Assignee ID is optional - if not provided, assign to lecturer
    let finalAssigneeId = assigneeId;
    if (!assigneeId || assigneeId.trim() === '') {
      const projectForLecturer = await prisma.project.findUnique({
        where: { id: projectId },
        select: { lecturerId: true },
      });
      if (!projectForLecturer) {
        return res.status(404).json({ error: 'Project not found' });
      }
      finalAssigneeId = projectForLecturer.lecturerId;
    }

    // Check if project exists and user has access
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        status: true,
        lecturerId: true,
        title: true,
        students: {
          select: {
            studentId: true,
          },
        },
      },
    });

    if (!project) {
      return res.status(404).json({
        error: 'Project not found',
      });
    }

    // Check permissions (ADMIN has access to all projects)
    if (currentUserRole !== 'ADMIN') {
      if (currentUserRole === 'STUDENT') {
        const isStudentInProject = project.students.some(
          (ps: any) => ps.studentId === currentUserId,
        );
        if (!isStudentInProject) {
          return res.status(403).json({
            error: 'Access denied to this project',
          });
        }
      }

      if (currentUserRole === 'LECTURER' && project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this project',
        });
      }
    }

    if (isProjectClosed(project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    // Verify assignee exists and is part of the project
    const assignee = await prisma.user.findUnique({
      where: { id: finalAssigneeId },
      select: { id: true, fullName: true, role: true },
    });

    if (!assignee) {
      return res.status(400).json({
        error: 'Invalid assignee ID',
      });
    }

    // Check if assignee is part of the project
    const isStudentInProject = project.students.some((ps: any) => ps.studentId === finalAssigneeId);
    if (!isStudentInProject && finalAssigneeId !== project.lecturerId) {
      return res.status(400).json({
        error: 'Assignee must be part of the project',
      });
    }

    // Create task
    const task = await prisma.task.create({
      data: {
        projectId,
        title,
        description,
        assigneeId: finalAssigneeId,
        priority,
        dueDate: dueDate ? new Date(dueDate) : null,
        status: 'TODO',
      },
      include: {
        project: {
          select: {
            id: true,
            title: true,
          },
        },
        assignee: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    await recalculateProjectProgress(projectId);

    // Create notification for assignee (if different from creator)
    if (finalAssigneeId !== currentUserId) {
      const creator = await prisma.user.findUnique({
        where: { id: currentUserId },
        select: { fullName: true },
      });

      await createNotification({
        userId: finalAssigneeId,
        projectId,
        type: 'TASK_ASSIGNED',
        title: 'Task mới được giao',
        message: `${creator?.fullName || 'Ai đó'} đã giao task "${title}" cho bạn`,
      });
    }

    // Emit WebSocket event for task creation
    wsService.emitTaskCreated(projectId, req.get('X-Socket-Id'));

    // Log activity
    await ActivityService.logActivity({
      userId: currentUserId,
      type: 'TASK_CREATED',
      description: `created task "${title}"`,
      projectId: projectId,
      taskId: task.id,
      metadata: {
        taskTitle: title,
        assigneeId: assigneeId,
        priority: priority,
      },
    });

    res.status(201).json({
      message: 'Task created successfully',
      task,
    });
  } catch (error) {
    console.error('Create task error:', error);
    res.status(500).json({
      error: 'Failed to create task',
    });
  }
};

/**
 * Get tasks for a project
 */
export const getTasks = async (req: Request, res: Response) => {
  try {
    const {
      projectId,
      status,
      priority,
      assignee,
      dueDate,
      search,
      labelIds,
      gradeStatus,
      queue,
      page = '1',
      limit = '20',
    } = req.query;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Parse pagination parameters
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    const orderBy: Prisma.TaskOrderByWithRelationInput[] = isTaskQueue(queue)
      ? taskQueueOrder(queue)
      : // The id settles ties, or a task could be on two pages and another on none
        [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];

    const foundIds = search ? await idsContaining('task', String(search)) : [];

    // Build filter conditions
    const buildFilters = (baseWhere: any) => {
      const filters = { ...baseWhere };

      if (status) {
        filters.status = status;
      }

      // Priority filter
      if (priority) {
        filters.priority = priority;
      }

      // Assignee filter (support multiple assignees)
      if (assignee) {
        if (Array.isArray(assignee)) {
          filters.assigneeId = { in: assignee };
        } else {
          filters.assigneeId = assignee;
        }
      }

      // Due date filter
      if (dueDate) {
        if (typeof dueDate === 'string' && dueDate.startsWith('custom:')) {
          const dateRangeStr = dueDate.replace('custom:', '');
          const [startDateStr, endDateStr] = dateRangeStr.split('|');

          if (startDateStr && startDateStr !== 'null') {
            const startDate = new Date(startDateStr);
            startDate.setHours(0, 0, 0, 0);

            if (endDateStr && endDateStr !== 'null') {
              const endDate = new Date(endDateStr);
              endDate.setHours(23, 59, 59, 999);
              filters.dueDate = { gte: startDate, lte: endDate };
            } else {
              filters.dueDate = { gte: startDate };
            }
          } else if (endDateStr && endDateStr !== 'null') {
            const endDate = new Date(endDateStr);
            endDate.setHours(23, 59, 59, 999);
            filters.dueDate = { lte: endDate };
          }
        } else {
          // Preset options
          const now = new Date();
          const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          const tomorrow = new Date(today);
          tomorrow.setDate(tomorrow.getDate() + 1);
          const nextWeek = new Date(today);
          nextWeek.setDate(nextWeek.getDate() + 7);
          const nextMonth = new Date(today);
          nextMonth.setMonth(nextMonth.getMonth() + 1);

          switch (dueDate) {
            case 'overdue':
              filters.dueDate = { lt: today };
              filters.NOT = { status: 'COMPLETED' };
              break;
            case 'today':
              filters.dueDate = { gte: today, lt: tomorrow };
              break;
            case 'this_week':
              filters.dueDate = { gte: today, lt: nextWeek };
              break;
            case 'next_week': {
              const weekAfter = new Date(nextWeek);
              weekAfter.setDate(weekAfter.getDate() + 7);
              filters.dueDate = { gte: nextWeek, lt: weekAfter };
              break;
            }
            case 'this_month':
              filters.dueDate = { gte: today, lt: nextMonth };
              break;
            case 'no_due_date':
              filters.dueDate = null;
              break;
          }
        }
      }

      // Search filter
      if (search) {
        filters.id = { in: foundIds };
      }

      if (gradeStatus === 'graded') {
        filters.grade = { isNot: null };
      } else if (gradeStatus === 'ungraded') {
        filters.grade = { is: null };
      }

      if (isTaskQueue(queue)) {
        const isStudent = currentUserRole === 'STUDENT';
        filters.AND = [taskQueueWhere(queue, !isStudent), isStudent ? ownWork(currentUserId) : {}];
      }

      return filters;
    };

    // If no projectId, get all tasks for the user
    if (!projectId) {
      let whereClause: any = {};

      if (currentUserRole === 'STUDENT') {
        // Students can only see tasks from projects they're part of
        whereClause = {
          project: {
            students: {
              some: {
                studentId: currentUserId,
              },
            },
          },
        };
      } else if (currentUserRole === 'LECTURER') {
        // Lecturers can see tasks from their projects
        whereClause = {
          project: {
            lecturerId: currentUserId,
          },
        };
      }
      // ADMIN can see all tasks (no additional where clause)

      // Apply filters
      whereClause = buildFilters(whereClause);

      // Label filter
      if (labelIds) {
        const labelIdArray = Array.isArray(labelIds) ? labelIds : [labelIds];
        whereClause.labels = {
          some: {
            labelId: {
              in: labelIdArray,
            },
          },
        };
      }

      const [tasks, totalCount] = await Promise.all([
        prisma.task.findMany({
          where: whereClause,
          include: {
            ...taskListRelations,
            project: {
              select: {
                id: true,
                title: true,
                status: true,
                lecturer: { select: { fullName: true } },
              },
            },
          },
          orderBy,
          skip,
          take: limitNum,
        }),
        prisma.task.count({
          where: whereClause,
        }),
      ]);

      const totalPages = Math.ceil(totalCount / limitNum);

      return res.json({
        message: 'Tasks retrieved successfully',
        tasks: tasks.map((task) => ({
          ...task,
          labels: task.labels.map((tl) => tl.label),
        })),
        pagination: {
          currentPage: pageNum,
          totalPages,
          totalCount,
          limit: limitNum,
          hasNext: pageNum < totalPages,
          hasPrev: pageNum > 1,
        },
      });
    }

    // Check if project exists and user has access
    const project = await prisma.project.findUnique({
      where: { id: projectId as string },
      select: {
        id: true,
        lecturerId: true,
        title: true,
        students: {
          select: {
            studentId: true,
          },
        },
      },
    });

    if (!project) {
      return res.status(404).json({
        error: 'Project not found',
      });
    }

    // Check permissions (ADMIN has access to all projects)
    if (currentUserRole !== 'ADMIN') {
      if (currentUserRole === 'STUDENT') {
        const isStudentInProject = project.students.some(
          (ps: any) => ps.studentId === currentUserId,
        );
        if (!isStudentInProject) {
          return res.status(403).json({
            error: 'Access denied to this project',
          });
        }
      }

      if (currentUserRole === 'LECTURER' && project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this project',
        });
      }
    }

    // Apply filters for project-specific tasks
    const whereClause = buildFilters({ projectId: projectId as string });

    // Label filter
    if (labelIds) {
      const labelIdArray = Array.isArray(labelIds) ? labelIds : [labelIds];
      whereClause.labels = {
        some: {
          labelId: {
            in: labelIdArray,
          },
        },
      };
    }

    const [tasks, totalCount] = await Promise.all([
      prisma.task.findMany({
        where: whereClause,
        include: taskListRelations,
        orderBy,
        skip,
        take: limitNum,
      }),
      prisma.task.count({
        where: whereClause,
      }),
    ]);

    const totalPages = Math.ceil(totalCount / limitNum);

    res.json({
      message: 'Tasks retrieved successfully',
      tasks: tasks.map((task) => ({
        ...task,
        labels: task.labels.map((tl) => tl.label),
      })),
      pagination: {
        currentPage: pageNum,
        totalPages,
        totalCount,
        limit: limitNum,
        hasNext: pageNum < totalPages,
        hasPrev: pageNum > 1,
      },
    });
  } catch (error) {
    console.error('Get tasks error:', error);
    res.status(500).json({
      error: 'Failed to retrieve tasks',
    });
  }
};

/**
 * Get task by ID
 */
export const getTaskById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            title: true,
            status: true,
            lecturerId: true,
            endDate: true,
            students: {
              select: {
                studentId: true,
              },
            },
          },
        },
        assignee: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        submittedByUser: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        grade: {
          include: {
            grader: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
          },
        },
        submissions: {
          orderBy: { submittedAt: 'desc' },
          include: {
            submitter: { select: { id: true, fullName: true } },
            reviewer: { select: { id: true, fullName: true } },
            attachments: {
              select: { id: true, fileName: true, fileUrl: true, fileSize: true },
              orderBy: { fileName: 'asc' },
            },
          },
        },
        extensionRequests: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            requester: { select: { id: true, fullName: true } },
            decider: { select: { id: true, fullName: true } },
          },
        },
        labels: {
          include: {
            label: {
              include: {
                creator: {
                  select: {
                    id: true,
                    fullName: true,
                  },
                },
                project: {
                  select: {
                    id: true,
                    title: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!task) {
      return res.status(404).json({
        error: 'Task not found',
      });
    }

    // Check permissions (ADMIN has access to all tasks)
    if (currentUserRole !== 'ADMIN') {
      if (currentUserRole === 'STUDENT') {
        const isStudentInProject = task.project.students.some(
          (ps: any) => ps.studentId === currentUserId,
        );
        if (!isStudentInProject) {
          return res.status(403).json({
            error: 'Access denied to this task',
          });
        }
      }

      if (currentUserRole === 'LECTURER' && task.project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    }

    res.json({
      message: 'Task retrieved successfully',
      task: {
        ...task,
        labels: task.labels.map((tl) => tl.label),
      },
    });
  } catch (error) {
    console.error('Get task by ID error:', error);
    res.status(500).json({
      error: 'Failed to retrieve task',
    });
  }
};

/**
 * Update task
 */
export const updateTask = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { title, description, status, priority, dueDate, assigneeId, score, submissionId } =
      req.body;
    const feedback = req.body.feedback?.trim() || null;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Input length validation
    if (title && title.length > 200) {
      return res.status(400).json({
        error: 'Task title must be 200 characters or less',
      });
    }

    if (description !== undefined && description && description.length > 2000) {
      return res.status(400).json({
        error: 'Task description must be 2000 characters or less',
      });
    }

    // Check if task exists
    const existingTask = await prisma.task.findUnique({
      where: { id },
      include: {
        submissions: { orderBy: { submittedAt: 'desc' }, take: 1, select: { id: true } },
        grade: { select: { id: true } },
        extensionRequests: { where: { approved: null }, take: 1, select: { requestedBy: true } },
        project: {
          select: {
            id: true,
            status: true,
            lecturerId: true,
            students: {
              select: {
                studentId: true,
              },
            },
          },
        },
      },
    });

    if (!existingTask) {
      return res.status(404).json({
        error: 'Task not found',
      });
    }

    // Check permissions (ADMIN has access to all tasks)
    if (currentUserRole !== 'ADMIN') {
      if (currentUserRole === 'STUDENT') {
        const isStudentInProject = existingTask.project.students.some(
          (ps: any) => ps.studentId === currentUserId,
        );
        if (!isStudentInProject) {
          return res.status(403).json({
            error: 'Access denied to this task',
          });
        }
        if (Object.keys(req.body).some((field) => field !== 'status')) {
          return res.status(403).json({
            error: 'Students can only change task status',
          });
        }
        if (status !== existingTask.status) {
          if (
            [status, existingTask.status].includes('COMPLETED') ||
            existingTask.status === 'REVIEW'
          ) {
            return res.status(403).json({
              error: 'Chỉ giảng viên mới được duyệt, trả lại hoặc mở lại nhiệm vụ',
            });
          }
          if (status === 'REVIEW') {
            return res.status(403).json({
              error: 'Hãy nộp bài để chuyển nhiệm vụ sang chờ chấm',
            });
          }
        }
      }

      if (currentUserRole === 'LECTURER' && existingTask.project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    }

    if (isProjectClosed(existingTask.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    const isApproval = status === 'COMPLETED' && existingTask.status !== 'COMPLETED';
    if (score !== undefined && !isApproval) {
      return res.status(400).json({ error: 'Chỉ gửi điểm kèm khi duyệt nhiệm vụ' });
    }

    // The hand-in the reviewer was reading: a newer one must not be approved unread
    const [submission] = existingTask.submissions;
    if (submissionId !== undefined && submissionId !== (submission?.id ?? null)) {
      return res.status(409).json({ error: NEWER_HAND_IN_ERROR });
    }

    // Validate assignee if provided
    if (assigneeId) {
      const assignee = await prisma.user.findUnique({
        where: { id: assigneeId },
        select: { id: true, fullName: true, role: true },
      });

      if (!assignee) {
        return res.status(400).json({
          error: 'Invalid assignee ID',
        });
      }

      // Check if assignee is part of the project
      const isStudentInProject = existingTask.project.students.some(
        (ps: any) => ps.studentId === assigneeId,
      );
      if (!isStudentInProject && assigneeId !== existingTask.project.lecturerId) {
        return res.status(400).json({
          error: 'Assignee must be part of the project',
        });
      }
    }

    // Prepare update data
    const updateData: any = {};
    if (title) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (status) updateData.status = status;
    if (priority) updateData.priority = priority;
    if (dueDate !== undefined) updateData.dueDate = dueDate ? new Date(dueDate) : null;
    if (assigneeId) updateData.assigneeId = assigneeId;

    const isDueDateMoved =
      updateData.dueDate !== undefined &&
      updateData.dueDate?.getTime() !== existingTask.dueDate?.getTime();
    // Work that came in on time must not turn late afterwards
    if (
      isDueDateMoved &&
      updateData.dueDate &&
      existingTask.submittedAt &&
      updateData.dueDate < dayOf(existingTask.submittedAt) &&
      (!existingTask.dueDate || updateData.dueDate < existingTask.dueDate)
    ) {
      return res.status(409).json({
        error: `Bài đã nộp ngày ${formatDay(dayOf(existingTask.submittedAt))}, hạn mới không thể sớm hơn ngày đó`,
      });
    }

    // Moving the due date by hand answers an open extension request too
    const [extension] = existingTask.extensionRequests;
    const isExtended = Boolean(
      extension &&
      updateData.dueDate !== undefined &&
      (!updateData.dueDate ||
        !existingTask.dueDate ||
        (updateData.dueDate > existingTask.dueDate && updateData.dueDate >= startOfToday())),
    );
    if (isExtended) {
      updateData.extensionRequests = {
        updateMany: {
          where: { approved: null },
          data: { approved: true, decidedAt: new Date(), decidedBy: currentUserId },
        },
      };
    } else if (isApproval) {
      // Nothing left to extend; left open, the request would come back if the task is reopened
      updateData.extensionRequests = {
        updateMany: {
          where: { approved: null },
          data: {
            approved: false,
            response: 'Nhiệm vụ đã được duyệt',
            decidedAt: new Date(),
            decidedBy: currentUserId,
          },
        },
      };
    }

    // Set completedAt if status is COMPLETED
    if (isApproval) {
      updateData.completedAt = new Date();
    } else if (status && status !== 'COMPLETED' && existingTask.status === 'COMPLETED') {
      updateData.completedAt = null;
    }

    // Record the review on the latest submission
    if (
      submission &&
      status &&
      status !== existingTask.status &&
      [status, existingTask.status].some((s) => ['REVIEW', 'COMPLETED'].includes(s))
    ) {
      const approved = status === 'REVIEW' ? null : status === 'COMPLETED';
      updateData.submissions = {
        update: {
          where: { id: submission.id },
          data: {
            approved,
            reviewedAt: approved === null ? null : new Date(),
            reviewedBy: approved === null ? null : currentUserId,
            ...((approved === false || feedback) && { feedback }),
          },
        },
      };
    }

    if (score !== undefined) {
      const grade = {
        score,
        gradedBy: currentUserId,
        feedback: submission ? null : feedback, // already kept with the submission
      };
      updateData.grade = {
        upsert: { create: grade, update: { ...grade, gradedAt: new Date() } },
      };
    }

    const updatedTask = await prisma.$transaction(async (tx) => {
      await lockTask(tx, id);
      // Checked again under the lock: a hand-in may have arrived since the task was read
      if (status) {
        const latest = await tx.taskSubmission.findFirst({
          where: { taskId: id },
          orderBy: { submittedAt: 'desc' },
          select: { id: true },
        });
        if (latest?.id !== submission?.id) return null;
      }
      return tx.task.update({
        where: { id },
        data: updateData,
        include: {
          project: {
            select: {
              id: true,
              title: true,
            },
          },
          assignee: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      });
    });
    if (!updatedTask) {
      return res.status(409).json({ error: NEWER_HAND_IN_ERROR });
    }

    if (isExtended) {
      await createNotification({
        userId: extension.requestedBy,
        projectId: existingTask.projectId,
        type: 'PROJECT_STATUS_CHANGED',
        title: 'Đã được gia hạn',
        message: `Giảng viên đã dời hạn của task "${existingTask.title}"`,
      });
    }

    // The assignee hears about a new due date, unless they moved it or were just told above
    const { assigneeId: owner } = existingTask;
    if (
      isDueDateMoved &&
      updatedTask.status !== 'COMPLETED' &&
      updatedTask.assigneeId === owner &&
      owner !== currentUserId &&
      !(isExtended && owner === extension.requestedBy)
    ) {
      await createNotification({
        userId: owner,
        projectId: existingTask.projectId,
        type: 'PROJECT_STATUS_CHANGED',
        title: 'Hạn nộp đã đổi',
        message: updateData.dueDate
          ? `Hạn mới của task "${updatedTask.title}" là ${formatDay(updateData.dueDate)}`
          : `Task "${updatedTask.title}" không còn hạn nộp`,
      });
    }

    // Recalculate project progress if task status changed
    if (status && status !== existingTask.status) {
      await recalculateProjectProgress(existingTask.projectId);

      // The assignee and whoever submitted hear the result themselves
      const resultRecipients = [
        ...new Set([existingTask.assigneeId, existingTask.submittedBy]),
      ].filter((userId): userId is string => !!userId && userId !== currentUserId);

      // Create notification when task is completed
      if (isApproval) {
        const project = await prisma.project.findUnique({
          where: { id: existingTask.projectId },
          include: {
            lecturer: { select: { id: true, fullName: true } },
            students: { select: { studentId: true } },
          },
        });

        if (project) {
          const userIdsToNotify: string[] = [];

          // Notify lecturer
          if (
            project.lecturerId !== currentUserId &&
            !resultRecipients.includes(project.lecturerId)
          ) {
            userIdsToNotify.push(project.lecturerId);
          }

          // Notify other students in project
          project.students.forEach((ps) => {
            if (ps.studentId !== currentUserId && !resultRecipients.includes(ps.studentId)) {
              userIdsToNotify.push(ps.studentId);
            }
          });

          if (userIdsToNotify.length > 0) {
            const assignee = await prisma.user.findUnique({
              where: { id: existingTask.assigneeId },
              select: { fullName: true },
            });

            await createNotificationsForUsers(userIdsToNotify, {
              projectId: existingTask.projectId,
              type: 'TASK_COMPLETED',
              title: 'Nhiệm vụ đã được duyệt',
              message: `Nhiệm vụ "${existingTask.title}" của ${assignee?.fullName || 'ai đó'} đã được duyệt`,
            });
          }
        }
      }

      const shortFeedback = feedback
        ? `: ${feedback.length > 200 ? feedback.slice(0, 200) + '...' : feedback}`
        : '';

      // Only lecturers and admins move tasks into COMPLETED or out of REVIEW and COMPLETED
      const approved = status === 'COMPLETED';
      if (approved || ['REVIEW', 'COMPLETED'].includes(existingTask.status)) {
        await createNotificationsForUsers(resultRecipients, {
          projectId: existingTask.projectId,
          type: approved ? 'TASK_COMPLETED' : 'PROJECT_STATUS_CHANGED',
          title: approved
            ? existingTask.submittedAt
              ? 'Bài nộp đã được duyệt'
              : 'Nhiệm vụ đã được duyệt'
            : existingTask.submittedAt
              ? 'Bài nộp cần chỉnh sửa'
              : 'Task được mở lại',
          message: approved
            ? `Task "${existingTask.title}" đã được duyệt` +
              (score === undefined ? '' : `, điểm ${score}/10`) +
              shortFeedback
            : existingTask.submittedAt
              ? `Giảng viên yêu cầu chỉnh sửa bài nộp của task "${existingTask.title}"` +
                shortFeedback
              : `Giảng viên đã mở lại task "${existingTask.title}"`,
        });
      }
    }

    // Create notification if assignee changed
    if (assigneeId && assigneeId !== existingTask.assigneeId) {
      const creator = await prisma.user.findUnique({
        where: { id: currentUserId },
        select: { fullName: true },
      });

      await createNotification({
        userId: assigneeId,
        projectId: existingTask.projectId,
        type: 'TASK_ASSIGNED',
        title: 'Task được giao lại',
        message: `${creator?.fullName || 'Ai đó'} đã giao lại task "${existingTask.title}" cho bạn`,
      });
    }

    // Emit WebSocket event for task update
    const changes = {
      title: title ? { old: existingTask.title, new: title } : undefined,
      description:
        description !== undefined ? { old: existingTask.description, new: description } : undefined,
      status: status ? { old: existingTask.status, new: status } : undefined,
      priority: priority ? { old: existingTask.priority, new: priority } : undefined,
      dueDate:
        dueDate !== undefined ? { old: existingTask.dueDate, new: dueDate || null } : undefined,
      assigneeId: assigneeId ? { old: existingTask.assigneeId, new: assigneeId } : undefined,
    };

    const changed = (['title', 'status', 'assigneeId'] as const).filter(
      (field) => updatedTask[field] !== existingTask[field],
    );
    wsService.emitTaskUpdated(id, existingTask.projectId, changed, req.get('X-Socket-Id'));

    // Log activity
    await ActivityService.logActivity({
      userId: currentUserId,
      type: 'TASK_UPDATED',
      description: `updated task "${existingTask.title}"`,
      projectId: existingTask.projectId,
      taskId: existingTask.id,
      metadata: {
        changes: changes,
        oldStatus: existingTask.status,
        newStatus: updatedTask.status,
      },
    });

    if (score !== undefined) {
      await ActivityService.logActivity({
        userId: currentUserId,
        type: existingTask.grade ? 'TASK_GRADE_UPDATED' : 'TASK_GRADED',
        description: `Chấm điểm nhiệm vụ "${existingTask.title}" (${score}/10)`,
        projectId: existingTask.projectId,
        taskId: existingTask.id,
      });
    }

    res.json({
      message: 'Task updated successfully',
      task: updatedTask,
    });
  } catch (error) {
    console.error('Update task error:', error);
    res.status(500).json({
      error: 'Failed to update task',
    });
  }
};

/**
 * Delete task
 */
export const deleteTask = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if task exists
    const existingTask = await prisma.task.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            status: true,
            lecturerId: true,
            students: {
              select: {
                studentId: true,
              },
            },
          },
        },
      },
    });

    if (!existingTask) {
      return res.status(404).json({
        error: 'Task not found',
      });
    }

    // Check permissions (ADMIN has access to all tasks)
    if (currentUserRole !== 'ADMIN') {
      if (currentUserRole === 'STUDENT') {
        const isStudentInProject = existingTask.project.students.some(
          (ps: any) => ps.studentId === currentUserId,
        );
        if (!isStudentInProject) {
          return res.status(403).json({
            error: 'Access denied to this task',
          });
        }
      }

      if (currentUserRole === 'LECTURER' && existingTask.project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    }

    if (isProjectClosed(existingTask.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    const files = await findStoredFiles({ attachments: { taskId: id } });
    await prisma.task.delete({
      where: { id },
    });
    await removeFiles(files);

    await recalculateProjectProgress(existingTask.projectId);

    // Emit WebSocket event for task deletion
    wsService.emitTaskDeleted(id, existingTask.projectId, req.get('X-Socket-Id'));

    res.json({
      message: 'Task deleted successfully',
    });
  } catch (error) {
    console.error('Delete task error:', error);
    res.status(500).json({
      error: 'Failed to delete task',
    });
  }
};

/**
 * Submit work for review; the lecturer then approves it or sends it back
 */
export const submitTask = async (req: Request, res: Response) => {
  try {
    const { taskId } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Only students can submit tasks
    if (currentUserRole !== 'STUDENT') {
      return res.status(403).json({
        error: 'Only students can submit tasks',
      });
    }

    // Check if task exists and user is assigned to it
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        assignee: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        project: {
          include: {
            students: {
              select: { studentId: true },
            },
          },
        },
      },
    });

    if (!task) {
      return res.status(404).json({
        error: 'Task not found',
      });
    }

    // Check if user is assigned to this task or is a student in the project
    const isAssigned = task.assigneeId === currentUserId;
    const isProjectStudent = task.project.students.some(
      (ps: any) => ps.studentId === currentUserId,
    );

    if (!isAssigned && !isProjectStudent) {
      return res.status(403).json({
        error: 'You are not assigned to this task or not a member of this project',
      });
    }

    if (isProjectClosed(task.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    if (task.status === 'COMPLETED') {
      return res.status(409).json({ error: APPROVED_ERROR });
    }

    // Late work is accepted and the lecturer is told; a new round of work sent back is not late
    const sentBack = task.submittedAt && task.status !== 'REVIEW';
    const daysLate =
      task.dueDate && !sentBack
        ? (startOfToday().getTime() - task.dueDate.getTime()) / (24 * 60 * 60 * 1000)
        : 0;

    const files = Array.isArray(req.files) ? req.files : [];
    const content = req.body.content === '<p></p>' ? '' : req.body.content?.trim() || ''; // <p></p> = empty editor
    if (!content && files.length === 0) {
      return res.status(400).json({
        error: 'Vui lòng nhập nội dung hoặc đính kèm tệp',
      });
    }

    // Store every file before touching the task: a submission is saved whole or not at all
    const uploads = await Promise.allSettled(files.map((file) => storeFile(file.path)));
    const stored = uploads.flatMap((upload) =>
      upload.status === 'fulfilled' ? [upload.value] : [],
    );
    if (stored.length < files.length) {
      await removeFiles(stored);
      return res.status(502).json({
        error: 'Không thể tải tệp lên. Bài chưa được nộp, vui lòng thử lại',
      });
    }

    const submittedAt = new Date();
    let updatedTask;
    try {
      updatedTask = await prisma.$transaction(async (tx) => {
        await lockTask(tx, taskId);
        // Checked again under the lock: the review may have come while the files were stored
        const now = await tx.task.findUnique({ where: { id: taskId }, select: { status: true } });
        if (now?.status === 'COMPLETED') return null;
        return tx.task.update({
          where: { id: taskId },
          data: {
            status: 'REVIEW',
            submissionContent: content,
            submittedAt,
            submittedBy: currentUserId,
            submissions: {
              create: {
                content,
                submittedAt,
                submittedBy: currentUserId,
                attachments: {
                  create: files.map((file, i) => ({
                    taskId,
                    fileName: file.originalname,
                    fileUrl: stored[i],
                    fileSize: file.size,
                    mimeType: file.mimetype,
                    uploadedBy: currentUserId,
                    description: 'Tệp nộp bài',
                  })),
                },
              },
            },
          },
          include: {
            assignee: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
            project: {
              select: {
                id: true,
                title: true,
              },
            },
            attachments: true,
          },
        });
      });
    } catch (dbError) {
      await removeFiles(stored);
      throw dbError;
    }
    if (!updatedTask) {
      await removeFiles(stored);
      return res.status(409).json({ error: APPROVED_ERROR });
    }

    const submitter = await prisma.user.findUnique({
      where: { id: currentUserId },
      select: { fullName: true },
    });
    await createNotification({
      userId: task.project.lecturerId,
      projectId: task.projectId,
      type: 'PROJECT_STATUS_CHANGED',
      title: 'Bài nộp chờ chấm',
      message:
        `${submitter?.fullName || 'Ai đó'} đã nộp bài cho task "${task.title}"` +
        (daysLate > 0 ? `, trễ ${daysLate} ngày` : ''),
    });

    if (task.assigneeId !== currentUserId && task.assigneeId !== task.project.lecturerId) {
      await createNotification({
        userId: task.assigneeId,
        projectId: task.projectId,
        type: 'PROJECT_STATUS_CHANGED',
        title: 'Thành viên nhóm đã nộp bài',
        message: `${submitter?.fullName || 'Ai đó'} đã nộp bài cho task "${task.title}" của bạn`,
      });
    }

    await recalculateProjectProgress(task.projectId);

    const changed = task.status === 'REVIEW' ? [] : ['status'];
    wsService.emitTaskUpdated(taskId, task.projectId, changed, req.get('X-Socket-Id'));

    // Log activity
    await ActivityService.logActivity({
      userId: currentUserId,
      type: 'TASK_SUBMITTED',
      description: `Submitted task: ${task.title}`,
      taskId: taskId,
      projectId: task.projectId,
      metadata: {
        taskTitle: task.title,
        projectTitle: task.project.title,
        submissionContent: content.substring(0, 100) + (content.length > 100 ? '...' : ''),
        filesUploaded: files.length,
      },
    });

    res.json({
      message: 'Task submitted successfully',
      task: updatedTask,
    });
  } catch (error) {
    console.error('Submit task error:', error);
    res.status(500).json({
      error: 'Failed to submit task',
    });
  }
};
