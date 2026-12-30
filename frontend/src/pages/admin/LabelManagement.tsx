import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { deleteLabel, getLabels } from '../../lib/labelApi';
import { getErrorMessage } from '../../utils/errorUtils';
import { getMatcher } from '../../utils/match';
import { formatDay } from '../../utils/taskUtils';
import LabelModal from '../../components/ui/LabelModal';
import { Empty, LoadError, LoadingRows, PageHeader, SearchField } from '../../components/ui/Page';
import Pagination, { ListTop } from '../../components/ui/Pagination';
import ProjectPicker from '../../components/ui/ProjectPicker';
import Table from '../../components/ui/Table';
import type { Label } from '../../types/label';
import { askConfirm } from '../../components/ui/Confirm';

const PAGE_SIZE = 20;

export default function LabelManagement() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [wantedPage, setPage] = useState(1);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [editing, setEditing] = useState<Label | 'new' | null>(null);

  const {
    data: labels,
    isError,
    refetch,
  } = useQuery({ queryKey: ['labels', 'all'], queryFn: () => getLabels() });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteLabel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['labels'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      toast.success('Đã xóa nhãn thành công');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể xóa nhãn'));
    },
  });

  const matches = getMatcher(search);
  const found = (labels ?? []).filter(
    (label) =>
      matches(label.name, label.creator.fullName, label.project?.title) &&
      (selectedProjects.length === 0 ||
        (label.projectId !== null && selectedProjects.includes(label.projectId))),
  );
  // Labels for every project first, then project by project
  found.sort((a, b) => (a.project?.title ?? '').localeCompare(b.project?.title ?? '', 'vi'));
  const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(wantedPage, totalPages); // The last label of a page may just have been deleted
  const pages = { currentPage: page, totalPages, totalCount: found.length, limit: PAGE_SIZE };

  return (
    <>
      <PageHeader title="Nhãn" subtitle="Nhãn để phân loại nhiệm vụ, chung hoặc riêng từng dự án.">
        <button type="button" onClick={() => setEditing('new')} className="btn-primary">
          <Plus aria-hidden className="mr-2 h-4 w-4" />
          Tạo nhãn
        </button>
      </PageHeader>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <SearchField
          label="Tìm theo tên nhãn, người tạo, dự án"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <div className="w-full sm:w-64">
          <ProjectPicker
            selectedProjects={selectedProjects}
            onSelectionChange={(ids) => {
              setSelectedProjects(ids);
              setPage(1);
            }}
          />
        </div>
      </div>

      {isError && !labels ? (
        <LoadError what="nhãn" onRetry={refetch} />
      ) : !labels ? (
        <LoadingRows what="nhãn" />
      ) : found.length === 0 ? (
        <Empty
          text={
            search || selectedProjects.length > 0
              ? 'Không có nhãn nào khớp với bộ lọc.'
              : 'Chưa có nhãn nào. Tạo nhãn đầu tiên để phân loại nhiệm vụ.'
          }
        />
      ) : (
        <>
          <ListTop {...pages} what="nhãn" onPageChange={setPage} />
          <Table
            label="Nhãn"
            rows={found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
            columns={[
              { label: 'Nhãn', cell: (label) => <span className="st">{label.name}</span> },
              { label: 'Dùng cho', cell: (label) => label.project?.title ?? 'Mọi dự án' },
              { label: 'Người tạo', cell: (label) => label.creator.fullName },
              { label: 'Ngày tạo', cell: (label) => formatDay(new Date(label.createdAt)) },
              {
                label: 'Thao tác',
                cell: (label) => (
                  <span className="flex gap-1">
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
                  </span>
                ),
              },
            ]}
          />
          <Pagination {...pages} onPageChange={setPage} className="mt-8" />
        </>
      )}

      {editing && (
        <LabelModal
          label={editing === 'new' ? undefined : editing}
          labels={labels ?? []}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
