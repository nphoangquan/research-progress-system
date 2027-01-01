import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Avatar from '../../components/ui/Avatar';
import { Check, Field } from '../../components/ui/Field';
import { LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import PasswordField from '../../components/ui/PasswordField';
import { useAuth } from '../../hooks/useAuth';
import { usePasswordMinLength } from '../../hooks/useGeneralSettings';
import { useStorageSettings } from '../../hooks/useStorageSettings';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';
import { translateRole } from '../analytics/utils';

interface Profile {
  id: string;
  fullName: string;
  email: string;
  role: string;
  studentId?: string | null;
  avatarUrl?: string;
}

export default function AccountSettingsPage() {
  const user = useAuth().getCurrentUser();
  const {
    data: profile,
    isError,
    refetch,
  } = useQuery<Profile>({
    queryKey: ['userProfile', user?.id],
    queryFn: async () => (await api.get(`/users/${user?.id}`)).data.user,
    enabled: !!user,
  });

  return (
    <>
      <PageHeader
        title="Hồ sơ và cài đặt"
        subtitle={profile && `${translateRole(profile.role)}, ${profile.email}`}
      />
      {isError && !profile ? (
        <LoadError what="hồ sơ" onRetry={refetch} />
      ) : !profile ? (
        <LoadingRows what="hồ sơ" tall />
      ) : (
        <div className="space-y-12">
          <AvatarSection profile={profile} />
          <ProfileForm profile={profile} />
          {profile.role !== 'ADMIN' && <EmailSection userId={profile.id} />}
          <PasswordForm userId={profile.id} />
        </div>
      )}
    </>
  );
}

function AvatarSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: settings } = useStorageSettings();
  const [preview, setPreview] = useState('');
  const [isOver, setIsOver] = useState(false);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  const types = settings?.allowedAvatarTypes ?? [];
  const typeNames = types.map((type) => type.replace('image/', '').toUpperCase()).join(', ');
  const maxSize = settings && `${Math.round(settings.maxAvatarSize / (1024 * 1024))} MB`;

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('avatar', file);
      return api.post(`/users/${profile.id}/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['userProfile'] });
      toast.success('Đã đổi ảnh đại diện');
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể tải ảnh lên')),
    onSettled: () => setPreview(''),
  });

  const choose = (file?: File) => {
    if (!file || !settings || uploadMutation.isPending) return;
    if (!types.includes(file.type)) toast.error(`Ảnh phải là ${typeNames}`);
    else if (file.size > settings.maxAvatarSize) toast.error(`Ảnh phải nhỏ hơn ${maxSize}`);
    else {
      setPreview(URL.createObjectURL(file));
      uploadMutation.mutate(file);
    }
  };

  return (
    <section
      aria-label="Ảnh đại diện"
      className={`form flex flex-wrap items-center gap-5 rounded-lg ${isOver ? 'outline outline-2 outline-offset-8 outline-gray-900' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsOver(false);
        choose(e.dataTransfer.files[0]);
      }}
    >
      {preview ? (
        <img src={preview} alt="" className="h-24 w-24 rounded-full object-cover" />
      ) : (
        <Avatar name={profile.fullName} src={profile.avatarUrl} className="!h-24 !w-24 !text-3xl" />
      )}
      <div className="!mt-0">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!settings || uploadMutation.isPending}
          className="btn-secondary"
        >
          {uploadMutation.isPending ? 'Đang tải lên...' : 'Đổi ảnh'}
        </button>
        <p className="mt-2 text-sm text-gray-500">
          {settings && `Chọn hoặc thả ảnh vào đây. ${typeNames}, tối đa ${maxSize}.`}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={types.join(',')}
          className="hidden"
          onChange={(e) => {
            choose(e.target.files?.[0]);
            e.target.value = ''; // the same file can be chosen again
          }}
        />
      </div>
    </section>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();
  const isStudent = profile.role === 'STUDENT';
  const [values, setValues] = useState({
    fullName: profile.fullName,
    email: profile.email,
    studentId: profile.studentId ?? '',
  });
  const [errors, setErrors] = useState<Partial<typeof values>>({});

  const change = (field: keyof typeof values, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const saveMutation = useMutation({
    mutationFn: (data: typeof values) => api.put(`/users/${profile.id}`, data),
    onSuccess: (_, { fullName, email }) => {
      // The name in the top bar comes from here
      localStorage.setItem('user', JSON.stringify({ ...user, fullName, email }));
      queryClient.invalidateQueries({ queryKey: ['userProfile'] });
      toast.success('Đã lưu hồ sơ');
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể lưu hồ sơ')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const data = {
      fullName: values.fullName.trim(),
      email: values.email.trim(),
      studentId: values.studentId.trim(),
    };
    const found: typeof errors = {};
    if (!data.fullName) found.fullName = 'Họ và tên là bắt buộc';
    if (!/^\S+@\S+\.\S+$/.test(data.email)) found.email = 'Email không hợp lệ';
    if (isStudent && !data.studentId) found.studentId = 'Mã sinh viên là bắt buộc';
    setErrors(found);
    if (Object.keys(found).length === 0) saveMutation.mutate(data);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="form">
      <Field label="Họ và tên" required error={errors.fullName}>
        <input
          type="text"
          autoComplete="name"
          className={errors.fullName ? 'input-error' : 'input'}
          value={values.fullName}
          onChange={(e) => change('fullName', e.target.value)}
        />
      </Field>
      <Field label="Email" required error={errors.email}>
        <input
          type="email"
          autoComplete="email"
          className={errors.email ? 'input-error' : 'input'}
          value={values.email}
          onChange={(e) => change('email', e.target.value)}
        />
      </Field>
      {isStudent && (
        <Field label="Mã sinh viên" required error={errors.studentId}>
          <input
            type="text"
            className={errors.studentId ? 'input-error' : 'input'}
            value={values.studentId}
            onChange={(e) => change('studentId', e.target.value)}
          />
        </Field>
      )}
      <button type="submit" disabled={saveMutation.isPending} className="btn-primary">
        {saveMutation.isPending ? 'Đang lưu...' : 'Lưu hồ sơ'}
      </button>
    </form>
  );
}

function EmailSection({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const path = `/users/${userId}/preferences`;
  const { data, isError } = useQuery<{ dailyEmail?: boolean }>({
    queryKey: ['preferences', userId],
    queryFn: async () => (await api.get(path)).data.preferences,
  });
  const saveMutation = useMutation({
    mutationFn: (dailyEmail: boolean) => api.put(path, { dailyEmail }),
    onSuccess: (_, dailyEmail) =>
      toast.success(dailyEmail ? 'Đã bật email mỗi sáng' : 'Đã tắt email mỗi sáng'),
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể lưu lựa chọn')),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['preferences', userId] }),
  });

  return (
    <section className="form card">
      <h2 className="text-[17px] font-semibold">Email nhắc việc</h2>
      <Check
        checked={saveMutation.isPending ? saveMutation.variables : data?.dailyEmail !== false}
        disabled={!data || saveMutation.isPending}
        onChange={(dailyEmail) => saveMutation.mutate(dailyEmail)}
      >
        Gửi tóm tắt việc đang đợi mỗi sáng
        <span className="block text-sm text-gray-500">
          {isError
            ? 'Không tải được lựa chọn hiện tại. Hãy tải lại trang.'
            : 'Chỉ gửi vào hôm có việc, tới email đã xác minh.'}
        </span>
      </Check>
    </section>
  );
}

function PasswordForm({ userId }: { userId: string }) {
  const minLength = usePasswordMinLength();
  const { logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; repeated?: string }>({});

  const saveMutation = useMutation({
    mutationFn: () => api.put(`/users/${userId}/password`, { currentPassword, newPassword }),
    // The server has ended every session, this one too
    onSuccess: () => logout('Đã đổi mật khẩu. Hãy đăng nhập lại bằng mật khẩu mới.'),
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể đổi mật khẩu')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (!currentPassword) found.current = 'Nhập mật khẩu đang dùng';
    if (newPassword.length < minLength) found.next = `Mật khẩu cần ít nhất ${minLength} ký tự`;
    if (newPassword !== repeated) found.repeated = 'Hai lần nhập chưa giống nhau';
    setErrors(found);
    if (Object.keys(found).length === 0) saveMutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="form card">
      <div>
        <h2 className="text-[17px] font-semibold">Đổi mật khẩu</h2>
        <p className="mt-0.5 text-gray-600">Đổi xong, bạn cần đăng nhập lại trên mọi thiết bị.</p>
      </div>
      <PasswordField
        label="Mật khẩu hiện tại"
        required
        autoComplete="current-password"
        value={currentPassword}
        onChange={setCurrentPassword}
        error={errors.current}
      />
      <PasswordField
        label="Mật khẩu mới"
        required
        autoComplete="new-password"
        hint={`Ít nhất ${minLength} ký tự`}
        value={newPassword}
        onChange={setNewPassword}
        error={errors.next}
      />
      <PasswordField
        label="Nhập lại mật khẩu mới"
        required
        autoComplete="new-password"
        value={repeated}
        onChange={setRepeated}
        error={errors.repeated}
      />
      <button type="submit" disabled={saveMutation.isPending} className="btn-primary">
        {saveMutation.isPending ? 'Đang đổi...' : 'Đổi mật khẩu'}
      </button>
    </form>
  );
}
