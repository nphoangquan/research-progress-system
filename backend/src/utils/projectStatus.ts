import { ProjectStatus } from '@prisma/client';

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  NOT_STARTED: 'Chưa bắt đầu',
  IN_PROGRESS: 'Đang thực hiện',
  UNDER_REVIEW: 'Đang xem xét',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  ARCHIVED: 'Đã lưu trữ',
};

export const CLOSED_PROJECT_STATUSES: ProjectStatus[] = ['COMPLETED', 'CANCELLED', 'ARCHIVED'];
export const isProjectClosed = (status: ProjectStatus) => CLOSED_PROJECT_STATUSES.includes(status);
export const PROJECT_CLOSED_ERROR =
  'Dự án đã đóng. Giảng viên cần mở lại dự án trước khi thay đổi nhiệm vụ';
