import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../../utils/errorUtils';
import { Check, Field } from '../../../components/ui/Field';
import SettingsForm from './SettingsForm';

interface StorageSettingsData {
  maxFileSize: number;
  allowedFileTypes: string[];
  maxDocumentsPerProject: number;
  autoIndexing: boolean;
  maxAvatarSize: number;
  allowedAvatarTypes: string[];
}

const MB = 1024 * 1024;

const fileTypes = {
  'application/pdf': 'PDF',
  'text/plain': 'Văn bản thuần (.txt)',
  'application/msword': 'Word cũ (.doc)',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word (.docx)',
  'application/vnd.ms-excel': 'Excel cũ (.xls)',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel (.xlsx)',
  'application/vnd.ms-powerpoint': 'PowerPoint cũ (.ppt)',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint (.pptx)',
  'image/jpeg': 'Ảnh JPEG',
  'image/png': 'Ảnh PNG',
  'image/gif': 'Ảnh GIF',
  'application/zip': 'Tệp nén ZIP',
  'application/x-rar-compressed': 'Tệp nén RAR',
};

const avatarTypes = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/gif': 'GIF',
  'image/webp': 'WebP',
};

export default function StorageSettings() {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<StorageSettingsData>({
    maxFileSize: 25 * 1024 * 1024,
    allowedFileTypes: Object.keys(fileTypes),
    maxDocumentsPerProject: 100,
    autoIndexing: true,
    maxAvatarSize: 5 * 1024 * 1024,
    allowedAvatarTypes: Object.keys(avatarTypes),
  });

  const query = useQuery<StorageSettingsData>({
    queryKey: ['admin-settings-storage'],
    queryFn: async () => {
      const response = await api.get('/admin/settings/storage');
      return response.data.settings as StorageSettingsData;
    },
  });

  const { data } = query;
  useEffect(() => {
    if (data) setFormData(data);
  }, [data]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<StorageSettingsData>) => {
      const response = await api.put('/admin/settings/storage', data);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Cài đặt lưu trữ đã được cập nhật thành công');
      queryClient.invalidateQueries({ queryKey: ['admin-settings-storage'] });
      // Invalidate public storage settings cache so all users get updated settings
      queryClient.invalidateQueries({ queryKey: ['storage-settings'] });
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể cập nhật cài đặt lưu trữ'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate(formData);
  };

  const size = (field: 'maxFileSize' | 'maxAvatarSize', label: string) => (
    <Field label={label}>
      <input
        type="number"
        min={0}
        step="any"
        className="input"
        value={formData[field] / MB}
        onChange={(e) =>
          setFormData((prev) => ({ ...prev, [field]: Math.round(Number(e.target.value) * MB) }))
        }
      />
    </Field>
  );

  const types = (
    field: 'allowedFileTypes' | 'allowedAvatarTypes',
    legend: string,
    options: Record<string, string>,
  ) => (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-gray-700">{legend}</legend>
      <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
        {Object.entries(options).map(([type, label]) => (
          <Check
            key={type}
            checked={formData[field].includes(type)}
            onChange={(checked) =>
              setFormData((prev) => ({
                ...prev,
                [field]: checked ? [...prev[field], type] : prev[field].filter((t) => t !== type),
              }))
            }
          >
            {label}
          </Check>
        ))}
      </div>
    </fieldset>
  );

  return (
    <SettingsForm
      what="cài đặt lưu trữ"
      query={query}
      isSaving={updateMutation.isPending}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-6 sm:grid-cols-2">
        {size('maxFileSize', 'Mỗi tệp nặng nhất (MB)')}
        {size('maxAvatarSize', 'Ảnh đại diện nặng nhất (MB)')}
        <Field label="Mỗi dự án nhiều nhất (tài liệu)">
          <input
            type="number"
            min={0}
            className="input"
            value={formData.maxDocumentsPerProject}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                maxDocumentsPerProject: parseInt(e.target.value) || 0,
              }))
            }
          />
        </Field>
      </div>
      <Check
        checked={formData.autoIndexing}
        onChange={(autoIndexing) => setFormData((prev) => ({ ...prev, autoIndexing }))}
      >
        Đọc nội dung tài liệu mới để tìm kiếm được bên trong
      </Check>
      {types('allowedFileTypes', 'Loại tệp được tải lên', fileTypes)}
      {types('allowedAvatarTypes', 'Loại ảnh đại diện', avatarTypes)}
    </SettingsForm>
  );
}
