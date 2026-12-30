import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import DocumentRow from '../../components/features/DocumentRow';
import { RowList } from '../../components/features/TaskRow';
import { Empty, LoadError, LoadingRows, PageHeader, SearchField } from '../../components/ui/Page';
import Pagination from '../../components/ui/Pagination';
import Segmented from '../../components/ui/Segmented';
import api from '../../lib/axios';
import type { DocumentData } from '../../types/document';
import { documentCategoryLabels } from '../analytics/utils';

const CATEGORIES = [
  { value: '', label: 'Tất cả' },
  ...(['REFERENCE', 'TEMPLATE', 'GUIDELINE', 'SYSTEM'] as const).map((category) => ({
    value: category as string,
    label: documentCategoryLabels[category],
  })),
];

export default function PublicLibrary() {
  const [filters, setFilters] = useState({ category: '', search: '' });
  const [currentPage, setCurrentPage] = useState(1);

  const changeFilters = (changes: Partial<typeof filters>) => {
    setFilters((prev) => ({ ...prev, ...changes }));
    setCurrentPage(1);
  };

  const { data, isError, refetch } = useQuery({
    queryKey: ['documents', 'library', filters, currentPage],
    queryFn: async () =>
      (
        await api.get('/documents', {
          params: {
            projectId: 'system-library-project', // The library is stored as a project of its own
            category: filters.category || undefined,
            search: filters.search || undefined,
            page: currentPage,
            limit: 20,
          },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
  const documents: DocumentData[] = data?.documents ?? [];
  const isFiltered = Boolean(filters.category || filters.search);

  return (
    <>
      <PageHeader
        back={{ to: '/documents', label: 'Tất cả tài liệu' }}
        title="Thư viện công khai"
        subtitle="Tài liệu tham khảo, biểu mẫu và hướng dẫn dùng chung."
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Danh mục"
          options={CATEGORIES}
          value={filters.category}
          onChange={(category) => changeFilters({ category })}
        />
        <SearchField
          label="Tìm trong thư viện"
          value={filters.search}
          onChange={(search) => changeFilters({ search })}
        />
      </div>

      {isError && !data ? (
        <LoadError what="thư viện" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="thư viện" />
      ) : documents.length > 0 ? (
        <RowList>
          {documents.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              inLibrary
              subtitle={[
                documentCategoryLabels[document.category],
                document.fileName.split('.').pop()!.toUpperCase(),
                ...(document.accessLevel === 'LECTURER' ? ['chỉ giảng viên xem được'] : []),
              ].join(', ')}
            />
          ))}
        </RowList>
      ) : (
        <Empty
          text={
            isFiltered
              ? 'Không có tài liệu nào khớp với bộ lọc.'
              : 'Thư viện chưa có tài liệu nào. Quản trị viên là người đăng tài liệu ở đây.'
          }
        >
          {isFiltered && (
            <button
              type="button"
              onClick={() => changeFilters({ category: '', search: '' })}
              className="btn-secondary"
            >
              Xóa bộ lọc
            </button>
          )}
        </Empty>
      )}

      {data?.pagination && (
        <Pagination {...data.pagination} onPageChange={setCurrentPage} className="mt-8" />
      )}
    </>
  );
}
