import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Edit, Eye, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../hooks/useAuth';
import Avatar from '../../components/ui/Avatar';
import { askConfirm } from '../../components/ui/Confirm';
import { Empty, LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import api from '../../lib/axios';
import { downloadFile, viewFile } from '../../lib/files';
import type { DocumentData } from '../../types/document';
import { getErrorMessage } from '../../utils/errorUtils';
import { sanitizeHTML } from '../../utils/sanitize';
import { formatDateTime, formatFileSize } from '../../utils/taskUtils';
import { documentCategoryLabels, documentStatusLabels } from '../analytics/utils';

type DocumentDetailData = DocumentData & {
  errorMessage?: string;
  updatedAt: string;
  project: { lecturerId: string; isSystemProject: boolean };
};

const INDEX_LABELS = {
  PENDING: 'Đang chờ đọc',
  PROCESSING: 'Đang đọc',
  INDEXED: 'Đã đọc nội dung',
  FAILED: 'Không đọc được',
};

export default function DocumentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();

  const {
    data: document,
    isLoading,
    isError,
    refetch,
  } = useQuery<DocumentDetailData>({
    queryKey: ['document', id],
    queryFn: async () => (await api.get(`/documents/${id}`)).data.document,
    enabled: !!id,
  });

  const back = document?.project.isSystemProject
    ? { to: '/library', label: 'Thư viện công khai' }
    : document
      ? { to: `/projects/${document.project.id}/documents`, label: 'Tài liệu dự án' }
      : { to: '/documents', label: 'Tất cả tài liệu' };

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/documents/${id}`),
    onSuccess: () => {
      for (const key of ['documents', 'document-stats', 'project']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast.success('Xóa tài liệu thành công!');
      navigate(back.to);
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Xóa tài liệu thất bại'));
    },
  });

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/documents/${id}`);
      toast.success('Đã sao chép liên kết');
    } catch {
      toast.error('Không thể sao chép liên kết');
    }
  };

  if (!user) return null;
  if (isLoading) return <LoadingRows what="tài liệu" tall />;
  if (isError) return <LoadError what="tài liệu" onRetry={refetch} />;
  if (!document) {
    return (
      <Empty text="Tài liệu không tồn tại hoặc bạn không có quyền xem.">
        <Link to="/documents" className="btn-secondary">
          Về danh sách tài liệu
        </Link>
      </Empty>
    );
  }

  const canEdit =
    user.role === 'ADMIN' || (user.role === 'LECTURER' && document.project.lecturerId === user.id);

  return (
    <>
      <PageHeader
        back={back}
        title={document.fileName}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className={`st ${document.status}`}>{documentStatusLabels[document.status]}</span>
            {document.project.isSystemProject ? (
              document.project.title
            ) : (
              <Link to={`/projects/${document.project.id}`} className="hv">
                {document.project.title}
              </Link>
            )}
          </span>
        }
      >
        <button
          type="button"
          onClick={() =>
            viewFile(`/documents/${document.id}/file`, document.fileName, document.mimeType)
          }
          className="btn-primary"
        >
          <Eye aria-hidden className="mr-2 h-4 w-4" />
          Xem
        </button>
        <button
          type="button"
          onClick={() => downloadFile(`/documents/${document.id}/file`, document.fileName)}
          className="btn-secondary"
        >
          <Download aria-hidden className="mr-2 h-4 w-4" />
          Tải xuống
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          aria-label="Sao chép liên kết"
          title="Sao chép liên kết"
          className="iconbtn"
        >
          <Copy aria-hidden className="h-4 w-4" />
        </button>
        {canEdit && (
          <>
            <Link
              to={`/documents/${document.id}/edit`}
              aria-label="Chỉnh sửa tài liệu"
              title="Chỉnh sửa"
              className="iconbtn"
            >
              <Edit aria-hidden className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={async () => {
                const isSure = await askConfirm({
                  title: 'Xóa tài liệu này?',
                  text: `${document.fileName} bị xóa hẳn và không khôi phục được.`,
                  action: 'Xóa tài liệu',
                  danger: true,
                });
                if (isSure) deleteMutation.mutate();
              }}
              disabled={deleteMutation.isPending}
              aria-label="Xóa tài liệu"
              title="Xóa"
              className="iconbtn hover:text-error-700"
            >
              <Trash2 aria-hidden className="h-4 w-4" />
            </button>
          </>
        )}
      </PageHeader>

      <div className="two">
        <section className="card min-w-0">
          <h2 className="mb-2 text-[17px] font-semibold">Mô tả</h2>
          {document.description ? (
            <div
              className="max-w-prose whitespace-pre-line break-words text-gray-700"
              dangerouslySetInnerHTML={{ __html: sanitizeHTML(document.description) }}
            />
          ) : (
            <p className="text-gray-600">Người đăng chưa viết mô tả.</p>
          )}
        </section>

        <aside className="space-y-8">
          {document.uploader && (
            <section>
              <h2 className="mb-1.5 text-[17px] font-semibold">Người đăng</h2>
              <div className="member">
                <Avatar name={document.uploader.fullName} />
                <span className="min-w-0 break-words">{document.uploader.fullName}</span>
              </div>
            </section>
          )}
          <section>
            <h2 className="mb-2 text-[17px] font-semibold">Thông tin</h2>
            <dl className="kv">
              <dt>Danh mục</dt>
              <dd>{documentCategoryLabels[document.category]}</dd>
              <dt>Loại tệp</dt>
              <dd title={document.mimeType}>{document.fileName.split('.').pop()!.toUpperCase()}</dd>
              <dt>Kích thước</dt>
              <dd>{formatFileSize(document.fileSize)}</dd>
              <dt>Đăng lúc</dt>
              <dd>{formatDateTime(document.createdAt)}</dd>
              <dt>Cập nhật</dt>
              <dd>{formatDateTime(document.updatedAt)}</dd>
              <dt>Tìm kiếm</dt>
              <dd>{INDEX_LABELS[document.indexStatus]}</dd>
            </dl>
            {document.errorMessage && (
              <p
                className={`mt-2 break-words text-sm ${
                  document.indexStatus === 'FAILED' ? 'text-error-700' : 'text-gray-600'
                }`}
              >
                {document.errorMessage}
              </p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
