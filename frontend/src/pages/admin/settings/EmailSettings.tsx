import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../../utils/errorUtils';
import { Field } from '../../../components/ui/Field';
import SettingsForm from './SettingsForm';

interface EmailSettingsData {
  fromEmail: string;
  fromName: string;
  welcomeEmailTemplate: string | null;
  passwordResetEmailTemplate: string | null;
  verificationEmailTemplate: string | null;
}

export default function EmailSettings() {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<EmailSettingsData>({
    fromEmail: '',
    fromName: 'Research Progress Management System',
    welcomeEmailTemplate: null,
    passwordResetEmailTemplate: null,
    verificationEmailTemplate: null,
  });
  const [testEmail, setTestEmail] = useState('');

  const query = useQuery<EmailSettingsData>({
    queryKey: ['admin-settings-email'],
    queryFn: async () => {
      const response = await api.get('/admin/settings/email');
      return response.data.settings as EmailSettingsData;
    },
  });

  const { data } = query;
  useEffect(() => {
    if (data) setFormData(data);
  }, [data]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<EmailSettingsData>) => {
      const response = await api.put('/admin/settings/email', data);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Cài đặt email đã được cập nhật thành công');
      queryClient.invalidateQueries({ queryKey: ['admin-settings-email'] });
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể cập nhật cài đặt email'));
    },
  });

  // Test email mutation
  const testEmailMutation = useMutation({
    mutationFn: async (email: string) => {
      const response = await api.post('/admin/settings/email/test', { testEmail: email });
      return response.data;
    },
    onSuccess: () => {
      toast.success('Email test đã được gửi thành công');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể gửi email test'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate(formData);
  };

  const handleChange = (field: keyof EmailSettingsData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleTestEmail = () => {
    if (!testEmail) {
      toast.error('Vui lòng nhập địa chỉ email test');
      return;
    }
    testEmailMutation.mutate(testEmail);
  };

  return (
    <div className="space-y-12">
      <SettingsForm
        what="cài đặt email"
        query={query}
        isSaving={updateMutation.isPending}
        onSubmit={handleSubmit}
      >
        <p className="text-gray-600">
          Máy chủ gửi thư (host, port, tài khoản, mật khẩu) nằm trong tệp <code>.env</code> của
          server, không đổi được ở đây.
        </p>
        <Field label="Email người gửi" hint="Để trống thì dùng tài khoản SMTP trong tệp .env">
          <input
            type="email"
            value={formData.fromEmail}
            onChange={(e) => handleChange('fromEmail', e.target.value)}
            className="input"
            placeholder="noreply@example.com"
          />
        </Field>
        <Field label="Tên người gửi" hint="Người nhận thấy tên này trong hộp thư">
          <input
            type="text"
            value={formData.fromName}
            onChange={(e) => handleChange('fromName', e.target.value)}
            className="input"
            placeholder="Research Progress Management System"
          />
        </Field>
      </SettingsForm>

      <section className="card max-w-[720px]">
        <div className="card-header">
          <h2>Gửi thử</h2>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-60">
            <Field label="Gửi một email thử tới">
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                className="input"
              />
            </Field>
          </div>
          <button
            type="button"
            onClick={handleTestEmail}
            disabled={testEmailMutation.isPending || !testEmail}
            className="btn-secondary h-[42px]"
          >
            {testEmailMutation.isPending ? 'Đang gửi...' : 'Gửi thử'}
          </button>
        </div>
      </section>
    </div>
  );
}
