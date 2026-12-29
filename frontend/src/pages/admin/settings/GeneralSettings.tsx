import SelectDropdown from '../../../components/ui/SelectDropdown';
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../../utils/errorUtils';
import { Field } from '../../../components/ui/Field';
import SettingsForm from './SettingsForm';

interface GeneralSettingsData {
  systemName: string;
  systemDescription: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  defaultLanguage: string;
}

export default function GeneralSettings() {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<GeneralSettingsData>({
    systemName: '',
    systemDescription: '',
    logoUrl: null,
    faviconUrl: null,
    defaultLanguage: 'vi',
  });
  const [initialData, setInitialData] = useState<GeneralSettingsData | null>(null);

  // Fetch settings
  const query = useQuery({
    queryKey: ['admin-settings-general'],
    queryFn: async () => {
      const response = await api.get('/admin/settings/general');
      return response.data.settings as GeneralSettingsData;
    },
  });

  const { data } = query;
  useEffect(() => {
    if (data) {
      setFormData({
        systemName: data.systemName || '',
        systemDescription: data.systemDescription || '',
        logoUrl: data.logoUrl || null,
        faviconUrl: data.faviconUrl || null,
        defaultLanguage: data.defaultLanguage || 'vi',
      });
      setInitialData({
        systemName: data.systemName || '',
        systemDescription: data.systemDescription || '',
        logoUrl: data.logoUrl || null,
        faviconUrl: data.faviconUrl || null,
        defaultLanguage: data.defaultLanguage || 'vi',
      });
    }
  }, [data]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<GeneralSettingsData>) => {
      const response = await api.put('/admin/settings/general', data);
      return response.data;
    },
    onSuccess: (_, variables) => {
      toast.success('Cài đặt chung đã được cập nhật thành công');
      if (variables) {
        setInitialData((prev) => (prev ? { ...prev, ...variables } : prev));
        setFormData((prev) => ({ ...prev, ...variables }));
      }
      queryClient.invalidateQueries({ queryKey: ['admin-settings-general'] });
      // Invalidate public general settings cache so all users get updated settings
      queryClient.invalidateQueries({ queryKey: ['general-settings'] });
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể cập nhật cài đặt chung'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialData) {
      updateMutation.mutate(formData);
      return;
    }

    const payload: Partial<GeneralSettingsData> = {};

    // Compare each field and only include changed ones
    (Object.keys(formData) as (keyof GeneralSettingsData)[]).forEach((field) => {
      const currentValue = formData[field];
      const initialValue = initialData[field];

      // Normalize empty strings to null for URL fields
      const normalizedCurrent =
        field === 'logoUrl' || field === 'faviconUrl'
          ? currentValue === ''
            ? null
            : currentValue
          : currentValue;
      const normalizedInitial =
        field === 'logoUrl' || field === 'faviconUrl'
          ? initialValue === ''
            ? null
            : initialValue
          : initialValue;

      // Only include if value actually changed
      if (normalizedCurrent !== normalizedInitial) {
        // For URL fields, if empty string, send null instead
        if ((field === 'logoUrl' || field === 'faviconUrl') && normalizedCurrent === '') {
          payload[field] = null;
        } else {
          payload[field] = normalizedCurrent as any;
        }
      }
    });

    if (Object.keys(payload).length === 0) {
      toast('Không có thay đổi nào cần lưu');
      return;
    }

    updateMutation.mutate(payload);
  };

  const handleChange = (field: keyof GeneralSettingsData, value: string | null) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <SettingsForm
      what="cài đặt chung"
      query={query}
      isSaving={updateMutation.isPending}
      onSubmit={handleSubmit}
    >
      <Field label="Tên hệ thống" hint="Hiện ở thanh trên cùng và trên tab trình duyệt">
        <input
          type="text"
          value={formData.systemName}
          onChange={(e) => handleChange('systemName', e.target.value)}
          className="input"
          placeholder="Research Progress Management System"
        />
      </Field>
      <Field label="Mô tả hệ thống">
        <textarea
          value={formData.systemDescription}
          onChange={(e) => handleChange('systemDescription', e.target.value)}
          rows={3}
          className="input"
          placeholder="Hệ thống quản lý tiến độ nghiên cứu"
        />
      </Field>
      <Field label="Địa chỉ ảnh logo">
        <input
          type="url"
          value={formData.logoUrl || ''}
          onChange={(e) => handleChange('logoUrl', e.target.value || null)}
          className="input"
          placeholder="https://example.com/logo.png"
        />
      </Field>
      <Field label="Địa chỉ biểu tượng trên tab">
        <input
          type="url"
          value={formData.faviconUrl || ''}
          onChange={(e) => handleChange('faviconUrl', e.target.value || null)}
          className="input"
          placeholder="https://example.com/favicon.ico"
        />
      </Field>
      <SelectDropdown
        label="Ngôn ngữ mặc định"
        options={[
          { id: 'vi', fullName: 'Tiếng Việt' },
          { id: 'en', fullName: 'English' },
        ]}
        value={formData.defaultLanguage}
        onChange={(language) => handleChange('defaultLanguage', language)}
      />
    </SettingsForm>
  );
}
