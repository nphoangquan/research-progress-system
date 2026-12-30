import type { documentCategoryLabels, documentStatusLabels } from '../pages/analytics/utils';

export interface DocumentData {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  description?: string | null;
  category: keyof typeof documentCategoryLabels;
  accessLevel: 'RESTRICTED' | 'STUDENT' | 'LECTURER' | 'PUBLIC';
  status: keyof typeof documentStatusLabels;
  indexStatus: 'PENDING' | 'PROCESSING' | 'INDEXED' | 'FAILED';
  createdAt: string;
  project: { id: string; title: string };
  uploader?: { id: string; fullName: string };
}
