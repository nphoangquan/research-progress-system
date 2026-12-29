import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import { Check } from '../../components/ui/Field';
import Modal from '../../components/ui/Modal';
import Table from '../../components/ui/Table';

interface BulkImportUsersModalProps {
  onClose: () => void;
}

interface ImportResult {
  success: Array<{ row: number; email: string; fullName: string }>;
  failed: Array<{ row: number; email: string; error: string }>;
  summary: {
    total: number;
    success: number;
    failed: number;
  };
}

export default function BulkImportUsersModal({ onClose }: BulkImportUsersModalProps) {
  const queryClient = useQueryClient();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [requireEmailVerification, setRequireEmailVerification] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.name.toLowerCase().endsWith('.csv')) {
        toast.error('Vui lòng chọn file CSV');
        e.target.value = '';
        return;
      }
      setSelectedFile(file);
    }
  };

  const importMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const response = await api.post('/admin/users/import', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return response.data;
    },
    onSuccess: (data) => {
      setImportResult(data);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      if (data.summary.failed === 0) {
        toast.success(data.message);
      } else {
        toast.success(data.message, { duration: 5000 });
      }
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể nhập danh sách người dùng'));
    },
  });

  const handleSubmit = () => {
    if (!selectedFile) {
      toast.error('Vui lòng chọn file CSV');
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('requireEmailVerification', requireEmailVerification.toString());

    importMutation.mutate(formData);
  };

  return (
    <Modal
      title="Nhập người dùng từ CSV"
      size="lg"
      busy={importMutation.isPending}
      onClose={onClose}
    >
      <div className="modal-body space-y-5">
        {!importResult ? (
          <>
            <ul className="list-disc space-y-1 pl-5 text-gray-600">
              <li>
                Dòng đầu là tên cột. Bắt buộc có <strong>Họ tên</strong>, <strong>Email</strong>,{' '}
                <strong>Vai trò</strong>; thêm được <strong>Mã sinh viên</strong> và{' '}
                <strong>Mật khẩu</strong>.
              </li>
              <li>Vai trò là ADMIN, LECTURER hoặc STUDENT.</li>
              <li>Để trống mật khẩu thì hệ thống tự tạo một mật khẩu ngẫu nhiên.</li>
              <li>Email và mã sinh viên không được trùng với tài khoản đã có.</li>
            </ul>

            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-gray-700">Tệp CSV</span>
              <input
                type="file"
                accept=".csv"
                onChange={handleFileSelect}
                className="input file:mr-3 file:rounded-md file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:font-medium file:text-gray-900"
              />
            </label>

            <Check checked={requireEmailVerification} onChange={setRequireEmailVerification}>
              Yêu cầu xác thực email, mỗi người mới sẽ nhận một email xác thực
            </Check>
          </>
        ) : (
          <>
            <p role="status">
              Đã nhập {importResult.summary.success}/{importResult.summary.total} người.
              {importResult.summary.failed > 0 &&
                ` Còn ${importResult.summary.failed} dòng lỗi: sửa trong tệp rồi nhập lại những dòng đó.`}
            </p>
            {importResult.failed.length > 0 && (
              <section>
                <h3 className="mb-3 font-semibold">Dòng lỗi</h3>
                <Table
                  label="Dòng lỗi"
                  rows={importResult.failed}
                  columns={[
                    { label: 'Dòng', cell: (item) => item.row },
                    { label: 'Email', cell: (item) => item.email },
                    {
                      label: 'Lỗi',
                      cell: (item) => <span className="text-error-700">{item.error}</span>,
                    },
                  ]}
                />
              </section>
            )}
            {importResult.success.length > 0 && (
              <section>
                <h3 className="mb-3 font-semibold">Đã nhập</h3>
                <Table
                  label="Đã nhập"
                  rows={importResult.success}
                  columns={[
                    { label: 'Dòng', cell: (item) => item.row },
                    { label: 'Email', cell: (item) => item.email },
                    { label: 'Họ tên', cell: (item) => item.fullName },
                  ]}
                />
              </section>
            )}
          </>
        )}
      </div>

      <div className="modal-foot">
        {!importResult ? (
          <>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary"
              disabled={importMutation.isPending}
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!selectedFile || importMutation.isPending}
              className="btn-primary"
            >
              {importMutation.isPending ? 'Đang nhập...' : 'Nhập danh sách'}
            </button>
          </>
        ) : (
          <button type="button" onClick={onClose} className="btn-primary">
            Đóng
          </button>
        )}
      </div>
    </Modal>
  );
}
