import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/axios';
import { queryClient } from '../lib/queryClient';
import type { LoginRequest, RegisterRequest, AuthResponse, User } from '../types/auth';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../utils/errorUtils';

// Tells WebSocketProvider in this tab that the stored token changed ('storage' only fires in other tabs)
const notifyAuthChanged = () => window.dispatchEvent(new Event('auth-changed'));

// Use sessionStorage instead of localStorage for temporary flag
// sessionStorage automatically clears when tab closes, preventing stale flags
const LOGOUT_FLAG_KEY = '__is_logging_out__';

export const useAuth = () => {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);

  const login = async (data: LoginRequest): Promise<{ success: boolean; error?: any }> => {
    setIsLoading(true);
    try {
      const response = await api.post('/auth/login', data);
      const result: AuthResponse = response.data;

      // Clear any stale logout flag when logging in
      sessionStorage.removeItem(LOGOUT_FLAG_KEY);

      localStorage.setItem('token', result.token!);
      localStorage.setItem('user', JSON.stringify(result.user));
      queryClient.clear(); // never show the previous user's cached data
      notifyAuthChanged();
      toast.success('Đăng nhập thành công!');
      navigate('/dashboard');
      return { success: true };
    } catch (error: any) {
      // Debug logging
      console.error('Login error:', error);
      console.error('Error response:', error?.response?.data);

      const responseData = error?.response?.data;
      const errorCode = responseData?.error?.code;
      const errorMessage = responseData?.error?.message;

      // Check if this is a maintenance mode error
      if (responseData?.maintenance === true || error?.response?.status === 503) {
        const maintenanceMessage =
          responseData?.message ||
          responseData?.error ||
          'Hệ thống đang bảo trì. Vui lòng quay lại sau.';
        toast.error(maintenanceMessage, { duration: 6000 });
        return { success: false, error };
      }

      // Check if account is deactivated
      if (errorCode === 'ACCOUNT_DEACTIVATED' || errorMessage?.includes('vô hiệu hóa')) {
        const message =
          errorMessage ||
          'Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.';
        toast.error(message, { duration: 6000 });
      } else {
        // Don't show toast for INVALID_EMAIL or INVALID_PASSWORD - let Login component handle it
        if (errorCode !== 'INVALID_EMAIL' && errorCode !== 'INVALID_PASSWORD') {
          toast.error(getErrorMessage(error, 'Đăng nhập thất bại'));
        }
      }

      return { success: false, error };
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: RegisterRequest) => {
    setIsLoading(true);
    try {
      const response = await api.post('/auth/register', data);
      const result: AuthResponse = response.data;

      if (!result.token) {
        toast.success('Đăng ký thành công! Vui lòng xác thực email rồi đăng nhập.', {
          duration: 6000,
        });
        navigate('/login');
        return;
      }

      // Clear any stale logout flag when registering
      sessionStorage.removeItem(LOGOUT_FLAG_KEY);

      localStorage.setItem('token', result.token);
      localStorage.setItem('user', JSON.stringify(result.user));
      queryClient.clear();
      notifyAuthChanged();
      toast.success('Đăng ký thành công!');
      navigate('/dashboard');
    } catch (error: any) {
      // Check if this is a maintenance mode error
      const responseData = error?.response?.data;
      if (responseData?.maintenance === true || error?.response?.status === 503) {
        const maintenanceMessage =
          responseData?.message ||
          responseData?.error ||
          'Hệ thống đang bảo trì. Đăng ký tài khoản tạm thời bị tạm dừng.';
        toast.error(maintenanceMessage, { duration: 6000 });
        throw error; // Re-throw so Register component can handle it
      }
      toast.error(getErrorMessage(error, 'Đăng ký thất bại'));
      throw error; // Re-throw so Register component can handle it
    } finally {
      setIsLoading(false);
    }
  };

  const logout = (message = 'Đăng xuất thành công') => {
    // Prevent duplicate logout calls across all instances
    // Use sessionStorage instead of localStorage for temporary flag
    if (sessionStorage.getItem(LOGOUT_FLAG_KEY) === 'true') {
      return;
    }

    // Set flag to prevent duplicate calls
    sessionStorage.setItem(LOGOUT_FLAG_KEY, 'true');

    // End the session on the server too; the header is explicit because the token is removed right below
    api
      .post('/auth/logout', null, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      })
      .catch(() => {});

    localStorage.removeItem('token');
    localStorage.removeItem('user');
    notifyAuthChanged();
    toast.success(message);
    navigate('/login');

    // Clear flag after navigation completes
    // Using shorter timeout since sessionStorage auto-clears on tab close anyway
    setTimeout(() => {
      sessionStorage.removeItem(LOGOUT_FLAG_KEY);
    }, 500);
  };

  const getCurrentUser = (): User | null => {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  };

  const isAuthenticated = (): boolean => {
    return !!localStorage.getItem('token');
  };

  return {
    login,
    register,
    logout,
    getCurrentUser,
    isAuthenticated,
    isLoading,
  };
};
