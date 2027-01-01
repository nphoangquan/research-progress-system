import { Download } from 'lucide-react';
import type { TaskSubmission } from '../../types/task';
import {
  formatDateTime,
  formatFileSize,
  getDaysLate,
  translateTaskStatus,
} from '../../utils/taskUtils';
import { sanitizeHTML } from '../../utils/sanitize';

interface TaskSubmissionHistoryProps {
  submissions: TaskSubmission[]; // Newest first
  dueDate: string | null;
  openLatest: boolean;
  onDownload: (attachmentId: string, fileName: string) => void;
}

const getResult = (approved: boolean | null, isLatest: boolean) => {
  if (approved) return { label: translateTaskStatus('COMPLETED'), badge: 'done' };
  if (approved === false) return { label: 'Cần sửa lại', badge: 'late' };
  return isLatest
    ? { label: translateTaskStatus('REVIEW'), badge: 'wait' }
    : { label: 'Đã có bản mới hơn', badge: 'old' };
};

export default function TaskSubmissionHistory({
  submissions,
  dueDate,
  openLatest,
  onDownload,
}: TaskSubmissionHistoryProps) {
  return (
    <section className="card">
      <h2 className="mb-2.5 text-[17px] font-semibold">Bài đã nộp ({submissions.length})</h2>
      <div className="space-y-2">
        {submissions.map((submission, index) => {
          const { label, badge } = getResult(submission.approved, index === 0);
          const daysLate = getDaysLate(submissions, index, dueDate);
          return (
            <details
              key={submission.id}
              open={index === 0 && openLatest}
              className="rounded-lg bg-gray-50 px-4"
            >
              <summary className="cursor-pointer py-3 text-gray-600">
                <span className="font-medium text-gray-900">Lần {submissions.length - index}</span>,{' '}
                {submission.submitter?.fullName || 'không rõ người nộp'},{' '}
                {formatDateTime(submission.submittedAt)}
                <span className={`st ${badge} ml-2`}>{label}</span>
                {daysLate > 0 && <span className="st late ml-2">Nộp trễ {daysLate} ngày</span>}
              </summary>
              <div className="space-y-3 pb-4">
                {submission.feedback && (
                  <div>
                    <p className="font-medium">
                      Nhận xét của {submission.reviewer?.fullName || 'giảng viên'}
                    </p>
                    <p className="mt-0.5 whitespace-pre-line break-words text-gray-700">
                      {submission.feedback}
                    </p>
                  </div>
                )}
                {submission.content ? (
                  <div
                    className="prose prose-sm max-w-none break-words"
                    dangerouslySetInnerHTML={{ __html: sanitizeHTML(submission.content) }}
                  />
                ) : (
                  <p className="text-sm text-gray-500">Chỉ nộp tệp, không có nội dung.</p>
                )}
                {submission.attachments.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => onDownload(file.id, file.fileName)}
                    className="flex items-center gap-2 text-left text-sm"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span className="hv break-all">
                      {file.fileName} ({formatFileSize(file.fileSize)})
                    </span>
                  </button>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
