import { useQuery } from '@tanstack/react-query';
import { useWebSocket } from '../contexts/WebSocketContext';
import api from '../lib/axios';

export function useNotificationCount() {
  const { isConnected } = useWebSocket();
  return useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => {
      const response = await api.get('/notifications/unread-count');
      return response.data.count as number;
    },
    refetchInterval: isConnected ? false : 30000, // The server sends every change, while it can
    staleTime: 10000, // Consider data stale after 10 seconds
  });
}
