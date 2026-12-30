import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import SelectDropdown from '../../components/ui/SelectDropdown';
import { Field } from '../../components/ui/Field';
import ProjectPicker from '../../components/ui/ProjectPicker';
import DatePicker from '../../components/ui/DatePicker';
import LabelPicker from '../../components/ui/LabelPicker';
import { addLabelToTask, removeLabelFromTask } from '../../lib/labelApi';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import { LoadError, LoadingRows, PageHeader } from '../../components/ui/Page';
import { translateRole } from '../analytics/utils';
import { TASK_STATUSES } from '../../utils/taskUtils';

interface TaskFormData {
  title: string;
  description: string;
  status: string;
  priority: string;
  assigneeId: string;
  projectIds: string[];
  dueDate: string;
  labelIds: string[];
}

export default function TaskForm() {
  const { id, projectId } = useParams<{ id?: string; projectId?: string }>();
  const navigate = useNavigate();
  const { getCurrentUser } = useAuth();
  const user = getCurrentUser();
  const queryClient = useQueryClient();
  const isEditing = !!id;

  const [formData, setFormData] = useState<TaskFormData>({
    title: '',
    description: '',
    status: 'TODO',
    priority: 'MEDIUM',
    assigneeId: '',
    projectIds: projectId ? [projectId] : [],
    dueDate: '',
    labelIds: [],
  });

  const [errors, setErrors] = useState<Partial<Record<keyof TaskFormData, string>>>({});

  // Fetch task data for editing
  const {
    data: task,
    isLoading: taskLoading,
    isError: taskError,
    refetch: refetchTask,
  } = useQuery({
    queryKey: ['task', id],
    queryFn: async () => {
      const response = await api.get(`/tasks/${id}`);
      return response.data.task;
    },
    enabled: isEditing,
  });

  // Fetch users for assignee dropdown (only for admin/lecturer)
  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const response = await api.get('/users');
      return response.data.users;
    },
    enabled: (user?.role === 'ADMIN' || user?.role === 'LECTURER') && !projectId,
  });

  // Fetch project members for assignee dropdown when creating task for specific project
  const { data: projectMembers } = useQuery({
    queryKey: ['project-members', projectId],
    queryFn: async () => {
      if (!projectId) return [];
      const response = await api.get(`/projects/${projectId}`);
      const project = response.data.project;

      // Get lecturer and students
      const members = [];
      if (project.lecturer) {
        members.push({
          id: project.lecturer.id,
          fullName: project.lecturer.fullName,
          email: project.lecturer.email,
          role: 'LECTURER',
        });
      }
      if (project.students) {
        project.students.forEach((student: any) => {
          members.push({
            id: student.student.id,
            fullName: student.student.fullName,
            email: student.student.email,
            role: 'STUDENT',
          });
        });
      }
      return members;
    },
    enabled: (user?.role === 'ADMIN' || user?.role === 'LECTURER') && !!projectId,
  });

  // Populate form when task data is loaded
  useEffect(() => {
    if (task) {
      setFormData({
        title: task.title || '',
        description: task.description || '',
        status: task.status || 'TODO',
        priority: task.priority || 'MEDIUM',
        assigneeId: task.assignee?.id || '',
        projectIds: task.project?.id ? [task.project.id] : [],
        dueDate: task.dueDate?.slice(0, 10) ?? '',
        labelIds: task.labels?.map((l: { id: string }) => l.id) || [],
      });
    }
  }, [task]);

  // Create task mutation
  const createTaskMutation = useMutation({
    mutationFn: async (data: TaskFormData) => {
      if (data.projectIds.length > 1) {
        // Create multiple tasks for bulk assignment
        const tasks = data.projectIds.map((projectId) => ({
          ...data,
          projectId,
          assigneeId: data.assigneeId || null,
        }));

        const responses = await Promise.all(tasks.map((task) => api.post('/tasks', task)));
        const createdTasks = responses.map((r) => r.data.task);

        // Add labels to all created tasks
        if (data.labelIds.length > 0) {
          const labelErrors: string[] = [];
          await Promise.allSettled(
            createdTasks.map(async (task) => {
              await Promise.allSettled(
                data.labelIds.map(async (labelId) => {
                  try {
                    await addLabelToTask(task.id, labelId);
                  } catch (error: any) {
                    labelErrors.push(
                      `Không thể thêm label cho nhiệm vụ "${task.title}": ${getErrorMessage(error, 'Lỗi không xác định')}`,
                    );
                  }
                }),
              );
            }),
          );

          if (labelErrors.length > 0) {
            console.warn('Some labels could not be added:', labelErrors);
            // Still show success but warn about partial failure
            toast.error(
              `Nhiệm vụ đã được tạo nhưng một số label không thể thêm. Kiểm tra console để biết chi tiết.`,
            );
          }
        }

        return createdTasks;
      } else {
        // Single task creation
        const response = await api.post('/tasks', {
          ...data,
          projectId: data.projectIds[0],
          assigneeId: data.assigneeId || null,
        });
        const createdTask = response.data.task;

        // Add labels to task
        if (data.labelIds.length > 0) {
          const labelErrors: string[] = [];
          await Promise.allSettled(
            data.labelIds.map(async (labelId) => {
              try {
                await addLabelToTask(createdTask.id, labelId);
              } catch (error: any) {
                labelErrors.push(getErrorMessage(error, 'Lỗi không xác định'));
              }
            }),
          );

          if (labelErrors.length > 0) {
            console.warn('Some labels could not be added:', labelErrors);
            toast.error(
              `Nhiệm vụ đã được tạo nhưng một số label không thể thêm. Kiểm tra console để biết chi tiết.`,
            );
          }
        }

        return createdTask;
      }
    },
    onSuccess: (data) => {
      const taskCount = Array.isArray(data) ? data.length : 1;
      // Invalidate queries to refresh task lists
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['labels'] });
      toast.success(taskCount > 1 ? `Đã tạo ${taskCount} nhiệm vụ` : 'Đã tạo nhiệm vụ');
      navigate(projectId ? `/projects/${projectId}/tasks` : '/tasks');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Tạo nhiệm vụ thất bại'));
    },
  });

  // Update task mutation
  const updateTaskMutation = useMutation({
    mutationFn: async (data: Partial<TaskFormData>) => {
      const { labelIds, ...taskData } = data;
      const response = await api.put(`/tasks/${id}`, taskData);

      // Update labels if changed
      if (labelIds !== undefined && id) {
        const currentLabelIds = task?.labels?.map((l: { id: string }) => l.id) || [];
        const labelsToAdd = labelIds.filter(
          (labelId: string) => !currentLabelIds.includes(labelId),
        );
        const labelsToRemove = currentLabelIds.filter(
          (labelId: string) => !labelIds.includes(labelId),
        );

        await Promise.all([
          ...labelsToAdd.map((labelId: string) => addLabelToTask(id, labelId)),
          ...labelsToRemove.map((labelId: string) => removeLabelFromTask(id, labelId)),
        ]);
      }

      return response.data;
    },
    onSuccess: () => {
      // Invalidate queries to refresh task data
      queryClient.invalidateQueries({ queryKey: ['task', id] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['labels'] });
      toast.success('Cập nhật nhiệm vụ thành công!');
      navigate(projectId ? `/projects/${projectId}/tasks` : '/tasks');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Cập nhật nhiệm vụ thất bại'));
    },
  });

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));

      // Clear error when user starts typing
      if (errors[name as keyof TaskFormData]) {
        setErrors((prev) => ({
          ...prev,
          [name]: undefined,
        }));
      }
    },
    [errors],
  );

  const validateForm = useCallback((): boolean => {
    const newErrors: Partial<Record<keyof TaskFormData, string>> = {};

    if (!formData.title.trim()) {
      newErrors.title = 'Tiêu đề nhiệm vụ là bắt buộc';
    }

    // A task that is already late can still be edited
    if (formData.dueDate && formData.dueDate !== task?.dueDate?.slice(0, 10)) {
      const dueDate = new Date(formData.dueDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (dueDate < today) {
        newErrors.dueDate = 'Hạn chót không thể ở quá khứ';
      }
    }

    if (formData.projectIds.length === 0) {
      newErrors.projectIds = 'Vui lòng chọn ít nhất một dự án';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, task]);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();

      if (!validateForm()) {
        return;
      }

      if (isEditing) {
        updateTaskMutation.mutate(formData);
      } else {
        createTaskMutation.mutate(formData);
      }
    },
    [isEditing, formData, validateForm, createTaskMutation, updateTaskMutation],
  );

  const assigneeOptions = useMemo(
    () => [
      { id: '', fullName: 'Cả dự án, không giao riêng ai' },
      ...((projectId ? projectMembers : users)?.map((user: any) => ({
        id: user.id,
        fullName: projectId ? `${user.fullName} (${translateRole(user.role)})` : user.fullName,
        email: user.email,
      })) || []),
    ],
    [projectId, projectMembers, users],
  );

  if (taskLoading) return <LoadingRows what="nhiệm vụ" tall />;
  if (taskError && isEditing) return <LoadError what="nhiệm vụ" onRetry={refetchTask} />;

  const listPath = projectId ? `/projects/${projectId}/tasks` : '/tasks';
  const isSaving = createTaskMutation.isPending || updateTaskMutation.isPending;

  return (
    <>
      <PageHeader
        back={{ to: listPath, label: projectId ? 'Nhiệm vụ của dự án' : 'Tất cả nhiệm vụ' }}
        title={isEditing ? 'Chỉnh sửa nhiệm vụ' : 'Tạo nhiệm vụ'}
        subtitle={isEditing ? task?.title : 'Người được giao sẽ nhận thông báo ngay.'}
      />
      <form onSubmit={handleSubmit} className="form">
        <Field label="Tên nhiệm vụ" required error={errors.title}>
          <input
            name="title"
            type="text"
            required
            className={errors.title ? 'input-error' : 'input'}
            value={formData.title}
            onChange={handleChange}
          />
        </Field>

        <Field label="Mô tả" error={errors.description}>
          <textarea
            name="description"
            rows={4}
            className={errors.description ? 'input-error' : 'input'}
            placeholder="Yêu cầu và mục tiêu của nhiệm vụ"
            value={formData.description}
            onChange={handleChange}
          />
        </Field>

        {!isEditing && (
          <ProjectPicker
            label="Dự án"
            required
            selectedProjects={formData.projectIds}
            onSelectionChange={(projectIds) => {
              setFormData((prev) => ({ ...prev, projectIds }));
              setErrors((prev) => ({ ...prev, projectIds: undefined }));
            }}
            placeholder="Chọn dự án"
            error={errors.projectIds}
          />
        )}

        <div>
          <SelectDropdown
            label="Người được giao"
            options={assigneeOptions}
            value={formData.assigneeId}
            onChange={(assigneeId) => setFormData((prev) => ({ ...prev, assigneeId }))}
            error={errors.assigneeId}
            placeholder="Chưa giao cho ai"
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {isEditing && (
            <SelectDropdown
              label="Trạng thái"
              options={TASK_STATUSES}
              value={formData.status}
              onChange={(status) => setFormData((prev) => ({ ...prev, status }))}
            />
          )}
          <SelectDropdown
            label="Mức độ ưu tiên"
            options={[
              { id: 'LOW', fullName: 'Thấp' },
              { id: 'MEDIUM', fullName: 'Trung bình' },
              { id: 'HIGH', fullName: 'Cao' },
              { id: 'URGENT', fullName: 'Khẩn cấp' },
            ]}
            value={formData.priority}
            onChange={(priority) => setFormData((prev) => ({ ...prev, priority }))}
          />
          <DatePicker
            label="Hạn chót"
            value={formData.dueDate || null}
            onChange={(value) => {
              setFormData((prev) => ({ ...prev, dueDate: value || '' }));
              setErrors((prev) => ({ ...prev, dueDate: undefined }));
            }}
            placeholder="Không có hạn"
            error={errors.dueDate}
          />
        </div>

        <LabelPicker
          projectId={projectId || formData.projectIds[0]}
          selectedLabelIds={formData.labelIds}
          onSelectionChange={(labelIds) => setFormData((prev) => ({ ...prev, labelIds }))}
          allowCreate={user?.role === 'ADMIN' || user?.role === 'LECTURER'}
          placeholder="Không có nhãn"
        />

        <div className="form-actions">
          <button type="submit" disabled={isSaving} className="btn-primary">
            {isSaving ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo nhiệm vụ'}
          </button>
          <button type="button" onClick={() => navigate(listPath)} className="btn-secondary">
            Hủy
          </button>
        </div>
      </form>
    </>
  );
}
