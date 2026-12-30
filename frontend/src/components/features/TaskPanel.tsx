import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Edit, Maximize2, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { downloadFile } from '../../lib/files';
import { refreshTask } from '../../lib/queryClient';
import { taskQuery } from '../../lib/taskQuery';
import { useAuth } from '../../hooks/useAuth';
import { getMoves, useMoveTask } from '../../hooks/useMoveTask';
import { askConfirm, deleteTaskQuestion } from '../ui/Confirm';
import { useHoverCard } from '../ui/HoverCard';
import SelectDropdown from '../ui/SelectDropdown';
import { PersonCard, ProjectCardById } from './TrackCards';
import type { TaskData } from '../../types/task';
import { getErrorMessage } from '../../utils/errorUtils';
import { getTaskAccess } from '../../utils/taskAccess';
import {
  TASK_STATUSES,
  formatDateTime,
  formatDay,
  getDue,
  getDueDateEnd,
} from '../../utils/taskUtils';
import { STATE_LABELS, getTaskState } from '../../utils/track';
import StudentNotice from './StudentNotice';
import { ExtensionDecision } from './TaskExtension';
import TaskGradeSummary from './TaskGradeSummary';
import TaskReviewActions from './TaskReviewActions';
import TaskSubmissionForm from './TaskSubmission';
import TaskSubmissionHistory from './TaskSubmissionHistory';

interface TaskPanelProps {
  taskId: string | null;
  onClose: () => void;
}

/** One task beside the list it came from: read it, grade it or hand it in without leaving the page */
export default function TaskPanel({ taskId, onClose }: TaskPanelProps) {
  const [shownId, setShownId] = useState(taskId); // Stays while the panel slides out
  if (taskId && taskId !== shownId) setShownId(taskId);
  const panelRef = useRef<HTMLElement>(null);
  const openerRef = useRef<Element | null>(null);
  const isOpen = taskId !== null;

  const { data: task, isError } = useQuery(taskQuery(shownId));
  const user = useAuth().getCurrentUser();
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/tasks/${id}`),
    onSuccess: () => {
      toast.success('Đã xóa nhiệm vụ');
      onClose();
      refreshTask();
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Xóa nhiệm vụ thất bại')),
  });

  useEffect(() => {
    const panel = panelRef.current!;
    panel.inert = !isOpen;
    if (!isOpen) return;

    openerRef.current = document.activeElement;
    // On a phone the panel covers the page, so the page behind it is out of reach
    const page = document.getElementById('root')!;
    const coversPage = window.matchMedia('(max-width: 767px)').matches;
    page.inert = coversPage;
    document.body.classList.add('has-panel');
    return () => {
      page.inert = false;
      document.body.classList.remove('has-panel');
      const opener = openerRef.current as HTMLElement | null;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!taskId) return;
    panelRef.current!.scrollTop = 0;
    panelRef.current!.focus({ preventScroll: true });
  }, [taskId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (!document.querySelector('[aria-modal="true"], #global-search-list')) onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  return createPortal(
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={task ? `Nhiệm vụ: ${task.title}` : 'Nhiệm vụ'}
      className={`side raised ${isOpen ? 'on' : ''}`}
    >
      {shownId && (
        <>
          <div className="side-bar">
            {task && (
              <span className={`st ${getTaskState(task)}`}>{STATE_LABELS[getTaskState(task)]}</span>
            )}
            <span className="ml-auto" />
            {task && getTaskAccess(task, user).canManageGrade && (
              <>
                <Link
                  to={`/tasks/${task.id}/edit`}
                  aria-label="Chỉnh sửa nhiệm vụ"
                  title="Chỉnh sửa"
                  className="iconbtn"
                >
                  <Edit aria-hidden className="h-[18px] w-[18px]" />
                </Link>
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={async () => {
                    if (await askConfirm(deleteTaskQuestion(task.title)))
                      deleteMutation.mutate(task.id);
                  }}
                  aria-label="Xóa nhiệm vụ"
                  title="Xóa"
                  className="iconbtn hover:text-error-700"
                >
                  <Trash2 aria-hidden className="h-[18px] w-[18px]" />
                </button>
              </>
            )}
            <Link
              to={`/tasks/${shownId}`}
              aria-label="Mở trang đầy đủ"
              title="Mở trang đầy đủ"
              className="iconbtn"
            >
              <Maximize2 aria-hidden className="h-[18px] w-[18px]" />
            </Link>
            <button type="button" onClick={onClose} aria-label="Đóng" className="iconbtn">
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
          {task ? (
            <PanelBody key={task.id} task={task} onClose={onClose} />
          ) : (
            <p role="status" className="py-10 text-gray-600">
              {isError
                ? 'Không mở được nhiệm vụ này. Có thể nó đã bị xóa hoặc bạn không có quyền xem.'
                : 'Đang tải nhiệm vụ...'}
            </p>
          )}
        </>
      )}
    </aside>,
    document.body,
  );
}

function PanelBody({ task, onClose }: { task: TaskData; onClose: () => void }) {
  const user = useAuth().getCurrentUser();
  const navigate = useNavigate();
  const { canReview, canDecideExtension, canSubmit, sentBack } = getTaskAccess(task, user);
  const { when, tone } = getDue(task);
  const hover = useHoverCard();
  const { move, isMoving } = useMoveTask();
  const moves = getMoves(task, user);
  const isStudent = user?.role === 'STUDENT';

  const reviewMutation = useMutation({
    mutationFn: async (review: { status: string }) =>
      api.put(`/tasks/${task.id}`, { ...review, submissionId: task.submissions[0]?.id ?? null }),
    onSuccess: (_, review) => {
      toast.success(review.status === 'COMPLETED' ? 'Đã duyệt bài' : 'Đã trả bài để sửa');
      onClose();
    },
    onError: (error: any) => toast.error(getErrorMessage(error, 'Không lưu được kết quả chấm')),
    onSettled: () => refreshTask(task.id), // After an error too: there may be a newer hand-in
  });

  const history = task.submissions.length > 0 && (
    <TaskSubmissionHistory
      submissions={task.submissions}
      openLatest={!(sentBack && isStudent)}
      onDownload={(id, name) => downloadFile(`/task-attachments/${id}/file`, name)}
    />
  );

  return (
    <>
      <h2 className="side-title mb-1">{task.title}</h2>
      <Link
        to={`/projects/${task.project.id}`}
        className="hv text-sm text-gray-500"
        {...hover(<ProjectCardById {...task.project} />)}
      >
        {task.project.title}
      </Link>

      <dl className="facts">
        <div>
          <dt>Người làm</dt>
          <dd>
            <span {...hover(<PersonCard person={task.assignee} />)}>{task.assignee.fullName}</span>
          </dd>
        </div>
        <div>
          <dt>Hạn nộp</dt>
          <dd>
            {task.dueDate ? formatDay(getDueDateEnd(task.dueDate)) : 'Chưa đặt'}
            {tone && <span className={`row-when ${tone} block`}>{when}</span>}
          </dd>
        </div>
      </dl>

      {moves.length > 0 && (
        <div className={`mb-6 mt-4 max-w-60 ${isMoving ? 'pointer-events-none' : ''}`}>
          <SelectDropdown
            label="Trạng thái"
            options={TASK_STATUSES.filter(
              (status) => status.id === task.status || moves.includes(status),
            )}
            value={task.status}
            onChange={(status) => {
              if (status !== task.status) void move(task, status);
            }}
          />
        </div>
      )}

      <div className="side-parts">
        {isStudent && (
          <StudentNotice task={task} onAskLecturer={() => navigate(`/tasks/${task.id}`)} />
        )}
        {task.description && (
          <p className="whitespace-pre-line break-words text-gray-700">{task.description}</p>
        )}
        {canDecideExtension && (
          <ExtensionDecision taskId={task.id} request={task.extensionRequests[0]} />
        )}
        {canReview && history}
        {canReview && (
          <TaskReviewActions
            disabled={reviewMutation.isPending}
            currentScore={task.grade?.score}
            onReview={(review) => reviewMutation.mutate(review)}
          />
        )}
        {canSubmit && (
          <TaskSubmissionForm
            taskId={task.id}
            open={task.status !== 'REVIEW'}
            title={
              task.status === 'REVIEW'
                ? 'Nộp bản khác'
                : sentBack
                  ? `Bài nộp lần ${task.submissions.length + 1}`
                  : 'Bài nộp'
            }
          />
        )}
        {!canReview && history}
        {task.grade && !canReview && (
          <TaskGradeSummary
            grade={task.grade}
            canManage={false}
            onManage={onClose}
            formatDateTime={formatDateTime}
          />
        )}
      </div>
    </>
  );
}
