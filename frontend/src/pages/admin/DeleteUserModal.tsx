import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import SelectDropdown from '../../components/ui/SelectDropdown';
import Modal from '../../components/ui/Modal';
import { Trash2 } from 'lucide-react';

interface User {
  id: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'LECTURER' | 'STUDENT';
}

interface DeleteUserModalProps {
  user: User;
  onClose: () => void;
}

export default function DeleteUserModal({ user, onClose }: DeleteUserModalProps) {
  const [transferProjectsTo, setTransferProjectsTo] = useState('');
  const [transferTasksTo, setTransferTasksTo] = useState('');
  const [requiresTransfer, setRequiresTransfer] = useState<{
    projects?: boolean;
    tasks?: boolean;
  }>({});

  // Fetch users for transfer dropdowns
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const response = await api.get('/users');
      return response.data.users;
    },
  });

  const users = usersData || [];
  const lecturersAndAdmins = users.filter((u: any) => u.role === 'LECTURER' || u.role === 'ADMIN');

  const deleteUserMutation = useMutation({
    mutationFn: async () => {
      const params = new URLSearchParams();
      if (transferProjectsTo) params.append('transferProjectsTo', transferProjectsTo);
      if (transferTasksTo) params.append('transferTasksTo', transferTasksTo);

      const response = await api.delete(
        `/admin/users/${user.id}${params.toString() ? '?' + params.toString() : ''}`,
      );
      return response.data;
    },
    onSuccess: () => {
      toast.success('Người dùng đã được xóa thành công');
      onClose();
    },
    onError: (error: any) => {
      const errorData = error.response?.data;
      const errorMessage = getErrorMessage(error, 'Không thể xóa người dùng');

      // Check if transfer is required
      if (errorData?.requiresTransfer) {
        setRequiresTransfer({
          [errorData.transferType === 'projects' ? 'projects' : 'tasks']: true,
        });
        toast.error(errorMessage);
      } else {
        toast.error(errorMessage);
      }
    },
  });

  const others = (people: any[]) => people.filter((other) => other.id !== user.id);

  return (
    <Modal
      title={`Xóa ${user.fullName}?`}
      icon={<Trash2 className="h-5 w-5" />}
      tone="danger"
      busy={deleteUserMutation.isPending}
      onClose={onClose}
    >
      <div className="modal-body">
        <p className="break-words text-gray-700">
          Tài khoản {user.email} sẽ mất hẳn, không khôi phục được. Nếu chỉ muốn chặn đăng nhập, hãy
          dùng Vô hiệu hóa.
        </p>

        {(requiresTransfer.projects || requiresTransfer.tasks) && (
          <div className="mt-5 space-y-4 border-t border-gray-200 pt-5">
            {requiresTransfer.projects && (
              <SelectDropdown
                label="Người này đang hướng dẫn dự án. Giao dự án cho"
                options={others(lecturersAndAdmins)}
                value={transferProjectsTo}
                onChange={setTransferProjectsTo}
                placeholder="Chọn giảng viên hoặc quản trị viên"
              />
            )}
            {requiresTransfer.tasks && (
              <SelectDropdown
                label="Người này còn nhiệm vụ. Giao nhiệm vụ cho"
                options={others(users)}
                value={transferTasksTo}
                onChange={setTransferTasksTo}
                placeholder="Chọn người nhận"
              />
            )}
          </div>
        )}
      </div>
      <div className="modal-foot">
        <button
          type="button"
          onClick={onClose}
          className="btn-secondary"
          disabled={deleteUserMutation.isPending}
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={() => deleteUserMutation.mutate()}
          className="btn-danger"
          disabled={
            deleteUserMutation.isPending ||
            (requiresTransfer.projects && !transferProjectsTo) ||
            (requiresTransfer.tasks && !transferTasksTo)
          }
        >
          {deleteUserMutation.isPending ? 'Đang xóa...' : 'Xóa người dùng'}
        </button>
      </div>
    </Modal>
  );
}
