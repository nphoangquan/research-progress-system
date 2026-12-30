import { useState, useCallback, useRef, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import Avatar from '../ui/Avatar';
import { formatDateTime } from '../../utils/taskUtils';
import type { KeyboardEvent, ChangeEvent } from 'react';
import { getErrorMessage } from '../../utils/errorUtils';
import { askConfirm } from '../ui/Confirm';

interface Comment {
  id: string;
  content: string;
  author: {
    id: string;
    fullName: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

interface TaskCommentsProps {
  taskId: string;
  comments?: Comment[];
  currentUserId?: string;
}

// Comment character limit - not too strict
const MAX_COMMENT_LENGTH = 5000;

export default function TaskComments({ taskId, comments, currentUserId }: TaskCommentsProps) {
  const [newComment, setNewComment] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const queryClient = useQueryClient();

  // Add comment mutation
  const addCommentMutation = useMutation({
    mutationFn: async (content: string) => {
      const response = await api.post(`/comments/task/${taskId}`, { content });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task-comments', taskId] });
      setNewComment('');
      toast.success('Thêm bình luận thành công!');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Thêm bình luận thất bại'));
    },
  });

  // Delete comment mutation
  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: string) => {
      const response = await api.delete(`/comments/${commentId}`);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task-comments', taskId] });
      toast.success('Xóa bình luận thành công!');
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Xóa bình luận thất bại'));
    },
  });

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [newComment]);

  const handleCommentChange = useCallback((e: ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    if (value.length <= MAX_COMMENT_LENGTH) {
      setNewComment(value);
    } else {
      toast.error(`Bình luận không được vượt quá ${MAX_COMMENT_LENGTH} ký tự`);
    }
  }, []);

  const handleAddComment = useCallback(() => {
    if (!newComment.trim()) {
      toast.error('Vui lòng nhập nội dung bình luận');
      return;
    }
    if (newComment.length > MAX_COMMENT_LENGTH) {
      toast.error(`Bình luận không được vượt quá ${MAX_COMMENT_LENGTH} ký tự`);
      return;
    }
    addCommentMutation.mutate(newComment.trim());
  }, [newComment, addCommentMutation]);

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      const isSure = await askConfirm({
        title: 'Xóa bình luận này?',
        text: 'Mọi người sẽ không còn thấy bình luận, và không khôi phục được.',
        action: 'Xóa bình luận',
        danger: true,
      });
      if (isSure) deleteCommentMutation.mutate(commentId);
    },
    [deleteCommentMutation],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // Submit on Ctrl+Enter or Cmd+Enter
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleAddComment();
      }
    },
    [handleAddComment],
  );

  return (
    <section>
      <h2 className="mb-2.5 text-[17px] font-semibold">Bình luận ({comments?.length || 0})</h2>

      <textarea
        ref={textareaRef}
        id="task-comment"
        aria-label="Bình luận mới"
        value={newComment}
        onChange={handleCommentChange}
        onKeyDown={handleKeyDown}
        placeholder="Hỏi giảng viên hoặc cả nhóm"
        rows={2}
        className="input resize-none"
        maxLength={MAX_COMMENT_LENGTH}
      />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-sm text-gray-500">
          {newComment.length > MAX_COMMENT_LENGTH * 0.9
            ? `${newComment.length} / ${MAX_COMMENT_LENGTH} ký tự`
            : 'Ctrl+Enter để gửi'}
        </span>
        <button
          type="button"
          onClick={handleAddComment}
          disabled={!newComment.trim() || addCommentMutation.isPending}
          className="btn-secondary"
        >
          Gửi
        </button>
      </div>

      {comments && comments.length > 0 && (
        <ul className="mt-4 border-t border-gray-200">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3 border-b border-gray-200 py-3.5">
              <Avatar name={comment.author.fullName} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{comment.author.fullName}</span>
                  <span className="text-sm text-gray-500">{formatDateTime(comment.createdAt)}</span>
                </p>
                <p className="whitespace-pre-line break-words text-gray-700">{comment.content}</p>
              </div>
              {comment.author.id === currentUserId && (
                <button
                  type="button"
                  onClick={() => handleDeleteComment(comment.id)}
                  disabled={deleteCommentMutation.isPending}
                  aria-label="Xóa bình luận"
                  title="Xóa bình luận"
                  className="iconbtn hover:text-error-700"
                >
                  <Trash2 aria-hidden className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
