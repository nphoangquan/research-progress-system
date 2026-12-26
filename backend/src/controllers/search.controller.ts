/**
 * API tìm kiếm toàn cục: kết hợp tìm theo từ và theo nghĩa, xem services/search.service.ts.
 */
import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { hybridSearch, SEARCH_TYPES, SearchHit } from '../services/search.service';
import logger from '../utils/logger';
import { makeSnippet, matchedWords } from '../utils/searchText';

const prisma = new PrismaClient();

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 200;

/**
 * GET /api/search — tìm project, task, document theo query, trong phạm vi người dùng được xem.
 */
export const globalSearch = async (req: Request, res: Response) => {
  try {
    const { q, types, status, priority, dateRange } = req.query;

    if (!q || typeof q !== 'string' || !q.trim()) {
      return res.status(400).json({
        error: 'Search query is required',
      });
    }

    const query = q.trim().slice(0, MAX_QUERY_LENGTH);
    const requested = types ? String(types).split(',') : SEARCH_TYPES;
    const searchTypes = SEARCH_TYPES.filter((type) => requested.includes(type));
    if (searchTypes.length === 0) {
      return res.status(400).json({
        error: 'Invalid search types',
      });
    }

    const { hits, words, semantic } = await hybridSearch(prisma, {
      query,
      userId: req.user!.userId,
      role: req.user!.role,
      types: searchTypes,
      status: status ? String(status) : undefined,
      priority: priority ? String(priority) : undefined,
      from: buildDateFilter(dateRange as string)?.gte,
    });

    const results = await loadResults(hits.slice(0, MAX_RESULTS), words);

    res.json({
      message: 'Search completed successfully',
      query,
      results,
      total: hits.length,
      semanticSearchEnabled: semantic,
    });
  } catch (error) {
    logger.error('Global search error:', error);
    res.status(500).json({
      error: 'Search failed. Please try again.',
    });
  }
};

/** Lấy dữ liệu hiển thị và đoạn văn khớp, giữ nguyên thứ tự xếp hạng. */
async function loadResults(hits: SearchHit[], words: string[]) {
  const idsOf = (type: SearchHit['type']) => ({
    id: { in: hits.filter((hit) => hit.type === type).map((hit) => hit.id) },
  });
  const common = {
    id: true,
    status: true,
    createdAt: true,
    updatedAt: true,
  } as const;

  const [entries, projects, tasks, documents] = await Promise.all([
    prisma.searchEntry.findMany({
      where: { id: { in: hits.map((hit) => hit.entryId) } },
      select: { id: true, title: true, body: true, position: true },
    }),
    prisma.project.findMany({
      where: idsOf('project'),
      select: { ...common, title: true, lecturer: { select: { fullName: true } } },
    }),
    prisma.task.findMany({
      where: idsOf('task'),
      select: {
        ...common,
        title: true,
        priority: true,
        project: { select: { title: true } },
        assignee: { select: { fullName: true } },
      },
    }),
    prisma.document.findMany({
      where: idsOf('document'),
      select: {
        ...common,
        fileName: true,
        project: { select: { title: true } },
        uploader: { select: { fullName: true } },
      },
    }),
  ]);

  const rows = [
    ...projects.map(({ lecturer, ...project }) => ({
      ...project,
      type: 'project' as const,
      lecturer: lecturer.fullName,
    })),
    ...tasks.map(({ project, assignee, ...task }) => ({
      ...task,
      type: 'task' as const,
      projectTitle: project.title,
      assignee: assignee?.fullName,
    })),
    ...documents.map(({ project, uploader, fileName, ...document }) => ({
      ...document,
      type: 'document' as const,
      title: fileName,
      projectTitle: project.title,
      uploader: uploader?.fullName,
    })),
  ];
  return hits.flatMap((hit) => {
    const row = rows.find(({ id, type }) => id === hit.id && type === hit.type);
    const entry = entries.find(({ id }) => id === hit.entryId);
    // Deleted between ranking and loading
    if (!row || !entry) return [];
    const matches = matchedWords(`${entry.title} ${entry.body}`, words);
    return [
      {
        ...row,
        snippet: makeSnippet(entry.body, matches),
        /** Khớp trong nội dung tệp, không phải mô tả. */
        inContent: entry.position > 0,
        matches,
      },
    ];
  });
}

/**
 * Build date filter from date range string
 */
function buildDateFilter(dateRange?: string): any {
  if (!dateRange) return undefined;

  const now = new Date();
  let startDate: Date;

  switch (dateRange) {
    case 'today':
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      break;
    case 'this_week':
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case 'this_month':
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      break;
    case 'this_year':
      startDate = new Date(now.getFullYear(), 0, 1);
      break;
    default:
      return undefined;
  }

  return { gte: startDate };
}

/**
 * GET /api/search/suggestions — gợi ý nhanh từ tiêu đề project gần đây (theo quyền user).
 */
export const getSearchSuggestions = async (req: Request, res: Response) => {
  try {
    const currentUserId = req.user!.userId;
    const currentUserRole = req.user!.role;

    const suggestions: any[] = [];

    // Get recent project titles as suggestions
    const projectWhere: any = {};
    if (currentUserRole === 'STUDENT') {
      projectWhere.students = {
        some: {
          studentId: currentUserId,
        },
      };
    } else if (currentUserRole === 'LECTURER') {
      projectWhere.lecturerId = currentUserId;
    }

    const recentProjects = await prisma.project.findMany({
      where: projectWhere,
      select: {
        title: true,
      },
      take: 5,
      orderBy: { updatedAt: 'desc' },
    });

    const projectSuggestions = recentProjects.map((project, index) => ({
      id: `project-${index}`,
      text: project.title,
      type: 'suggestion',
    }));

    suggestions.push(...projectSuggestions);

    res.json({
      message: 'Search suggestions retrieved successfully',
      suggestions: suggestions.slice(0, 10),
    });
  } catch (error) {
    logger.error('Get search suggestions error:', error);
    res.status(500).json({
      error: 'Failed to retrieve search suggestions',
    });
  }
};
