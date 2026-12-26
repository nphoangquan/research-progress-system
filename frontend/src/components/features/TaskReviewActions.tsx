import { useState } from 'react';

interface TaskReviewActionsProps {
  disabled: boolean;
  onReview: (review: { status: 'COMPLETED' } | { status: 'IN_PROGRESS'; feedback: string }) => void;
}

export default function TaskReviewActions({ disabled, onReview }: TaskReviewActionsProps) {
  const [isReturning, setIsReturning] = useState(false);
  const [feedback, setFeedback] = useState('');

  return (
    <div className="card">
      <div className="card-body">
        {isReturning ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onReview({ status: 'IN_PROGRESS', feedback: feedback.trim() });
            }}
          >
            <label htmlFor="review-feedback" className="block font-medium text-gray-900 mb-2">
              Sinh viên cần sửa gì?
            </label>
            <textarea
              id="review-feedback"
              rows={4}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              className="input"
              maxLength={2000}
              autoFocus
            />
            <div className="flex justify-end gap-3 mt-3">
              <button type="button" onClick={() => setIsReturning(false)} className="btn-secondary">
                Hủy
              </button>
              <button type="submit" disabled={disabled || !feedback.trim()} className="btn-primary">
                Trả bài
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-medium text-gray-900">Nhiệm vụ đang chờ duyệt</p>
            <div className="flex gap-3">
              <button
                onClick={() => setIsReturning(true)}
                disabled={disabled}
                className="btn-secondary"
              >
                Yêu cầu sửa
              </button>
              <button
                onClick={() => onReview({ status: 'COMPLETED' })}
                disabled={disabled}
                className="btn-primary"
              >
                Duyệt
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
