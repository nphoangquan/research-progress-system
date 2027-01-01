import type { ReactNode } from 'react';
import type { TaskData } from '../../types/task';
import { isProjectClosed } from '../../utils/taskAccess';
import { formatDaysAgo, formatDue, isOverdue } from '../../utils/taskUtils';
import { ExtensionForm } from './TaskExtension';

interface NoticeProps {
  tone: 'info' | 'warning' | 'error';
  title: string;
  children?: ReactNode;
}

const NOTICE_TONES = {
  info: 'border-primary-200 bg-primary-50 text-primary-900',
  warning: 'border-warning-200 bg-warning-50 text-warning-900',
  error: 'border-error-200 bg-error-50 text-error-800',
};

function Notice({ tone, title, children }: NoticeProps) {
  return (
    <div className={`space-y-2 rounded-xl border px-5 py-4 ${NOTICE_TONES[tone]}`}>
      <p className="font-semibold">{title}</p>
      {children}
    </div>
  );
}

interface StudentNoticeProps {
  task: TaskData;
  onAskLecturer: () => void;
}

/** Tells a student where their work stands, before anything else on the page */
export default function StudentNotice({ task, onAskLecturer }: StudentNoticeProps) {
  const latest = task.submissions[0];

  if (task.status === 'COMPLETED') return null;
  if (isProjectClosed(task)) {
    return <Notice tone="info" title="Dự án đã đóng nên không nhận bài nộp nữa." />;
  }
  if (task.status === 'REVIEW') {
    return (
      <Notice
        tone="info"
        title={
          latest
            ? `Đã nộp ${formatDaysAgo(latest.submittedAt)}, đang chờ giảng viên chấm`
            : 'Đang chờ giảng viên chấm'
        }
      />
    );
  }
  if (latest) {
    return (
      <Notice
        tone="warning"
        title={
          `${latest.reviewer?.fullName || 'Giảng viên'} trả bài` +
          (latest.reviewedAt ? ` ${formatDaysAgo(latest.reviewedAt)}` : '')
        }
      >
        <p className="whitespace-pre-line break-words">
          {latest.feedback || 'Chưa có nhận xét kèm theo. Hãy hỏi giảng viên ở phần bình luận.'}
        </p>
        {isOverdue(task.dueDate, task.status) && <p>Nộp lại sau hạn không bị tính trễ.</p>}
      </Notice>
    );
  }
  if (isOverdue(task.dueDate, task.status)) {
    return (
      <Notice tone="error" title={formatDue(task.dueDate!)}>
        <p>Bạn vẫn nộp được, bài sẽ được ghi là nộp trễ.</p>
        <ExtensionForm task={task} />
        <button type="button" onClick={onAskLecturer} className="btn-secondary">
          Nhắn giảng viên
        </button>
      </Notice>
    );
  }
  if (task.dueDate) {
    return (
      <div className="space-y-2">
        <ExtensionForm task={task} />
      </div>
    );
  }
  return null;
}
