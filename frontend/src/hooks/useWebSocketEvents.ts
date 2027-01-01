import { useEffect, useRef } from 'react';
import { toast } from 'react-hot-toast';
import { useWebSocket } from '../contexts/WebSocketContext';
import { queryClient, refreshTask } from '../lib/queryClient';

const refreshComments = (taskId?: string) =>
  queryClient.invalidateQueries({ queryKey: ['task-comments', taskId].filter(Boolean) });

/** Keeps the tasks and comments on a page current while other people work on them */
export const useWebSocketEvents = () => {
  const { socket, reconnects } = useWebSocket();

  useEffect(() => {
    if (!socket) return;

    const handlers = {
      'task-created': () => {
        refreshTask();
        toast.success('Có nhiệm vụ mới', { duration: 3000 });
      },
      'task-updated': ({ taskId, changed }: { taskId: string; changed: string[] }) => {
        refreshTask(taskId);
        if (changed.length === 0) return;
        toast.success(
          changed.includes('status')
            ? 'Trạng thái nhiệm vụ đã thay đổi'
            : 'Nhiệm vụ đã được cập nhật',
          { duration: 3000 },
        );
      },
      'task-deleted': ({ taskId }: { taskId: string }) => {
        refreshTask(taskId);
        toast.success('Một nhiệm vụ đã bị xóa', { duration: 3000 });
      },
      'comments-changed': ({ taskId }: { taskId: string }) => void refreshComments(taskId),
    };
    for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler);
    return () => {
      for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler);
    };
  }, [socket]);

  // Events sent while the connection was down never arrive
  const seen = useRef(reconnects);
  useEffect(() => {
    if (seen.current === reconnects) return;
    seen.current = reconnects;
    refreshTask();
    void queryClient.invalidateQueries({ queryKey: ['task'] });
    void refreshComments();
  }, [reconnects]);
};
