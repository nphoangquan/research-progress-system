import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { wsService } from '../index';
import ActivityService from '../services/activity.service';
import { createNotification, createNotificationsForUsers } from '../services/notification.service';
import { uploadFile, deleteFile } from '../utils/cloudinary';
import embeddingService from '../services/embedding.service';
import logger from '../utils/logger';
import { isProjectClosed, PROJECT_CLOSED_ERROR } from '../utils/projectStatus';

const prisma = new PrismaClient();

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
    wsService.emitTaskCreated(task, projectId);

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

    // Generate and update embedding asynchronously
    if (task) {
      (async () => {
        try {
          const text = embeddingService.combineTextFields(task.title, task.description);
          const embedding = await embeddingService.generateEmbedding(text);

          if (embedding) {
            await prisma.$executeRaw`
              UPDATE tasks 
              SET embedding = ${JSON.stringify(embedding)}::vector 
              WHERE id = ${task.id}
            `;
            logger.debug(`Generated embedding for new task: ${task.id}`);
          }
        } catch (error) {
          logger.error(`Failed to generate embedding for task ${task.id}:`, error);
        }
      })();
    }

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
      page = '1',
      limit = '20',
    } = req.query;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Parse pagination parameters
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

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
        filters.OR = [
          { title: { contains: search as string, mode: 'insensitive' } },
          { description: { contains: search as string, mode: 'insensitive' } },
        ];
      }

      if (gradeStatus === 'graded') {
        filters.grade = { isNot: null };
      } else if (gradeStatus === 'ungraded') {
        filters.grade = { is: null };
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
          orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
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
        include: {
          assignee: {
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
        orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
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
    const { title, description, status, priority, dueDate, assigneeId } = req.body;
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
              error: 'Hãy nộp bài để chuyển nhiệm vụ sang chờ duyệt',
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

    // Set completedAt if status is COMPLETED
    if (status === 'COMPLETED' && existingTask.status !== 'COMPLETED') {
      updateData.completedAt = new Date();
    } else if (status && status !== 'COMPLETED' && existingTask.status === 'COMPLETED') {
      updateData.completedAt = null;
    }

    // Record the review on the latest submission
    const [submission] = existingTask.submissions;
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
            ...(approved === false && { feedback }),
          },
        },
      };
    }

    const updatedTask = await prisma.task.update({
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

    // Recalculate project progress if task status changed
    if (status && status !== existingTask.status) {
      await recalculateProjectProgress(existingTask.projectId);

      // The assignee and whoever submitted hear the result themselves
      const resultRecipients = [
        ...new Set([existingTask.assigneeId, existingTask.submittedBy]),
      ].filter((userId): userId is string => !!userId && userId !== currentUserId);

      // Create notification when task is completed
      if (status === 'COMPLETED' && existingTask.status !== 'COMPLETED') {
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
              title: 'Task đã hoàn thành',
              message: `${assignee?.fullName || 'Ai đó'} đã hoàn thành task "${existingTask.title}"`,
            });
          }
        }
      }

      // Only lecturers and admins move tasks into COMPLETED or out of REVIEW and COMPLETED
      const approved = status === 'COMPLETED';
      if (approved || ['REVIEW', 'COMPLETED'].includes(existingTask.status)) {
        await createNotificationsForUsers(resultRecipients, {
          projectId: existingTask.projectId,
          type: approved ? 'TASK_COMPLETED' : 'PROJECT_STATUS_CHANGED',
          title: approved
            ? existingTask.submittedAt
              ? 'Bài nộp đã được duyệt'
              : 'Task đã hoàn thành'
            : existingTask.submittedAt
              ? 'Bài nộp cần chỉnh sửa'
              : 'Task được mở lại',
          message: approved
            ? `Task "${existingTask.title}" đã được duyệt`
            : existingTask.submittedAt
              ? `Giảng viên yêu cầu chỉnh sửa bài nộp của task "${existingTask.title}"` +
                (feedback
                  ? `: ${feedback.length > 200 ? feedback.slice(0, 200) + '...' : feedback}`
                  : '')
              : `Giảng viên đã mở lại task "${existingTask.title}"`,
        });
      }

      // Emit WebSocket event for status change
      wsService.emitTaskStatusChanged(
        updatedTask,
        existingTask.projectId,
        existingTask.status,
        status,
      );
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

    wsService.emitTaskUpdated(updatedTask, existingTask.projectId, changes);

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

    // Regenerate embedding if title or description changed
    if (title || description !== undefined) {
      (async () => {
        try {
          const text = embeddingService.combineTextFields(
            updatedTask.title,
            updatedTask.description,
          );
          const embedding = await embeddingService.generateEmbedding(text);

          if (embedding) {
            await prisma.$executeRaw`
              UPDATE tasks 
              SET embedding = ${JSON.stringify(embedding)}::vector 
              WHERE id = ${id}
            `;
            logger.debug(`Regenerated embedding for updated task: ${id}`);
          }
        } catch (error) {
          logger.error(`Failed to regenerate embedding for task ${id}:`, error);
        }
      })();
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

    await prisma.task.delete({
      where: { id },
    });

    await recalculateProjectProgress(existingTask.projectId);

    // Emit WebSocket event for task deletion
    wsService.emitTaskDeleted(id, existingTask.projectId);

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
      return res.status(409).json({
        error: 'Nhiệm vụ đã được duyệt, không thể nộp lại',
      });
    }

    // Work sent back for changes can still be handed in after the deadline.
    // 36 h after the stored midnight UTC, the due day is over in every time zone.
    const sentBack = task.submittedAt && task.status !== 'REVIEW';
    if (task.dueDate && !sentBack && Date.now() > task.dueDate.getTime() + 36 * 60 * 60 * 1000) {
      return res.status(409).json({
        error: 'Hạn nộp bài đã qua. Hãy nhờ giảng viên gia hạn',
      });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    const content = req.body.content === '<p></p>' ? '' : req.body.content?.trim() || ''; // <p></p> = empty editor
    if (!content && files.length === 0) {
      return res.status(400).json({
        error: 'Vui lòng nhập nội dung hoặc đính kèm tệp',
      });
    }

    // Store every file before touching the task: a submission is saved whole or not at all
    const uploads = await Promise.allSettled(files.map((file) => uploadFile(file)));
    const stored = uploads.flatMap((upload) =>
      upload.status === 'fulfilled' ? [upload.value] : [],
    );
    const removeStoredFiles = () =>
      Promise.allSettled(stored.map((file) => deleteFile(file.public_id, file.resource_type)));
    if (stored.length < files.length) {
      await removeStoredFiles();
      return res.status(502).json({
        error: 'Không thể tải tệp lên. Bài chưa được nộp, vui lòng thử lại',
      });
    }

    const submittedAt = new Date();
    let updatedTask;
    try {
      updatedTask = await prisma.task.update({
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
                  fileUrl: stored[i].secure_url,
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
    } catch (dbError) {
      await removeStoredFiles();
      throw dbError;
    }

    const submitter = await prisma.user.findUnique({
      where: { id: currentUserId },
      select: { fullName: true },
    });
    await createNotification({
      userId: task.project.lecturerId,
      projectId: task.projectId,
      type: 'PROJECT_STATUS_CHANGED',
      title: 'Bài nộp chờ duyệt',
      message: `${submitter?.fullName || 'Ai đó'} đã nộp bài cho task "${task.title}"`,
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

    if (task.status !== 'REVIEW') {
      wsService.emitTaskStatusChanged(updatedTask, task.projectId, task.status, 'REVIEW');
    }
    wsService.emitTaskUpdated(updatedTask, task.projectId, {});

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
