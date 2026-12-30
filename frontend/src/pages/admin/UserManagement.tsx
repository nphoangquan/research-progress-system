import { useState } from 'react';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Download, Edit, Plus, Trash2, Upload, UserCheck, UserX } from 'lucide-react';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import api from '../../lib/axios';
import Avatar from '../../components/ui/Avatar';
import {
  Empty,
  FilterToggle,
  LoadError,
  LoadingRows,
  PageHeader,
  SearchField,
} from '../../components/ui/Page';
import { PersonCard } from '../../components/features/TrackCards';
import { useHoverCard } from '../../components/ui/HoverCard';
import Pagination, { ListTop } from '../../components/ui/Pagination';
import Segmented from '../../components/ui/Segmented';
import SelectDropdown from '../../components/ui/SelectDropdown';
import Table from '../../components/ui/Table';
import UserModal from './UserModal';
import DeleteUserModal from './DeleteUserModal';
import BulkImportUsersModal from './BulkImportUsersModal';
import { getErrorMessage } from '../../utils/errorUtils';
import { formatDay } from '../../utils/taskUtils';
import { roleLabels } from '../analytics/utils';
import { askConfirm } from '../../components/ui/Confirm';

interface User {
  id: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'LECTURER' | 'STUDENT';
  studentId?: string;
  avatarUrl?: string;
  isActive: boolean;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

const NO_FILTERS = { search: '', role: '', isActive: '', emailVerified: '' };

export default function UserManagement() {
  const queryClient = useQueryClient();
  const hover = useHoverCard();
  const {
    filters,
    query: filterQuery,
    page,
    changeFilters,
    clearFilters,
    setPage,
  } = useUrlFilters(NO_FILTERS);
  const [sort, setSort] = useState<{ by: string; order: 'asc' | 'desc' }>({
    by: 'createdAt',
    order: 'desc',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [open, setOpen] = useState<'create' | 'import' | { edit: User } | { remove: User } | null>(
    null,
  );

  const params = new URLSearchParams(filterQuery);
  params.append('sortBy', sort.by);
  params.append('sortOrder', sort.order);
  const query = params.toString();

  const { data, isError, refetch } = useQuery({
    queryKey: ['admin-users', query, page],
    queryFn: async () => (await api.get(`/admin/users?${query}&page=${page}&limit=20`)).data,
    placeholderData: keepPreviousData,
  });
  const users: User[] = data?.users ?? [];

  const activateMutation = useMutation({
    mutationFn: ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      api.patch(`/admin/users/${userId}/activate`, { isActive }),
    onSuccess: (_, { isActive }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast.success(isActive ? 'Người dùng đã được kích hoạt' : 'Người dùng đã được vô hiệu hóa');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể cập nhật trạng thái người dùng'));
    },
  });

  const handleSort = (by: string) => {
    setSort((prev) => ({ by, order: prev.by === by && prev.order === 'asc' ? 'desc' : 'asc' }));
    setPage(1);
  };

  const handleActivate = async (user: User) => {
    if (
      user.isActive &&
      !(await askConfirm({
        title: `Vô hiệu hóa ${user.fullName}?`,
        text: 'Người này không đăng nhập được nữa. Bài nộp và nhiệm vụ giữ nguyên, bật lại lúc nào cũng được.',
        action: 'Vô hiệu hóa',
      }))
    )
      return;
    activateMutation.mutate({ userId: user.id, isActive: !user.isActive });
  };

  const handleExport = async () => {
    try {
      const response = await api.get(`/admin/users/export?${query}`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `users-export-${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Đã xuất danh sách người dùng thành công');
    } catch (error: any) {
      toast.error(getErrorMessage(error, 'Không thể xuất danh sách người dùng'));
    }
  };

  const close = () => {
    setOpen(null);
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  };

  const moreFilters = [filters.isActive, filters.emailVerified].filter(Boolean).length;

  return (
    <>
      <PageHeader title="Người dùng" subtitle="Tài khoản, vai trò và quyền đăng nhập.">
        <button type="button" onClick={handleExport} className="btn-secondary">
          <Download aria-hidden className="mr-2 h-4 w-4" />
          Xuất CSV
        </button>
        <button type="button" onClick={() => setOpen('import')} className="btn-secondary">
          <Upload aria-hidden className="mr-2 h-4 w-4" />
          Nhập CSV
        </button>
        <button type="button" onClick={() => setOpen('create')} className="btn-primary">
          <Plus aria-hidden className="mr-2 h-4 w-4" />
          Tạo người dùng
        </button>
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Vai trò"
          options={[
            { value: '', label: 'Tất cả' },
            ...Object.entries(roleLabels).map(([value, label]) => ({ value, label })),
          ]}
          value={filters.role}
          onChange={(role) => changeFilters({ role })}
        />
        <SearchField
          label="Tìm theo tên, email, mã sinh viên"
          value={filters.search}
          onChange={(value) => changeFilters({ search: value })}
        />
        <FilterToggle
          isOpen={showFilters}
          count={moreFilters}
          controls="user-filters"
          onToggle={() => setShowFilters(!showFilters)}
          onClear={() => changeFilters({ isActive: '', emailVerified: '' })}
        />
      </div>

      {showFilters && (
        <div id="user-filters" className="mb-6 space-y-4 border-y border-gray-200 py-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectDropdown
              label="Trạng thái"
              options={[
                { id: '', fullName: 'Tất cả' },
                { id: 'true', fullName: 'Đang hoạt động' },
                { id: 'false', fullName: 'Đã vô hiệu hóa' },
              ]}
              value={filters.isActive}
              onChange={(isActive) => changeFilters({ isActive })}
            />
            <SelectDropdown
              label="Email"
              options={[
                { id: '', fullName: 'Tất cả' },
                { id: 'true', fullName: 'Đã xác thực' },
                { id: 'false', fullName: 'Chưa xác thực' },
              ]}
              value={filters.emailVerified}
              onChange={(emailVerified) => changeFilters({ emailVerified })}
            />
          </div>
        </div>
      )}

      {isError && !data ? (
        <LoadError what="danh sách người dùng" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="danh sách người dùng" />
      ) : users.length > 0 ? (
        <>
          <ListTop
            what="người dùng"
            currentPage={page}
            totalPages={data.pagination.totalPages}
            totalCount={data.pagination.total}
            onPageChange={setPage}
          />
          <Table
            label="Người dùng"
            rows={users}
            sort={sort}
            onSort={handleSort}
            columns={[
              {
                label: 'Tên',
                sortKey: 'fullName',
                cell: (user) => (
                  <span className="who font-medium" {...hover(<PersonCard person={user} />)}>
                    <Avatar name={user.fullName} src={user.avatarUrl} />
                    {user.fullName}
                  </span>
                ),
              },
              {
                label: 'Email',
                sortKey: 'email',
                cell: (user) => (
                  <>
                    {user.email}
                    {!user.emailVerified && <span className="st wait ml-2">Chưa xác thực</span>}
                  </>
                ),
              },
              { label: 'Vai trò', cell: (user) => roleLabels[user.role] },
              { label: 'Mã sinh viên', cell: (user) => user.studentId || '–' },
              {
                label: 'Trạng thái',
                cell: (user) =>
                  user.isActive ? 'Đang hoạt động' : <span className="st">Đã vô hiệu hóa</span>,
              },
              {
                label: 'Ngày tạo',
                sortKey: 'createdAt',
                cell: (user) => (
                  <span className="whitespace-nowrap">{formatDay(new Date(user.createdAt))}</span>
                ),
              },
              {
                label: 'Thao tác',
                cell: (user) => (
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setOpen({ edit: user })}
                      aria-label={`Chỉnh sửa: ${user.fullName}`}
                      title="Chỉnh sửa"
                      className="iconbtn"
                    >
                      <Edit aria-hidden className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleActivate(user)}
                      disabled={activateMutation.isPending}
                      aria-label={`${user.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}: ${user.fullName}`}
                      title={user.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                      className="iconbtn"
                    >
                      {user.isActive ? (
                        <UserX aria-hidden className="h-4 w-4" />
                      ) : (
                        <UserCheck aria-hidden className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpen({ remove: user })}
                      aria-label={`Xóa: ${user.fullName}`}
                      title="Xóa"
                      className="iconbtn hover:text-error-700"
                    >
                      <Trash2 aria-hidden className="h-4 w-4" />
                    </button>
                  </span>
                ),
              },
            ]}
          />
        </>
      ) : (
        <Empty text="Không có người dùng nào khớp với bộ lọc.">
          <button type="button" onClick={clearFilters} className="btn-secondary">
            Xóa bộ lọc
          </button>
        </Empty>
      )}

      {data?.pagination && (
        <Pagination
          currentPage={page}
          totalPages={data.pagination.totalPages}
          totalCount={data.pagination.total}
          limit={data.pagination.limit}
          onPageChange={setPage}
          className="mt-8"
        />
      )}

      {open === 'create' && <UserModal onClose={close} />}
      {open === 'import' && <BulkImportUsersModal onClose={close} />}
      {open && typeof open === 'object' && 'edit' in open && (
        <UserModal user={open.edit} onClose={close} />
      )}
      {open && typeof open === 'object' && 'remove' in open && (
        <DeleteUserModal user={open.remove} onClose={close} />
      )}
    </>
  );
}
