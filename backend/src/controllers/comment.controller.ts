import { Request, Response } from 'express';
import { prisma } from '../utils/prisma';
import logger from '../utils/logger';
import { wsService } from '../index';
import ActivityService from '../services/activity.service';
import { createNotificationsForUsers } from '../services/notification.service';

/**
 * Get comments for a task
 */
export const getComments = async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if task exists and user has access
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        title: true,
        projectId: true,
        assigneeId: true,
        project: {
          select: {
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

    if (!task) {
      return res.status(404).json({
        error: 'Task not found',
      });
    }

    // Check access permissions
    if (currentUserRole === 'STUDENT') {
      const isStudentInProject = task.project.students.some(
        (ps: any) => ps.studentId === currentUserId,
      );
      if (!isStudentInProject && task.assigneeId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    } else if (currentUserRole === 'LECTURER') {
      if (task.project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    }
    // ADMIN can access all tasks

    const comments = await prisma.comment.findMany({
      where: { taskId },
      include: {
        author: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    res.json({
      message: 'Comments retrieved successfully',
      comments,
    });
  } catch (error) {
    logger.error('Get comments error:', error);
    res.status(500).json({
      error: 'Failed to retrieve comments',
    });
  }
};

/**
 * Add a comment to a task
 */
export const addComment = async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;
    const { content } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    if (!content || content.trim().length === 0) {
      return res.status(400).json({
        error: 'Comment content is required',
      });
    }

    // Check if task exists and user has access
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        title: true,
        projectId: true,
        assigneeId: true,
        project: {
          select: {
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

    if (!task) {
      return res.status(404).json({
        error: 'Task not found',
      });
    }

    // Check access permissions
    if (currentUserRole === 'STUDENT') {
      const isStudentInProject = task.project.students.some(
        (ps: any) => ps.studentId === currentUserId,
      );
      if (!isStudentInProject && task.assigneeId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    } else if (currentUserRole === 'LECTURER') {
      if (task.project.lecturerId !== currentUserId) {
        return res.status(403).json({
          error: 'Access denied to this task',
        });
      }
    }
    // ADMIN can access all tasks

    const comment = await prisma.comment.create({
      data: {
        content: content.trim(),
        taskId,
        authorId: currentUserId,
      },
      include: {
        author: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    // Tell the assignee, the lecturer and the members who already joined the discussion
    const earlierAuthors = await prisma.comment.findMany({
      where: { taskId, author: { projectStudents: { some: { projectId: task.projectId } } } },
      select: { authorId: true },
      distinct: ['authorId'],
    });
    const recipients = new Set([
      task.assigneeId,
      task.project.lecturerId,
      ...earlierAuthors.map((c) => c.authorId),
    ]);
    recipients.delete(currentUserId);
    await createNotificationsForUsers([...recipients], {
      projectId: task.projectId,
      type: 'COMMENT_ADDED',
      title: 'Bình luận mới',
      message: `${comment.author.fullName} đã bình luận trong task "${task.title}"`,
    });

    // Emit WebSocket event for comment addition
    wsService.emitCommentsChanged(taskId, task.projectId, req.get('X-Socket-Id'));

    // Log activity
    await ActivityService.logActivity({
      userId: currentUserId,
      type: 'COMMENT_ADDED',
      description: `added a comment`,
      projectId: task.projectId,
      taskId: taskId,
      metadata: {
        commentContent: content.substring(0, 100), // First 100 chars
        taskTitle: task.title,
      },
    });

    res.status(201).json({
      message: 'Comment added successfully',
      comment,
    });
  } catch (error) {
    logger.error('Add comment error:', error);
    res.status(500).json({
      error: 'Failed to add comment',
    });
  }
};

/**
 * Update a comment
 */
export const updateComment = async (req: Request, res: Response) => {
  try {
    const { commentId } = req.params;
    const { content } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    if (!content || content.trim().length === 0) {
      return res.status(400).json({
        error: 'Comment content is required',
      });
    }

    // Check if comment exists
    const existingComment = await prisma.comment.findUnique({
      where: { id: commentId },
      include: {
        task: {
          select: {
            projectId: true,
            assigneeId: true,
            project: {
              select: {
                lecturerId: true,
                students: {
                  select: {
                    studentId: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!existingComment) {
      return res.status(404).json({
        error: 'Comment not found',
      });
    }

    // Check permissions - only comment author, lecturer, or admin can update
    if (existingComment.authorId !== currentUserId) {
      if (currentUserRole === 'STUDENT') {
        return res.status(403).json({
          error: 'You can only edit your own comments',
        });
      } else if (currentUserRole === 'LECTURER') {
        if (existingComment.task.project.lecturerId !== currentUserId) {
          return res.status(403).json({
            error: 'Access denied to this comment',
          });
        }
      }
      // ADMIN can edit any comment
    }

    const updatedComment = await prisma.comment.update({
      where: { id: commentId },
      data: {
        content: content.trim(),
      },
      include: {
        author: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    // Emit WebSocket event for comment update
    wsService.emitCommentsChanged(
      existingComment.taskId,
      existingComment.task.projectId,
      req.get('X-Socket-Id'),
    );

    res.json({
      message: 'Comment updated successfully',
      comment: updatedComment,
    });
  } catch (error) {
    logger.error('Update comment error:', error);
    res.status(500).json({
      error: 'Failed to update comment',
    });
  }
};

/**
 * Delete a comment
 */
export const deleteComment = async (req: Request, res: Response) => {
  try {
    const { commentId } = req.params;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if comment exists
    const existingComment = await prisma.comment.findUnique({
      where: { id: commentId },
      include: {
        task: {
          select: {
            projectId: true,
            assigneeId: true,
            project: {
              select: {
                lecturerId: true,
                students: {
                  select: {
                    studentId: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!existingComment) {
      return res.status(404).json({
        error: 'Comment not found',
      });
    }

    // Check permissions - only comment author, lecturer, or admin can delete
    if (existingComment.authorId !== currentUserId) {
      if (currentUserRole === 'STUDENT') {
        return res.status(403).json({
          error: 'You can only delete your own comments',
        });
      } else if (currentUserRole === 'LECTURER') {
        if (existingComment.task.project.lecturerId !== currentUserId) {
          return res.status(403).json({
            error: 'Access denied to this comment',
          });
        }
      }
      // ADMIN can delete any comment
    }

    await prisma.comment.delete({
      where: { id: commentId },
    });

    // Emit WebSocket event for comment deletion
    wsService.emitCommentsChanged(
      existingComment.taskId,
      existingComment.task.projectId,
      req.get('X-Socket-Id'),
    );

    res.json({
      message: 'Comment deleted successfully',
    });
  } catch (error) {
    logger.error('Delete comment error:', error);
    res.status(500).json({
      error: 'Failed to delete comment',
    });
  }
};
