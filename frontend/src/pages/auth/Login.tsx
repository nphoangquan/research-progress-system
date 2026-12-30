import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { Field } from '../../components/ui/Field';
import PasswordField from '../../components/ui/PasswordField';
import AuthPage from './AuthPage';

export default function Login() {
  const { login, isLoading } = useAuth();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const change = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const newErrors: typeof errors = {};
    if (!formData.email) newErrors.email = 'Email là bắt buộc';
    else if (!/\S+@\S+\.\S+/.test(formData.email)) newErrors.email = 'Email không hợp lệ';
    if (!formData.password) newErrors.password = 'Mật khẩu là bắt buộc';
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    // useAuth shows every other failure (maintenance, locked account, no connection)
    const { error } = await login(formData);
    const code = error?.response?.data?.error?.code;
    if (code === 'INVALID_EMAIL') setErrors({ email: 'Email không tồn tại trong hệ thống' });
    else if (code === 'INVALID_PASSWORD') setErrors({ password: 'Mật khẩu không đúng' });
  };

  return (
    <AuthPage
      title="Đăng nhập"
      subtitle="Theo dõi nhiệm vụ, nộp bài và nhận xét của đề tài nghiên cứu."
      maintenanceNote="Lúc này chỉ quản trị viên đăng nhập được."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Field label="Email" error={errors.email}>
          <input
            type="email"
            autoComplete="email"
            autoFocus
            className={errors.email ? 'input-error' : 'input'}
            value={formData.email}
            onChange={(e) => change('email', e.target.value)}
          />
        </Field>
        <PasswordField
          label="Mật khẩu"
          autoComplete="current-password"
          error={errors.password}
          value={formData.password}
          onChange={(value) => change('password', value)}
        />
        <button type="submit" disabled={isLoading} className="btn-primary btn-lg w-full">
          {isLoading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
      <p className="mt-6 flex flex-wrap justify-between gap-x-6 gap-y-2 text-gray-600">
        <Link to="/forgot-password" className="hv">
          Quên mật khẩu?
        </Link>
        <span>
          Chưa có tài khoản?{' '}
          <Link to="/register" className="font-medium text-gray-900 underline underline-offset-4">
            Đăng ký
          </Link>
        </span>
      </p>
    </AuthPage>
  );
}
