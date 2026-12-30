import { useEffect, useState } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';
import AuthPage from './AuthPage';

export default function VerifyEmail() {
  const { token: pathToken } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const queryToken = searchParams.get('token');
  const token = pathToken || queryToken; // Support both path and query params
  const navigate = useNavigate();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const verifyEmail = async () => {
      if (!token) {
        setStatus('error');
        setMessage('Liên kết xác thực không hợp lệ.');
        return;
      }

      try {
        await api.get(`/auth/verify-email/${token}`);
        setStatus('success');

        // Redirect to login after 3 seconds
        setTimeout(() => {
          navigate('/login');
        }, 3000);
      } catch (error: any) {
        setStatus('error');
        setMessage(getErrorMessage(error, 'Liên kết có thể đã hết hạn.'));
      }
    };

    verifyEmail();
  }, [token, navigate]);

  if (status === 'loading') {
    return <AuthPage title="Đang xác thực email" subtitle="Chờ một chút, sắp xong rồi." />;
  }

  return (
    <AuthPage
      title={status === 'success' ? 'Email đã được xác thực' : 'Chưa xác thực được email'}
      subtitle={
        status === 'success'
          ? 'Tài khoản đã sẵn sàng. Trang đăng nhập sẽ tự mở sau 3 giây.'
          : `${message} Cần liên kết mới thì liên hệ quản trị viên.`
      }
    >
      <Link to="/login" className="btn-primary btn-lg w-full">
        Đăng nhập
      </Link>
    </AuthPage>
  );
}
