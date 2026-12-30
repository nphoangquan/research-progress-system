import type { TaskGrade } from '../../types/task';

interface TaskGradeSummaryProps {
  grade?: TaskGrade | null;
  canManage: boolean;
  onManage: () => void;
  formatDateTime: (value: string) => string;
}

export default function TaskGradeSummary({
  grade,
  canManage,
  onManage,
  formatDateTime,
}: TaskGradeSummaryProps) {
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">Điểm</h2>
        {canManage && (
          <button
            type="button"
            onClick={onManage}
            className={grade ? 'btn-secondary' : 'btn-primary'}
          >
            {grade ? 'Sửa điểm' : 'Chấm điểm'}
          </button>
        )}
      </div>
      {grade ? (
        <>
          <p className="mt-1">
            <span className="text-[28px] font-semibold leading-tight">
              {Number(grade.score).toLocaleString('vi-VN')}
            </span>{' '}
            <span className="text-gray-500">trên 10</span>
          </p>
          {grade.feedback && (
            <p className="mt-2 max-w-prose whitespace-pre-line break-words text-gray-700">
              {grade.feedback}
            </p>
          )}
          <p className="mt-2 text-sm text-gray-500">
            {grade.grader?.fullName ?? 'Giảng viên'} chấm lúc {formatDateTime(grade.gradedAt)}
          </p>
        </>
      ) : (
        <p className="mt-1 text-gray-600">Chưa có điểm cho nhiệm vụ này.</p>
      )}
    </section>
  );
}
