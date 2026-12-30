import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { useWebSocketEvents } from '../../hooks/useWebSocketEvents';
import TaskComments from '../../components/features/TaskComments';
import TaskAttachments from '../../components/features/TaskAttachments';
import TaskInfoSidebar from '../../components/features/TaskInfoSidebar';
import TaskAttachmentUploadModal from '../../components/features/TaskAttachmentUploadModal';
import TaskGradeSummary from '../../components/features/TaskGradeSummary';
import TaskSubmissionHistory from '../../components/features/TaskSubmissionHistory';
import TaskSubmissionForm from '../../components/features/TaskSubmission';
import TaskReviewActions from '../../components/features/TaskReviewActions';
import StudentNotice from '../../components/features/StudentNotice';
import { ExtensionDecision } from '../../components/features/TaskExtension';
import TaskGradeModal from '../../components/features/TaskGradeModal';
import { formatDateTime } from '../../utils/taskUtils';
import { STATE_LABELS, getTaskState } from '../../utils/track';
import api from '../../lib/axios';
import { refreshTask } from '../../lib/queryClient';
import { taskQuery } from '../../lib/taskQuery';
import { downloadFile } from '../../lib/files';
import { getTaskAccess } from '../../utils/taskAccess';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import { Edit, Trash2 } from 'lucide-react';
import { Empty, LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import { askConfirm, deleteTaskQuestion } from '../../components/ui/Confirm';

interface Comment {
  id: string;
  content: string;
  author: {
    id: string;
    fullName: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

interface Attachment {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  description: string | null;
  uploadedBy: string;
  uploader: {
    id: string;
    fullName: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

/** Also shown at /projects/:projectId/tasks/:id */
export default function TaskDetail() {
  const { id, projectId } = useParams<{ id: string; projectId?: string }>();
  const listPath = projectId ? `/projects/${projectId}/tasks` : '/tasks';
  const navigate = useNavigate();
  const { getCurrentUser } = useAuth();
  const user = getCurrentUser();
  const queryClient = useQueryClient();

  // WebSocket integration
  useWebSocketEvents({
    taskId: id,
    enableTaskEvents: true,
    enableCommentEvents: true,
  });

  const [isEditing, setIsEditing] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showGradeModal, setShowGradeModal] = useState(false);
  const [editData, setEditData] = useState({
    title: '',
    description: '',
    status: '',
    priority: '',
    assigneeId: '',
    dueDate: '',
  });

  // Fetch task data
  const { data: task, isLoading, isError, refetch } = useQuery(taskQuery(id));

  // Fetch comments
  const { data: comments } = useQuery<Comment[]>({
    queryKey: ['task-comments', id],
    queryFn: async () => {
      const response = await api.get(`/comments/task/${id}`);
      return response.data.comments;
    },
    enabled: !!id,
  });

  // Fetch attachments
  const { data: attachments } = useQuery<Attachment[]>({
    queryKey: ['task-attachments', id],
    queryFn: async () => {
      const response = await api.get(`/task-attachments/${id}`);
      return response.data.attachments;
    },
    enabled: !!id,
  });

  // Only project members can be given the task
  const memberProjectId = task?.project.id;
  const { data: projectMembers } = useQuery({
    queryKey: ['project-members', memberProjectId],
    queryFn: async () => {
      const { project } = (await api.get(`/projects/${memberProjectId}`)).data;
      return [
        { ...project.lecturer, role: 'Giảng viên' },
        ...project.students.map(({ student }: any) => ({ ...student, role: 'Sinh viên' })),
      ];
    },
    enabled: user?.role !== 'STUDENT' && !!memberProjectId,
  });

  // Update task mutation
  const updateTaskMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await api.put(`/tasks/${id}`, data);
      return response.data;
    },
    onSuccess: () => {
      refreshTask(id);
      setIsEditing(false);
      toast.success('Cập nhật nhiệm vụ thành công!');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Cập nhật nhiệm vụ thất bại'));
      queryClient.invalidateQueries({ queryKey: ['task', id] }); // Shows the newer hand-in, if that is why
    },
  });

  // Delete task mutation
  const deleteTaskMutation = useMutation({
    mutationFn: async () => {
      const response = await api.delete(`/tasks/${id}`);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Xóa nhiệm vụ thành công!');
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      navigate(listPath);
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Xóa nhiệm vụ thất bại'));
    },
  });

  // Populate editData when task is loaded
  useEffect(() => {
    if (task) {
      setEditData({
        title: task.title || '',
        description: task.description || '',
        status: task.status || '',
        priority: task.priority || '',
        assigneeId: task.assignee?.id || '',
        dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : '',
      });
    }
  }, [task]);

  const deleteAttachmentMutation = useMutation({
    mutationFn: async (attachmentId: string) => {
      await api.delete(`/task-attachments/${attachmentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task-attachments', id] });
      toast.success('Xóa tệp đính kèm thành công!');
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Xóa tệp đính kèm thất bại'));
    },
  });

  const handleEdit = () => {
    if (task) {
      setEditData({
        title: task.title,
        description: task.description || '',
        status: task.status,
        priority: task.priority,
        assigneeId: task.assignee?.id || '',
        dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : '',
      });
      setIsEditing(true);
    }
  };

  const handleSave = () => {
    updateTaskMutation.mutate(editData);
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    const isSure = await askConfirm({
      title: 'Xóa tệp đính kèm này?',
      text: 'Tệp bị xóa hẳn khỏi nhiệm vụ và không khôi phục được.',
      action: 'Xóa tệp',
      danger: true,
    });
    if (isSure) deleteAttachmentMutation.mutate(attachmentId);
  };

  const handleDownloadFile = (attachmentId: string, fileName: string) =>
    downloadFile(`/task-attachments/${attachmentId}/file`, fileName);

  if (isLoading) return <LoadingRows what="nhiệm vụ" tall />;
  if (isError) return <LoadError what="nhiệm vụ" onRetry={refetch} />;
  if (!task) {
    return (
      <Empty text="Nhiệm vụ không tồn tại hoặc bạn không có quyền xem.">
        <Link to={listPath} className="btn-secondary">
          Về danh sách nhiệm vụ
        </Link>
      </Empty>
    );
  }

  const access = getTaskAccess(task, user);
  const { canManageGrade, sentBack, canSubmit } = access;
  const reviewing = access.canReview && !isEditing;
  const canDecideExtension = access.canDecideExtension && !isEditing;
  const [extension] = task.extensionRequests;

  const gradeSummary = (
    <TaskGradeSummary
      grade={task.grade}
      canManage={canManageGrade}
      onManage={() => setShowGradeModal(true)}
      formatDateTime={formatDateTime}
    />
  );

  const history = task.submissions.length > 0 && (
    <TaskSubmissionHistory
      submissions={task.submissions}
      openLatest={!(sentBack && user?.role === 'STUDENT')}
      onDownload={handleDownloadFile}
    />
  );

  const state = getTaskState(task);

  return (
    <>
      <PageHeader
        back={{ to: listPath, label: projectId ? 'Nhiệm vụ của dự án' : 'Tất cả nhiệm vụ' }}
        title={
          isEditing ? (
            <input
              type="text"
              aria-label="Tên nhiệm vụ"
              value={editData.title}
              onChange={(e) => setEditData((prev) => ({ ...prev, title: e.target.value }))}
              className="input text-xl font-semibold"
              autoFocus
            />
          ) : (
            task.title
          )
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className={`st ${state}`}>{STATE_LABELS[state]}</span>
            <Link to={`/projects/${task.project.id}`} className="hv">
              {task.project.title}
            </Link>
          </span>
        }
      >
        {user?.role !== 'STUDENT' &&
          (isEditing ? (
            <>
              <button type="button" onClick={() => setIsEditing(false)} className="btn-secondary">
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={updateTaskMutation.isPending}
                className="btn-primary"
              >
                Lưu
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={handleEdit} className="btn-secondary">
                <Edit aria-hidden className="mr-2 h-4 w-4" />
                Chỉnh sửa
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (await askConfirm(deleteTaskQuestion(task.title))) deleteTaskMutation.mutate();
                }}
                disabled={deleteTaskMutation.isPending}
                aria-label="Xóa nhiệm vụ"
                title="Xóa nhiệm vụ"
                className="iconbtn hover:text-error-700"
              >
                <Trash2 aria-hidden className="h-5 w-5" />
              </button>
            </>
          ))}
      </PageHeader>

      <div className="two">
        <div className="min-w-0 space-y-9">
          {user?.role === 'STUDENT' && (
            <StudentNotice
              task={task}
              onAskLecturer={() => document.getElementById('task-comment')?.focus()}
            />
          )}
          {canDecideExtension && <ExtensionDecision taskId={task.id} request={extension} />}
          {task.grade && !reviewing && gradeSummary}

          {reviewing && (
            <>
              {history}
              <TaskReviewActions
                disabled={updateTaskMutation.isPending}
                currentScore={task.grade?.score}
                onReview={(review) =>
                  updateTaskMutation.mutate({
                    ...review,
                    submissionId: task.submissions[0]?.id ?? null,
                  })
                }
              />
            </>
          )}

          <details open={!reviewing} className="card">
            <summary className="mb-2 cursor-pointer">Yêu cầu</summary>
            <div>
              {isEditing ? (
                <textarea
                  aria-label="Mô tả nhiệm vụ"
                  value={editData.description}
                  onChange={(e) =>
                    setEditData((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="input"
                  rows={4}
                  placeholder="Thêm mô tả..."
                />
              ) : (
                <p className="max-w-prose whitespace-pre-line break-words text-gray-700">
                  {task.description || 'Chưa có mô tả.'}
                </p>
              )}
            </div>
          </details>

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

          {!reviewing && history}
          {!task.grade && canManageGrade && !reviewing && gradeSummary}

          <TaskComments taskId={id!} comments={comments} currentUserId={user?.id} />

          <TaskAttachments
            attachments={attachments}
            currentUserId={user?.id}
            userRole={user?.role}
            onUploadClick={() => setShowUploadModal(true)}
            onDownload={handleDownloadFile}
            onDelete={handleDeleteAttachment}
          />
        </div>

        <TaskInfoSidebar
          task={task}
          isEditing={isEditing}
          editData={editData}
          onEditDataChange={(data) => setEditData((prev) => ({ ...prev, ...data }))}
          projectMembers={projectMembers}
        />
      </div>

      {/* Upload Attachment Modal */}
      <TaskAttachmentUploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        taskId={id!}
        onSuccess={() => {
          queryClient.invalidateQueries({
            queryKey: ['task-attachments', id],
          });
        }}
      />

      {showGradeModal && (
        <TaskGradeModal
          onClose={() => setShowGradeModal(false)}
          taskId={id!}
          grade={task.grade}
          onSuccess={() => {
            refetch();
            queryClient.invalidateQueries({ queryKey: ['task', id] });
          }}
        />
      )}
    </>
  );
}
