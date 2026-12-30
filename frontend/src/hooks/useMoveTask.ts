import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { askConfirm } from '../components/ui/Confirm';
import api from '../lib/axios';
import { refreshTask } from '../lib/queryClient';
import type { User } from '../types/auth';
import { getErrorMessage } from '../utils/errorUtils';
import { isProjectClosed } from '../utils/taskAccess';
import { TASK_STATUSES, translateTaskStatus } from '../utils/taskUtils';

/**
 * Where this user may move a task by hand. Students hand in and lecturers review for the rest;
 * the server checks the same rule again
 */
export const getMoves = (
  task: { status: string; assignee: { id: string }; project?: { status?: string } },
  user: Pick<User, 'id' | 'role'> | null,
) => {
  if (isProjectClosed(task)) return [];
  const others = TASK_STATUSES.filter(({ id }) => id !== task.status);
  if (user?.role !== 'STUDENT') return others;
  const open = ['TODO', 'IN_PROGRESS'];
  return task.assignee.id === user.id && open.includes(task.status)
    ? others.filter(({ id }) => open.includes(id))
    : [];
};

/** Asks, then changes the status of a task */
export function useMoveTask() {
  const mutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.put(`/tasks/${id}`, { status }),
    onSuccess: (_, { id, status }) => {
      refreshTask(id);
      toast.success(`Đã chuyển sang ${translateTaskStatus(status)}`);
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không đổi được trạng thái')),
  });

  const move = async (task: { id: string; title: string; status: string }, status: string) => {
    const isSure = await askConfirm({
      title: `Chuyển sang ${translateTaskStatus(status)}?`,
      text: `${task.title} đang ở ${translateTaskStatus(task.status)}.${
        status === 'COMPLETED' ? ' Việc được tính là đã duyệt, không kèm điểm.' : ''
      }`,
      action: 'Đổi trạng thái',
    });
    if (isSure) mutation.mutate({ id: task.id, status });
  };

  return { move, isMoving: mutation.isPending, movedId: mutation.data && mutation.variables.id };
}
