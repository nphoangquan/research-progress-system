interface TaskReviewActionsProps {
  disabled: boolean;
  onReview: (status: 'COMPLETED' | 'IN_PROGRESS') => void;
}

export default function TaskReviewActions({ disabled, onReview }: TaskReviewActionsProps) {
  return (
    <div className="card">
      <div className="card-body flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium text-gray-900">Nhiệm vụ đang chờ duyệt</p>
        <div className="flex gap-3">
          <button onClick={() => onReview('IN_PROGRESS')} disabled={disabled} className="btn-secondary">
            Yêu cầu sửa
          </button>
          <button onClick={() => onReview('COMPLETED')} disabled={disabled} className="btn-primary">
            Duyệt
          </button>
        </div>
      </div>
    </div>
  );
}
