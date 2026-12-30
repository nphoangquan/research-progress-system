import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { toDay } from '../../components/ui/Calendar';
import DatePicker from '../../components/ui/DatePicker';
import { Field } from '../../components/ui/Field';
import MultiSelectDropdown from '../../components/ui/MultiSelectDropdown';
import SelectDropdown from '../../components/ui/SelectDropdown';
import api from '../../lib/axios';
import { getErrorDetails, getErrorMessage } from '../../utils/errorUtils';
import { translateProjectStatus } from '../analytics/utils';

export interface ProjectValues {
  title: string;
  description: string;
  studentIds: string[];
  lecturerId: string;
  startDate: string;
  endDate: string;
  status?: string; // A new project has no status or progress to choose yet
  progress?: number;
}

type Errors = Partial<Record<keyof ProjectValues, string>>;

interface ProjectFormProps {
  initial: ProjectValues;
  isNew?: boolean;
  cancelTo: string;
  save: (values: ProjectValues) => Promise<{ data: { project: { id: string } } }>;
  onSaved: (projectId: string) => void;
}

const STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETED', 'CANCELLED'];

const findErrors = (values: ProjectValues, isNew?: boolean): Errors => {
  const errors: Errors = {};
  const { title, description, studentIds, lecturerId, startDate, endDate, progress = 0 } = values;
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  if (!title.trim()) errors.title = 'Tên dự án là bắt buộc';
  if (!description.trim()) errors.description = 'Mô tả dự án là bắt buộc';
  if (studentIds.length === 0) errors.studentIds = 'Chọn ít nhất một sinh viên';
  if (!lecturerId) errors.lecturerId = 'Chọn một giảng viên';
  if (!startDate) errors.startDate = 'Ngày bắt đầu là bắt buộc';
  else if (isNew && startDate < toDay(oneYearAgo))
    errors.startDate = 'Ngày bắt đầu không thể quá 1 năm trước';
  if (endDate && endDate <= startDate) errors.endDate = 'Ngày kết thúc phải sau ngày bắt đầu';
  if (!(progress >= 0 && progress <= 100)) errors.progress = 'Tiến độ phải từ 0 đến 100';
  return errors;
};

export default function ProjectForm({ initial, isNew, cancelTo, save, onSaved }: ProjectFormProps) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});

  const change = (changes: Partial<ProjectValues>) => {
    setValues((current) => ({ ...current, ...changes }));
    setErrors((current) => {
      const rest = { ...current };
      for (const field of Object.keys(changes)) delete rest[field as keyof ProjectValues];
      return rest;
    });
  };

  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/users')).data.users,
  });
  const withRole = (role: string) => users?.filter((user: any) => user.role === role);

  const saveMutation = useMutation({
    mutationFn: () => save(values),
    onSuccess: ({ data }) => onSaved(data.project.id),
    onError: (error) => {
      toast.error(getErrorMessage(error, 'Không thể lưu dự án'));
      const details = getErrorDetails(error);
      if (Array.isArray(details))
        setErrors(Object.fromEntries(details.map(({ field, message }) => [field, message])));
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const found = findErrors(values, isNew);
    setErrors(found);
    if (Object.keys(found).length === 0) saveMutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="form">
      <Field label="Tên dự án" required error={errors.title}>
        <input
          type="text"
          maxLength={200}
          className={errors.title ? 'input-error' : 'input'}
          value={values.title}
          onChange={(e) => change({ title: e.target.value })}
        />
      </Field>
      <Field label="Mô tả" required error={errors.description}>
        <textarea
          rows={4}
          maxLength={5000}
          placeholder="Mục tiêu, phương pháp và kết quả mong đợi"
          className={errors.description ? 'input-error' : 'input'}
          value={values.description}
          onChange={(e) => change({ description: e.target.value })}
        />
      </Field>
      <MultiSelectDropdown
        label="Sinh viên"
        required
        options={withRole('STUDENT')}
        selectedIds={values.studentIds}
        onChange={(studentIds) => change({ studentIds })}
        error={errors.studentIds}
        placeholder="Chọn sinh viên"
      />
      <SelectDropdown
        label="Giảng viên"
        required
        options={withRole('LECTURER') ?? []}
        value={values.lecturerId}
        onChange={(lecturerId) => change({ lecturerId })}
        error={errors.lecturerId}
        placeholder="Chọn giảng viên"
      />
      <div className="grid gap-6 sm:grid-cols-2">
        {!isNew && (
          <>
            <SelectDropdown
              label="Trạng thái"
              options={[...STATUSES, ...(initial.status === 'ARCHIVED' ? ['ARCHIVED'] : [])].map(
                (id) => ({ id, fullName: translateProjectStatus(id) }),
              )}
              value={values.status ?? ''}
              onChange={(status) => change({ status })}
            />
            <Field label="Tiến độ (%)" error={errors.progress}>
              <input
                type="number"
                min="0"
                max="100"
                className={errors.progress ? 'input-error' : 'input'}
                value={values.progress}
                onChange={(e) => change({ progress: Number(e.target.value) })}
              />
            </Field>
          </>
        )}
        <DatePicker
          label="Ngày bắt đầu"
          required
          value={values.startDate || null}
          onChange={(startDate) => change({ startDate: startDate ?? '' })}
          error={errors.startDate}
        />
        <DatePicker
          label="Ngày kết thúc"
          value={values.endDate || null}
          onChange={(endDate) => change({ endDate: endDate ?? '' })}
          placeholder="Chưa đặt"
          error={errors.endDate}
        />
      </div>

      <div className="form-actions">
        <button type="submit" disabled={saveMutation.isPending} className="btn-primary">
          {saveMutation.isPending ? 'Đang lưu...' : isNew ? 'Tạo dự án' : 'Lưu thay đổi'}
        </button>
        <Link to={cancelTo} className="btn-secondary">
          Hủy
        </Link>
      </div>
    </form>
  );
}
