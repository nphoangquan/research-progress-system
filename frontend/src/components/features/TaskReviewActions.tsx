import { useRef, useState } from 'react';

interface TaskReviewActionsProps {
  disabled: boolean;
  currentScore?: number | string; // Given in an earlier round
  onReview: (
    review:
      | { status: 'COMPLETED'; score?: number; feedback?: string }
      | { status: 'IN_PROGRESS'; feedback: string },
  ) => void;
}

export default function TaskReviewActions({
  disabled,
  currentScore,
  onReview,
}: TaskReviewActionsProps) {
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [needsFeedback, setNeedsFeedback] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const feedbackRef = useRef<HTMLTextAreaElement>(null);

  const approve = () => {
    if (!formRef.current?.reportValidity()) return;
    onReview({
      status: 'COMPLETED',
      ...(score && { score: Number(score) }),
      ...(feedback.trim() && { feedback: feedback.trim() }),
    });
  };

  const sendBack = () => {
    if (!feedback.trim()) {
      setNeedsFeedback(true);
      feedbackRef.current?.focus();
      return;
    }
    onReview({ status: 'IN_PROGRESS', feedback: feedback.trim() });
  };

  return (
    // Enter in the score box must not approve the work: only the buttons do
    <form ref={formRef} onSubmit={(event) => event.preventDefault()} className="card">
      <div className="card-header">
        <h2>Kết quả chấm</h2>
      </div>
      <div className="card-body space-y-4">
        <div>
          <label htmlFor="review-score" className="mb-2 block font-medium text-gray-900">
            Điểm, 0 đến 10 (có thể để trống)
          </label>
          <input
            id="review-score"
            type="number"
            step="0.25"
            min="0"
            max="10"
            value={score}
            onChange={(event) => setScore(event.target.value)}
            aria-describedby="review-score-hint"
            className="input max-w-32"
          />
          <p id="review-score-hint" className="mt-1.5 text-sm text-gray-600">
            Điểm chỉ được lưu khi duyệt.
            {currentScore !== undefined &&
              ` Điểm hiện tại là ${Number(currentScore)}, để trống thì giữ nguyên.`}
          </p>
        </div>
        <div>
          <label htmlFor="review-feedback" className="mb-2 block font-medium text-gray-900">
            Nhận xét cho sinh viên
          </label>
          <textarea
            id="review-feedback"
            ref={feedbackRef}
            rows={4}
            value={feedback}
            onChange={(event) => {
              setFeedback(event.target.value);
              setNeedsFeedback(false);
            }}
            aria-invalid={needsFeedback}
            aria-describedby={needsFeedback ? 'review-feedback-error' : undefined}
            className="input"
            maxLength={2000}
          />
          {needsFeedback && (
            <p id="review-feedback-error" className="mt-1.5 text-sm text-error-700">
              Hãy ghi rõ sinh viên cần sửa gì trước khi trả bài.
            </p>
          )}
        </div>
        <div className="flex gap-3 sm:justify-end">
          <button
            type="button"
            onClick={sendBack}
            disabled={disabled}
            className="btn-secondary flex-1 sm:flex-none"
          >
            Yêu cầu sửa
          </button>
          <button
            type="button"
            onClick={approve}
            disabled={disabled}
            className="btn-primary flex-1 sm:flex-none"
          >
            Duyệt
          </button>
        </div>
      </div>
    </form>
  );
}
