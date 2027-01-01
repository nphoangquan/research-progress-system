import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { refreshTask } from '../../lib/queryClient';
import type { TaskData } from '../../types/task';
import { getErrorMessage } from '../../utils/errorUtils';
import { daysUntilDue, formatDay, formatDaysAgo, getDueDateEnd } from '../../utils/taskUtils';

const formatDueDay = (date: string) => formatDay(getDueDateEnd(date));

interface TaskExtensionProps {
  task: TaskData;
}

/** Student side, until the work is handed in: ask for a later due date, or see the answer */
export function ExtensionForm({ task }: TaskExtensionProps) {
  const [request] = task.extensionRequests;
  const [requestedDate, setRequestedDate] = useState('');
  const [reason, setReason] = useState('');

  const requestMutation = useMutation({
    mutationFn: () =>
      api.post(`/tasks/${task.id}/extensions`, { requestedDate, reason: reason.trim() }),
    onSuccess: () => toast.success('Đã gửi yêu cầu gia hạn'),
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không gửi được yêu cầu gia hạn'));
    },
    // Also after an error: a group member may have asked first
    onSettled: () => refreshTask(task.id),
  });

  const isWaiting = request?.approved === null;
  const isExpired = isWaiting && daysUntilDue(request.requestedDate) < 0;
  if (isWaiting && !isExpired) {
    return (
      <p>
        {request.requester.fullName} đã xin dời hạn đến {formatDueDay(request.requestedDate)} (gửi{' '}
        {formatDaysAgo(request.createdAt)}), đang chờ giảng viên duyệt.
      </p>
    );
  }

  // Not before today, and after the due date
  const earliest = getDueDateEnd(task.dueDate!);
  earliest.setDate(earliest.getDate() + Math.max(1, -daysUntilDue(task.dueDate!)));

  const { endDate } = task.project;
  if (endDate && earliest > getDueDateEnd(endDate)) {
    return (
      <p>
        Dự án kết thúc ngày {formatDueDay(endDate)} nên không xin dời hạn thêm được. Cần thêm thời
        gian thì nhắn giảng viên.
      </p>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    requestMutation.mutate();
  };

  return (
    <>
      {request?.approved === false && (
        <p className="whitespace-pre-line break-words">
          Yêu cầu dời hạn đến {formatDueDay(request.requestedDate)} bị từ chối{' '}
          {request.decidedAt && formatDaysAgo(request.decidedAt)}
          {request.response && `: ${request.response}`}
        </p>
      )}
      {isExpired && (
        <p>
          Yêu cầu dời hạn đến {formatDueDay(request.requestedDate)} chưa được trả lời mà ngày đó đã
          qua. Bạn có thể xin lại.
        </p>
      )}
      <details>
        <summary className="btn-secondary w-fit cursor-pointer">
          {isExpired || request?.approved === false ? 'Xin gia hạn lại' : 'Xin gia hạn'}
        </summary>
        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div>
            <label htmlFor="extension-date" className="mb-1.5 block font-medium">
              Hạn mới
            </label>
            <input
              id="extension-date"
              type="date"
              required
              min={earliest.toLocaleDateString('en-CA')} // YYYY-MM-DD in local time
              max={endDate?.slice(0, 10)}
              value={requestedDate}
              onChange={(event) => setRequestedDate(event.target.value)}
              className="input max-w-48 text-gray-900"
            />
          </div>
          <div>
            <label htmlFor="extension-reason" className="mb-1.5 block font-medium">
              Lý do
            </label>
            <textarea
              id="extension-reason"
              rows={3}
              required
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="input text-gray-900"
            />
          </div>
          <button
            type="submit"
            disabled={requestMutation.isPending || !reason.trim()}
            className="btn-primary"
          >
            {requestMutation.isPending ? 'Đang gửi...' : 'Gửi yêu cầu'}
          </button>
        </form>
      </details>
    </>
  );
}

/** Lecturer side: approve or reject the open request */
export function ExtensionDecision({ task }: TaskExtensionProps) {
  const [request] = task.extensionRequests;
  const [response, setResponse] = useState('');
  const isPast = !task.submittedAt && daysUntilDue(request.requestedDate) < 0;

  const decideMutation = useMutation({
    mutationFn: (approved: boolean) =>
      api.put(`/tasks/${task.id}/extensions/${request.id}`, {
        approved,
        response: response.trim(),
      }),
    onSuccess: (_, approved) => {
      toast.success(approved ? 'Đã duyệt, hạn chót đã được dời' : 'Đã từ chối gia hạn');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không lưu được quyết định gia hạn'));
    },
    // Also after an error: someone else may have answered first
    onSettled: () => refreshTask(task.id),
  });

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="text-xl font-semibold text-gray-900">
          Xin dời hạn đến {formatDueDay(request.requestedDate)}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {request.requester.fullName} gửi {formatDaysAgo(request.createdAt)}
        </p>
      </div>
      <div className="card-body space-y-4">
        <p className="max-w-prose whitespace-pre-line break-words text-gray-700">
          {request.reason}
        </p>
        <div>
          <label htmlFor="extension-response" className="mb-2 block font-medium text-gray-900">
            Phản hồi cho sinh viên (có thể để trống)
          </label>
          <textarea
            id="extension-response"
            rows={2}
            maxLength={1000}
            value={response}
            onChange={(event) => setResponse(event.target.value)}
            className="input"
          />
        </div>
        {isPast && (
          <p id="extension-past" className="text-sm text-warning-800">
            Ngày này đã qua nên không duyệt được. Hãy từ chối, hoặc bấm Chỉnh sửa để đặt hạn khác.
          </p>
        )}
        <div className="flex gap-3 sm:justify-end">
          <button
            type="button"
            onClick={() => decideMutation.mutate(false)}
            disabled={decideMutation.isPending}
            className="btn-secondary flex-1 sm:flex-none"
          >
            Từ chối
          </button>
          <button
            type="button"
            onClick={() => decideMutation.mutate(true)}
            disabled={decideMutation.isPending || isPast}
            aria-describedby={isPast ? 'extension-past' : undefined}
            className="btn-primary flex-1 sm:flex-none"
          >
            Duyệt gia hạn
          </button>
        </div>
      </div>
    </section>
  );
}
