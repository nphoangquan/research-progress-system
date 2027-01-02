import { Request, Response } from 'express';
import { prisma } from '../utils/prisma';
import logger from '../utils/logger';
import { removeFiles, sendStoredFile, storeFile } from '../utils/storage';
import { isProjectClosed, PROJECT_CLOSED_ERROR } from '../utils/projectStatus';

/**
 * Upload multiple attachments to a task
 */
export const uploadMultipleAttachments = async (req: Request, res: Response) => {
  try {
    if (!req.files || !Array.isArray(req.files) || req.files.length === 0) {
      return res.status(400).json({
        error: 'No files provided',
      });
    }

    // File validation and size check are handled by uploadMultiple middleware
    // No need to validate again here

    const { taskId } = req.params;
    const { descriptions } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if task exists and user has access
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        projectId: true,
        assigneeId: true,
        project: {
          select: {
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

    if (isProjectClosed(task.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    const uploadedAttachments = [];
    const failedUploads = [];
    let descriptionsArray = [];

    // Parse descriptions if provided
    if (descriptions) {
      try {
        descriptionsArray = JSON.parse(descriptions);
      } catch (e) {
        descriptionsArray = [];
      }
    }

    // Process each file
    for (let i = 0; i < req.files.length; i++) {
      const file = req.files[i];
      const description = descriptionsArray[i] || null;

      try {
        const storedName = await storeFile(file.path);
        const attachment = await prisma.taskAttachment
          .create({
            data: {
              taskId,
              fileName: file.originalname,
              fileUrl: storedName,
              fileSize: file.size,
              mimeType: file.mimetype,
              uploadedBy: currentUserId,
              description: description,
            },
            include: {
              uploader: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                },
              },
            },
          })
          .catch(async (error) => {
            await removeFiles([storedName]);
            throw error;
          });
        uploadedAttachments.push(attachment);
      } catch (uploadError) {
        logger.error('Upload attachment error:', {
          error: uploadError,
          fileName: file.originalname,
        });
        failedUploads.push({
          fileName: file.originalname,
          error: 'Upload failed',
        });
      }
    }

    res.status(201).json({
      message: `Successfully uploaded ${uploadedAttachments.length} files`,
      attachments: uploadedAttachments,
      failedUploads: failedUploads.length > 0 ? failedUploads : undefined,
    });
  } catch (error) {
    logger.error('Upload multiple attachments error:', error);
    res.status(500).json({
      error: 'Failed to upload attachments',
    });
  }
};

export const uploadAttachment = async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'No file provided',
      });
    }

    const { taskId } = req.params;
    const { description } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if task exists and user has access
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        projectId: true,
        assigneeId: true,
        project: {
          select: {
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

    if (isProjectClosed(task.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    const storedName = await storeFile(req.file.path);
    const attachment = await prisma.taskAttachment
      .create({
        data: {
          taskId,
          fileName: req.file.originalname,
          fileUrl: storedName,
          fileSize: req.file.size,
          mimeType: req.file.mimetype,
          uploadedBy: currentUserId,
          description: description || null,
        },
        include: {
          uploader: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      })
      .catch(async (error) => {
        await removeFiles([storedName]);
        throw error;
      });

    res.status(201).json({
      message: 'Attachment uploaded successfully',
      attachment,
    });
  } catch (error) {
    logger.error('Upload attachment error:', error);
    res.status(500).json({
      error: 'Failed to upload attachment',
    });
  }
};

/** Admins, the lecturer, the students of the project and whoever the task is assigned to. */
const canOpen = (
  user: { userId: string; role: string },
  task: {
    assigneeId: string;
    project: { lecturerId: string; students: { studentId: string }[] };
  },
) =>
  user.role === 'ADMIN' ||
  (user.role === 'LECTURER'
    ? task.project.lecturerId === user.userId
    : task.assigneeId === user.userId ||
      task.project.students.some(({ studentId }) => studentId === user.userId));

/**
 * Get attachments for a task
 */
export const getAttachments = async (req: Request, res: Response) => {
  try {
    const { taskId } = req.params;

    // Check if task exists and user has access
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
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

    if (!canOpen(req.user!, task)) {
      return res.status(403).json({
        error: 'Access denied to this task',
      });
    }

    const attachments = await prisma.taskAttachment.findMany({
      where: { taskId },
      include: {
        uploader: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      message: 'Attachments retrieved successfully',
      attachments,
    });
  } catch (error) {
    logger.error('Get attachments error:', error);
    res.status(500).json({
      error: 'Failed to retrieve attachments',
    });
  }
};

/**
 * Download the file of an attachment
 */
export const downloadAttachment = async (req: Request, res: Response) => {
  const attachment = await prisma.taskAttachment.findUnique({
    where: { id: req.params.attachmentId },
    include: {
      task: {
        select: {
          assigneeId: true,
          project: {
            select: { lecturerId: true, students: { select: { studentId: true } } },
          },
        },
      },
    },
  });
  if (!attachment) {
    return res.status(404).json({ error: 'Attachment not found' });
  }
  if (!canOpen(req.user!, attachment.task)) {
    return res.status(403).json({ error: 'Access denied to this attachment' });
  }
  sendStoredFile(res, attachment);
};

/**
 * Delete an attachment
 */
export const deleteAttachment = async (req: Request, res: Response) => {
  try {
    const { attachmentId } = req.params;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if attachment exists
    const attachment = await prisma.taskAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        submission: { select: { approved: true } },
        task: {
          select: {
            status: true,
            projectId: true,
            assigneeId: true,
            project: {
              select: {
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
        },
      },
    });

    if (!attachment) {
      return res.status(404).json({
        error: 'Attachment not found',
      });
    }

    // Check permissions - only uploader, lecturer, or admin can delete
    if (attachment.uploadedBy !== currentUserId) {
      if (currentUserRole === 'STUDENT') {
        return res.status(403).json({
          error: 'You can only delete your own attachments',
        });
      } else if (currentUserRole === 'LECTURER') {
        if (attachment.task.project.lecturerId !== currentUserId) {
          return res.status(403).json({
            error: 'Access denied to this attachment',
          });
        }
      }
      // ADMIN can delete any attachment
    }

    if (isProjectClosed(attachment.task.project.status)) {
      return res.status(409).json({ error: PROJECT_CLOSED_ERROR });
    }

    const reviewed = attachment.submission && attachment.submission.approved !== null;
    if (currentUserRole === 'STUDENT' && (reviewed || attachment.task.status === 'COMPLETED')) {
      return res
        .status(409)
        .json({ error: 'Bài nộp đã được giảng viên xem xét, không thể xóa tệp' });
    }

    await prisma.taskAttachment.delete({
      where: { id: attachmentId },
    });
    await removeFiles([attachment.fileUrl]);

    res.json({
      message: 'Attachment deleted successfully',
    });
  } catch (error) {
    logger.error('Delete attachment error:', error);
    res.status(500).json({
      error: 'Failed to delete attachment',
    });
  }
};

/**
 * Update attachment description
 */
export const updateAttachment = async (req: Request, res: Response) => {
  try {
    const { attachmentId } = req.params;
    const { description } = req.body;
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    // Check if attachment exists
    const existingAttachment = await prisma.taskAttachment.findUnique({
      where: { id: attachmentId },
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

    if (!existingAttachment) {
      return res.status(404).json({
        error: 'Attachment not found',
      });
    }

    // Check permissions - only uploader, lecturer, or admin can update
    if (existingAttachment.uploadedBy !== currentUserId) {
      if (currentUserRole === 'STUDENT') {
        return res.status(403).json({
          error: 'You can only update your own attachments',
        });
      } else if (currentUserRole === 'LECTURER') {
        if (existingAttachment.task.project.lecturerId !== currentUserId) {
          return res.status(403).json({
            error: 'Access denied to this attachment',
          });
        }
      }
      // ADMIN can update any attachment
    }

    const updatedAttachment = await prisma.taskAttachment.update({
      where: { id: attachmentId },
      data: {
        description: description || null,
      },
      include: {
        uploader: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    res.json({
      message: 'Attachment updated successfully',
      attachment: updatedAttachment,
    });
  } catch (error) {
    logger.error('Update attachment error:', error);
    res.status(500).json({
      error: 'Failed to update attachment',
    });
  }
};
