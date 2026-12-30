import { queryOptions } from '@tanstack/react-query';
import api from './axios';
import type { TaskData } from '../types/task';

/** One task, shared by its page, the side panel and the rows that watch it change */
export const taskQuery = (id: string | null | undefined) =>
  queryOptions({
    queryKey: ['task', id],
    queryFn: async (): Promise<TaskData> => (await api.get(`/tasks/${id}`)).data.task,
    enabled: !!id,
  });
