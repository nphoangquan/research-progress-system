import { useState } from 'react';
import type { DragEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Edit } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getMoves, useMoveTask } from '../../hooks/useMoveTask';
import { useTaskPanel } from '../../hooks/useTaskPanel';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useWebSocketEvents } from '../../hooks/useWebSocketEvents';
import TaskPanel from '../../components/features/TaskPanel';
import { TaskCard } from '../../components/features/TrackCards';
import Avatar, { shortName } from '../../components/ui/Avatar';
import Chip from '../../components/ui/Chip';
import { useHoverCard } from '../../components/ui/HoverCard';
import LabelPicker from '../../components/ui/LabelPicker';
import { FilterToggle, LoadError, SearchField } from '../../components/ui/Page';
import PeoplePicker from '../../components/ui/PeoplePicker';
import StateMark from '../../components/ui/StateMark';
import api from '../../lib/axios';
import type { Label } from '../../types/label';
import type { TrackTask } from '../../types/track';
import { TASK_STATUSES, formatNumber, getDue } from '../../utils/taskUtils';
import { getTaskState } from '../../utils/track';
import { translatePriority } from '../analytics/utils';
import TaskHeader from './TaskHeader';

type Task = TrackTask & {
  description?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  project?: { id: string; title: string; status: string; lecturer: { fullName: string } }; // Left out on a project's own board
  labels?: Label[];
};

const CARDS_PER_STEP = 30;
const MAX_CARDS = 300; // In one column; the API gives no more at once
const LABELS_PER_CARD = 2;

// Named like the task list's, so they come along when switching to it
const NO_FILTERS = { assignee: [] as string[], search: '', labelIds: [] as string[] };

export default function TaskKanban() {
  const { projectId } = useParams<{ projectId?: string }>();
  const user = useAuth().getCurrentUser();
  useWebSocketEvents();

  const { filters, query, changeFilters } = useUrlFilters(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const { taskId, openTask, closeTask } = useTaskPanel();
  const { move, movedId } = useMoveTask();
  const [dragged, setDragged] = useState<Task | null>(null);

  if (!user) return null;

  const isStudent = user.role === 'STUDENT';
  const canCreate = !isStudent || Boolean(projectId); // Same as the task list
  const activeFilters = [filters.assignee, filters.labelIds].filter((ids) => ids.length > 0).length;

  return (
    <>
      <TaskHeader view="/kanban" projectId={projectId} canCreate={canCreate} />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchField
          label="Tìm nhiệm vụ"
          value={filters.search}
          onChange={(search) => changeFilters({ search })}
        />
        <FilterToggle
          isOpen={showFilters}
          count={activeFilters}
          controls="board-filters"
          onToggle={() => setShowFilters(!showFilters)}
          onClear={() => changeFilters({ assignee: [], labelIds: [] })}
        />
      </div>

      {showFilters && (
        <div
          id="board-filters"
          className="mb-6 grid gap-4 border-y border-gray-200 py-5 sm:grid-cols-2"
        >
          {(!isStudent || projectId) && (
            <PeoplePicker
              projectId={projectId}
              selectedUsers={filters.assignee}
              onSelectionChange={(assignee) => changeFilters({ assignee })}
              placeholder="Tất cả người được giao"
              label="Người được giao"
            />
          )}
          <LabelPicker
            projectId={projectId}
            selectedLabelIds={filters.labelIds}
            onSelectionChange={(labelIds) => changeFilters({ labelIds })}
            placeholder="Tất cả nhãn"
          />
        </div>
      )}

      <div className="board">
        {TASK_STATUSES.map(({ id, fullName }) => (
          <Column
            // A new search starts from the top of the column again
            key={`${id} ${query}`}
            status={id}
            title={fullName}
            query={query}
            projectId={projectId}
            canEdit={!isStudent}
            openId={taskId}
            movedId={movedId}
            draggedId={dragged?.id}
            canDrop={dragged !== null && getMoves(dragged, user).some((next) => next.id === id)}
            canDrag={(task) => getMoves(task, user).length > 0}
            onDrag={setDragged}
            onDrop={() => {
              if (dragged) void move(dragged, id);
              setDragged(null);
            }}
            onOpen={openTask}
          />
        ))}
      </div>

      <TaskPanel taskId={taskId} onClose={closeTask} />
    </>
  );
}

interface ColumnProps {
  status: string;
  title: string;
  query: string;
  projectId?: string;
  canEdit: boolean;
  openId: string | null;
  movedId?: string;
  draggedId?: string;
  canDrop: boolean;
  canDrag: (task: Task) => boolean;
  onDrag: (task: Task | null) => void;
  onDrop: () => void;
  onOpen: (taskId: string) => void;
}

/** Loads its own cards, a step at a time: a board of thousands opens as fast as a small one */
function Column({ status, title, query, projectId, canDrop, onDrop, ...card }: ColumnProps) {
  const [limit, setLimit] = useState(CARDS_PER_STEP);
  const [isOver, setIsOver] = useState(false);

  const { data, isError, isFetching, refetch } = useQuery<{
    tasks: Task[];
    pagination: { totalCount: number };
  }>({
    queryKey: ['tasks', 'board', projectId, query, status, limit],
    queryFn: async () => {
      const params = new URLSearchParams(query);
      params.set('status', status);
      params.set('limit', String(limit));
      if (projectId) params.set('projectId', projectId);
      return (await api.get(`/tasks?${params}`)).data;
    },
    placeholderData: keepPreviousData,
  });
  const total = data?.pagination.totalCount ?? 0;
  const hidden = total - (data?.tasks.length ?? 0);

  return (
    <section
      aria-label={title}
      aria-busy={isFetching}
      className={`board-col ${canDrop ? 'open' : ''} ${canDrop && isOver ? 'over' : ''}`}
      onDragOver={(event) => {
        if (!canDrop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setIsOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        if (canDrop) onDrop();
      }}
    >
      <h2 className="board-head">
        {title}
        {data && <span className="font-medium text-gray-600">{formatNumber(total)}</span>}
      </h2>
      {isError && !data ? (
        <LoadError what="cột này" onRetry={refetch} />
      ) : !data ? (
        <div role="status">
          <span className="sr-only">Đang tải {title}...</span>
          {[0, 1, 2].map((bone) => (
            <div key={bone} aria-hidden className="board-card grid gap-2.5">
              <span className="bone h-3.5 w-4/5" />
              <span className="bone h-2.5 w-3/5" />
              <span className="bone h-5 w-2/5" />
            </div>
          ))}
        </div>
      ) : (
        <ul className="board-list" tabIndex={-1}>
          {data.tasks.map((task) => (
            <Card key={task.id} task={task} projectId={projectId} {...card} />
          ))}
          {total === 0 && (
            <li className="px-1 pb-2 text-sm text-gray-600">
              {query ? 'Không có việc nào khớp.' : 'Không có nhiệm vụ.'}
            </li>
          )}
          {hidden > 0 && limit >= MAX_CARDS && (
            <li className="px-1 pb-2 text-sm text-gray-600">
              Còn {formatNumber(hidden)} việc nữa. Lọc bớt hoặc mở danh sách để xem.
            </li>
          )}
          {hidden > 0 && limit < MAX_CARDS && (
            <li>
              <button
                type="button"
                disabled={isFetching}
                onClick={() => setLimit(limit + CARDS_PER_STEP)}
                className="btn-secondary btn-sm w-full"
              >
                {isFetching ? 'Đang tải...' : `Xem thêm (còn ${formatNumber(hidden)})`}
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

type CardProps = Pick<
  ColumnProps,
  'projectId' | 'canEdit' | 'openId' | 'movedId' | 'draggedId' | 'canDrag' | 'onDrag' | 'onOpen'
> & { task: Task };

function Card({
  task,
  projectId,
  canEdit,
  openId,
  movedId,
  draggedId,
  canDrag,
  onDrag,
  onOpen,
}: CardProps) {
  const hover = useHoverCard();
  const path = `${projectId ? `/projects/${projectId}` : ''}/tasks/${task.id}`;
  const { when, tone } = getDue(task);
  const labels = task.labels ?? [];

  return (
    <li
      draggable={canDrag(task)}
      onDragStart={(event: DragEvent) => {
        event.dataTransfer.effectAllowed = 'move';
        onDrag(task);
      }}
      onDragEnd={() => onDrag(null)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        onOpen(task.id);
      }}
      className={`board-card ${openId === task.id ? 'on' : ''} ${
        draggedId === task.id ? 'dragged' : ''
      } ${movedId === task.id ? 'landed' : ''}`}
      {...hover(<TaskCard task={task} lecturer={task.project?.lecturer.fullName} isFull />)}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5">
          <StateMark state={getTaskState(task)} size={18} />
        </span>
        <Link
          to={path}
          draggable={false}
          className="hv line-clamp-3 min-w-0 flex-1 break-words font-medium"
        >
          {task.title}
        </Link>
        {canEdit && (
          <Link
            to={`${path}/edit`}
            draggable={false}
            onClick={(event) => event.stopPropagation()}
            aria-label={`Chỉnh sửa: ${task.title}`}
            title="Chỉnh sửa"
            className="iconbtn -my-1 -mr-1.5 h-7 w-7"
          >
            <Edit aria-hidden className="h-4 w-4" />
          </Link>
        )}
      </div>
      {task.project && <p className="row-sub mt-1">{task.project.title}</p>}
      {labels.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {labels.slice(0, LABELS_PER_CARD).map((label) => (
            <Chip key={label.id}>{label.name}</Chip>
          ))}
          {labels.length > LABELS_PER_CARD && (
            <span className="text-sm text-gray-600">+{labels.length - LABELS_PER_CARD}</span>
          )}
        </div>
      )}
      <div className="mt-2.5 flex items-center justify-between gap-2 text-sm">
        <span className="who">
          <Avatar name={task.assignee.fullName} />
          <span className="truncate">{shortName(task.assignee.fullName)}</span>
        </span>
        <span className={`row-when ${tone ?? ''}`}>{when}</span>
      </div>
      {task.status !== 'COMPLETED' && ['HIGH', 'URGENT'].includes(task.priority) && (
        <p className="mt-2 text-sm font-medium text-error-700">
          Ưu tiên {translatePriority(task.priority).toLocaleLowerCase('vi')}
        </p>
      )}
    </li>
  );
}
