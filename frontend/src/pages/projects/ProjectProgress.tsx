import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { PersonCard } from '../../components/features/TrackCards';
import Avatar from '../../components/ui/Avatar';
import Bars from '../../components/ui/Bars';
import { useHoverCard } from '../../components/ui/HoverCard';
import { Empty, LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import api from '../../lib/axios';
import type { DocumentData } from '../../types/document';
import type { TrackProject } from '../../types/track';
import { formatDay, formatFileSize, translateTaskStatus } from '../../utils/taskUtils';
import { getTaskState } from '../../utils/track';
import { documentStatusLabels } from '../analytics/utils';

type Project = TrackProject & {
  documents: Pick<DocumentData, 'id' | 'fileSize' | 'status'>[];
};

const DAY = 24 * 60 * 60 * 1000;
const formatTime = (time: number) => formatDay(new Date(time));

/** Finished tasks by the day they were finished, from the project start until today */
const getCompletionHistory = (project: Project) => {
  const done = project.tasks.filter((task) => task.status === 'COMPLETED');
  const times = done
    .filter((task) => task.completedAt)
    .map((task) => new Date(task.completedAt!).getTime())
    .sort((a, b) => a - b);
  const start = Math.min(new Date(project.startDate).getTime(), ...times);
  return {
    undated: done.length - times.length,
    points: [
      { time: start, completed: 0 },
      ...times.map((time, index) => ({ time, completed: index + 1 })),
      { time: Date.now(), completed: times.length },
    ],
  };
};

export default function ProjectProgress() {
  const { id } = useParams<{ id: string }>();
  const hover = useHoverCard();
  const {
    data: project,
    isLoading,
    isError,
    refetch,
  } = useQuery<Project>({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data.project,
    enabled: !!id,
  });

  if (isLoading) return <LoadingRows what="tiến độ dự án" tall />;
  if (isError) return <LoadError what="tiến độ dự án" onRetry={refetch} />;
  // A project taken over from a list has no documents until the page has loaded
  if (!project?.documents) {
    return <Empty text="Không tìm thấy dự án hoặc bạn không có quyền xem." />;
  }

  const { tasks, documents } = project;
  const completions = getCompletionHistory(project);
  const countTasks = (status: string) => tasks.filter((task) => task.status === status).length;
  const countDocuments = (status: string) =>
    documents.filter((document) => document.status === status).length;
  const overdue = tasks.filter((task) => getTaskState(task) === 'late').length;
  const waiting = countTasks('REVIEW');
  const daysLeft = project.endDate
    ? Math.ceil((new Date(project.endDate).getTime() - Date.now()) / DAY)
    : null;

  const people = new Map(tasks.map(({ assignee }) => [assignee.id, assignee]));
  const members = [...people.values()]
    .map((person) => {
      const own = tasks.filter(({ assignee }) => assignee.id === person.id);
      return {
        person,
        total: own.length,
        completed: own.filter(({ status }) => status === 'COMPLETED').length,
        overdue: own.filter((task) => getTaskState(task) === 'late').length,
      };
    })
    .sort((a, b) => b.total - a.total);

  return (
    <>
      <PageHeader
        back={{ to: `/projects/${id}`, label: 'Về dự án' }}
        title="Tiến độ dự án"
        subtitle={
          <Link to={`/projects/${id}`} className="hv">
            {project.title}
          </Link>
        }
      />

      <dl className="figures">
        <div>
          <dt>Tiến độ</dt>
          <dd>{project.progress}%</dd>
          <dd>
            {countTasks('COMPLETED')} trên {tasks.length} nhiệm vụ đã duyệt
          </dd>
        </div>
        <div>
          <dt>Quá hạn</dt>
          <dd className={overdue > 0 ? 'text-error-700' : undefined}>{overdue}</dd>
          <dd>nhiệm vụ chưa nộp</dd>
        </div>
        <div>
          <dt>Chờ chấm</dt>
          <dd>{waiting}</dd>
          <dd>{project.lecturer.fullName}</dd>
        </div>
        <div>
          <dt>
            {daysLeft !== null && daysLeft < 0 ? 'Đã quá ngày kết thúc' : 'Thời gian còn lại'}
          </dt>
          <dd className={daysLeft !== null && daysLeft < 0 ? 'text-error-700' : undefined}>
            {daysLeft === null ? 'Chưa đặt' : `${Math.abs(daysLeft)} ngày`}
          </dd>
          <dd>
            {formatTime(new Date(project.startDate).getTime())}
            {project.endDate && ` đến ${formatTime(new Date(project.endDate).getTime())}`}
          </dd>
        </div>
      </dl>

      <section className="card mt-9">
        <h2 className="text-[17px] font-semibold">Nhiệm vụ đã duyệt theo thời gian</h2>
        <p className="chart-note mb-4">
          Mỗi bậc là một nhiệm vụ được duyệt. Đoạn nằm ngang dài là lúc không có việc nào được
          duyệt.
        </p>
        {countTasks('COMPLETED') === 0 ? (
          <p className="text-gray-600">Chưa có nhiệm vụ nào được duyệt.</p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={completions.points} margin={{ left: 0, right: 12 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  tick={{ fontSize: 13, fill: 'var(--ink3)' }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--line2)' }}
                  tickFormatter={formatTime}
                  minTickGap={32}
                />
                <YAxis
                  tick={{ fontSize: 13, fill: 'var(--ink3)' }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  domain={[0, tasks.length]}
                  width={32}
                />
                <Tooltip
                  cursor={{ stroke: 'var(--ink3)' }}
                  contentStyle={{
                    background: 'var(--white)',
                    border: 'none',
                    borderRadius: 10,
                    boxShadow: 'var(--shadow-pop)',
                  }}
                  itemStyle={{ color: 'var(--ink)' }}
                  labelFormatter={(time) => formatTime(Number(time))}
                  formatter={(value) => [`${value} trên ${tasks.length} nhiệm vụ`, 'Đã duyệt']}
                />
                <Area
                  type="stepAfter"
                  dataKey="completed"
                  stroke="var(--pri)"
                  strokeWidth={2}
                  fill="var(--tint)"
                  fillOpacity={1}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
        {completions.undated > 0 && (
          <p className="mt-2 text-sm text-gray-600">
            {completions.undated} nhiệm vụ đã duyệt không có ngày nên không nằm trong biểu đồ.
          </p>
        )}
      </section>

      <div className="mt-9 grid gap-x-12 gap-y-9 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-[17px] font-semibold">Nhiệm vụ theo trạng thái</h2>
          <p className="chart-note">
            {waiting > 0
              ? `${waiting} việc đang đợi giảng viên chấm.`
              : 'Không có bài nào đợi chấm.'}
          </p>
          <Bars
            total={tasks.length}
            rows={['TODO', 'IN_PROGRESS', 'REVIEW', 'COMPLETED'].map((status) => ({
              label: translateTaskStatus(status),
              value: countTasks(status),
              tone: status === 'REVIEW' ? 'wait' : undefined,
            }))}
          />
        </section>

        <section className="card">
          <h2 className="text-[17px] font-semibold">
            Tài liệu ({documents.length},{' '}
            {formatFileSize(documents.reduce((sum, { fileSize }) => sum + fileSize, 0))})
          </h2>
          <p className="chart-note">Chỉ tài liệu đã duyệt mới được coi là bản chính thức.</p>
          <Bars
            total={documents.length}
            rows={(['APPROVED', 'PENDING', 'REJECTED'] as const).map((status) => ({
              label: documentStatusLabels[status],
              value: countDocuments(status),
              tone: ({ PENDING: 'wait', REJECTED: 'late' } as const)[status as 'PENDING'],
            }))}
          />
        </section>

        {members.length > 0 && (
          <section className="card lg:col-span-2">
            <h2 className="text-[17px] font-semibold">Phần việc đã duyệt của từng người</h2>
            <p className="chart-note">Thanh đầy là mọi việc được giao đã duyệt.</p>
            <Bars
              total={1}
              rows={members.map(({ person, total, completed, overdue }) => ({
                label: (
                  <span
                    className="who"
                    {...hover(<PersonCard person={person} project={project} />)}
                  >
                    <Avatar name={person.fullName} />
                    <span className="min-w-0">
                      <span className="block truncate">{person.fullName}</span>
                      {overdue > 0 && (
                        <span className="block text-sm font-medium text-error-700">
                          {overdue} việc quá hạn
                        </span>
                      )}
                    </span>
                  </span>
                ),
                value: completed / total,
                text: `${completed} / ${total}`,
              }))}
            />
          </section>
        )}
      </div>
    </>
  );
}
