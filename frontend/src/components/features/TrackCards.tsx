import { useQuery } from '@tanstack/react-query';
import api from '../../lib/axios';
import { translatePriority, translateRole } from '../../pages/analytics/utils';
import type { Person, TrackProject, TrackTask } from '../../types/track';
import { STATE_LABELS, countStates, getTaskState } from '../../utils/track';
import type { TaskState } from '../../utils/track';
import {
  formatDay,
  formatDaysAgo,
  formatNumber,
  getDue,
  getDueDateEnd,
  isOverdue,
} from '../../utils/taskUtils';
import { shortName } from '../ui/Avatar';
import StateMark from '../ui/StateMark';

/** Contents of the hover cards. Each one answers a single question about the thing under the pointer */

const dayOfMonth = (date: string) => formatDay(getDueDateEnd(date)).slice(0, 5);
const formatScore = (score: number | string) => Number(score).toLocaleString('vi-VN');

const Due = ({ task }: { task: TrackTask }) => {
  const { when, tone } = getDue(task);
  return <p className={tone === 'late' ? 'hc-late' : 'hc-muted'}>{when ?? 'Chưa đặt hạn nộp'}</p>;
};

type CardTask = TrackTask & {
  description?: string | null;
  priority?: string;
  project?: { title: string };
  labels?: { name: string }[];
};

interface TaskCardProps {
  task: CardTask;
  lecturer?: string;
  isFull?: boolean; // Everything, where the page itself shows only a small card
}

/** Who is this waiting for? */
export function TaskCard({ task, lecturer, isFull }: TaskCardProps) {
  const state = getTaskState(task);
  const [extension] = task.extensionRequests;
  const [review] = task.submissions;
  const rounds = task._count.submissions;
  const isAsking = extension?.approved === null && state !== 'done';
  const turn =
    state === 'done'
      ? STATE_LABELS.done
      : state === 'wait' || isAsking
        ? `Đang chờ ${lecturer ?? 'giảng viên'}`
        : `Đến lượt ${task.assignee.fullName}`;

  return (
    <>
      <p className="hc-title">{task.title}</p>
      {isFull && task.project && <p className="hc-muted">{task.project.title}</p>}
      <Due task={task} />
      {isFull && task.description && (
        <p className="mt-2 line-clamp-4 whitespace-pre-line break-words">{task.description}</p>
      )}
      <p className="hc-turn">
        <StateMark state={state} size={18} />
        {turn}
      </p>
      {isFull && (
        <dl className="hc-facts">
          <dt>Người làm</dt>
          <dd>{task.assignee.fullName}</dd>
          {task.priority && (
            <>
              <dt>Ưu tiên</dt>
              <dd>{translatePriority(task.priority)}</dd>
            </>
          )}
          {task.labels && task.labels.length > 0 && (
            <>
              <dt>Nhãn</dt>
              <dd>{task.labels.map(({ name }) => name).join(', ')}</dd>
            </>
          )}
          {task.grade && (
            <>
              <dt>Điểm</dt>
              <dd>{formatScore(task.grade.score)}</dd>
            </>
          )}
        </dl>
      )}
      <p className="hc-muted">
        {isAsking
          ? `Đang xin lùi hạn tới ${dayOfMonth(extension.requestedDate)}`
          : rounds > 0
            ? `Đã nộp ${rounds} lần`
            : 'Chưa nộp lần nào'}
      </p>
      {review?.feedback && (
        <p className="hc-more line-clamp-4">
          {review.reviewer?.fullName ?? 'Giảng viên'}: {review.feedback}
        </p>
      )}
    </>
  );
}

const BAR_COLORS: Partial<Record<TaskState, string>> = {
  done: 'var(--pri)',
  wait: 'var(--wait)',
  late: 'var(--late)',
  back: 'var(--late)',
};

const BAR_ORDER: TaskState[] = ['done', 'wait', 'back', 'late', 'doing', 'todo'];

/** Is there something to worry about? */
export function ProjectCard({ project }: { project: Omit<TrackProject, 'students'> }) {
  const tasks = project.tasks.map((task) => ({ ...task, state: getTaskState(task) }));
  const late = tasks.filter(({ state }) => state === 'late');
  const next = tasks
    .filter(
      ({ state, status, dueDate }) =>
        dueDate && ['todo', 'doing', 'back'].includes(state) && !isOverdue(dueDate, status),
    )
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
  const lateNames = [...new Set(late.map(({ assignee }) => shortName(assignee.fullName)))];
  const states = countStates(project.tasks);

  return (
    <>
      <p className="hc-title">{project.title}</p>
      <p className="hc-muted">
        {tasks.length === 0
          ? 'Chưa có nhiệm vụ nào'
          : `${tasks.filter(({ state }) => state === 'done').length} trên ${tasks.length} việc đã duyệt`}
      </p>
      {tasks.length > 0 && (
        <div className="hc-bar">
          {BAR_ORDER.flatMap((state) => states.filter((other) => other.state === state)).map(
            ({ state, count }) => (
              <span key={state} style={{ background: BAR_COLORS[state], flexGrow: count }} />
            ),
          )}
        </div>
      )}
      <p className={late.length > 0 ? 'hc-late' : 'hc-muted'}>
        {late.length > 0
          ? `${late.length} việc trễ: ${lateNames.slice(0, 3).join(', ')}${
              lateNames.length > 3 ? ` và ${lateNames.length - 3} người nữa` : ''
            }`
          : 'Không có việc nào trễ'}
      </p>
      <p className="hc-muted">Hướng dẫn: {project.lecturer.fullName}</p>
      {next && (
        <p className="hc-more">
          Mốc kế tiếp: {next.title}, {dayOfMonth(next.dueDate!)}
        </p>
      )}
    </>
  );
}

/** The same card where the page knows only the project's name */
export function ProjectCardById({ id, title }: { id: string; title: string }) {
  const { data, isError } = useQuery<TrackProject>({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data.project,
    staleTime: CARD_STALE,
  });
  if (data) return <ProjectCard project={data} />;
  return (
    <>
      <p className="hc-title">{title}</p>
      <p className="hc-muted">{isError ? 'Không tải được số liệu' : 'Đang tải...'}</p>
    </>
  );
}

const StateRows = ({ rows }: { rows: [TaskState, string, number][] }) => (
  <ul>
    {rows.map(([state, label, count]) => (
      <li key={state}>
        <StateMark state={state} size={16} />
        <span>{label}</span>
        <span>{formatNumber(count)}</span>
      </li>
    ))}
  </ul>
);

/** Many marks in one: what is in there? */
export const ManyCard = ({ tasks }: { tasks: TrackTask[] }) => (
  <>
    <p className="hc-title">{tasks.length} việc sát ngày nhau</p>
    <p className="hc-muted">
      Hạn từ {dayOfMonth(tasks[0].dueDate!)} đến {dayOfMonth(tasks.at(-1)!.dueDate!)}
    </p>
    <StateRows
      rows={countStates(tasks).map(({ state, count }) => [state, STATE_LABELS[state], count])}
    />
    <p className="hc-more">Bấm để xem từng việc</p>
  </>
);

const MAX_NAMES = 12;

/** Who are the others? */
export const NamesCard = ({ names }: { names: string[] }) => (
  <>
    <p className="hc-title">Thành viên khác</p>
    <p>
      {names.slice(0, MAX_NAMES).join(', ')}
      {names.length > MAX_NAMES && ` và ${names.length - MAX_NAMES} người nữa`}
    </p>
  </>
);

const CARD_STALE = 60_000; // Moving back and forth over names does not ask again

interface Summary {
  email: string;
  role: string;
  studentId: string | null;
  projects: number;
  tasks: { total: number; done: number; waiting: number; late: number; sentBack: number };
}

interface PersonCardProps {
  person: Omit<Person, 'email'> & { email?: string };
  role?: string; // In this project
  project?: TrackProject; // Then the numbers are about this project
}

/** Who is this, and do they have too much to do? */
export function PersonCard({ person, role, project }: PersonCardProps) {
  const { data } = useQuery<Summary>({
    queryKey: ['users', person.id, 'summary'],
    queryFn: async () => (await api.get(`/users/${person.id}/summary`)).data.user,
    staleTime: CARD_STALE,
    retry: false, // Not everyone may see everyone: the name and address still stand
  });
  const states = project?.tasks
    .filter(({ assignee }) => assignee.id === person.id)
    .map(getTaskState);
  const count = (...wanted: TaskState[]) => states!.filter((s) => wanted.includes(s)).length;
  const numbers = states
    ? {
        total: states.length,
        done: count('done'),
        waiting: count('wait'),
        late: count('late'),
      }
    : data?.tasks;

  return (
    <>
      <p className="hc-title">{person.fullName}</p>
      <p className="hc-muted">
        {[role ?? (data && translateRole(data.role)), data?.studentId].filter(Boolean).join(', ') ||
          'Đang tải...'}
      </p>
      {numbers && numbers.total > 0 && (
        <StateRows
          rows={[
            [
              'doing',
              'Còn phải làm',
              numbers.total - numbers.done - numbers.waiting - numbers.late,
            ],
            ['late', STATE_LABELS.late, numbers.late],
            ['wait', STATE_LABELS.wait, numbers.waiting],
            ['done', STATE_LABELS.done, numbers.done],
          ]}
        />
      )}
      {data && (
        <p className="hc-muted">
          {project && numbers && numbers.total > 0 && 'Số của dự án này. '}
          {data.projects > 0
            ? `Đang có mặt ở ${formatNumber(data.projects)} dự án`
            : 'Chưa ở dự án nào'}
        </p>
      )}
      <p className="hc-more break-words">{person.email ?? data?.email}</p>
    </>
  );
}

/** Which day exactly, and can it move? */
export function DueCard({ task }: { task: TrackTask }) {
  const due = getDueDateEnd(task.dueDate!);
  const [extension] = task.extensionRequests;
  return (
    <>
      <p className="hc-title">
        {due.toLocaleDateString('vi-VN', { weekday: 'long' })}, {formatDay(due)}
      </p>
      <Due task={task} />
      <p className="hc-more">
        {extension
          ? `Xin lùi tới ${dayOfMonth(extension.requestedDate)}: ${
              extension.approved === null
                ? 'đang chờ trả lời'
                : extension.approved
                  ? 'đã đồng ý'
                  : 'bị từ chối'
            }`
          : 'Chưa xin gia hạn'}
      </p>
    </>
  );
}

/** Why this score? */
export function ScoreCard({ grade }: { grade: NonNullable<TrackTask['grade']> }) {
  return (
    <>
      <p className="hc-title">{formatScore(grade.score)} trên 10</p>
      <p className="hc-muted">Chấm {formatDaysAgo(grade.gradedAt)}</p>
      {grade.feedback && <p className="hc-more line-clamp-6">{grade.feedback}</p>}
    </>
  );
}

/** What is in there? */
export function KindCard({
  rows,
  total,
}: {
  rows: { key: string; title: string; when?: string; state: TaskState }[];
  total: number;
}) {
  return (
    <>
      <p className="hc-title">Gấp nhất</p>
      <ul>
        {rows.slice(0, 3).map(({ key, title, when, state }) => (
          <li key={key}>
            <StateMark state={state} size={16} />
            <span>{title}</span>
            <span className="hc-muted">{when}</span>
          </li>
        ))}
      </ul>
      {total > 3 && <p className="hc-muted">và {formatNumber(total - 3)} việc nữa</p>}
    </>
  );
}

export const TrackLegend = () => (
  <ul aria-label="Chú thích các mốc" className="legend">
    {(Object.keys(STATE_LABELS) as TaskState[]).map((state) => (
      <li key={state}>
        <StateMark state={state} size={16} />
        {STATE_LABELS[state]}
      </li>
    ))}
  </ul>
);
