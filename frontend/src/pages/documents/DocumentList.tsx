import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../hooks/useAuth';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { formatNumber } from '../../utils/taskUtils';
import DocumentRow from '../../components/features/DocumentRow';
import { RowList } from '../../components/features/TaskRow';
import {
  Empty,
  FilterToggle,
  LoadError,
  LoadingRows,
  PageHeader,
  SearchField,
} from '../../components/ui/Page';
import Pagination, { ListTop } from '../../components/ui/Pagination';
import ProjectPicker from '../../components/ui/ProjectPicker';
import Segmented from '../../components/ui/Segmented';
import SelectDropdown from '../../components/ui/SelectDropdown';
import PeoplePicker from '../../components/ui/PeoplePicker';
import api from '../../lib/axios';
import type { DocumentData } from '../../types/document';
import { getErrorMessage } from '../../utils/errorUtils';
import { documentCategoryLabels, documentStatusLabels } from '../analytics/utils';
import { askConfirm } from '../../components/ui/Confirm';

type Category = DocumentData['category'];

const STATUSES = [
  { id: '', fullName: 'Tất cả trạng thái' },
  ...Object.entries(documentStatusLabels).map(([id, fullName]) => ({ id, fullName })),
];
const DATES = [
  { id: '', fullName: 'Tất cả thời gian' },
  { id: 'today', fullName: 'Hôm nay' },
  { id: 'week', fullName: '7 ngày qua' },
  { id: 'month', fullName: '30 ngày qua' },
  { id: 'year', fullName: 'Một năm qua' },
];
const FILE_TYPES = [
  { id: '', fullName: 'Tất cả loại tệp' },
  { id: 'pdf', fullName: 'PDF' },
  { id: 'doc', fullName: 'Word' },
  { id: 'xls', fullName: 'Excel' },
  { id: 'ppt', fullName: 'PowerPoint' },
  { id: 'image', fullName: 'Ảnh' },
  { id: 'archive', fullName: 'Tệp nén' },
];

// The keys are the names of the API's parameters
const NO_FILTERS = {
  status: '',
  projectFilter: [] as string[],
  uploader: [] as string[],
  fileType: '',
  uploadDate: '',
  search: '',
  category: '',
};

/** Every document, or those of one project when the address names one */
export default function DocumentList() {
  const { projectId } = useParams<{ projectId?: string }>();
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();
  const isStudent = user?.role === 'STUDENT';

  const { filters, query, page, changeFilters, clearFilters, setPage } = useUrlFilters(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const { data, isError, refetch } = useQuery({
    queryKey: ['documents', projectId, query, page],
    queryFn: async () => {
      const params = new URLSearchParams(query);
      params.set('page', String(page));
      params.set('limit', '20');
      if (projectId) params.set('projectId', projectId);
      return (await api.get(`/documents?${params}`)).data;
    },
    placeholderData: keepPreviousData,
  });
  const documents: DocumentData[] = data?.documents ?? [];

  const { data: stats } = useQuery<{
    totalCount: number;
    categoryStats: { category: Category; count: number }[];
  }>({
    queryKey: ['document-stats', projectId],
    queryFn: async () =>
      (await api.get('/documents/stats', { params: projectId && { projectId } })).data,
  });

  const categories = stats?.categoryStats.filter(({ count }) => count > 0) ?? [];

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}`)).data.project,
    enabled: !!projectId,
  });

  const deleteMutation = useMutation({
    mutationFn: (documentId: string) => api.delete(`/documents/${documentId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['document-stats'] });
      toast.success('Xóa tài liệu thành công!');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Xóa tài liệu thất bại'));
    },
  });

  const handleDelete = async (document: DocumentData) => {
    const isSure = await askConfirm({
      title: 'Xóa tài liệu này?',
      text: `${document.fileName} bị xóa hẳn và không khôi phục được.`,
      action: 'Xóa tài liệu',
      danger: true,
    });
    if (isSure) deleteMutation.mutate(document.id);
  };

  const { search, category, ...others } = filters;
  const moreFilters = Object.values(others).filter((value) => value.length > 0).length;
  const isFiltered = Boolean(search || category || moreFilters);
  const upload = (
    <Link
      to={projectId ? `/projects/${projectId}/documents/upload` : '/documents/upload'}
      className="btn-primary"
    >
      <Upload aria-hidden className="mr-2 h-4 w-4" />
      Tải lên tài liệu
    </Link>
  );

  return (
    <>
      <PageHeader
        title={projectId ? 'Tài liệu dự án' : 'Tài liệu'}
        subtitle={projectId ? project?.title : 'Tệp của các dự án, mới nhất ở trên cùng.'}
        back={projectId ? { to: `/projects/${projectId}`, label: 'Về dự án' } : undefined}
      >
        {!projectId && (
          <Link to="/library" className="btn-secondary">
            Thư viện công khai
          </Link>
        )}
        {upload}
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        {stats && (categories.length > 1 || category) && (
          <Segmented
            label="Danh mục"
            options={[
              { value: '', label: `Tất cả ${formatNumber(stats.totalCount)}` },
              ...categories.map((stat) => ({
                value: stat.category as string,
                label: `${documentCategoryLabels[stat.category]} ${formatNumber(stat.count)}`,
              })),
            ]}
            value={category}
            onChange={(value) => changeFilters({ category: value })}
          />
        )}
        <SearchField
          label="Tìm tài liệu"
          value={search}
          onChange={(value) => changeFilters({ search: value })}
        />
        <FilterToggle
          isOpen={showFilters}
          count={moreFilters}
          controls="document-filters"
          onToggle={() => setShowFilters(!showFilters)}
          onClear={() => changeFilters({ ...NO_FILTERS, search, category })}
        />
      </div>

      {showFilters && (
        <div id="document-filters" className="mb-6 space-y-4 border-y border-gray-200 py-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectDropdown
              label="Trạng thái"
              options={STATUSES}
              value={filters.status}
              onChange={(status) => changeFilters({ status })}
            />
            <SelectDropdown
              label="Thời gian đăng"
              options={DATES}
              value={filters.uploadDate}
              onChange={(uploadDate) => changeFilters({ uploadDate })}
            />
            <SelectDropdown
              label="Loại tệp"
              options={FILE_TYPES}
              value={filters.fileType}
              onChange={(fileType) => changeFilters({ fileType })}
            />
            {!projectId && (
              <ProjectPicker
                selectedProjects={filters.projectFilter}
                onSelectionChange={(projectFilter) => changeFilters({ projectFilter })}
                label="Dự án"
              />
            )}
            {(!isStudent || projectId) && (
              <PeoplePicker
                projectId={projectId}
                selectedUsers={filters.uploader}
                onSelectionChange={(uploader) => changeFilters({ uploader })}
                placeholder="Tất cả người đăng"
                label="Người đăng"
              />
            )}
          </div>
        </div>
      )}

      {isError && !data ? (
        <LoadError what="tài liệu" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="tài liệu" />
      ) : documents.length > 0 ? (
        <>
          <ListTop {...data.pagination} what="tài liệu" onPageChange={setPage} />
          <RowList tools={!isStudent}>
            {documents.map((document) => (
              <DocumentRow
                key={document.id}
                document={document}
                subtitle={[
                  projectId ? documentCategoryLabels[document.category] : document.project.title,
                  document.fileName.split('.').pop()!.toUpperCase(),
                ].join(', ')}
                onDelete={isStudent ? undefined : () => handleDelete(document)}
              />
            ))}
          </RowList>
        </>
      ) : (
        <Empty
          text={
            isFiltered ? 'Không có tài liệu nào khớp với bộ lọc.' : 'Chưa có tài liệu nào ở đây.'
          }
        >
          {isFiltered ? (
            <button type="button" onClick={clearFilters} className="btn-secondary">
              Xóa bộ lọc
            </button>
          ) : (
            upload
          )}
        </Empty>
      )}

      {data?.pagination && (
        <Pagination {...data.pagination} onPageChange={setPage} className="mt-8" />
      )}
    </>
  );
}
