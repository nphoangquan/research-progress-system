import { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { ArrowLeft, Edit, FileText, TrendingUp } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useElementWidth } from '../../hooks/useElementWidth';
import { useTaskPanel } from '../../hooks/useTaskPanel';
import { useWebSocketEvents } from '../../hooks/useWebSocketEvents';
import { ProjectTrack, TrackAxis } from '../../components/features/ProjectTrack';
import TaskPanel from '../../components/features/TaskPanel';
import TaskRow, { RowList } from '../../components/features/TaskRow';
import { PersonCard, ScoreCard, TrackLegend } from '../../components/features/TrackCards';
import Avatar from '../../components/ui/Avatar';
import { useHoverCard } from '../../components/ui/HoverCard';
import api from '../../lib/axios';
import type { Person, TrackProject } from '../../types/track';
import { sanitizeHTML } from '../../utils/sanitize';
import {
  formatDay,
  formatFileSize,
  formatNumber,
  getDue,
  getDueDateEnd,
} from '../../utils/taskUtils';
import { STATE_LABELS, getScale, getTaskState, layoutTrack } from '../../utils/track';
import type { Scale } from '../../utils/track';
import { documentStatusLabels, translateProjectStatus } from '../analytics/utils';

interface ProjectDocument {
  id: string;
  fileName: string;
  fileSize: number;
  status: keyof typeof documentStatusLabels;
  createdAt: string;
}

// A project taken over from a list has no documents or counts until the page has loaded
type ProjectData = TrackProject & {
  description?: string | null;
  documents?: ProjectDocument[];
  _count?: { documents: number };
};

const MAX_DOCUMENTS = 5;

/** The project as the page before this one showed it, so its track is there from the first frame */
const findInLists = (queryClient: QueryClient, id?: string) => {
  const lists = queryClient.getQueriesData<{ projects?: ProjectData[] }>({
    queryKey: ['projects'],
  });
  const today = queryClient.getQueryData<{ projects: { items: ProjectData[] } }>([
    'tasks',
    'today',
  ]);
  return [...lists.flatMap(([, data]) => data?.projects ?? []), ...(today?.projects.items ?? [])]
    .filter(({ tasks }) => Array.isArray(tasks)) // Selectors cache projects without tasks
    .find((project) => project.id === id);
};

const LABEL_ROWS = 2;
const CHAR_WIDTH = 6.9; // Average of the 13px font; labels only need a rough width

/** Names under the marks, on two rows; the ones without room are left to the list below */
function TrackLabels({
  project,
  scale,
  width,
}: {
  project: TrackProject;
  scale: Scale;
  width: number;
}) {
  if (width === 0) return null;
  const rowEnds = Array<number>(LABEL_ROWS).fill(-Infinity);
  return (
    <div className="track-labels" aria-hidden>
      {layoutTrack(project, scale, width).marks.map(({ tasks, at }) => {
        if (tasks.length > 1) return null;
        const [task] = tasks;
        const title = task.title.length > 24 ? `${task.title.slice(0, 23).trim()}…` : task.title;
        const labelWidth = title.length * CHAR_WIDTH;
        const left = Math.max(0, Math.min(width - labelWidth, (at / 100) * width - 8));
        const row = rowEnds.findIndex((end) => left - end > 8);
        if (row === -1) return null;
        rowEnds[row] = left + labelWidth;
        return (
          <span key={task.id} style={{ left, top: row * 38 }}>
            {title}
            <br />
            {formatDay(getDueDateEnd(task.dueDate!)).slice(0, 5)}
          </span>
        );
      })}
    </div>
  );
}

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { getCurrentUser } = useAuth();
  const user = getCurrentUser();
  const queryClient = useQueryClient();
  useWebSocketEvents({ projectId: id, enableCommentEvents: false });
  const { taskId, openTask, closeTask } = useTaskPanel();
  const [personId, setPersonId] = useState<string | null>(null);
  const [overTaskId, setOverTaskId] = useState<string | null>(null);
  const { ref: trackRef, width } = useElementWidth<HTMLDivElement>();
  const hover = useHoverCard();

  const { data: project, error } = useQuery<ProjectData>({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data.project,
    enabled: !!id,
    placeholderData: () => findInLists(queryClient, id),
  });

  const description = useMemo(
    () => project?.description && sanitizeHTML(project.description),
    [project?.description],
  );

  if (!user) return null;

  if (error && !project) {
    return (
      <div role="alert" className="py-10">
        <p className="text-error-700">Không tìm thấy dự án hoặc bạn không có quyền xem.</p>
        <Link to="/projects" className="btn-secondary mt-4">
          Về danh sách dự án
        </Link>
      </div>
    );
  }

  const canEdit = user.role !== 'STUDENT';
  const scale = project && getScale([project]);
  const members: { person: Person; role: string }[] = project
    ? [
        ...project.students.map(({ student, role }) => ({
          person: student,
          role: role === 'LEAD' ? 'Trưởng nhóm' : 'Sinh viên',
        })),
        { person: project.lecturer, role: 'Giảng viên hướng dẫn' },
      ]
    : [];
  const tasks = [...(project?.tasks ?? [])].sort((a, b) =>
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  );

  return (
    <>
      <Link to="/projects" className="hv inline-flex items-center gap-1.5 text-gray-500">
        <ArrowLeft aria-hidden className="h-4 w-4" />
        Tất cả dự án
      </Link>

      <header className="mb-7 mt-2.5 flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="min-w-0 max-w-3xl">
          <h1 className="page-title break-words">{project?.title ?? 'Đang tải dự án...'}</h1>
          {description && (
            <div
              className="prose mt-2 max-w-[70ch] break-words text-gray-600"
              dangerouslySetInnerHTML={{ __html: description }}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/projects/${id}/progress`} className="btn-secondary">
            <TrendingUp aria-hidden className="mr-2 h-4 w-4" />
            Thống kê
          </Link>
          {canEdit && (
            <Link to={`/projects/${id}/settings`} className="btn-secondary">
              <Edit aria-hidden className="mr-2 h-4 w-4" />
              Chỉnh sửa
            </Link>
          )}
        </div>
      </header>

      <section aria-label="Tiến độ" className="track-big">
        <div className="mb-1 flex items-baseline gap-2">
          <span className="text-[28px] font-semibold leading-none">{project?.progress ?? 0}%</span>
          <span className="text-gray-500">nhiệm vụ đã được duyệt</span>
        </div>
        <TrackLegend />
        <div className="axis-months" aria-hidden>
          {scale && <TrackAxis scale={scale} width={width} />}
        </div>
        <div ref={trackRef}>
          {project && scale && (
            <ProjectTrack
              project={project}
              scale={scale}
              width={width}
              onOpenTask={openTask}
              personId={personId}
              taskId={overTaskId}
            />
          )}
        </div>
        {project && scale && <TrackLabels project={project} scale={scale} width={width} />}
      </section>

      {project && (
        <div className="two">
          <div className="min-w-0 space-y-10">
            <section>
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-semibold">Nhiệm vụ</h2>
                <Link to={`/projects/${id}/tasks`} className="hv text-sm font-medium">
                  Mở danh sách đầy đủ
                </Link>
              </div>
              {tasks.length === 0 ? (
                <p className="border-y border-gray-200 py-6 text-gray-600">Chưa có nhiệm vụ nào.</p>
              ) : (
                <RowList>
                  {tasks.map((task) => {
                    const state = getTaskState(task);
                    const { submissions: rounds } = task._count;
                    return (
                      <TaskRow
                        key={task.id}
                        task={task}
                        state={state}
                        subtitle={rounds > 0 ? `Đã nộp ${rounds} lần` : 'Chưa nộp'}
                        {...getDue(task)}
                        isOpen={taskId === task.id}
                        project={project}
                        lecturer={project.lecturer.fullName}
                        onOpen={() => openTask(task.id)}
                        onHover={(isOver) => setOverTaskId(isOver ? task.id : null)}
                      >
                        {task.grade ? (
                          <span {...hover(<ScoreCard grade={task.grade} />)}>
                            <b className="font-semibold">
                              {Number(task.grade.score).toLocaleString('vi-VN')}
                            </b>{' '}
                            điểm
                          </span>
                        ) : (
                          <span className={`st ${state}`}>{STATE_LABELS[state]}</span>
                        )}
                      </TaskRow>
                    );
                  })}
                </RowList>
              )}
            </section>

            {project.documents && (
              <section>
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <h2 className="text-[17px] font-semibold">Tài liệu</h2>
                  <Link to={`/projects/${id}/documents`} className="hv text-sm font-medium">
                    {project.documents.length > MAX_DOCUMENTS
                      ? `Xem cả ${project.documents.length} tài liệu`
                      : 'Mở trang tài liệu'}
                  </Link>
                </div>
                {project.documents.length === 0 ? (
                  <p className="border-y border-gray-200 py-6 text-gray-600">
                    Chưa có tài liệu nào được tải lên.
                  </p>
                ) : (
                  <ul className="border-t border-gray-200">
                    {project.documents.slice(0, MAX_DOCUMENTS).map((document) => (
                      <li
                        key={document.id}
                        className="flex items-center gap-4 border-b border-gray-200 py-3"
                      >
                        <FileText aria-hidden className="h-5 w-5 shrink-0 text-gray-600" />
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/documents/${document.id}`}
                            className="hv block truncate font-medium"
                          >
                            {document.fileName}
                          </Link>
                          <p className="text-sm text-gray-500">
                            {formatFileSize(document.fileSize)}, đăng{' '}
                            {formatDay(new Date(document.createdAt))}
                          </p>
                        </div>
                        <span className={`st ${document.status}`}>
                          {documentStatusLabels[document.status]}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          <aside className="space-y-8">
            <section>
              <h2 className="mb-1.5 text-[17px] font-semibold">Thành viên</h2>
              <ul>
                {members.map(({ person, role }) => {
                  const isStudent = person !== project.lecturer;
                  const card = hover(
                    <PersonCard
                      person={person}
                      role={role}
                      project={isStudent ? project : undefined}
                    />,
                  );
                  const light = (on: boolean) => isStudent && setPersonId(on ? person.id : null);
                  return (
                    <li
                      key={person.id}
                      tabIndex={0}
                      className="member"
                      onPointerEnter={(event) => {
                        light(true);
                        card.onPointerEnter(event);
                      }}
                      onPointerLeave={() => {
                        light(false);
                        card.onPointerLeave();
                      }}
                      onFocus={(event) => {
                        light(true);
                        card.onFocus(event);
                      }}
                      onBlur={() => {
                        light(false);
                        card.onBlur();
                      }}
                    >
                      <Avatar name={person.fullName} />
                      <div className="min-w-0">
                        <p className="break-words">{person.fullName}</p>
                        <p className="text-sm text-gray-500">{role}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section>
              <h2 className="mb-2 text-[17px] font-semibold">Thông tin</h2>
              <dl className="kv">
                <dt>Trạng thái</dt>
                <dd>{translateProjectStatus(project.status)}</dd>
                <dt>Bắt đầu</dt>
                <dd>{formatDay(getDueDateEnd(project.startDate))}</dd>
                <dt>Kết thúc</dt>
                <dd>{project.endDate ? formatDay(getDueDateEnd(project.endDate)) : 'Chưa đặt'}</dd>
                <dt>Nhiệm vụ</dt>
                <dd>{formatNumber(project.tasks.length)}</dd>
                {project._count && (
                  <>
                    <dt>Tài liệu</dt>
                    <dd>{project._count.documents}</dd>
                  </>
                )}
              </dl>
            </section>
          </aside>
        </div>
      )}

      <TaskPanel taskId={taskId} onClose={closeTask} />
    </>
  );
}
