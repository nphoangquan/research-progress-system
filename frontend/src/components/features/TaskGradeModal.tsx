import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import type { TaskGrade } from '../../types/task';
import { getErrorMessage } from '../../utils/errorUtils';
import { Field } from '../ui/Field';
import Modal from '../ui/Modal';

interface TaskGradeModalProps {
  onClose: () => void;
  taskId: string;
  grade?: TaskGrade | null;
  onSuccess: () => void;
}

export default function TaskGradeModal({ onClose, taskId, grade, onSuccess }: TaskGradeModalProps) {
  const [score, setScore] = useState(grade ? String(grade.score) : '');
  const [feedback, setFeedback] = useState(grade?.feedback ?? '');

  const gradeMutation = useMutation({
    mutationFn: () =>
      api[grade ? 'put' : 'post'](`/tasks/${taskId}/grade`, {
        score: Number(score),
        feedback: feedback.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(grade ? 'Đã sửa điểm' : 'Đã chấm điểm');
      onSuccess();
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể lưu điểm')),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    gradeMutation.mutate();
  };

  const title = grade ? 'Sửa điểm' : 'Chấm điểm';

  return (
    <Modal
      title={title}
      description="Sinh viên thấy điểm và nhận xét ngay sau khi lưu."
      busy={gradeMutation.isPending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="contents">
        <div className="modal-body space-y-4">
          <Field label="Điểm" required hint="Từ 0 đến 10, lẻ tới 0,25">
            <input
              autoFocus
              type="number"
              step="0.25"
              min="0"
              max="10"
              required
              value={score}
              onChange={(event) => setScore(event.target.value)}
              className="input"
            />
          </Field>
          <Field label="Nhận xét">
            <textarea
              rows={4}
              maxLength={2000}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              className="input"
            />
          </Field>
        </div>
        <div className="modal-foot">
          <button type="button" onClick={onClose} className="btn-secondary">
            Hủy
          </button>
          <button type="submit" disabled={gradeMutation.isPending} className="btn-primary">
            {gradeMutation.isPending ? 'Đang lưu...' : title}
          </button>
        </div>
      </form>
    </Modal>
  );
}
