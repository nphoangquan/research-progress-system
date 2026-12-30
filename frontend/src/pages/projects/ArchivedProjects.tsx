import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Empty, LoadError, LoadingRows, PageHeader, SearchField } from '../../components/ui/Page';
import Pagination from '../../components/ui/Pagination';
import Table from '../../components/ui/Table';
import { useAuth } from '../../hooks/useAuth';
import api from '../../lib/axios';
import type { Project } from '../../types/project';
import { getErrorMessage } from '../../utils/errorUtils';
import { formatDay } from '../../utils/taskUtils';

export default function ArchivedProjects() {
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isError, refetch } = useQuery<{
    projects: Project[];
    pagination: { page: number; limit: number; total: number; pages: number };
  }>({
    queryKey: ['archived-projects', search, page],
    queryFn: async () =>
      (await api.get('/projects/archived', { params: { page, limit: 20, search } })).data,
    placeholderData: keepPreviousData,
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => api.put(`/projects/${id}`, { status: 'IN_PROGRESS' }),
    onSuccess: () => {
      setPage(1); // the last one on a page leaves nothing there
      for (const key of ['archived-projects', 'projects', 'project'])
        queryClient.invalidateQueries({ queryKey: [key] });
      toast.success('Đã khôi phục dự án');
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể khôi phục dự án')),
  });

  const columns = [
    {
      label: 'Dự án',
      cell: ({ id, title }: Project) => (
        <Link to={`/projects/${id}`} className="hv font-medium">
          {title}
        </Link>
      ),
    },
    { label: 'Giảng viên', cell: ({ lecturer }: Project) => lecturer.fullName },
    {
      label: 'Sinh viên',
      cell: ({ students }: Project) => students.map(({ student }) => student.fullName).join(', '),
    },
    { label: 'Nhiệm vụ', cell: ({ _count }: Project) => _count.tasks },
    { label: 'Tài liệu', cell: ({ _count }: Project) => _count.documents },
    { label: 'Tiến độ', cell: ({ progress }: Project) => `${progress}%` },
    { label: 'Sửa lần cuối', cell: ({ updatedAt }: Project) => formatDay(new Date(updatedAt)) },
  ];

  return (
    <>
      <PageHeader
        back={{ to: '/projects', label: 'Dự án' }}
        title="Dự án đã lưu trữ"
        subtitle="Không còn trong danh sách dự án, nhưng vẫn mở xem được."
      />
      <div className="mb-8 flex max-w-xl">
        <SearchField
          label="Tìm dự án đã lưu trữ"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>

      {isError && !data ? (
        <LoadError what="dự án đã lưu trữ" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="dự án đã lưu trữ" />
      ) : data.projects.length === 0 ? (
        <Empty text={search ? 'Không có dự án nào khớp.' : 'Chưa có dự án nào được lưu trữ.'} />
      ) : (
        <>
          <Table
            label="Dự án đã lưu trữ"
            rows={data.projects}
            columns={
              user?.role === 'STUDENT'
                ? columns
                : [
                    ...columns,
                    {
                      label: 'Thao tác',
                      cell: ({ id, title }) => (
                        <button
                          type="button"
                          onClick={() => restoreMutation.mutate(id)}
                          disabled={restoreMutation.isPending}
                          aria-label={`Khôi phục: ${title}`}
                          className="btn-secondary"
                        >
                          <RotateCcw aria-hidden className="mr-2 h-4 w-4" />
                          Khôi phục
                        </button>
                      ),
                    },
                  ]
            }
          />
          <Pagination
            currentPage={data.pagination.page}
            totalPages={data.pagination.pages}
            totalCount={data.pagination.total}
            limit={data.pagination.limit}
            onPageChange={setPage}
            className="mt-6"
          />
        </>
      )}
    </>
  );
}
