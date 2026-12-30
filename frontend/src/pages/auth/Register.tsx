import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { usePasswordMinLength } from '../../hooks/useGeneralSettings';
import { useMaintenanceStatus } from '../../hooks/useMaintenanceStatus';
import { Field } from '../../components/ui/Field';
import PasswordField from '../../components/ui/PasswordField';
import AuthPage from './AuthPage';

const EMPTY = { fullName: '', email: '', studentId: '', password: '', confirmPassword: '' };

export default function Register() {
  const { register, isLoading } = useAuth();
  const isClosed = useMaintenanceStatus().data?.isActive ?? false;
  const minLength = usePasswordMinLength();
  const [formData, setFormData] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<typeof EMPTY>>({});

  const change = (field: keyof typeof EMPTY, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const newErrors: typeof errors = {};
    if (!formData.fullName) newErrors.fullName = 'Họ và tên là bắt buộc';
    if (!formData.email) newErrors.email = 'Email là bắt buộc';
    else if (!/\S+@\S+\.\S+/.test(formData.email)) newErrors.email = 'Email không hợp lệ';
    if (!formData.password) newErrors.password = 'Mật khẩu là bắt buộc';
    else if (formData.password.length < minLength)
      newErrors.password = `Mật khẩu phải có ít nhất ${minLength} ký tự`;
    if (!formData.confirmPassword) newErrors.confirmPassword = 'Vui lòng nhập lại mật khẩu';
    else if (formData.password !== formData.confirmPassword)
      newErrors.confirmPassword = 'Mật khẩu không khớp';
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    try {
      await register({
        email: formData.email,
        password: formData.password,
        fullName: formData.fullName,
        studentId: formData.studentId || undefined,
      });
    } catch {
      // useAuth has shown what went wrong
    }
  };

  return (
    <AuthPage
      title="Tạo tài khoản"
      subtitle="Dành cho sinh viên. Tài khoản giảng viên do quản trị viên tạo."
      maintenanceNote="Tạm thời chưa đăng ký được, hãy quay lại sau."
    >
      <form onSubmit={handleSubmit} noValidate>
        <fieldset disabled={isClosed} className="space-y-5">
          <Field label="Họ và tên" required error={errors.fullName}>
            <input
              type="text"
              autoComplete="name"
              className={errors.fullName ? 'input-error' : 'input'}
              value={formData.fullName}
              onChange={(e) => change('fullName', e.target.value)}
            />
          </Field>
          <Field label="Email" required error={errors.email}>
            <input
              type="email"
              autoComplete="email"
              className={errors.email ? 'input-error' : 'input'}
              value={formData.email}
              onChange={(e) => change('email', e.target.value)}
            />
          </Field>
          <Field label="Mã sinh viên (không bắt buộc)">
            <input
              type="text"
              className="input"
              value={formData.studentId}
              onChange={(e) => change('studentId', e.target.value)}
            />
          </Field>
          <PasswordField
            label="Mật khẩu"
            required
            autoComplete="new-password"
            hint={`Ít nhất ${minLength} ký tự`}
            error={errors.password}
            value={formData.password}
            onChange={(value) => change('password', value)}
          />
          <PasswordField
            label="Nhập lại mật khẩu"
            required
            autoComplete="new-password"
            error={errors.confirmPassword}
            value={formData.confirmPassword}
            onChange={(value) => change('confirmPassword', value)}
          />
          <button
            type="submit"
            disabled={isLoading || isClosed}
            className="btn-primary btn-lg w-full"
          >
            {isLoading ? 'Đang tạo tài khoản...' : 'Đăng ký'}
          </button>
        </fieldset>
      </form>
      <p className="mt-6 text-gray-600">
        Đã có tài khoản?{' '}
        <Link to="/login" className="font-medium text-gray-900 underline underline-offset-4">
          Đăng nhập
        </Link>
      </p>
    </AuthPage>
  );
}
