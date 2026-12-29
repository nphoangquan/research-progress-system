import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { usePasswordMinLength } from '../../hooks/useGeneralSettings';
import { getErrorMessage } from '../../utils/errorUtils';
import { Check, Field } from '../../components/ui/Field';
import SelectDropdown from '../../components/ui/SelectDropdown';
import { roleLabels } from '../analytics/utils';
import Modal from '../../components/ui/Modal';
import PasswordField from '../../components/ui/PasswordField';

interface User {
  id: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'LECTURER' | 'STUDENT';
  studentId?: string;
}

interface UserModalProps {
  user?: User; // Without one it creates an account
  onClose: () => void;
}

export default function UserModal({ user, onClose }: UserModalProps) {
  const minLength = usePasswordMinLength();
  const [formData, setFormData] = useState({
    fullName: user?.fullName ?? '',
    email: user?.email ?? '',
    role: user?.role ?? 'STUDENT',
    studentId: user?.studentId ?? '',
  });
  const [password, setPassword] = useState('');
  const [requireEmailVerification, setRequireEmailVerification] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (user) await api.put(`/admin/users/${user.id}`, formData);
      else await api.post('/admin/users', { ...formData, password, requireEmailVerification });
    },
    onSuccess: () => {
      toast.success(
        user ? 'Người dùng đã được cập nhật thành công' : 'Người dùng đã được tạo thành công',
      );
      onClose();
    },
    onError: (error: any) => {
      toast.error(
        getErrorMessage(error, user ? 'Không thể cập nhật người dùng' : 'Không thể tạo người dùng'),
      );
      if (error.response?.data?.errors) setErrors(error.response.data.errors);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    const newErrors: Record<string, string> = {};
    if (!formData.fullName.trim()) newErrors.fullName = 'Họ tên là bắt buộc';
    if (!formData.email.trim()) newErrors.email = 'Email là bắt buộc';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email))
      newErrors.email = 'Email không hợp lệ';
    if (!user) {
      if (!password) newErrors.password = 'Mật khẩu là bắt buộc';
      else if (password.length < minLength)
        newErrors.password = `Mật khẩu phải có ít nhất ${minLength} ký tự`;
    }

    setErrors(newErrors);
    if (Object.keys(newErrors).length === 0) saveMutation.mutate();
  };

  const change = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const title = user ? 'Chỉnh sửa người dùng' : 'Tạo người dùng';

  return (
    <Modal title={title} busy={saveMutation.isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="contents">
        <div className="modal-body space-y-4">
          <Field label="Họ tên" required error={errors.fullName}>
            <input
              type="text"
              autoFocus
              className={errors.fullName ? 'input-error' : 'input'}
              value={formData.fullName}
              onChange={(e) => change('fullName', e.target.value)}
            />
          </Field>

          <Field label="Email" required error={errors.email}>
            <input
              type="email"
              autoComplete="off"
              className={errors.email ? 'input-error' : 'input'}
              value={formData.email}
              onChange={(e) => change('email', e.target.value)}
            />
          </Field>

          {!user && (
            <PasswordField
              label="Mật khẩu"
              required
              autoComplete="new-password"
              hint={`Ít nhất ${minLength} ký tự`}
              error={errors.password}
              value={password}
              onChange={(value) => {
                setPassword(value);
                setErrors((prev) => ({ ...prev, password: '' }));
              }}
            />
          )}

          <div>
            <SelectDropdown
              label="Vai trò"
              required
              error={errors.role}
              options={Object.entries(roleLabels).map(([id, fullName]) => ({ id, fullName }))}
              value={formData.role}
              onChange={(role) => change('role', role)}
            />
            {user && formData.role !== user.role && (
              <p className="mt-1.5 text-sm text-gray-600">
                Đổi vai trò sẽ đổi những gì người này được xem và sửa.
              </p>
            )}
          </div>

          {formData.role === 'STUDENT' && (
            <Field label="Mã sinh viên">
              <input
                type="text"
                className="input"
                value={formData.studentId}
                onChange={(e) => change('studentId', e.target.value)}
              />
            </Field>
          )}

          {!user && (
            <Check checked={requireEmailVerification} onChange={setRequireEmailVerification}>
              Yêu cầu xác thực email. Email chào mừng được gửi sau khi xác thực.
            </Check>
          )}
        </div>
        <div className="modal-foot">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            disabled={saveMutation.isPending}
          >
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Đang lưu...' : user ? 'Lưu thay đổi' : 'Tạo người dùng'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
