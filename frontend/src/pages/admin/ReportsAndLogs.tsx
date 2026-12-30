import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDebounce } from 'use-debounce';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';
import { formatDateTime } from '../../utils/taskUtils';
import { Check, Field } from '../../components/ui/Field';
import { Empty, FilterToggle, LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import Pagination from '../../components/ui/Pagination';
import Segmented from '../../components/ui/Segmented';
import SelectDropdown from '../../components/ui/SelectDropdown';
import Table, { type Column } from '../../components/ui/Table';
import { activityTypeLabels } from '../analytics/utils';

type LogType = 'activities' | 'audit' | 'login-attempts' | 'sessions' | 'system';

const TABS: { value: LogType; label: string }[] = [
  { value: 'activities', label: 'Hoạt động' },
  { value: 'audit', label: 'Thay đổi của quản trị' },
  { value: 'login-attempts', label: 'Đăng nhập' },
  { value: 'sessions', label: 'Phiên' },
  { value: 'system', label: 'Hệ thống' },
];

const actionLabels: Record<string, string> = {
  CREATE: 'Tạo',
  UPDATE: 'Cập nhật',
  DELETE: 'Xóa',
  ACTIVATE: 'Kích hoạt',
  DEACTIVATE: 'Vô hiệu hóa',
  RESET_PASSWORD: 'Đặt lại mật khẩu',
};

const entityLabels: Record<string, string> = {
  User: 'Người dùng',
  Project: 'Dự án',
  Task: 'Nhiệm vụ',
  Document: 'Tài liệu',
  SystemSetting: 'Cài đặt hệ thống',
};

const toOptions = (labels: Record<string, string>) => [
  { id: '', fullName: 'Tất cả' },
  ...Object.entries(labels).map(([id, fullName]) => ({ id, fullName })),
];

const time = (value: string) => (
  <span className="whitespace-nowrap">{value ? formatDateTime(value) : 'Không rõ'}</span>
);
const person = (log: any) => log.user?.fullName || log.user?.email || 'Không rõ';

const columns: Record<LogType, Column<any>[]> = {
  activities: [
    { label: 'Thời gian', cell: (log) => time(log.createdAt) },
    { label: 'Người dùng', cell: person },
    { label: 'Việc', cell: (log) => activityTypeLabels[log.type] ?? log.type },
    { label: 'Chi tiết', cell: (log) => log.description },
    { label: 'Dự án', cell: (log) => log.project?.title ?? '–' },
  ],
  audit: [
    { label: 'Thời gian', cell: (log) => time(log.createdAt) },
    { label: 'Người làm', cell: person },
    { label: 'Hành động', cell: (log) => actionLabels[log.action] ?? log.action },
    { label: 'Đối tượng', cell: (log) => entityLabels[log.entityType] ?? log.entityType },
    { label: 'IP', cell: (log) => log.ipAddress ?? '–' },
    {
      label: 'Thay đổi',
      cell: (log) =>
        log.changes ? (
          <details>
            <summary className="cursor-pointer">Xem thay đổi</summary>
            <pre className="mt-2 max-w-md whitespace-pre-wrap text-[13px]">
              {JSON.stringify(log.changes, null, 2)}
            </pre>
          </details>
        ) : (
          '–'
        ),
    },
  ],
  'login-attempts': [
    { label: 'Thời gian', cell: (log) => time(log.failedAt) },
    { label: 'Email', cell: (log) => log.email },
    {
      label: 'Kết quả',
      cell: (log) => (log.success ? 'Thành công' : <span className="st late">Thất bại</span>),
    },
    { label: 'IP', cell: (log) => log.ipAddress ?? '–' },
    {
      label: 'Trình duyệt',
      cell: (log) => <span className="text-[13px] text-gray-600">{log.userAgent ?? '–'}</span>,
    },
  ],
  sessions: [
    { label: 'Người dùng', cell: person },
    { label: 'IP', cell: (log) => log.ipAddress ?? '–' },
    { label: 'Đăng nhập lúc', cell: (log) => time(log.createdAt) },
    { label: 'Dùng gần nhất', cell: (log) => time(log.lastActivityAt) },
    { label: 'Hết hạn', cell: (log) => time(log.expiresAt) },
    {
      label: 'Trạng thái',
      cell: (log) =>
        new Date(log.expiresAt) > new Date() ? 'Còn hạn' : <span className="st">Hết hạn</span>,
    },
  ],
  system: [
    { label: 'Thời gian', cell: (log) => time(log.timestamp) },
    {
      label: 'Mức độ',
      cell: (log) =>
        log.level === 'error' ? (
          <span className="st late">Lỗi</span>
        ) : log.level === 'warn' ? (
          <span className="st wait">Cảnh báo</span>
        ) : (
          <span className="st">{log.level ?? 'info'}</span>
        ),
    },
    { label: 'Nội dung', cell: (log) => <code className="text-[13px]">{log.message}</code> },
  ],
};

const NO_FILTERS = {
  startDate: '',
  endDate: '',
  type: '',
  search: '',
  action: '',
  entityType: '',
  email: '',
  success: '',
  activeOnly: '',
  level: '',
};
type Filters = typeof NO_FILTERS;

const TAB_FILTERS: Record<LogType, (keyof Filters)[]> = {
  activities: ['startDate', 'endDate', 'type', 'search'],
  audit: ['startDate', 'endDate', 'action', 'entityType'],
  'login-attempts': ['startDate', 'endDate', 'email', 'success'],
  sessions: ['startDate', 'endDate', 'activeOnly'],
  system: ['startDate', 'endDate', 'level'],
};

export default function ReportsAndLogs() {
  const [activeTab, setActiveTab] = useState<LogType>('activities');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [debouncedFilters] = useDebounce(filters, 300);
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  const used = TAB_FILTERS[activeTab].filter((key) => filters[key]);

  const params: Record<string, string> = Object.fromEntries(
    TAB_FILTERS[activeTab]
      .filter((key) => debouncedFilters[key])
      .map((key) => [key, debouncedFilters[key]]),
  );
  // Whole days where the reader is, including the last one
  if (params.startDate) params.startDate = new Date(`${params.startDate}T00:00:00`).toISOString();
  if (params.endDate) params.endDate = new Date(`${params.endDate}T23:59:59.999`).toISOString();

  const { data, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ['admin-logs', activeTab, params, page],
    queryFn: async () =>
      (await api.get(`/admin/logs/${activeTab}`, { params: { ...params, page, limit: 50 } })).data,
    placeholderData: (previous, query) => (query?.queryKey[1] === activeTab ? previous : undefined),
  });
  // The log file comes oldest first
  const logs: any[] = activeTab === 'system' ? [...(data?.logs ?? [])].reverse() : data?.logs;

  const changeFilters = (changes: Partial<Filters>) => {
    setFilters((prev) => ({ ...prev, ...changes }));
    setPage(1);
  };

  const handleExport = async () => {
    try {
      const { type: activityType, ...rest } = params;
      const response = await api.get('/admin/logs/export', {
        params: { ...rest, activityType, type: activeTab },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${activeTab}-logs-${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Xuất nhật ký thành công');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Không thể xuất nhật ký'));
    }
  };

  const select = (key: keyof Filters, label: string, labels: Record<string, string>) => (
    <SelectDropdown
      label={label}
      options={toOptions(labels)}
      value={filters[key]}
      onChange={(value) => changeFilters({ [key]: value })}
    />
  );
  const input = (key: keyof Filters, label: string, type = 'text'): ReactNode => (
    <Field label={label}>
      <input
        type={type}
        className="input"
        value={filters[key]}
        onChange={(e) => changeFilters({ [key]: e.target.value })}
      />
    </Field>
  );

  return (
    <>
      <PageHeader title="Nhật ký" subtitle="Ai đã làm gì, đăng nhập lúc nào, hệ thống có lỗi gì.">
        {activeTab !== 'system' && (
          <button type="button" onClick={handleExport} className="btn-secondary">
            <Download aria-hidden className="mr-2 h-4 w-4" />
            Xuất CSV
          </button>
        )}
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Loại nhật ký"
          options={TABS}
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setPage(1);
          }}
        />
        <FilterToggle
          isOpen={showFilters}
          count={used.length}
          controls="log-filters"
          onToggle={() => setShowFilters(!showFilters)}
        />
      </div>

      {showFilters && (
        <div id="log-filters" className="mb-6 space-y-4 border-y border-gray-200 py-5">
          <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {input('startDate', 'Từ ngày', 'date')}
            {input('endDate', 'Đến ngày', 'date')}
            {activeTab === 'activities' && (
              <>
                {select('type', 'Việc', activityTypeLabels)}
                {input('search', 'Chi tiết có chứa')}
              </>
            )}
            {activeTab === 'audit' && (
              <>
                {select('action', 'Hành động', actionLabels)}
                {select('entityType', 'Đối tượng', entityLabels)}
              </>
            )}
            {activeTab === 'login-attempts' && (
              <>
                {input('email', 'Email có chứa')}
                {select('success', 'Kết quả', { true: 'Thành công', false: 'Thất bại' })}
              </>
            )}
            {activeTab === 'system' &&
              select('level', 'Mức độ', {
                error: 'Lỗi',
                warn: 'Cảnh báo',
                info: 'Thông tin',
                debug: 'Gỡ lỗi',
              })}
          </div>
          {activeTab === 'sessions' && (
            <Check
              checked={filters.activeOnly === 'true'}
              onChange={(checked) => changeFilters({ activeOnly: checked ? 'true' : '' })}
            >
              Chỉ phiên đang dùng
            </Check>
          )}
          <button type="button" onClick={() => changeFilters(NO_FILTERS)} className="btn-ghost">
            Xóa bộ lọc
          </button>
        </div>
      )}

      {isError && !data ? (
        <LoadError what="nhật ký" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="nhật ký" />
      ) : logs.length > 0 ? (
        <div aria-busy={isPlaceholderData}>
          <Table
            label={TABS.find((tab) => tab.value === activeTab)!.label}
            columns={columns[activeTab]}
            rows={logs}
          />
          {activeTab === 'system' && (
            <p className="mt-4 text-sm text-gray-500">{logs.length} dòng mới nhất trong tệp log.</p>
          )}
        </div>
      ) : (
        <Empty
          text={used.length > 0 ? 'Không có dòng nào khớp với bộ lọc.' : 'Chưa có gì ở đây.'}
        />
      )}

      {data?.pagination && (
        <Pagination
          currentPage={page}
          totalPages={data.pagination.totalPages}
          totalCount={data.pagination.total}
          limit={data.pagination.limit}
          onPageChange={setPage}
          className="mt-8"
        />
      )}
    </>
  );
}
