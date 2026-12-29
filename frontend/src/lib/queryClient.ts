import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    // No staleTime: other people hand in and review meanwhile, so opening a page checks again.
    // No retry for mutations: sending a write twice can save it twice.
    queries: {
      gcTime: 10 * 60 * 1000, // 10 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/** After a hand-in, a review or a new due date: everywhere this task shows up */
export const refreshTask = (taskId?: string) => {
  for (const queryKey of [['task', taskId], ['tasks'], ['project'], ['projects']]) {
    void queryClient.invalidateQueries({ queryKey });
  }
};
