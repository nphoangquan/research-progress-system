import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../../utils/errorUtils';
import { Check, Field } from '../../../components/ui/Field';
import SettingsForm from './SettingsForm';

interface SecuritySettingsData {
  passwordMinLength: number;
  passwordRequireUppercase: boolean;
  passwordRequireLowercase: boolean;
  passwordRequireNumbers: boolean;
  passwordRequireSpecialChars: boolean;
  sessionTimeout: number;
  maxConcurrentSessions: number;
  maxLoginAttempts: number;
  lockoutDuration: number;
  requireEmailVerification: boolean;
}

export default function SecuritySettings() {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<SecuritySettingsData>({
    passwordMinLength: 8,
    passwordRequireUppercase: false,
    passwordRequireLowercase: false,
    passwordRequireNumbers: false,
    passwordRequireSpecialChars: false,
    sessionTimeout: 60 * 24,
    maxConcurrentSessions: 3,
    maxLoginAttempts: 5,
    lockoutDuration: 30,
    requireEmailVerification: false,
  });

  const query = useQuery<SecuritySettingsData>({
    queryKey: ['admin-settings-security'],
    queryFn: async () => {
      const response = await api.get('/admin/settings/security');
      return response.data.settings as SecuritySettingsData;
    },
  });

  const { data } = query;
  useEffect(() => {
    if (data) setFormData(data);
  }, [data]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<SecuritySettingsData>) => {
      const response = await api.put('/admin/settings/security', data);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Cài đặt bảo mật đã được cập nhật thành công');
      queryClient.invalidateQueries({ queryKey: ['admin-settings-security'] });
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể cập nhật cài đặt bảo mật'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate(formData);
  };

  const number = (
    field:
      | 'passwordMinLength'
      | 'sessionTimeout'
      | 'maxConcurrentSessions'
      | 'maxLoginAttempts'
      | 'lockoutDuration',
    label: string,
    { min, max, empty }: { min: number; max?: number; empty: number },
  ) => (
    <Field label={label}>
      <input
        type="number"
        min={min}
        max={max}
        className="input"
        value={formData[field]}
        onChange={(e) =>
          setFormData((prev) => ({ ...prev, [field]: parseInt(e.target.value) || empty }))
        }
      />
    </Field>
  );

  const check = (
    field:
      | 'passwordRequireUppercase'
      | 'passwordRequireLowercase'
      | 'passwordRequireNumbers'
      | 'passwordRequireSpecialChars'
      | 'requireEmailVerification',
    label: string,
  ) => (
    <Check
      checked={formData[field]}
      onChange={(checked) => setFormData((prev) => ({ ...prev, [field]: checked }))}
    >
      {label}
    </Check>
  );

  return (
    <SettingsForm
      what="cài đặt bảo mật"
      query={query}
      isSaving={updateMutation.isPending}
      onSubmit={handleSubmit}
    >
      <section>
        <h2 className="mb-4 text-[17px] font-semibold">Mật khẩu</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          {number('passwordMinLength', 'Số ký tự ít nhất', { min: 6, max: 128, empty: 6 })}
          <fieldset className="space-y-2.5">
            <legend className="mb-2 text-sm font-medium text-gray-700">Phải có</legend>
            {check('passwordRequireUppercase', 'Chữ hoa')}
            {check('passwordRequireLowercase', 'Chữ thường')}
            {check('passwordRequireNumbers', 'Chữ số')}
            {check('passwordRequireSpecialChars', 'Ký tự đặc biệt')}
          </fieldset>
        </div>
      </section>

      <section className="card">
        <h2 className="mb-4 text-[17px] font-semibold">Phiên đăng nhập</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          {number('sessionTimeout', 'Hết hạn sau (phút)', { min: 1, empty: 60 })}
          {number('maxConcurrentSessions', 'Số nơi đăng nhập cùng lúc', {
            min: 1,
            max: 10,
            empty: 1,
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="mb-4 text-[17px] font-semibold">Khi đăng nhập</h2>
        <div className="mb-5 grid gap-6 sm:grid-cols-2">
          {number('maxLoginAttempts', 'Khóa sau số lần nhập sai', { min: 1, max: 20, empty: 5 })}
          {number('lockoutDuration', 'Khóa trong (phút)', { min: 1, empty: 30 })}
        </div>
        {check('requireEmailVerification', 'Phải xác thực email rồi mới đăng nhập được')}
      </section>
    </SettingsForm>
  );
}
