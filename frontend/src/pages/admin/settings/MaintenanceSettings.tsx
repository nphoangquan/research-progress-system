import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../../lib/axios';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import { getErrorMessage } from '../../../utils/errorUtils';
import { Check, Field } from '../../../components/ui/Field';
import SettingsForm from './SettingsForm';

interface MaintenanceSettingsData {
  enabled: boolean;
  message: string;
  allowedIPs: string[];
  scheduledStart: string | null;
  scheduledEnd: string | null;
  duration: number | null;
}

const toIso = (value: string) => (value ? new Date(value).toISOString() : null);

export default function MaintenanceSettings() {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<MaintenanceSettingsData>({
    enabled: false,
    message: 'Hệ thống đang bảo trì. Vui lòng quay lại sau.',
    allowedIPs: [],
    scheduledStart: null,
    scheduledEnd: null,
    duration: null,
  });
  const [newIP, setNewIP] = useState('');

  const formatDateTimeLocal = (isoString: string | null): string => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      return `${year}-${month}-${day}T${hours}:${minutes}`;
    } catch {
      return '';
    }
  };

  // Fetch settings
  const query = useQuery({
    queryKey: ['admin-settings-maintenance'],
    queryFn: async () => {
      const response = await api.get('/admin/settings/maintenance');
      const data = response.data.settings as MaintenanceSettingsData;

      return {
        enabled: data.enabled ?? false,
        message: data.message ?? 'Hệ thống đang bảo trì. Vui lòng quay lại sau.',
        allowedIPs: Array.isArray(data.allowedIPs) ? data.allowedIPs : [],
        scheduledStart: data.scheduledStart ?? null,
        scheduledEnd: data.scheduledEnd ?? null,
        duration: data.duration ?? null,
      };
    },
  });

  const settingsData = query.data;
  useEffect(() => {
    if (settingsData != null) {
      if (!settingsData.enabled) {
        setFormData({
          ...settingsData,
          scheduledStart: null,
          scheduledEnd: null,
          duration: null,
        });
      } else {
        setFormData(settingsData);
      }
    }
  }, [settingsData]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<MaintenanceSettingsData>) => {
      const response = await api.put('/admin/settings/maintenance', data);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Cài đặt bảo trì đã được cập nhật thành công');
      queryClient.invalidateQueries({ queryKey: ['admin-settings-maintenance'] });
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể cập nhật cài đặt bảo trì'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate(formData);
  };

  const handleAddIP = () => {
    if (newIP && !formData.allowedIPs.includes(newIP)) {
      setFormData((prev) => ({
        ...prev,
        allowedIPs: [...prev.allowedIPs, newIP],
      }));
      setNewIP('');
    }
  };

  const handleRemoveIP = (ip: string) => {
    setFormData((prev) => ({
      ...prev,
      allowedIPs: prev.allowedIPs.filter((i) => i !== ip),
    }));
  };

  return (
    <SettingsForm
      what="cài đặt bảo trì"
      query={query}
      isSaving={updateMutation.isPending}
      onSubmit={handleSubmit}
    >
      <div>
        <Check
          checked={formData.enabled}
          onChange={(enabled) =>
            setFormData((prev) => ({
              ...prev,
              enabled,
              scheduledStart: enabled ? prev.scheduledStart : null,
              scheduledEnd: enabled ? prev.scheduledEnd : null,
              duration: enabled ? prev.duration : null,
            }))
          }
        >
          <strong className="font-semibold">Bật chế độ bảo trì</strong>
        </Check>
        <p className="mt-1 text-sm text-gray-500">
          Khi bật, chỉ quản trị viên và các địa chỉ IP bên dưới vào được hệ thống.
        </p>
      </div>

      <Field label="Thông báo cho mọi người">
        <textarea
          value={formData.message}
          onChange={(e) => setFormData((prev) => ({ ...prev, message: e.target.value }))}
          rows={3}
          className="input"
        />
      </Field>

      <div>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Field label="Địa chỉ IP vẫn vào được">
              <input
                type="text"
                value={newIP}
                onChange={(e) => setNewIP(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault(); // adds the address, does not save the form
                  handleAddIP();
                }}
                placeholder="192.168.1.1"
                className="input"
              />
            </Field>
          </div>
          <button type="button" onClick={handleAddIP} className="btn-secondary h-[42px]">
            Thêm
          </button>
        </div>
        {formData.allowedIPs.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {formData.allowedIPs.map((ip) => (
              <li key={ip} className="st">
                {ip}
                <button
                  type="button"
                  onClick={() => handleRemoveIP(ip)}
                  aria-label={`Bỏ ${ip}`}
                  className="-mr-1 ml-1.5 rounded p-0.5 hover:text-gray-900"
                >
                  <X aria-hidden className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Bắt đầu lúc" hint="Để trống thì bắt đầu ngay">
          <input
            type="datetime-local"
            className="input"
            value={formatDateTimeLocal(formData.scheduledStart)}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, scheduledStart: toIso(e.target.value) }))
            }
          />
        </Field>
        <Field label="Kết thúc lúc" hint="Để trống thì bảo trì đến khi tắt">
          <input
            type="datetime-local"
            className="input"
            value={formatDateTimeLocal(formData.scheduledEnd)}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, scheduledEnd: toIso(e.target.value) }))
            }
          />
        </Field>
        <Field label="Hoặc kéo dài (phút)" hint="Có giờ bắt đầu thì hệ thống tự tính giờ kết thúc">
          <input
            type="number"
            min={1}
            className="input"
            value={formData.duration || ''}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                duration: e.target.value ? parseInt(e.target.value) : null,
              }))
            }
          />
        </Field>
      </div>
    </SettingsForm>
  );
}
