import { queryOptions } from '@tanstack/react-query';
import api from './axios';
import type { Project } from '../types/project';

export type ProjectName = Pick<Project, 'id' | 'title' | 'status' | 'progress'> & {
  lecturer: { fullName: string };
};

/** Every project the user can choose, in the short form selectors need */
export const projectNamesQuery = queryOptions({
  queryKey: ['projects', 'names'],
  queryFn: async (): Promise<ProjectName[]> =>
    (await api.get('/projects?view=names')).data.projects,
});
