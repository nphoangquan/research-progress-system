import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { toDay } from '../../components/ui/Calendar';
import { PageHeader } from '../../components/ui/Page';
import { useAuth } from '../../hooks/useAuth';
import api from '../../lib/axios';
import ProjectForm from './ProjectForm';

export default function CreateProject() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();

  if (user?.role === 'STUDENT')
    return (
      <PageHeader
        back={{ to: '/projects', label: 'Dự án' }}
        title="Không có quyền tạo dự án"
        subtitle="Giảng viên tạo dự án rồi thêm bạn vào."
      />
    );

  return (
    <>
      <PageHeader
        back={{ to: '/projects', label: 'Dự án' }}
        title="Tạo dự án"
        subtitle="Đặt tên, chọn người, rồi giao nhiệm vụ đầu tiên."
      />
      <ProjectForm
        isNew
        initial={{
          title: '',
          description: '',
          studentIds: [],
          lecturerId: user?.role === 'LECTURER' ? user.id : '',
          startDate: toDay(new Date()),
          endDate: '',
        }}
        cancelTo="/projects"
        save={(values) => api.post('/projects', values)}
        onSaved={(id) => {
          queryClient.invalidateQueries({ queryKey: ['projects'] });
          toast.success('Đã tạo dự án');
          navigate(`/projects/${id}`);
        }}
      />
    </>
  );
}
