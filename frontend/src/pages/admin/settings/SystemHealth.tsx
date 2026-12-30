import { useQuery } from '@tanstack/react-query';
import api from '../../../lib/axios';
import { LoadError, LoadingRows } from '../../../components/ui/Page';

interface SystemHealthData {
  database: { status: string; latency?: number; error?: string };
  storage: { status: string };
  email: { status: string };
  uptime: number;
  memory: { used: number; total: number };
  activeUsers: number;
  recentErrors: number;
}

const formatUptime = (seconds: number) => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days
    ? `${days} ngày ${hours} giờ`
    : hours
      ? `${hours} giờ ${minutes} phút`
      : `${minutes} phút`;
};

function Status({ status }: { status: string }) {
  if (status === 'ok') return <span className="st done">Hoạt động</span>;
  if (status === 'not_configured') return <span className="st wait">Chưa cấu hình</span>;
  return <span className="st late">Đang lỗi</span>;
}

export default function SystemHealth() {
  const { data, isError, isFetching, refetch } = useQuery<SystemHealthData>({
    queryKey: ['admin-settings-health'],
    queryFn: async () => (await api.get('/admin/settings/health')).data,
    refetchInterval: 30000,
  });

  if (isError && !data) return <LoadError what="trạng thái hệ thống" onRetry={refetch} />;
  if (!data) return <LoadingRows what="trạng thái hệ thống" />;

  return (
    <div className="space-y-10">
      <dl className="figures">
        <div>
          <dt>Chạy liên tục</dt>
          <dd>{formatUptime(data.uptime)}</dd>
          <dd>kể từ lần khởi động gần nhất</dd>
        </div>
        <div>
          <dt>Bộ nhớ</dt>
          <dd>{data.memory.used} MB</dd>
          <dd>trên {data.memory.total} MB đã cấp</dd>
        </div>
        <div>
          <dt>Người đang dùng</dt>
          <dd>{data.activeUsers}</dd>
          <dd>trong 30 phút qua</dd>
        </div>
        <div>
          <dt>Lỗi mới</dt>
          <dd className={data.recentErrors > 0 ? 'text-error-700' : ''}>{data.recentErrors}</dd>
          <dd>trong 24 giờ qua</dd>
        </div>
      </dl>

      <section className="card max-w-[720px]">
        <div className="card-header flex items-center justify-between gap-4">
          <h2>Dịch vụ</h2>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="btn-secondary"
          >
            {isFetching ? 'Đang kiểm tra...' : 'Kiểm tra lại'}
          </button>
        </div>
        <ul className="divide-y divide-gray-200 border-y border-gray-200">
          <li className="flex items-center justify-between gap-4 py-3">
            <span>
              Cơ sở dữ liệu
              <span className="block text-sm text-gray-500">
                {data.database.error ??
                  (data.database.latency !== undefined &&
                    `Trả lời trong ${data.database.latency} ms`)}
              </span>
            </span>
            <Status status={data.database.status} />
          </li>
          <li className="flex items-center justify-between gap-4 py-3">
            Nơi lưu tệp <Status status={data.storage.status} />
          </li>
          <li className="flex items-center justify-between gap-4 py-3">
            Gửi email <Status status={data.email.status} />
          </li>
        </ul>
      </section>
    </div>
  );
}
