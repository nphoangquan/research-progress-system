import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Bars from '../components/ui/Bars';
import { LoadError, LoadingRows, PageHeader } from '../components/ui/Page';
import Segmented from '../components/ui/Segmented';
import api from '../lib/axios';
import { formatDay, formatFileSize, formatNumber, translateTaskStatus } from '../utils/taskUtils';
import TrendChart from './analytics/TrendChart';
import type { AnalyticsData, TimeRange } from './analytics/types';
import {
  documentStatusLabels,
  translateDocumentType,
  translatePriority,
  translateRole,
  translateProjectStatus,
} from './analytics/utils';

const RANGES: { value: TimeRange; label: string }[] = [
  { value: 'week', label: 'Tuần qua' },
  { value: 'month', label: 'Tháng qua' },
  { value: 'quarter', label: 'Ba tháng' },
  { value: 'year', label: 'Một năm' },
];

const inOrder = <T,>(items: T[], order: string[], name: (item: T) => string) =>
  [...items].sort((a, b) => order.indexOf(name(a)) - order.indexOf(name(b)));

/** How many have one of these values, out of the counts the server sends per value */
const countOf = <K extends string>(
  counts: ({ count: number } & Record<K, string>)[],
  key: K,
  ...values: string[]
) => counts.reduce((sum, row) => sum + (values.includes(row[key]) ? row.count : 0), 0);

const percentOf = (part: number, total: number) =>
  `${total > 0 ? Math.round((part / total) * 100) : 0}%`;

export default function Analytics() {
  const [timeRange, setTimeRange] = useState<TimeRange>('month');
  const {
    data: analytics,
    isError,
    refetch,
  } = useQuery<AnalyticsData>({
    queryKey: ['analytics', timeRange],
    queryFn: async () => (await api.get('/analytics', { params: { timeRange } })).data,
    placeholderData: keepPreviousData,
  });

  const header = (
    <PageHeader
      title="Phân tích"
      subtitle={
        analytics
          ? `Tính trên những gì được tạo từ ${formatDay(new Date(analytics.timeRange.start))} tới nay.`
          : 'Tính trên những gì được tạo trong kỳ.'
      }
    >
      <Segmented label="Kỳ" options={RANGES} value={timeRange} onChange={setTimeRange} />
    </PageHeader>
  );

  if (!analytics) {
    return (
      <>
        {header}
        {isError ? (
          <LoadError what="số liệu phân tích" onRetry={refetch} />
        ) : (
          <LoadingRows what="số liệu phân tích" tall />
        )}
      </>
    );
  }

  const { projects, tasks, documents, users, performance, trends, activity } = analytics;
  const recent = [
    {
      title: 'Dự án mới nhất',
      items: activity.recentProjects.map(({ id, title, status }) => ({
        to: `/projects/${id}`,
        name: title,
        status: translateProjectStatus(status),
      })),
    },
    {
      title: 'Nhiệm vụ mới nhất',
      items: activity.recentTasks.map(({ id, title, status }) => ({
        to: `/tasks/${id}`,
        name: title,
        status: translateTaskStatus(status),
      })),
    },
    {
      title: 'Tài liệu mới nhất',
      items: activity.recentDocuments.map(({ id, fileName, status }) => ({
        to: `/documents/${id}`,
        name: fileName,
        status: documentStatusLabels[status as keyof typeof documentStatusLabels],
      })),
    },
  ];

  return (
    <>
      {header}

      <dl className="figures">
        <div>
          <dt>Dự án</dt>
          <dd>{formatNumber(projects.total)}</dd>
          <dd>
            {Math.round(performance.activeProjectRate)}% đang chạy, tiến độ trung bình{' '}
            {Math.round(performance.averageProjectProgress)}%
          </dd>
        </div>
        <div>
          <dt>Nhiệm vụ</dt>
          <dd>{formatNumber(tasks.total)}</dd>
          <dd>
            {formatNumber(tasks.completed)} đã duyệt ({Math.round(performance.completionRate)}%)
          </dd>
        </div>
        <div>
          <dt>Quá hạn</dt>
          <dd className={tasks.overdue > 0 ? 'text-error-700' : undefined}>
            {formatNumber(tasks.overdue)}
          </dd>
          <dd>{Math.round(performance.overdueTaskRate)}% số nhiệm vụ</dd>
        </div>
        <div>
          <dt>Tài liệu</dt>
          <dd>{formatNumber(documents.total)}</dd>
          <dd>{formatFileSize(documents.totalSize)}</dd>
        </div>
        <div>
          <dt>Tài khoản mới</dt>
          <dd>{formatNumber(users.total)}</dd>
          <dd>
            {users.total === 0
              ? 'Không có ai đăng ký trong kỳ'
              : users.byRole
                  .map(({ role, count }) => `${count} ${translateRole(role).toLowerCase()}`)
                  .join(', ')}
          </dd>
        </div>
      </dl>

      <section className="card mt-9">
        <h2 className="mb-4 text-[17px] font-semibold">Diễn biến</h2>
        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
          <TrendChart
            title="Nhiệm vụ đã duyệt"
            unit="nhiệm vụ"
            points={trends.tasksCompleted}
            timeRange={analytics.timeRange}
          />
          <TrendChart
            title="Tài liệu tải lên"
            unit="tài liệu"
            points={trends.documentsUploaded}
            timeRange={analytics.timeRange}
          />
          <TrendChart
            title="Dự án được tạo"
            unit="dự án"
            points={trends.projectsCreated}
            timeRange={analytics.timeRange}
          />
        </div>
      </section>

      <div className="mt-9 grid gap-x-12 gap-y-9 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-[17px] font-semibold">Nhiệm vụ theo trạng thái</h2>
          <p className="chart-note">
            {percentOf(countOf(tasks.byStatus, 'status', 'REVIEW'), tasks.total)} đang đợi giảng
            viên chấm.
          </p>
          <Bars
            total={tasks.total}
            rows={inOrder(
              tasks.byStatus,
              ['TODO', 'IN_PROGRESS', 'REVIEW', 'COMPLETED'],
              ({ status }) => status,
            ).map(({ status, count }) => ({
              label: translateTaskStatus(status),
              value: count,
              tone: status === 'REVIEW' ? 'wait' : undefined,
            }))}
          />
        </section>
        <section className="card">
          <h2 className="text-[17px] font-semibold">Nhiệm vụ theo mức ưu tiên</h2>
          <p className="chart-note">
            {percentOf(countOf(tasks.byPriority, 'priority', 'URGENT', 'HIGH'), tasks.total)} được
            xếp cao hoặc khẩn cấp.
          </p>
          <Bars
            total={tasks.total}
            rows={inOrder(
              tasks.byPriority,
              ['URGENT', 'HIGH', 'MEDIUM', 'LOW'],
              ({ priority }) => priority,
            ).map(({ priority, count }) => ({ label: translatePriority(priority), value: count }))}
          />
        </section>
        <section className="card">
          <h2 className="text-[17px] font-semibold">Dự án theo trạng thái</h2>
          <p className="chart-note">
            {percentOf(countOf(projects.byStatus, 'status', 'IN_PROGRESS'), projects.total)} đang
            được thực hiện.
          </p>
          <Bars
            total={projects.total}
            rows={projects.byStatus.map(({ status, count }) => ({
              label: translateProjectStatus(status),
              value: count,
            }))}
          />
        </section>
        <section className="card">
          <h2 className="text-[17px] font-semibold">Tài liệu theo loại</h2>
          <p className="chart-note">Đếm số tệp, không tính dung lượng.</p>
          <Bars
            total={documents.total}
            rows={documents.byType.map(({ type, count }) => ({
              label: type === 'other' ? 'Loại khác' : translateDocumentType(type),
              value: count,
            }))}
          />
        </section>
      </div>

      <div className="mt-9 grid gap-x-12 gap-y-9 lg:grid-cols-3">
        {recent.map(({ title, items }) => (
          <section key={title} className="card min-w-0">
            <h2 className="mb-2 text-[17px] font-semibold">{title}</h2>
            {items.length === 0 ? (
              <p className="text-gray-600">Không có trong kỳ này.</p>
            ) : (
              <ul className="space-y-2.5">
                {items.slice(0, 3).map(({ to, name, status }) => (
                  <li key={to}>
                    <Link to={to} className="hv block truncate font-medium">
                      {name}
                    </Link>
                    <p className="text-sm text-gray-500">{status}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
