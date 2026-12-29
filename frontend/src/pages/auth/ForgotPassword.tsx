import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';
import { Field } from '../../components/ui/Field';
import AuthPage from './AuthPage';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email) return setError('Email là bắt buộc');
    if (!/\S+@\S+\.\S+/.test(email)) return setError('Email không hợp lệ');

    setIsLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setIsSubmitted(true);
    } catch (failure) {
      setError(getErrorMessage(failure, 'Gửi email đặt lại mật khẩu thất bại'));
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitted) {
    return (
      <AuthPage
        title="Kiểm tra hộp thư"
        subtitle={
          <>
            Nếu <strong>{email}</strong> có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu.
            Liên kết dùng được trong 1 giờ.
          </>
        }
      >
        <Link to="/login" className="btn-primary btn-lg w-full">
          Quay lại đăng nhập
        </Link>
      </AuthPage>
    );
  }

  return (
    <AuthPage
      title="Quên mật khẩu"
      subtitle="Nhập email của tài khoản để nhận liên kết đặt lại mật khẩu."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Field label="Email" error={error}>
          <input
            type="email"
            autoComplete="email"
            autoFocus
            className={error ? 'input-error' : 'input'}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError('');
            }}
          />
        </Field>
        <button type="submit" disabled={isLoading} className="btn-primary btn-lg w-full">
          {isLoading ? 'Đang gửi...' : 'Gửi liên kết'}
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
