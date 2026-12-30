import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useWebSocket } from '../contexts/WebSocketContext';
import { queryClient } from '../lib/queryClient';

/** Only speaks up when live updates stopped; the first seconds of connecting are normal */
export default function ConnectionStatus() {
  const { isConnected } = useWebSocket();
  const [isLost, setIsLost] = useState(false);

  useEffect(() => {
    if (isConnected) return setIsLost(false);
    const timer = setTimeout(() => setIsLost(true), 3000);
    return () => clearTimeout(timer);
  }, [isConnected]);

  return (
    <span role="status">
      {isLost && (
        <button
          type="button"
          title="Trang vẫn dùng được nhưng không tự cập nhật. Bấm để tải lại số liệu."
          onClick={() => void queryClient.invalidateQueries()}
          className="flex h-9 items-center gap-2 rounded-lg bg-warning-100 px-2.5 text-sm font-medium text-warning-800"
        >
          <RefreshCw aria-hidden className="h-4 w-4" />
          <span className="sr-only xl:not-sr-only">Tải lại</span>
          <span className="sr-only">Mất kết nối trực tiếp, trang không tự cập nhật</span>
        </button>
      )}
    </span>
  );
}
