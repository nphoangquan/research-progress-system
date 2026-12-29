import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { useTaskPanel } from '../../hooks/useTaskPanel';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useWebSocketEvents } from '../../hooks/useWebSocketEvents';
import FilterPresetManager from '../../components/FilterPresetManager';
import SelectDropdown from '../../components/ui/SelectDropdown';
import PeoplePicker from '../../components/ui/PeoplePicker';
import DueDateFilter from '../../components/ui/DueDateFilter';
import LabelPicker from '../../components/ui/LabelPicker';
import { Empty, FilterToggle, LoadError, LoadingRows, SearchField } from '../../components/ui/Page';
import Pagination, { ListTop } from '../../components/ui/Pagination';
import Segmented from '../../components/ui/Segmented';
import { useHoverCard } from '../../components/ui/HoverCard';
import TaskPanel from '../../components/features/TaskPanel';
import TaskRow, { RowList } from '../../components/features/TaskRow';
import { ProjectCardById, ScoreCard } from '../../components/features/TrackCards';
import TaskHeader from './TaskHeader';
import api from '../../lib/axios';
import type { Label } from '../../types/label';
import type { TrackTask } from '../../types/track';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import { TASK_STATUSES, formatDaysAgo, getDue, isOverdue } from '../../utils/taskUtils';
import { STATE_LABELS, getTaskState } from '../../utils/track';
import { translatePriority } from '../analytics/utils';
import { Edit, Trash2 } from 'lucide-react';
import { askConfirm, deleteTaskQuestion } from '../../components/ui/Confirm';

type Task = TrackTask & {
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  project?: { id: string; title: string; status: string; lecturer: { fullName: string } }; // Left out when listing one project
  labels?: Label[];
};

// Named like the API parameters, and like the filters people have already saved
const NO_FILTERS = {
  status: '',
  priority: '',
  assignee: [] as string[],
  dueDate: '',
  search: '',
  labelIds: [] as string[],
  gradeStatus: '',
};

const NO_FILTERS_NOR_QUEUE = { ...NO_FILTERS, queue: '' };

const PAGE_SIZE = 20;

const STUDENT_QUEUES = [
  { value: '', label: 'Tất cả' },
  { value: 'sent_back', label: 'Cần sửa lại' },
  { value: 'due_soon', label: 'Đến hạn 7 ngày' },
  { value: 'overdue', label: 'Quá hạn' },
  { value: 'to_review', label: 'Chờ chấm' },
];

const LECTURER_QUEUES = [
  { value: '', label: 'Tất cả' },
  { value: 'to_review', label: 'Chờ chấm' },
  { value: 'overdue', label: 'Quá hạn' },
  { value: 'due_soon', label: 'Đến hạn 7 ngày' },
  { value: 'sent_back', label: 'Cần sửa lại' },
];

/** Also shown at /projects/:projectId/tasks */
export default function TaskList() {
  const { projectId } = useParams<{ projectId?: string }>();
  const basePath = projectId ? `/projects/${projectId}/tasks` : '/tasks';
  const { getCurrentUser } = useAuth();
  const user = getCurrentUser();
  const queryClient = useQueryClient();

  // WebSocket integration
  useWebSocketEvents({
    projectId: projectId,
    enableTaskEvents: true,
    enableCommentEvents: false,
  });

  const {
    filters: { queue, ...filters },
    query,
    page,
    changeFilters,
    clearFilters,
    setPage,
  } = useUrlFilters(NO_FILTERS_NOR_QUEUE);
  const [showFilters, setShowFilters] = useState(false);
  const { taskId, openTask, closeTask } = useTaskPanel();
  const hover = useHoverCard();

  // The search box is always in view, so it does not count
  const activeFilters = Object.entries(filters).filter(
    ([key, value]) => key !== 'search' && value.length > 0,
  ).length;
  const clearMore = () => changeFilters({ ...NO_FILTERS, search: filters.search });
  const isFiltered = Boolean(queue || filters.search || activeFilters);

  const { data, isError, refetch } = useQuery({
    queryKey: ['tasks', projectId, query, page],
    queryFn: async () => {
      const params = new URLSearchParams(query);
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      if (projectId) params.set('projectId', projectId);
      const response = await api.get(`/tasks?${params}`);
      return response.data;
    },
    placeholderData: keepPreviousData,
  });

  const tasks: Task[] = data?.tasks || [];
  const pagination = data?.pagination;

  // Delete task mutation
  const deleteTaskMutation = useMutation({
    mutationFn: async (taskId: string) => {
      const response = await api.delete(`/tasks/${taskId}`);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Xóa nhiệm vụ thành công!');
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Xóa nhiệm vụ thất bại'));
    },
  });

  const handleDeleteTask = async (taskId: string, taskTitle: string) => {
    if (await askConfirm(deleteTaskQuestion(taskTitle))) deleteTaskMutation.mutate(taskId);
  };

  if (!user) return null;

  const isStudent = user.role === 'STUDENT';
  const canCreate = !isStudent || Boolean(projectId);

  const getAction = (task: Task) => {
    if (!isStudent) return task.status === 'REVIEW' ? 'Chấm' : 'Xem';
    if (task.assignee.id !== user.id || ['REVIEW', 'COMPLETED'].includes(task.status)) return 'Xem';
    if (task.submittedAt) return 'Sửa và nộp';
    return isOverdue(task.dueDate, task.status) ? 'Xem' : 'Nộp bài';
  };

  const renderTask = (task: Task) => {
    const state = getTaskState(task);
    const { when, tone } =
      state === 'wait' && task.submittedAt
        ? { when: `Nộp ${formatDaysAgo(task.submittedAt)}`, tone: undefined }
        : getDue(task);
    const action = getAction(task);
    return (
      <TaskRow
        key={task.id}
        task={task}
        state={state}
        subtitle={
          <>
            {task.project ? (
              <span {...hover(<ProjectCardById id={task.project.id} title={task.project.title} />)}>
                {task.project.title}
              </span>
            ) : (
              STATE_LABELS[state]
            )}
            {[
              '',
              `ưu tiên ${translatePriority(task.priority).toLocaleLowerCase('vi')}`,
              ...(task.labels ?? []).map(({ name }) => name),
            ].join(', ')}
          </>
        }
        when={when}
        tone={tone}
        isOpen={taskId === task.id}
        lecturer={task.project?.lecturer.fullName}
        onOpen={() => openTask(task.id)}
      >
        <span className="flex items-center gap-1">
          {task.grade ? (
            <span className="whitespace-nowrap px-2" {...hover(<ScoreCard grade={task.grade} />)}>
              <b className="font-semibold">{Number(task.grade.score).toLocaleString('vi-VN')}</b>{' '}
              điểm
            </span>
          ) : (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                openTask(task.id);
              }}
              aria-label={`${action}: ${task.title}`}
              className={`row-btn btn-sm ${action === 'Xem' ? 'btn-secondary' : 'btn-primary'}`}
            >
              {action}
            </button>
          )}
          {!isStudent && (
            // A click here must not open the panel as well
            <span className="flex" onClick={(event) => event.stopPropagation()}>
              <Link
                to={`${basePath}/${task.id}/edit`}
                aria-label={`Chỉnh sửa: ${task.title}`}
                title="Chỉnh sửa"
                className="iconbtn"
              >
                <Edit aria-hidden className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={() => handleDeleteTask(task.id, task.title)}
                aria-label={`Xóa: ${task.title}`}
                title="Xóa"
                className="iconbtn hover:text-error-700"
              >
                <Trash2 aria-hidden className="h-4 w-4" />
              </button>
            </span>
          )}
        </span>
      </TaskRow>
    );
  };

  return (
    <>
      <TaskHeader view="" projectId={projectId} canCreate={canCreate} />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Lọc nhanh"
          options={isStudent ? STUDENT_QUEUES : LECTURER_QUEUES}
          value={queue}
          onChange={(queue) => changeFilters({ queue })}
        />
        <SearchField
          label="Tìm nhiệm vụ"
          value={filters.search}
          onChange={(search) => changeFilters({ search })}
        />
        <FilterToggle
          isOpen={showFilters}
          count={activeFilters}
          controls="task-filters"
          onToggle={() => setShowFilters(!showFilters)}
          onClear={clearMore}
        />
      </div>

      {showFilters && (
        <div id="task-filters" className="mb-6 space-y-4 border-y border-gray-200 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectDropdown
              label="Trạng thái"
              options={[{ id: '', fullName: 'Tất cả trạng thái' }, ...TASK_STATUSES]}
              value={filters.status}
              onChange={(status) => changeFilters({ status })}
            />
            <SelectDropdown
              label="Mức độ ưu tiên"
              options={[
                { id: '', fullName: 'Tất cả mức độ ưu tiên' },
                { id: 'LOW', fullName: 'Thấp' },
                { id: 'MEDIUM', fullName: 'Trung bình' },
                { id: 'HIGH', fullName: 'Cao' },
                { id: 'URGENT', fullName: 'Khẩn cấp' },
              ]}
              value={filters.priority}
              onChange={(priority) => changeFilters({ priority })}
            />
            <DueDateFilter
              value={filters.dueDate}
              onChange={(dueDate) => changeFilters({ dueDate })}
            />
            {(!isStudent || projectId) && (
              <PeoplePicker
                projectId={projectId}
                selectedUsers={filters.assignee}
                onSelectionChange={(assignee) => changeFilters({ assignee })}
                placeholder="Tất cả người được giao"
                label="Người được giao"
              />
            )}
            <SelectDropdown
              label="Trạng thái chấm điểm"
              options={[
                { id: '', fullName: 'Tất cả' },
                { id: 'graded', fullName: 'Đã chấm điểm' },
                { id: 'ungraded', fullName: 'Chưa chấm điểm' },
              ]}
              value={filters.gradeStatus}
              onChange={(gradeStatus) => changeFilters({ gradeStatus })}
            />
          </div>
          <LabelPicker
            projectId={projectId}
            selectedLabelIds={filters.labelIds}
            onSelectionChange={(labelIds) => changeFilters({ labelIds })}
            placeholder="Tất cả nhãn"
          />
          <FilterPresetManager
            currentFilters={filters}
            onApplyPreset={(preset) => changeFilters({ ...NO_FILTERS, ...preset })}
          />
        </div>
      )}

      {isError && !data ? (
        <LoadError what="danh sách nhiệm vụ" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="nhiệm vụ" />
      ) : tasks.length > 0 ? (
        <>
          <ListTop {...pagination} what="nhiệm vụ" onPageChange={setPage} />
          <RowList tools={!isStudent}>{tasks.map(renderTask)}</RowList>
        </>
      ) : (
        <Empty
          text={
            isFiltered
              ? 'Không có nhiệm vụ nào khớp với bộ lọc.'
              : isStudent
                ? 'Bạn chưa có nhiệm vụ nào.'
                : 'Chưa có nhiệm vụ nào. Hãy tạo nhiệm vụ đầu tiên.'
          }
        >
          {isFiltered && (
            <button type="button" onClick={clearFilters} className="btn-secondary">
              Xem tất cả nhiệm vụ
            </button>
          )}
        </Empty>
      )}

      {pagination && (
        <div className="mt-6">
          <Pagination
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalCount={pagination.totalCount}
            limit={pagination.limit}
            onPageChange={setPage}
          />
        </div>
      )}

      <TaskPanel taskId={taskId} onClose={closeTask} />
    </>
  );
}
