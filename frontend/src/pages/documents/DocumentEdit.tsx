import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { Empty, LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import SelectDropdown from '../../components/ui/SelectDropdown';
import api from '../../lib/axios';
import type { DocumentData } from '../../types/document';
import { getErrorMessage } from '../../utils/errorUtils';
import { formatDateTime } from '../../utils/taskUtils';
import { documentStatusLabels } from '../analytics/utils';

const STATUSES = Object.entries(documentStatusLabels).map(([id, fullName]) => ({ id, fullName }));

export default function DocumentEdit() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editData, setEditData] = useState({ description: '', status: 'PENDING' });

  const {
    data: document,
    isLoading,
    isError,
    refetch,
  } = useQuery<DocumentData>({
    queryKey: ['document', id],
    queryFn: async () => (await api.get(`/documents/${id}`)).data.document,
    enabled: !!id,
  });

  useEffect(() => {
    if (document) {
      setEditData({ description: document.description || '', status: document.status });
    }
  }, [document]);

  const updateMutation = useMutation({
    mutationFn: () => api.put(`/documents/${id}`, editData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['document', id] });
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['project'] });
      toast.success('Cập nhật tài liệu thành công!');
      navigate(`/documents/${id}`);
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Cập nhật tài liệu thất bại'));
    },
  });

  if (isLoading) return <LoadingRows what="tài liệu" tall />;
  if (isError) return <LoadError what="tài liệu" onRetry={refetch} />;
  if (!document) {
    return <Empty text="Tài liệu không tồn tại hoặc bạn không có quyền xem." />;
  }

  return (
    <>
      <PageHeader
        back={{ to: `/documents/${id}`, label: 'Về tài liệu' }}
        title="Chỉnh sửa tài liệu"
        subtitle={document.fileName}
      />
      <form
        className="form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          updateMutation.mutate();
        }}
      >
        <div>
          <label htmlFor="description" className="mb-2 block text-sm font-medium text-gray-700">
            Mô tả
          </label>
          <textarea
            id="description"
            rows={5}
            className="input"
            value={editData.description}
            onChange={(event) =>
              setEditData((prev) => ({ ...prev, description: event.target.value }))
            }
          />
        </div>
        <SelectDropdown
          label="Trạng thái"
          options={STATUSES}
          value={editData.status}
          onChange={(status) => setEditData((prev) => ({ ...prev, status }))}
        />
        <p className="text-sm text-gray-500">
          {document.uploader?.fullName ?? 'Không rõ người đăng'} đăng lúc{' '}
          {formatDateTime(document.createdAt)}. Không đổi được tên tệp sau khi tải lên.
        </p>
        <div className="form-actions">
          <button type="submit" disabled={updateMutation.isPending} className="btn-primary">
            {updateMutation.isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
          <Link to={`/documents/${id}`} className="btn-secondary">
            Hủy
          </Link>
        </div>
      </form>
    </>
  );
}
