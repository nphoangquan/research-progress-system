import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { io, Socket } from 'socket.io-client';
import api from '../lib/axios';
import { queryClient } from '../lib/queryClient';

interface WebSocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  /** How many times the connection came back: what happened in between has to be loaded again */
  reconnects: number;
}

const subscribeToToken = (onChange: () => void) => {
  window.addEventListener('auth-changed', onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener('auth-changed', onChange);
    window.removeEventListener('storage', onChange);
  };
};
const readToken = () => localStorage.getItem('token');

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

interface WebSocketProviderProps {
  children: ReactNode;
}

export const WebSocketProvider: React.FC<WebSocketProviderProps> = ({ children }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [reconnects, setReconnects] = useState(0);
  const token = useSyncExternalStore(subscribeToToken, readToken);

  // One connection per login: it closes on logout and never outlives its user
  useEffect(() => {
    if (!token) return;

    const rawWs = import.meta.env.VITE_WS_URL as string | undefined;
    const wsBase =
      rawWs != null && String(rawWs).trim() !== '' ? String(rawWs).trim() : window.location.origin;

    const newSocket = io(wsBase, {
      auth: {
        token: token,
      },
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
    });
    const { common } = api.defaults.headers;
    let isFirst = true;

    newSocket.on('connect', () => {
      setIsConnected(true);
      // The server leaves this tab out of the events about its own changes
      common['X-Socket-Id'] = newSocket.id;
      if (!isFirst) {
        setReconnects((count) => count + 1);
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }
      isFirst = false;
    });

    newSocket.on('disconnect', () => {
      setIsConnected(false);
      delete common['X-Socket-Id'];
    });

    newSocket.on('connect_error', (error) => {
      console.error('ERROR: WebSocket connection error:', error.message);
      setIsConnected(false);
    });

    // The bell, on every page; the list is loaded again only where it is open
    newSocket.on('notification-count', ({ count }: { count: number }) => {
      const countKey = ['notifications', 'unread-count'];
      void queryClient.cancelQueries({ queryKey: countKey }); // An older answer must not win
      queryClient.setQueryData(countKey, count);
      void queryClient.invalidateQueries({
        queryKey: ['notifications'],
        predicate: ({ queryKey }) => queryKey[1] !== 'unread-count',
      });
    });

    setSocket(newSocket);

    // Cleanup on unmount
    return () => {
      newSocket.removeAllListeners();
      newSocket.close();
      delete common['X-Socket-Id'];
      setSocket(null);
      setIsConnected(false);
    };
  }, [token]);

  const value: WebSocketContextType = useMemo(
    () => ({ socket, isConnected, reconnects }),
    [socket, isConnected, reconnects],
  );

  return <WebSocketContext.Provider value={value}>{children}</WebSocketContext.Provider>;
};

export const useWebSocket = (): WebSocketContextType => {
  const context = useContext(WebSocketContext);
  if (context === undefined) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
};

export default WebSocketContext;
