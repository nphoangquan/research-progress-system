import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Edit, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import LabelModal from '../../components/ui/LabelModal';
import { LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import { useAuth } from '../../hooks/useAuth';
import api from '../../lib/axios';
import { deleteLabel, getLabels } from '../../lib/labelApi';
import type { Label } from '../../types/label';
import { getErrorMessage } from '../../utils/errorUtils';
import ProjectForm from './ProjectForm';
import { askConfirm } from '../../components/ui/Confirm';

/** Everything about a project that can be changed: its details, its labels, putting it away */
export default function ProjectSettings() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();
  const back = { to: `/projects/${id}`, label: 'Về dự án' };

  const {
    data: project,
    error,
    refetch,
  } = useQuery({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data.project,
  });

  const refresh = () => {
    for (const queryKey of [
      ['project', id],
      ['project-members', id],
      ['projects'],
      ['archived-projects'],
    ])
      queryClient.invalidateQueries({ queryKey });
  };
  const onError = (failure: unknown) => toast.error(getErrorMessage(failure));

  const isArchived = project?.status === 'ARCHIVED';
  const archiveMutation = useMutation({
    mutationFn: () =>
      api.put(`/projects/${id}`, { status: isArchived ? 'IN_PROGRESS' : 'ARCHIVED' }),
    onSuccess: () => {
      refresh();
      toast.success(isArchived ? 'Đã khôi phục dự án' : 'Đã lưu trữ dự án');
      navigate(isArchived ? `/projects/${id}` : '/projects');
    },
    onError,
  });
  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/projects/${id}`),
    onSuccess: () => {
      navigate('/projects');
      queryClient.removeQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['archived-projects'] });
      toast.success('Đã xóa dự án');
    },
    onError,
  });

  if (user?.role === 'STUDENT')
    return (
      <PageHeader
        back={back}
        title="Không có quyền truy cập"
        subtitle="Sinh viên không sửa được thông tin dự án."
      />
    );
  if ([403, 404].includes((error as any)?.response?.status))
    return (
      <PageHeader
        back={{ to: '/projects', label: 'Dự án' }}
        title="Không tìm thấy dự án"
        subtitle="Dự án đã bị xóa hoặc bạn không có quyền xem."
      />
    );
  if (error && !project) return <LoadError what="dự án" onRetry={refetch} />;
  if (!project) return <LoadingRows what="dự án" tall />;

  return (
    <>
      <PageHeader back={back} title="Chỉnh sửa dự án" subtitle={project.title} />
      <ProjectForm
        key={project.updatedAt}
        initial={{
          title: project.title,
          description: project.description ?? '',
          studentIds: project.students.map(({ studentId }: { studentId: string }) => studentId),
          lecturerId: project.lecturerId,
          status: project.status,
          progress: project.progress,
          startDate: project.startDate?.slice(0, 10) ?? '',
          endDate: project.endDate?.slice(0, 10) ?? '',
        }}
        cancelTo={`/projects/${id}`}
        save={(values) => api.put(`/projects/${id}`, values)}
        onSaved={() => {
          refresh();
          toast.success('Đã lưu dự án');
          navigate(`/projects/${id}`);
        }}
      />

      <div className="form mt-12">
        <ProjectLabels projectId={id!} />

        <section className="card flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-md">
            <h2 className="text-[17px] font-semibold">
              {isArchived ? 'Dự án đang được lưu trữ' : 'Lưu trữ dự án'}
            </h2>
            <p className="mt-0.5 text-gray-600">
              {isArchived
                ? 'Khôi phục để dự án trở lại danh sách, ở trạng thái đang thực hiện.'
                : 'Dự án rời khỏi danh sách nhưng vẫn mở lại được bất cứ lúc nào.'}
            </p>
          </div>
          <button
            type="button"
            disabled={archiveMutation.isPending}
            onClick={async () => {
              const isSure =
                isArchived ||
                (await askConfirm({
                  title: 'Lưu trữ dự án này?',
                  text: `${project.title} rời khỏi danh sách và ngừng nhận bài. Mở lại được trong Dự án đã lưu trữ.`,
                  action: 'Lưu trữ',
                }));
              if (isSure) archiveMutation.mutate();
            }}
            className="btn-secondary"
          >
            {isArchived ? 'Khôi phục' : 'Lưu trữ'}
          </button>
        </section>

        <section className="card flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-md">
            <h2 className="text-[17px] font-semibold">Xóa dự án</h2>
            <p className="mt-0.5 text-gray-600">
              Mất mọi nhiệm vụ, bài nộp và tài liệu của dự án, không lấy lại được.
            </p>
          </div>
          <button
            type="button"
            disabled={deleteMutation.isPending}
            onClick={async () => {
              const isSure = await askConfirm({
                title: 'Xóa vĩnh viễn dự án này?',
                text: `${project.title} mất cùng mọi nhiệm vụ, bài nộp và tài liệu. Không khôi phục được. Nếu chỉ muốn cất đi, hãy dùng Lưu trữ.`,
                action: 'Xóa dự án',
                danger: true,
              });
              if (isSure) deleteMutation.mutate();
            }}
            className="btn-danger"
          >
            {deleteMutation.isPending ? 'Đang xóa...' : 'Xóa dự án'}
          </button>
        </section>
      </div>
    </>
  );
}

function ProjectLabels({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Label | 'new' | null>(null);
  const {
    data: labels,
    isError,
    refetch,
  } = useQuery({ queryKey: ['labels', projectId], queryFn: () => getLabels(projectId) });
  const own = labels?.filter((label) => label.projectId === projectId);

  const deleteMutation = useMutation({
    mutationFn: deleteLabel,
    onSuccess: () => {
      for (const key of ['labels', 'tasks', 'task'])
        queryClient.invalidateQueries({ queryKey: [key] });
      toast.success('Đã xóa nhãn');
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể xóa nhãn')),
  });

  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-[17px] font-semibold">Nhãn của dự án</h2>
        <button type="button" onClick={() => setEditing('new')} className="btn-secondary">
          <Plus aria-hidden className="mr-2 h-4 w-4" />
          Tạo nhãn
        </button>
      </div>
      {isError && !own ? (
        <LoadError what="nhãn" onRetry={refetch} />
      ) : !own ? (
        <LoadingRows what="nhãn" />
      ) : own.length === 0 ? (
        <p className="text-gray-600">Chưa có nhãn riêng. Nhãn chung vẫn dùng được ở đây.</p>
      ) : (
        <ul>
          {own.map((label) => (
            <li key={label.id} className="flex items-center gap-1 py-0.5">
              <span className="mr-auto min-w-0 break-words">{label.name}</span>
              <button
                type="button"
                onClick={() => setEditing(label)}
                aria-label={`Đổi tên: ${label.name}`}
                title="Đổi tên"
                className="iconbtn"
              >
                <Edit aria-hidden className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  const isSure = await askConfirm({
                    title: `Xóa nhãn “${label.name}”?`,
                    text: 'Mọi nhiệm vụ đang gắn nhãn này sẽ mất nhãn. Không khôi phục được.',
                    action: 'Xóa nhãn',
                    danger: true,
                  });
                  if (isSure) deleteMutation.mutate(label.id);
                }}
                disabled={deleteMutation.isPending}
                aria-label={`Xóa: ${label.name}`}
                title="Xóa"
                className="iconbtn hover:text-error-700"
              >
                <Trash2 aria-hidden className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <LabelModal
          label={editing === 'new' ? undefined : editing}
          labels={labels ?? []}
          projectId={projectId}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
