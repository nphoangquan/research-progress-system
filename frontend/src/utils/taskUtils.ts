/**
 * Utility functions for task-related operations
 */

/** The one place that names a task's status; projects and documents have their own words */
const taskStatusLabels = {
  TODO: 'Chưa bắt đầu',
  IN_PROGRESS: 'Đang làm',
  REVIEW: 'Chờ chấm',
  COMPLETED: 'Đã duyệt',
};

export const translateTaskStatus = (status: string) =>
  taskStatusLabels[status as keyof typeof taskStatusLabels] || status;

/** Shaped like the options of a SelectDropdown */
export const TASK_STATUSES = Object.entries(taskStatusLabels).map(([id, fullName]) => ({
  id,
  fullName,
}));

export const formatDateTime = (dateString: string): string => {
  return new Date(dateString).toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

// Due dates are calendar days: the whole day counts, in the viewer's time zone
export const getDueDateEnd = (dueDate: string): Date => {
  const [year, month, day] = dueDate.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day, 23, 59, 59, 999);
};

export const isOverdue = (dueDate: string | null, status: string): boolean => {
  if (!dueDate || status === 'COMPLETED') return false;
  return getDueDateEnd(dueDate) < new Date();
};

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

/** Calendar days left until the due date; negative once it has passed */
export const daysUntilDue = (dueDate: string): number =>
  dayNumber(getDueDateEnd(dueDate)) - dayNumber(new Date());

/** Days a hand-in came after the due date, 0 when in time. A new round of reviewed work is not late */
export const getDaysLate = (
  submissions: { submittedAt: string; approved: boolean | null }[], // Newest first
  index: number,
  dueDate: string | null,
): number => {
  const isNewRound = typeof submissions[index + 1]?.approved === 'boolean';
  if (!dueDate || isNewRound) return 0;
  const submittedOn = dayNumber(new Date(submissions[index].submittedAt));
  return Math.max(0, submittedOn - dayNumber(getDueDateEnd(dueDate)));
};

/** Calendar days since a moment in time */
export const daysSince = (timestamp: string): number =>
  dayNumber(new Date()) - dayNumber(new Date(timestamp));

/** dd/mm/yyyy */
export const formatDay = (date: Date): string =>
  [date.getDate(), date.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('/') +
  `/${date.getFullYear()}`;

export const formatDue = (dueDate: string): string => {
  const days = daysUntilDue(dueDate);
  if (days < 0) return `Trễ ${-days} ngày`;
  if (days === 0) return 'Hạn hôm nay';
  if (days === 1) return 'Hạn ngày mai';
  const due = getDueDateEnd(dueDate);
  if (days > 7) return `Hạn ${formatDay(due)}`;
  return `${due.toLocaleDateString('vi-VN', { weekday: 'long' })}, ${formatDay(due).slice(0, 5)}`;
};

/** Due date text for a task; only work that can still run late is marked as urgent */
export const getDue = (task: {
  dueDate: string | null;
  submittedAt: string | null;
  status?: string;
}): { when?: string; tone?: 'late' | 'soon' } => {
  if (!task.dueDate) return {};
  if (task.submittedAt || task.status === 'REVIEW' || task.status === 'COMPLETED') {
    return { when: `Hạn ${formatDay(getDueDateEnd(task.dueDate))}` };
  }
  const days = daysUntilDue(task.dueDate);
  return {
    when: formatDue(task.dueDate),
    tone: days < 0 ? 'late' : days <= 1 ? 'soon' : undefined,
  };
};

export const formatDaysAgo = (timestamp: string): string => {
  const days = daysSince(timestamp);
  if (days <= 0) return 'hôm nay';
  return days === 1 ? 'hôm qua' : `${days} ngày trước`;
};

/** Minutes and hours for today, then days, then the date */
export const formatTimeAgo = (timestamp: string): string => {
  const minutes = Math.floor((Date.now() - new Date(timestamp).getTime()) / 60_000);
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const days = daysSince(timestamp);
  if (days === 0) return `${Math.floor(minutes / 60)} giờ trước`;
  return days < 7 ? formatDaysAgo(timestamp) : formatDay(new Date(timestamp));
};

/** 13035 -> 13.035 */
export const formatNumber = (value: number): string => value.toLocaleString('vi-VN');

export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
};
