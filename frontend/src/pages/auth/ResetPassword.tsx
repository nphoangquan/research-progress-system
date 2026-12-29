import { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import { usePasswordMinLength } from '../../hooks/useGeneralSettings';
import PasswordField from '../../components/ui/PasswordField';
import AuthPage from './AuthPage';

export default function ResetPassword() {
  const { token: pathToken } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const queryToken = searchParams.get('token');
  const token = pathToken || queryToken; // Support both path and query params
  const navigate = useNavigate();
  const minLength = usePasswordMinLength();
  const [formData, setFormData] = useState({
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string }>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      toast.error('Liên kết đặt lại không hợp lệ');
      navigate('/forgot-password');
    }
  }, [token, navigate]);

  const change = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    const newErrors: { password?: string; confirmPassword?: string } = {};
    if (!formData.password) {
      newErrors.password = 'Mật khẩu là bắt buộc';
    } else if (formData.password.length < minLength) {
      newErrors.password = `Mật khẩu phải có ít nhất ${minLength} ký tự`;
    }
    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Vui lòng nhập lại mật khẩu';
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Mật khẩu không khớp';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsLoading(true);
    try {
      await api.post(`/auth/reset-password/${token}`, {
        password: formData.password,
      });
      setIsSuccess(true);

      // Redirect to login after 3 seconds
      setTimeout(() => {
        navigate('/login');
      }, 3000);
    } catch (error: any) {
      toast.error(getErrorMessage(error, 'Đặt lại mật khẩu thất bại'));
      if (error.response?.status === 400) {
        // Token expired or invalid
        setTimeout(() => {
          navigate('/forgot-password');
        }, 2000);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (isSuccess) {
    return (
      <AuthPage
        title="Đã đổi mật khẩu"
        subtitle="Từ giờ hãy đăng nhập bằng mật khẩu mới. Trang đăng nhập sẽ tự mở sau 3 giây."
      >
        <Link to="/login" className="btn-primary btn-lg w-full">
          Đăng nhập
        </Link>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Đặt mật khẩu mới" subtitle={`Mật khẩu cần ít nhất ${minLength} ký tự.`}>
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <PasswordField
          label="Mật khẩu mới"
          autoComplete="new-password"
          error={errors.password}
          value={formData.password}
          onChange={(value) => change('password', value)}
        />
        <PasswordField
          label="Nhập lại mật khẩu"
          autoComplete="new-password"
          error={errors.confirmPassword}
          value={formData.confirmPassword}
          onChange={(value) => change('confirmPassword', value)}
        />
        <button type="submit" disabled={isLoading} className="btn-primary btn-lg w-full">
          {isLoading ? 'Đang lưu...' : 'Đổi mật khẩu'}
        </button>
      </form>
      <p className="mt-6">
        <Link to="/login" className="hv text-gray-600">
          Quay lại đăng nhập
        </Link>
      </p>
    </AuthPage>
  );
}
