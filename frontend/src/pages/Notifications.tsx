import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Empty, LoadError, LoadingRows, PageHeader } from '../components/ui/Page';
import Pagination from '../components/ui/Pagination';
import Segmented from '../components/ui/Segmented';
import SelectDropdown from '../components/ui/SelectDropdown';
import { useNotificationCount } from '../hooks/useNotificationCount';
import { useWebSocketEvents } from '../hooks/useWebSocketEvents';
import api from '../lib/axios';
import { getErrorMessage } from '../utils/errorUtils';
import { formatTimeAgo } from '../utils/taskUtils';
import { askConfirm } from '../components/ui/Confirm';

const TYPES = {
  TASK_ASSIGNED: 'Giao nhiệm vụ',
  TASK_COMPLETED: 'Nhiệm vụ đã duyệt',
  DOCUMENT_UPLOADED: 'Tài liệu mới',
  PROJECT_STATUS_CHANGED: 'Trạng thái dự án',
  DEADLINE_APPROACHING: 'Sắp tới hạn',
  COMMENT_ADDED: 'Bình luận mới',
  TASK_GRADED: 'Chấm điểm',
  TASK_GRADE_UPDATED: 'Sửa điểm',
};

const READ = [
  { value: '', label: 'Tất cả' },
  { value: 'false', label: 'Chưa đọc' },
  { value: 'true', label: 'Đã đọc' },
];

interface Notification {
  id: string;
  type: keyof typeof TYPES;
  title: string;
  message: string;
  isRead: boolean;
  projectId: string | null;
  project: { id: string; title: string } | null;
  createdAt: string;
}

const PAGE_SIZE = 20;

export default function Notifications() {
  const queryClient = useQueryClient();
  const [isRead, setIsRead] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const { data: unreadCount = 0 } = useNotificationCount();

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });

  useWebSocketEvents({
    onNotification: refresh,
    onNotificationCount: (count: number) => {
      queryClient.setQueryData(['notifications', 'unread-count'], count);
    },
  });

  const { data, isError, refetch } = useQuery<{
    notifications: Notification[];
    pagination: { totalPages: number; total: number };
  }>({
    queryKey: ['notifications', { isRead, type }, page],
    queryFn: async () =>
      (
        await api.get('/notifications', {
          params: {
            page,
            limit: PAGE_SIZE,
            ...(isRead && { isRead }),
            ...(type && { type }),
          },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

  // One request, then the list and the number on the bell again
  const change = useMutation({
    mutationFn: ({ method, path }: { method: 'patch' | 'delete'; path: string; done?: string }) =>
      api[method](`/notifications/${path}`),
    onSuccess: (_, { method, path, done }) => {
      // The last one on a page leaves nothing there
      if (method === 'delete' && notifications.length === 1) setPage(Math.max(1, page - 1));
      if (path === 'read') setPage(1);
      refresh();
      if (done) toast.success(done);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const notifications = data?.notifications ?? [];

  return (
    <>
      <PageHeader
        title="Thông báo"
        subtitle={unreadCount > 0 ? `${unreadCount} thông báo chưa đọc` : 'Bạn đã đọc hết.'}
      >
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() =>
              change.mutate({
                method: 'patch',
                path: 'read-all',
                done: 'Đã đánh dấu tất cả là đã đọc',
              })
            }
            disabled={change.isPending}
            className="btn-secondary"
          >
            Đánh dấu đã đọc hết
          </button>
        )}
        {notifications.some((notification) => notification.isRead) && (
          <button
            type="button"
            onClick={async () => {
              const isSure = await askConfirm({
                title: 'Xóa mọi thông báo đã đọc?',
                text: 'Thông báo chưa đọc được giữ lại.',
                action: 'Xóa đã đọc',
                danger: true,
              });
              if (isSure)
                change.mutate({
                  method: 'delete',
                  path: 'read',
                  done: 'Đã xóa các thông báo đã đọc',
                });
            }}
            disabled={change.isPending}
            className="btn-secondary"
          >
            Xóa thông báo đã đọc
          </button>
        )}
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Trạng thái"
          options={READ}
          value={isRead}
          onChange={(value) => {
            setIsRead(value);
            setPage(1);
          }}
        />
        <div className="w-full sm:w-60">
          <SelectDropdown
            label="Loại thông báo"
            hideLabel
            options={[
              { id: '', fullName: 'Mọi loại' },
              ...Object.entries(TYPES).map(([id, fullName]) => ({ id, fullName })),
            ]}
            value={type}
            onChange={(value) => {
              setType(value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {isError && !data ? (
        <LoadError what="thông báo" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="thông báo" />
      ) : notifications.length === 0 ? (
        <Empty text={isRead || type ? 'Không có thông báo nào khớp.' : 'Chưa có thông báo nào.'} />
      ) : (
        <>
          <ul className="border-t border-gray-200">
            {notifications.map((notification) => {
              const { id, title, message, project, projectId, createdAt } = notification;
              const markRead = () => change.mutate({ method: 'patch', path: `${id}/read` });
              const heading = `text-left ${notification.isRead ? '' : 'font-semibold'}`;
              return (
                <li key={id} className="flex gap-3 border-b border-gray-200 py-3">
                  <span
                    className={`mt-2 h-2 w-2 shrink-0 rounded-full ${notification.isRead ? '' : 'bg-gray-900'}`}
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words">
                      {!notification.isRead && <span className="sr-only">Chưa đọc: </span>}
                      {projectId ? (
                        <Link
                          to={`/projects/${projectId}`}
                          onClick={() => !notification.isRead && markRead()}
                          className={`hv ${heading}`}
                        >
                          {title}
                        </Link>
                      ) : (
                        <span className={heading}>{title}</span>
                      )}
                    </h2>
                    <p className="break-words text-gray-600">{message}</p>
                    <p className="mt-0.5 text-sm text-gray-500">
                      {[formatTimeAgo(createdAt), TYPES[notification.type], project?.title]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                  {!notification.isRead && (
                    <button
                      type="button"
                      onClick={markRead}
                      disabled={change.isPending}
                      aria-label={`Đánh dấu đã đọc: ${title}`}
                      title="Đánh dấu đã đọc"
                      className="iconbtn"
                    >
                      <Check aria-hidden className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      change.mutate({ method: 'delete', path: id, done: 'Đã xóa thông báo' })
                    }
                    disabled={change.isPending}
                    aria-label={`Xóa: ${title}`}
                    title="Xóa"
                    className="iconbtn hover:text-error-700"
                  >
                    <Trash2 aria-hidden className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
          <Pagination
            currentPage={page}
            totalPages={data.pagination.totalPages}
            totalCount={data.pagination.total}
            limit={PAGE_SIZE}
            onPageChange={setPage}
            className="mt-6"
          />
        </>
      )}
    </>
  );
}
