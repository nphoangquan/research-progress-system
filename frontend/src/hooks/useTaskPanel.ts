import { useSearchParams } from 'react-router-dom';

/** The open task is in the address, so Back closes the panel and a link can open it */
export function useTaskPanel() {
  const [params, setParams] = useSearchParams();

  const set = (taskId: string | null, replace: boolean) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (taskId) next.set('task', taskId);
        else next.delete('task');
        return next;
      },
      { replace, preventScrollReset: true },
    );

  const taskId = params.get('task');
  return {
    taskId,
    // Going from one task to the next is still one step back
    openTask: (id: string) => set(id, taskId !== null),
    closeTask: () => set(null, true),
  };
}
