import { Download, History } from 'lucide-react';
import type { TaskSubmission } from '../../types/task';
import { formatDateTime, formatFileSize } from '../../utils/taskUtils';
import { sanitizeHTML } from '../../utils/sanitize';

interface TaskSubmissionHistoryProps {
  submissions: TaskSubmission[]; // Newest first
  onDownload: (fileUrl: string, fileName: string) => void;
}

const getResult = (approved: boolean | null, isLatest: boolean) => {
  if (approved) return { label: 'Đã duyệt', badge: 'badge-success' };
  if (approved === false) return { label: 'Yêu cầu sửa', badge: 'badge-error' };
  return isLatest
    ? { label: 'Chờ duyệt', badge: 'badge-warning' }
    : { label: 'Đã có bản mới hơn', badge: 'badge-gray' };
};

export default function TaskSubmissionHistory({
  submissions,
  onDownload,
}: TaskSubmissionHistoryProps) {
  return (
    <div className="card">
      <div className="card-header">
        <h2 className="text-xl font-semibold text-gray-900 flex items-center">
          <History className="w-5 h-5 mr-2" />
          Lịch sử nộp bài ({submissions.length})
        </h2>
      </div>
      <div className="card-body space-y-3">
        {submissions.map((submission, index) => {
          const { label, badge } = getResult(submission.approved, index === 0);
          return (
            <details
              key={submission.id}
              open={index === 0}
              className="border border-gray-200 rounded-lg"
            >
              <summary className="cursor-pointer p-4 text-sm text-gray-600">
                <span className="font-medium text-gray-900">Lần {submissions.length - index}</span>
                {' • '}
                {submission.submitter?.fullName || 'Không xác định'}
                {' • '}
                {formatDateTime(submission.submittedAt)}
                <span className={`${badge} ml-2`}>{label}</span>
              </summary>
              <div className="px-4 pb-4 space-y-3">
                {submission.feedback && (
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm">
                    <p className="font-medium text-yellow-900">
                      Nhận xét của {submission.reviewer?.fullName || 'giảng viên'}
                    </p>
                    <p className="mt-1 text-yellow-800 whitespace-pre-line break-words">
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
                    onClick={() => onDownload(file.fileUrl, file.fileName)}
                    className="flex items-center gap-2 text-left text-sm text-primary-600 hover:underline"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span className="break-all">
                      {file.fileName} ({formatFileSize(file.fileSize)})
                    </span>
                  </button>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
