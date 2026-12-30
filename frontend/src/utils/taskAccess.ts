import type { TaskData } from '../types/task';
import type { User } from '../types/auth';
import { isOverdue } from './taskUtils';

export const isProjectClosed = ({ project }: { project?: { status?: string } }) =>
  ['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(project?.status || '');

/** What this user can do with the task now; the server checks the same rules again */
export const getTaskAccess = (task: TaskData, user: Pick<User, 'id' | 'role'> | null) => {
  const canManageGrade =
    user?.role === 'ADMIN' || (user?.role === 'LECTURER' && task.project.lecturerId === user.id);
  const isLate = isOverdue(task.dueDate, task.status);
  const isOpen = !isProjectClosed(task);
  const sentBack =
    task.submissions.length > 0 && (task.status === 'TODO' || task.status === 'IN_PROGRESS');

  return {
    canManageGrade,
    sentBack,
    canReview: canManageGrade && task.status === 'REVIEW',
    canDecideExtension:
      canManageGrade &&
      isOpen &&
      task.submissions.length === 0 &&
      isLate &&
      task.extensionRequests[0]?.approved === null,
    canSubmit:
      user?.role === 'STUDENT' && task.status !== 'COMPLETED' && isOpen && (sentBack || !isLate),
  };
};
