import { Request, Response } from 'express';
import { AccessLevel, Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { removeFiles, sendStoredFile, storeFile } from '../utils/storage';
import { getStorageSettings } from '../utils/systemSettings';
import ActivityService from '../services/activity.service';
import { createNotificationsForUsers } from '../services/notification.service';
import { indexDocument } from '../services/searchIndexer.service';
import logger from '../utils/logger';

/**
 * Upload document
 */
export const uploadDocument = async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'No file provided',
      });
    }

    const { projectId, description, category, accessLevel } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Get storage settings from database for maxDocumentsPerProject check
    const storageSettings = await getStorageSettings();

    // Determine document category and project
    const documentCategory = category || 'PROJECT';
    let finalProjectId = projectId;
    let finalAccessLevel: AccessLevel = 'RESTRICTED';
    let isPublic = false;

    // Handle different document categories
    switch (documentCategory) {
      case 'REFERENCE':
      case 'TEMPLATE':
      case 'GUIDELINE':
        // These documents go to system project; everyone or only lecturers can open them
        finalProjectId = 'system-library-project';
        finalAccessLevel = accessLevel === 'LECTURER' ? 'LECTURER' : 'STUDENT';
        isPublic = true;
        break;
      case 'SYSTEM':
        finalProjectId = 'system-library-project';
        finalAccessLevel = 'PUBLIC';
        isPublic = true;
        break;
      case 'PROJECT':
      default:
        // Regular project documents
        if (!projectId) {
          return res.status(400).json({
            error: 'Project ID is required for project documents',
          });
        }
        break;
    }

    // Check if project exists and user has access
    let project = null;
    project = await prisma.project.findUnique({
      where: { id: finalProjectId },
      select: {
        id: true,
        title: true,
        lecturerId: true,
        isSystemProject: true,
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
    if (userRole !== 'ADMIN') {
      // However it was addressed: by category or by project id
      if (project.isSystemProject) {
        return res.status(403).json({
          error: 'Chỉ quản trị viên mới được đăng tài liệu vào thư viện chung',
        });
      }

      if (userRole === 'STUDENT') {
        const isStudentInProject = project.students.some((ps: any) => ps.studentId === userId);
        if (!isStudentInProject) {
          return res.status(403).json({
            error: 'Access denied to this project',
          });
        }
      }

      if (userRole === 'LECTURER' && project.lecturerId !== userId) {
        return res.status(403).json({
          error: 'Access denied to this project',
        });
      }
    }

    // Check maxDocumentsPerProject limit (only for non-system projects)
    if (!project.isSystemProject && finalProjectId !== 'system-library-project') {
      const documentCount = await prisma.document.count({
        where: { projectId: finalProjectId },
      });

      if (documentCount >= storageSettings.maxDocumentsPerProject) {
        return res.status(400).json({
          error: `Dự án đã đạt giới hạn số lượng tài liệu (${storageSettings.maxDocumentsPerProject} tài liệu). Vui lòng xóa một số tài liệu trước khi tải lên thêm.`,
        });
      }
    }

    const storedName = await storeFile(req.file.path);

    const document = await prisma.document
      .create({
        data: {
          projectId: finalProjectId,
          fileName: req.file.originalname,
          fileUrl: storedName,
          fileSize: req.file.size,
          mimeType: req.file.mimetype,
          uploadedBy: userId,
          description: description || null,
          category: documentCategory,
          accessLevel: finalAccessLevel,
          isPublic: isPublic,
          indexStatus: 'PENDING',
        },
        include: {
          project: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      })
      .catch(async (error) => {
        await removeFiles([storedName]);
        throw error;
      });

    if (storageSettings.autoIndexing) {
      // In the background; if the server stops midway the indexer picks it up again
      indexDocument(document.id).catch((error) =>
        logger.error(`Indexing document ${document.id} failed:`, error),
      );
    }

    // Create notifications for project members
    if (project) {
      const userIdsToNotify: string[] = [];

      // Notify lecturer
      if (project.lecturerId !== userId) {
        userIdsToNotify.push(project.lecturerId);
      }

      // Notify students
      project.students.forEach((ps) => {
        if (ps.studentId !== userId) {
          userIdsToNotify.push(ps.studentId);
        }
      });

      if (userIdsToNotify.length > 0) {
        const uploader = await prisma.user.findUnique({
          where: { id: userId },
          select: { fullName: true },
        });

        await createNotificationsForUsers(userIdsToNotify, {
          projectId: finalProjectId,
          type: 'DOCUMENT_UPLOADED',
          title: 'Tài liệu mới được tải lên',
          message: `${uploader?.fullName || 'Ai đó'} đã tải lên tài liệu "${req.file.originalname}"`,
        });
      }
    }

    // Log activity
    await ActivityService.logActivity({
      userId: userId,
      type: 'DOCUMENT_UPLOADED',
      description: `uploaded ${documentCategory.toLowerCase()} document "${req.file.originalname}"`,
      projectId: finalProjectId,
      documentId: document.id,
      metadata: {
        fileName: req.file.originalname,
        fileSize: req.file.size,
        mimeType: req.file.mimetype,
        category: documentCategory,
        accessLevel: finalAccessLevel,
      },
    });

    res.status(201).json({
      message: 'Document uploaded successfully',
      document,
    });
  } catch (error) {
    console.error('Upload document error:', error);

    res.status(500).json({
      error: 'Upload failed. Please try again.',
    });
  }
};

/**
 * Get documents for a project
 */
export const getDocuments = async (req: Request, res: Response) => {
  try {
    const {
      projectId,
      status,
      projectFilter,
      uploader,
      fileType,
      uploadDate,
      search,
      category,
      page = '1',
      limit = '20',
    } = req.query;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Parse pagination parameters
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    // Build filter conditions
    const buildFilters = (baseWhere: any) => {
      const filters = { ...baseWhere, ...visibleTo(userRole) };

      // Status filter
      if (status) {
        filters.status = status;
      }

      // Project filter - support multiple values
      if (projectFilter) {
        const projectFilters = Array.isArray(projectFilter) ? projectFilter : [projectFilter];
        if (projectFilters.length > 0) {
          filters.projectId = { in: projectFilters };
        }
      }

      // Uploader filter - support multiple values
      if (uploader) {
        const uploaderFilters = Array.isArray(uploader) ? uploader : [uploader];
        if (uploaderFilters.length > 0) {
          filters.uploadedBy = { in: uploaderFilters };
        }
      }

      // File type filter
      if (fileType) {
        const mimeTypeMap: { [key: string]: string[] } = {
          pdf: ['application/pdf'],
          doc: [
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ],
          xls: [
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ],
          ppt: [
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          ],
          image: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
          archive: [
            'application/zip',
            'application/x-rar-compressed',
            'application/x-7z-compressed',
          ],
        };

        if (mimeTypeMap[fileType as string]) {
          filters.mimeType = { in: mimeTypeMap[fileType as string] };
        }
      }

      // Category filter
      if (category) {
        filters.category = category;
      }

      // Upload date filter
      if (uploadDate) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const nextWeek = new Date(today);
        nextWeek.setDate(nextWeek.getDate() + 7);
        const nextMonth = new Date(today);
        nextMonth.setMonth(nextMonth.getMonth() + 1);
        const lastMonth = new Date(today);
        lastMonth.setMonth(lastMonth.getMonth() - 1);

        switch (uploadDate) {
          case 'today':
            filters.createdAt = { gte: today, lt: tomorrow };
            break;
          case 'this_week':
            filters.createdAt = { gte: today, lt: nextWeek };
            break;
          case 'this_month':
            filters.createdAt = { gte: today, lt: nextMonth };
            break;
          case 'last_month':
            filters.createdAt = { gte: lastMonth, lt: today };
            break;
        }
      }

      // Search filter
      if (search) {
        filters.OR = [
          { fileName: { contains: search as string, mode: 'insensitive' } },
          { description: { contains: search as string, mode: 'insensitive' } },
        ];
      }

      return filters;
    };

    // If no projectId, get all documents for the user
    if (!projectId) {
      let whereClause: any = {};

      if (userRole === 'STUDENT') {
        // Students can only see documents from projects they're part of
        whereClause = {
          project: {
            students: {
              some: {
                studentId: userId,
              },
            },
          },
        };
      } else if (userRole === 'LECTURER') {
        // Lecturers can see documents from their projects
        whereClause = {
          project: {
            lecturerId: userId,
          },
        };
      }
      // ADMIN can see all documents (no additional where clause)

      // Apply filters
      whereClause = buildFilters(whereClause);

      const [documents, totalCount] = await Promise.all([
        prisma.document.findMany({
          where: whereClause,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limitNum,
          include: {
            project: {
              select: {
                id: true,
                title: true,
              },
            },
            uploader: {
              select: {
                id: true,
                fullName: true,
              },
            },
          },
        }),
        prisma.document.count({
          where: whereClause,
        }),
      ]);

      const totalPages = Math.ceil(totalCount / limitNum);

      return res.json({
        message: 'Documents retrieved successfully',
        documents,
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
        isSystemProject: true,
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
    if (userRole !== 'ADMIN') {
      if (!project.isSystemProject) {
        if (userRole === 'STUDENT') {
          const isStudentInProject = project.students.some((ps: any) => ps.studentId === userId);
          if (!isStudentInProject) {
            return res.status(403).json({
              error: 'Access denied to this project',
            });
          }
        }

        if (userRole === 'LECTURER' && project.lecturerId !== userId) {
          return res.status(403).json({
            error: 'Access denied to this project',
          });
        }
      }
    }

    // Apply filters for project-specific documents
    const whereClause = buildFilters({ projectId: projectId as string });

    const [documents, totalCount] = await Promise.all([
      prisma.document.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
        include: {
          project: {
            select: {
              id: true,
              title: true,
            },
          },
          uploader: {
            select: {
              id: true,
              fullName: true,
            },
          },
        },
      }),
      prisma.document.count({
        where: whereClause,
      }),
    ]);

    const totalPages = Math.ceil(totalCount / limitNum);

    res.json({
      message: 'Documents retrieved successfully',
      documents,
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
    console.error('Get documents error:', error);
    res.status(500).json({
      error: 'Failed to retrieve documents',
    });
  }
};

/** Members of the project and admins; the library is open to everyone, minus what is for lecturers. */
const canRead = (
  user: { userId: string; role: string },
  {
    accessLevel,
    project,
  }: {
    accessLevel: AccessLevel;
    project: {
      isSystemProject: boolean;
      lecturerId: string;
      students: { studentId: string }[];
    };
  },
) =>
  user.role === 'ADMIN' ||
  (user.role === 'LECTURER'
    ? project.isSystemProject || project.lecturerId === user.userId
    : accessLevel !== 'LECTURER' &&
      (project.isSystemProject ||
        project.students.some(({ studentId }) => studentId === user.userId)));

/** The same rule for lists */
const visibleTo = (role: string): Prisma.DocumentWhereInput =>
  role === 'STUDENT' ? { accessLevel: { not: 'LECTURER' } } : {};

/**
 * Get document by ID
 */
export const getDocumentById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            title: true,
            lecturerId: true,
            isSystemProject: true,
            students: {
              select: {
                studentId: true,
              },
            },
          },
        },
        uploader: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    if (!document) {
      return res.status(404).json({
        error: 'Document not found',
      });
    }

    if (!canRead(req.user!, document)) {
      return res.status(403).json({
        error: 'Access denied to this document',
      });
    }

    res.json({
      message: 'Document retrieved successfully',
      document,
    });
  } catch (error) {
    console.error('Get document by ID error:', error);
    res.status(500).json({
      error: 'Failed to retrieve document',
    });
  }
};

/**
 * Download the file of a document
 */
export const downloadDocument = async (req: Request, res: Response) => {
  const document = await prisma.document.findUnique({
    where: { id: req.params.id },
    include: {
      project: {
        select: {
          isSystemProject: true,
          lecturerId: true,
          students: { select: { studentId: true } },
        },
      },
    },
  });
  if (!document) {
    return res.status(404).json({ error: 'Document not found' });
  }
  if (!canRead(req.user!, document)) {
    return res.status(403).json({ error: 'Access denied to this document' });
  }
  sendStoredFile(res, document);
};

/**
 * Update document
 */
export const updateDocument = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { description, status } = req.body;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if document exists
    const existingDocument = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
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

    if (!existingDocument) {
      return res.status(404).json({
        error: 'Document not found',
      });
    }

    // Check permissions
    if (userRole === 'STUDENT') {
      const isStudentInProject = existingDocument.project.students.some(
        (ps: any) => ps.studentId === userId,
      );
      if (!isStudentInProject) {
        return res.status(403).json({
          error: 'Access denied to this document',
        });
      }
    }

    if (userRole === 'LECTURER' && existingDocument.project.lecturerId !== userId) {
      return res.status(403).json({
        error: 'Access denied to this document',
      });
    }

    // Prepare update data
    const updateData: any = { updatedAt: new Date() };
    if (description !== undefined) {
      updateData.description = description || null;
    }
    if (status !== undefined) {
      updateData.status = status;
    }

    const updatedDocument = await prisma.document.update({
      where: { id },
      data: updateData,
      include: {
        project: {
          select: {
            id: true,
            title: true,
          },
        },
        uploader: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    if (
      status !== undefined &&
      status !== existingDocument.status &&
      status !== 'PENDING' &&
      existingDocument.uploadedBy !== userId
    ) {
      await createNotificationsForUsers([existingDocument.uploadedBy], {
        projectId: existingDocument.project.id,
        type: 'DOCUMENT_UPLOADED',
        title: status === 'APPROVED' ? 'Tài liệu đã được duyệt' : 'Tài liệu bị từ chối',
        message: `Tài liệu "${existingDocument.fileName}" ${status === 'APPROVED' ? 'đã được duyệt' : 'bị từ chối'}`,
      });
    }

    res.json({
      message: 'Document updated successfully',
      document: updatedDocument,
    });
  } catch (error) {
    console.error('Update document error:', error);
    res.status(500).json({
      error: 'Failed to update document',
    });
  }
};

/**
 * Delete document
 */
export const deleteDocument = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Check if document exists
    const existingDocument = await prisma.document.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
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

    if (!existingDocument) {
      return res.status(404).json({
        error: 'Document not found',
      });
    }

    // Check permissions
    if (userRole === 'STUDENT') {
      const isStudentInProject = existingDocument.project.students.some(
        (ps: any) => ps.studentId === userId,
      );
      if (!isStudentInProject) {
        return res.status(403).json({
          error: 'Access denied to this document',
        });
      }
    }

    if (userRole === 'LECTURER' && existingDocument.project.lecturerId !== userId) {
      return res.status(403).json({
        error: 'Access denied to this document',
      });
    }

    await prisma.document.delete({
      where: { id },
    });
    await removeFiles([existingDocument.fileUrl]);

    res.json({
      message: 'Document deleted successfully',
    });
  } catch (error) {
    console.error('Delete document error:', error);
    res.status(500).json({
      error: 'Failed to delete document',
    });
  }
};

/**
 * Update document index status (for AI service)
 */
export const updateIndexStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { indexStatus, chunkCount, errorMessage } = req.body;

    const document = await prisma.document.update({
      where: { id },
      data: {
        indexStatus,
        chunkCount,
        errorMessage,
        indexedAt: ['PROCESSING', 'INDEXED'].includes(indexStatus) ? new Date() : null,
      },
    });

    res.json({
      message: 'Document index status updated successfully',
      document,
    });
  } catch (error) {
    console.error('Update index status error:', error);
    res.status(500).json({
      error: 'Failed to update index status',
    });
  }
};

/**
 * Get document statistics by category
 */
export const getDocumentStats = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.query;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Build base where clause
    const whereClause: any = visibleTo(userRole);

    if (projectId) {
      // Check if project exists and user has access
      const project = await prisma.project.findUnique({
        where: { id: projectId as string },
        select: {
          id: true,
          title: true,
          lecturerId: true,
          isSystemProject: true,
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
      if (userRole !== 'ADMIN') {
        if (!project.isSystemProject) {
          if (userRole === 'STUDENT') {
            const isStudentInProject = project.students.some((ps: any) => ps.studentId === userId);
            if (!isStudentInProject) {
              return res.status(403).json({
                error: 'Access denied to this project',
              });
            }
          }

          if (userRole === 'LECTURER' && project.lecturerId !== userId) {
            return res.status(403).json({
              error: 'Access denied to this project',
            });
          }
        }
      }

      whereClause.projectId = projectId as string;
    } else if (userRole !== 'ADMIN') {
      // The same documents as the list; the library has its own page
      whereClause.project =
        userRole === 'STUDENT'
          ? { students: { some: { studentId: userId } } }
          : { lecturerId: userId };
    }

    // Get statistics by category
    const stats = await prisma.document.groupBy({
      by: ['category'],
      where: whereClause,
      _count: {
        id: true,
      },
    });

    // Get total count
    const totalCount = await prisma.document.count({
      where: whereClause,
    });

    // Format stats
    const categoryStats = stats.map((stat) => ({
      category: stat.category,
      count: stat._count.id,
    }));

    // Add missing categories with 0 count
    const allCategories = ['PROJECT', 'REFERENCE', 'TEMPLATE', 'GUIDELINE', 'SYSTEM'];
    const completeStats = allCategories.map((category) => {
      const existingStat = categoryStats.find((stat) => stat.category === category);
      return {
        category,
        count: existingStat ? existingStat.count : 0,
      };
    });

    res.json({
      totalCount,
      categoryStats: completeStats,
    });
  } catch (error) {
    console.error('Get document stats error:', error);
    res.status(500).json({
      error: 'Failed to get document statistics',
    });
  }
};
