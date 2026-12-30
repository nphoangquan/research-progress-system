import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { PageHeader } from '../../components/ui/Page';
import Segmented from '../../components/ui/Segmented';

interface TaskHeaderProps {
  view: '' | '/kanban';
  projectId?: string;
  canCreate: boolean;
}

/** The list and the board are two views of the same tasks */
export default function TaskHeader({ view, projectId, canCreate }: TaskHeaderProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const basePath = projectId ? `/projects/${projectId}/tasks` : '/tasks';
  return (
    <PageHeader
      title={projectId ? 'Nhiệm vụ dự án' : 'Nhiệm vụ'}
      subtitle={
        view
          ? 'Kéo thẻ sang cột khác, hoặc bấm vào thẻ, để đổi trạng thái.'
          : 'Bấm một hàng để xem, nộp hoặc chấm ngay bên cạnh.'
      }
      back={projectId ? { to: `/projects/${projectId}`, label: 'Về dự án' } : undefined}
    >
      <Segmented
        label="Cách xem"
        options={[
          { value: '', label: 'Danh sách' },
          { value: '/kanban', label: 'Kanban' },
        ]}
        value={view}
        onChange={(next) => {
          // Search and filters come along to the other view
          const kept = new URLSearchParams(params);
          for (const key of ['task', 'page']) kept.delete(key);
          navigate(`${basePath}${next}?${kept}`);
        }}
      />
      {canCreate && (
        <Link to={`${basePath}/new`} className="btn-primary">
          <Plus aria-hidden className="mr-2 h-4 w-4" />
          Tạo nhiệm vụ
        </Link>
      )}
    </PageHeader>
  );
}
