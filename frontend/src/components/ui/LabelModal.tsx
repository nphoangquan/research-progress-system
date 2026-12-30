import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '../../hooks/useAuth';
import { createLabel, labelNameError, updateLabel } from '../../lib/labelApi';
import { projectNamesQuery } from '../../lib/projectNames';
import type { Label } from '../../types/label';
import { getErrorMessage } from '../../utils/errorUtils';
import { Field } from './Field';
import Modal from './Modal';
import SelectDropdown from './SelectDropdown';

const MAX_LABELS_PER_PROJECT = 5; // Per person; labels for every project have no limit

interface LabelModalProps {
  label?: Label; // Without one it creates a label
  labels: Label[];
  projectId?: string; // Creates it for this project, without asking which one
  onClose: () => void;
}

export default function LabelModal({
  label,
  labels,
  projectId: fixedProjectId,
  onClose,
}: LabelModalProps) {
  const user = useAuth().getCurrentUser();
  const queryClient = useQueryClient();
  const [name, setName] = useState(label?.name ?? '');
  const [projectId, setProjectId] = useState(fixedProjectId ?? '');
  const [error, setError] = useState('');

  const { data: projects = [] } = useQuery({
    ...projectNamesQuery,
    enabled: !label && !fixedProjectId,
  });

  const mine = labels.filter(
    (other) => other.projectId === projectId && other.createdBy === user?.id,
  ).length;
  const isFull = !!projectId && mine >= MAX_LABELS_PER_PROJECT;

  const saveMutation = useMutation({
    mutationFn: () =>
      label
        ? updateLabel(label.id, { name: name.trim() })
        : createLabel({ name: name.trim(), projectId: projectId || null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['labels'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      toast.success(label ? 'Đã đổi tên nhãn' : 'Đã tạo nhãn thành công');
      onClose();
    },
    onError: (failure: any) => setError(getErrorMessage(failure, 'Không thể lưu nhãn')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nameError = labelNameError(name);
    if (nameError) setError(nameError);
    else saveMutation.mutate();
  };

  const title = label ? 'Đổi tên nhãn' : 'Tạo nhãn';

  return (
    <Modal title={title} busy={saveMutation.isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} className="contents">
        <div className="modal-body space-y-4">
          <Field label="Tên nhãn" required error={error}>
            <input
              type="text"
              autoFocus
              maxLength={50}
              className={error ? 'input-error' : 'input'}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
            />
          </Field>
          {!label && (
            <div>
              {!fixedProjectId && (
                <SelectDropdown
                  label="Dùng cho"
                  options={[
                    { id: '', fullName: 'Mọi dự án' },
                    ...projects.map((project) => ({ id: project.id, fullName: project.title })),
                  ]}
                  value={projectId}
                  onChange={setProjectId}
                />
              )}
              {projectId && (
                <p className={`mt-1.5 text-sm ${isFull ? 'text-error-600' : 'text-gray-500'}`}>
                  Bạn đã tạo {mine}/{MAX_LABELS_PER_PROJECT} nhãn cho dự án này
                </p>
              )}
            </div>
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
          <button type="submit" className="btn-primary" disabled={saveMutation.isPending || isFull}>
            {saveMutation.isPending ? 'Đang lưu...' : label ? 'Lưu thay đổi' : 'Tạo nhãn'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
