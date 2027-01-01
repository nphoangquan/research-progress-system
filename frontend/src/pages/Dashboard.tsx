import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FileText, Mail, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { taskQuery } from '../lib/taskQuery';
import { useAuth } from '../hooks/useAuth';
import { useTaskPanel } from '../hooks/useTaskPanel';
import { useWebSocketEvents } from '../hooks/useWebSocketEvents';
import ProjectLanes from '../components/features/ProjectTrack';
import TaskPanel from '../components/features/TaskPanel';
import TaskRow, { RowList } from '../components/features/TaskRow';
import {
  KindCard,
  PersonCard,
  ProjectCardById,
  TrackLegend,
} from '../components/features/TrackCards';
import Avatar, { shortName } from '../components/ui/Avatar';
import { LoadError, LoadingRows, PageHeader } from '../components/ui/Page';
import { useHoverCard } from '../components/ui/HoverCard';
import type { Person, TrackProject, TrackTask } from '../types/track';
import { getErrorMessage } from '../utils/errorUtils';
import {
  daysSince,
  formatDay,
  formatDaysAgo,
  formatNumber,
  getDue,
  getDueDateEnd,
} from '../utils/taskUtils';
import { getTaskState } from '../utils/track';
import type { TaskState } from '../utils/track';

type QueueTask = TrackTask & { project: { id: string; title: string } };

interface Queue {
  total: number;
  tasks: QueueTask[]; // Only the most urgent ones
}

interface PendingDocument {
  id: string;
  fileName: string;
  createdAt: string;
  project: { title: string };
  uploader: Person;
}

interface Today {
  toReview: Queue;
  overdue: Queue;
  dueSoon: Queue;
  sentBack?: Queue; // Students
  extensions?: Queue; // Lecturers and admins, like documents
  documents?: { total: number; items: PendingDocument[] };
  projects: { total: number; items: TrackProject[] };
}

interface Row {
  key: string;
  kind: string;
  title: string;
  state: TaskState;
  when?: string;
  tone?: 'late' | 'soon';
  task?: QueueTask;
  document?: PendingDocument;
}

interface Kind {
  id: 'wait' | 'ext' | 'back' | 'late' | 'soon' | 'docs';
  label: string;
  action: string;
  primary?: boolean;
  allLink: string;
  total: number;
  rows: Row[];
}

const PER_KIND = 4; // Rows of each kind before one is picked in the strip

const getKinds = (today: Today, isStudent: boolean): Kind[] => {
  const build = (
    kind: Pick<Kind, 'id' | 'label' | 'action' | 'primary' | 'allLink'>,
    queue: Queue | undefined,
    getWhen: (task: QueueTask) => Pick<Row, 'when' | 'tone'> = getDue,
  ): Kind => ({
    ...kind,
    total: queue?.total ?? 0,
    rows: (queue?.tasks ?? []).map((task) => ({
      key: task.id,
      kind: kind.id,
      title: task.title,
      state: getTaskState(task),
      task,
      ...getWhen(task),
    })),
  });
  const waited = ({ submittedAt }: QueueTask): Pick<Row, 'when' | 'tone'> => {
    const days = submittedAt ? daysSince(submittedAt) : 0;
    if (isStudent) return { when: submittedAt ? `Nộp ${formatDaysAgo(submittedAt)}` : undefined };
    return {
      when: days > 0 ? `Đợi ${days} ngày` : 'Nộp hôm nay',
      tone: days >= 3 ? 'soon' : undefined,
    };
  };
  const overdue = { id: 'late', label: 'Quá hạn', allLink: '/tasks?queue=overdue' } as const;
  const dueSoon = {
    id: 'soon',
    label: 'Đến hạn 7 ngày',
    allLink: '/tasks?queue=due_soon',
  } as const;
  const review = { id: 'wait', allLink: '/tasks?queue=to_review' } as const;

  const kinds = isStudent
    ? [
        build(
          {
            id: 'back',
            label: 'Cần sửa lại',
            action: 'Sửa và nộp',
            primary: true,
            allLink: '/tasks?queue=sent_back',
          },
          today.sentBack,
          ({ submissions: [last] }) => ({
            when: last?.reviewedAt ? `Trả ${formatDaysAgo(last.reviewedAt)}` : undefined,
          }),
        ),
        build({ ...overdue, action: 'Nộp bài', primary: true }, today.overdue),
        build({ ...dueSoon, action: 'Nộp bài', primary: true }, today.dueSoon),
        build({ ...review, label: 'Chờ chấm', action: 'Xem' }, today.toReview, waited),
      ]
    : [
        build(
          { ...review, label: 'Chờ chấm', action: 'Chấm bài', primary: true },
          today.toReview,
          waited,
        ),
        build(
          {
            id: 'ext',
            label: 'Xin gia hạn',
            action: 'Trả lời',
            primary: true,
            allLink: '/tasks?queue=extension',
          },
          today.extensions,
          ({ extensionRequests: [request] }) => ({
            when: `Xin đến ${formatDay(getDueDateEnd(request.requestedDate)).slice(0, 5)}`,
          }),
        ),
        build({ ...overdue, action: 'Xem' }, today.overdue),
        build({ ...dueSoon, action: 'Xem' }, today.dueSoon),
        {
          id: 'docs' as const,
          label: 'Tài liệu chờ duyệt',
          action: 'Duyệt',
          allLink: '/documents',
          total: today.documents?.total ?? 0,
          rows: (today.documents?.items ?? []).map((document) => ({
            key: document.id,
            kind: 'docs',
            title: document.fileName,
            state: 'wait' as const,
            when: `Đăng ${formatDaysAgo(document.createdAt)}`,
            document,
          })),
        },
      ];
  return kinds.filter(({ total }) => total > 0);
};

const LEAVE_MS = 950; // Same as .leaving in design.css

/** Rows that were just dealt with stay a moment, so the eye can follow them out */
function useLeavingRows(rows: Row[], filter: string | null) {
  const previous = useRef({ rows, filter });
  const [leaving, setLeaving] = useState<{ row: Row; index: number }[]>([]);
  const signature = rows.map(({ key }) => key).join();

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { rows, filter };
    if (before.filter !== filter) return setLeaving([]); // Hidden, not done
    const kept = new Set(rows.map(({ key }) => key));
    const gone = before.rows.flatMap((row, index) => (kept.has(row.key) ? [] : [{ row, index }]));
    if (gone.length === 0) return;
    setLeaving(gone);
    const timer = setTimeout(() => setLeaving([]), LEAVE_MS);
    return () => clearTimeout(timer);
    // Only a row coming or going matters, not new data in the same rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, filter]);

  const shown = rows.map((row) => ({ row, isLeaving: false }));
  for (const { row, index } of leaving) {
    if (!rows.some(({ key }) => key === row.key)) {
      shown.splice(Math.min(index, shown.length), 0, { row, isLeaving: true });
    }
  }
  return shown;
}

interface StripProps {
  kinds: Kind[];
  picked: string | null;
  onPick: (kind: string | null) => void;
}

/** How much of each kind there is; a press shows only that kind */
function Strip({ kinds, picked, onPick }: StripProps) {
  const hover = useHoverCard();
  return (
    <div role="group" aria-label="Lọc theo loại việc" className="strip">
      {kinds.map(({ id, label, total, rows }) => (
        <button
          key={id}
          type="button"
          data-kind={id}
          aria-pressed={picked === id}
          onClick={() => onPick(picked === id ? null : id)}
          style={{ flexGrow: total }}
          {...hover(<KindCard rows={rows} total={total} />)}
        >
          <span className="strip-count">
            <span key={total}>{formatNumber(total)}</span>
          </span>
          <span className="strip-label">{label}</span>
        </button>
      ))}
    </div>
  );
}

interface TodayRowProps {
  row: Row;
  kind?: Kind;
  isLeaving: boolean;
  isOpen: boolean;
  projects: TrackProject[];
  onOpen: () => void;
}

function TodayRow({ row, kind, isLeaving, isOpen, projects, onOpen }: TodayRowProps) {
  const hover = useHoverCard();
  // Not fetched here: the panel already did, so a graded row leaves with its new mark
  const { data: latest } = useQuery({ ...taskQuery(row.key), enabled: false });
  const button = `row-btn btn-sm ${kind?.primary ? 'btn-primary' : 'btn-secondary'}`;

  if (row.document) {
    const { id, fileName, project, uploader } = row.document;
    return (
      <li className={`row ${isLeaving ? 'leaving' : ''}`}>
        <FileText aria-hidden className="h-5 w-5 text-gray-600" />
        <div className="min-w-0">
          <Link to={`/documents/${id}`} className="hv row-title">
            {fileName}
          </Link>
          <div className="row-sub">{project.title}</div>
        </div>
        <span className="row-who">
          <span className="who" {...hover(<PersonCard person={uploader} />)}>
            <Avatar name={uploader.fullName} />
            <span className="truncate">{shortName(uploader.fullName)}</span>
          </span>
        </span>
        <span className="row-when">{row.when}</span>
        <span className="row-act">
          <Link to={`/documents/${id}`} aria-label={`Duyệt: ${fileName}`} className={button}>
            Duyệt
          </Link>
        </span>
      </li>
    );
  }

  const task = row.task!;
  const project = projects.find(({ id }) => id === task.project.id);
  const feedback = row.kind === 'back' && task.submissions[0]?.feedback;
  return (
    <TaskRow
      task={task}
      state={isLeaving && latest ? getTaskState(latest) : row.state}
      subtitle={
        <>
          <span {...hover(<ProjectCardById {...task.project} />)}>{task.project.title}</span>
          {feedback && <span className="block truncate text-gray-700">“{feedback}”</span>}
        </>
      }
      when={row.when}
      tone={row.tone}
      isOpen={isOpen}
      isLeaving={isLeaving}
      project={project}
      lecturer={project?.lecturer.fullName}
      onOpen={onOpen}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
        aria-label={`${kind?.action}: ${task.title}`}
        className={button}
      >
        {kind?.action}
      </button>
    </TaskRow>
  );
}

function VerifyEmailNotice({ email }: { email: string }) {
  // The link may have been opened in another browser, so the user saved at login can be out of date
  const { data: isVerified } = useQuery<boolean>({
    queryKey: ['email-verified'],
    queryFn: async () => (await api.get('/auth/profile')).data.user.emailVerified,
  });
  const resendVerificationMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/auth/resend-verification');
      return response.data;
    },
    onSuccess: () => {
      toast.success('Đã gửi email xác minh! Vui lòng kiểm tra hộp thư của bạn.');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể gửi email xác minh'));
    },
  });

  if (isVerified !== false) return null;

  return (
    <div className="mb-6 rounded-lg border border-warning-200 bg-warning-50 p-4 text-sm text-warning-900">
      <p className="font-medium">Vui lòng xác minh địa chỉ email của bạn</p>
      <p className="mt-1 break-words">
        Chúng tôi đã gửi email xác minh đến {email}. Vui lòng kiểm tra hộp thư và nhấn vào liên kết
        xác minh.
      </p>
      <button
        onClick={() => resendVerificationMutation.mutate()}
        disabled={resendVerificationMutation.isPending}
        className="btn-secondary mt-3"
      >
        <Mail className="mr-2 h-4 w-4" />
        {resendVerificationMutation.isPending ? 'Đang gửi...' : 'Gửi lại email xác minh'}
      </button>
    </div>
  );
}

export default function Dashboard() {
  const { getCurrentUser } = useAuth();
  const user = getCurrentUser();
  useWebSocketEvents({ enableCommentEvents: false });
  const { taskId, openTask, closeTask } = useTaskPanel();
  const [picked, setPicked] = useState<string | null>(null);

  const {
    data: today,
    isError,
    refetch,
  } = useQuery<Today>({
    queryKey: ['tasks', 'today'],
    queryFn: async () => (await api.get('/tasks/today')).data,
  });

  const isStudent = user?.role === 'STUDENT';
  const kinds = today ? getKinds(today, isStudent) : [];
  const filter = kinds.some(({ id }) => id === picked) ? picked : null; // The last one is done
  const shownKinds = kinds.filter(({ id }) => !filter || id === filter);
  const rows = useLeavingRows(
    shownKinds.flatMap((kind) => (filter ? kind.rows : kind.rows.slice(0, PER_KIND))),
    filter,
  );

  if (!user) return null;

  const now = new Date();
  // What waits for the lecturer is not a student's work
  const count = kinds.reduce(
    (sum, { id, total }) => sum + (isStudent && id === 'wait' ? 0 : total),
    0,
  );

  return (
    <>
      {!user.emailVerified && <VerifyEmailNotice email={user.email} />}

      <PageHeader
        title={`${now.toLocaleDateString('vi-VN', { weekday: 'long' })}, ngày ${formatDay(now).slice(0, 5)}`}
        subtitle={
          today &&
          (count > 0
            ? `${formatNumber(count)} việc cần để ý, bắt đầu từ trên xuống.`
            : 'Không còn việc nào chờ bạn.')
        }
      />

      {isError && !today ? (
        <LoadError what="việc hôm nay" onRetry={refetch} />
      ) : !today ? (
        <LoadingRows what="việc hôm nay" />
      ) : (
        <>
          {kinds.length > 0 ? (
            <section aria-label="Việc cần để ý" className="mb-10">
              <Strip kinds={kinds} picked={filter} onPick={setPicked} />
              <RowList>
                {rows.map(({ row, isLeaving }) => (
                  <TodayRow
                    key={row.key}
                    row={row}
                    kind={kinds.find(({ id }) => id === row.kind)}
                    isLeaving={isLeaving}
                    isOpen={taskId === row.key}
                    projects={today.projects.items}
                    onOpen={() => openTask(row.key)}
                  />
                ))}
              </RowList>
              <MoreLinks kinds={shownKinds} filter={filter} onPick={setPicked} />
            </section>
          ) : (
            <p className="mb-10 border-y border-gray-200 py-9 text-gray-600">
              {isStudent
                ? 'Không có bài bị trả, việc sắp tới hạn hay quá hạn. Bạn có thể làm trước các nhiệm vụ còn lại trong dự án.'
                : 'Khi có bài nộp mới hoặc việc sắp tới hạn, chúng sẽ hiện ở đây.'}
            </p>
          )}

          <section>
            <div className="mb-2 flex items-baseline gap-3">
              <h2 className="text-[17px] font-semibold">
                {isStudent ? 'Dự án của tôi' : 'Dự án đang chạy'}
              </h2>
              {today.projects.total > today.projects.items.length && (
                <Link to="/projects" className="hv ml-auto text-sm font-medium">
                  Xem cả {formatNumber(today.projects.total)} dự án
                </Link>
              )}
            </div>
            {today.projects.total > 0 ? (
              <>
                <TrackLegend />
                <ProjectLanes projects={today.projects.items} onOpenTask={openTask} />
              </>
            ) : (
              <div className="border-y border-gray-200 py-9">
                <p className="text-gray-600">
                  {isStudent
                    ? 'Bạn chưa ở trong dự án nào. Giảng viên sẽ thêm bạn vào dự án.'
                    : 'Chưa có dự án nào đang chạy.'}
                </p>
                {!isStudent && (
                  <Link to="/projects/new" className="btn-primary mt-4">
                    <Plus className="mr-2 h-4 w-4" />
                    Tạo dự án
                  </Link>
                )}
              </div>
            )}
          </section>
        </>
      )}

      <TaskPanel taskId={taskId} onClose={closeTask} />
    </>
  );
}

interface MoreLinksProps {
  kinds: Kind[];
  filter: string | null;
  onPick: (kind: string) => void;
}

/** What the list leaves out: more of a kind on this page first, then the full list */
function MoreLinks({ kinds, filter, onPick }: MoreLinksProps): ReactNode {
  const links = kinds.flatMap(({ id, label, total, rows, allLink }) => {
    const text = label.toLocaleLowerCase('vi');
    if (filter) {
      return total > rows.length ? (
        <Link key={id} to={allLink} className="btn-secondary">
          Xem cả {formatNumber(total)} {text}
        </Link>
      ) : (
        []
      );
    }
    return total > PER_KIND ? (
      <button key={id} type="button" onClick={() => onPick(id)} className="btn-secondary">
        Thêm {formatNumber(total - PER_KIND)} {text}
      </button>
    ) : (
      []
    );
  });
  return links.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{links}</div>;
}
