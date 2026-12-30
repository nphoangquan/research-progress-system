import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import Avatar from '../components/ui/Avatar';
import Bars from '../components/ui/Bars';
import { LoadError, LoadingRows, PageHeader } from '../components/ui/Page';
import Segmented from '../components/ui/Segmented';
import api from '../lib/axios';
import { formatTimeAgo } from '../utils/taskUtils';
import TrendChart from './analytics/TrendChart';
import type { AnalyticsData, TimeRange } from './analytics/types';

interface UserActivityData {
  recentActivities: {
    id: string;
    description: string;
    userName: string;
    projectId?: string;
    projectName?: string;
    createdAt: string;
  }[];
  userStats: {
    totalTasks: number;
    completedTasks: number;
    uploadedDocuments: number;
    commentsAdded: number;
    projectsInvolved: number;
  };
  activityByDay: { date: string; count: number }[];
  timeRange: AnalyticsData['timeRange'];
  topActiveUsers: { userId: string; userName: string; activityCount: number }[];
}

const PERIODS: { value: TimeRange; label: string }[] = [
  { value: 'week', label: '7 ngày' },
  { value: 'month', label: '1 tháng' },
  { value: 'quarter', label: '3 tháng' },
  { value: 'year', label: '1 năm' },
];

export default function UserActivity() {
  const [period, setPeriod] = useState<TimeRange>('month');
  const { data, isError, refetch } = useQuery<UserActivityData>({
    queryKey: ['user-activity', period],
    queryFn: async () =>
      (await api.get('/analytics/user-activity', { params: { timeRange: period } })).data,
    placeholderData: keepPreviousData,
  });

  if (isError && !data) return <LoadError what="hoạt động" onRetry={refetch} />;
  if (!data) return <LoadingRows what="hoạt động" tall />;

  const { userStats, recentActivities, topActiveUsers } = data;

  return (
    <>
      <PageHeader
        title="Hoạt động"
        subtitle="Bạn đã làm gì, và mọi người trong dự án đang làm gì."
      />

      <section className="mb-12">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">Của bạn</h2>
          <Segmented
            label="Khoảng thời gian"
            options={PERIODS}
            value={period}
            onChange={setPeriod}
          />
        </div>
        <dl className="figures mb-8">
          {[
            ['Nhiệm vụ đã tạo', userStats.totalTasks],
            ['Nhiệm vụ đã duyệt', userStats.completedTasks],
            ['Tài liệu đã đăng', userStats.uploadedDocuments],
            ['Bình luận', userStats.commentsAdded],
            ['Dự án có hoạt động', userStats.projectsInvolved],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <TrendChart
          title="Việc đã làm"
          unit="việc"
          points={data.activityByDay}
          timeRange={data.timeRange}
        />
      </section>

      <div className="two">
        <section>
          <h2 className="mb-2 text-[17px] font-semibold">Mới nhất</h2>
          {recentActivities.length === 0 ? (
            <p className="text-gray-600">Chưa có hoạt động nào.</p>
          ) : (
            <ul className="border-t border-gray-200">
              {recentActivities.map((activity) => (
                <li key={activity.id} className="flex gap-3 border-b border-gray-200 py-3">
                  <Avatar name={activity.userName} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words">
                      <span className="font-medium">{activity.userName}</span>:{' '}
                      {activity.description}
                    </p>
                    <p className="text-sm text-gray-500">
                      {formatTimeAgo(activity.createdAt)}
                      {activity.projectId && (
                        <>
                          , trong{' '}
                          <Link to={`/projects/${activity.projectId}`} className="hv">
                            {activity.projectName}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          <h2 className="mb-3 text-[17px] font-semibold">Hoạt động nhiều nhất, 30 ngày qua</h2>
          {topActiveUsers.length === 0 ? (
            <p className="text-gray-600">Chưa có ai.</p>
          ) : (
            <Bars
              total={topActiveUsers[0].activityCount}
              rows={topActiveUsers.map(({ userName, activityCount }) => ({
                label: userName,
                value: activityCount,
                text: String(activityCount),
              }))}
            />
          )}
        </aside>
      </div>
    </>
  );
}
