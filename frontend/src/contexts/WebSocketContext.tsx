import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { io, Socket } from 'socket.io-client';

interface WebSocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  connectedUsers: string[];
  joinProject: (projectId: string) => void;
  leaveProject: (projectId: string) => void;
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
  const [connectedUsers, setConnectedUsers] = useState<string[]>([]);
  const token = useSyncExternalStore(subscribeToToken, readToken);

  // One connection per login: it closes on logout and never outlives its user
  useEffect(() => {
    if (!token) {
      console.log('No token found, skipping WebSocket initialization');
      return;
    }

    console.log('Initializing WebSocket connection...');

    const rawWs = import.meta.env.VITE_WS_URL as string | undefined;
    const wsBase =
      rawWs != null && String(rawWs).trim() !== '' ? String(rawWs).trim() : window.location.origin;

    const newSocket = io(wsBase, {
      auth: {
        token: token,
      },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    // Connection events
    newSocket.on('connect', () => {
      console.log('WebSocket connected:', newSocket.id);
      setIsConnected(true);
    });

    newSocket.on('disconnect', (reason) => {
      console.log('WebSocket disconnected:', reason);
      setIsConnected(false);
    });

    newSocket.on('connect_error', (error) => {
      console.error('ERROR: WebSocket connection error:', error.message);
      setIsConnected(false);
    });

    // User presence events
    newSocket.on('user-online', (data) => {
      console.log('User online:', data.userId);
      setConnectedUsers((prev) => {
        if (!prev.includes(data.userId)) {
          return [...prev, data.userId];
        }
        return prev;
      });
    });

    newSocket.on('user-offline', (data) => {
      console.log('User offline:', data.userId);
      setConnectedUsers((prev) => prev.filter((id) => id !== data.userId));
    });

    setSocket(newSocket);

    // Cleanup on unmount
    return () => {
      console.log('Cleaning up WebSocket connection...');
      newSocket.removeAllListeners();
      newSocket.close();
      setSocket(null);
      setIsConnected(false);
      setConnectedUsers([]);
    };
  }, [token]);

  const joinProject = useCallback(
    (projectId: string) => {
      if (socket && isConnected) {
        socket.emit('join-project', projectId);
        console.log(`Joined project room: ${projectId}`);
      }
    },
    [socket, isConnected],
  );

  const leaveProject = useCallback(
    (projectId: string) => {
      if (socket && isConnected) {
        socket.emit('leave-project', projectId);
        console.log(`Left project room: ${projectId}`);
      }
    },
    [socket, isConnected],
  );

  const value: WebSocketContextType = useMemo(
    () => ({
      socket,
      isConnected,
      connectedUsers,
      joinProject,
      leaveProject,
    }),
    [socket, isConnected, connectedUsers, joinProject, leaveProject],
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
