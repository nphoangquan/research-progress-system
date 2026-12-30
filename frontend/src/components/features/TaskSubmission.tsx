import { useRef, useState, useCallback } from 'react';
import type { DragEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import RichTextEditor from '../features/RichTextEditor';
import api from '../../lib/axios';
import { refreshTask } from '../../lib/queryClient';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../../utils/errorUtils';
import { formatFileSize } from '../../utils/taskUtils';
import { useStorageSettings } from '../../hooks/useStorageSettings';
import { FileText, X } from 'lucide-react';

interface TaskSubmissionProps {
  taskId: string;
  title: string;
  open: boolean;
}

const MAX_FILES = 10; // Same limit as POST /tasks/submit

export default function TaskSubmission({ taskId, title, open }: TaskSubmissionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [submissionContent, setSubmissionContent] = useState('');
  const [submissionFiles, setSubmissionFiles] = useState<File[]>([]);
  const [round, setRound] = useState(0); // A new round starts with an empty editor
  const [dragActive, setDragActive] = useState(false);
  const queryClient = useQueryClient();
  const { data: storageSettings, isLoading: isLoadingSettings } = useStorageSettings();

  // Submit task mutation
  const submitTaskMutation = useMutation({
    mutationFn: async (data: { content: string; files: File[] }) => {
      const formData = new FormData();
      formData.append('content', data.content);
      formData.append('taskId', taskId);

      // Add files
      data.files.forEach((file) => {
        formData.append(`files`, file);
      });

      const response = await api.post('/tasks/submit', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return response.data;
    },
    onSuccess: () => {
      toast.success('Đã nộp bài, đang chờ giảng viên chấm');
      refreshTask(taskId);
      queryClient.invalidateQueries({ queryKey: ['task-attachments', taskId] });
      setSubmissionContent('');
      setSubmissionFiles([]);
      setRound((prev) => prev + 1);
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Không thể nộp nhiệm vụ'));
    },
  });

  const validateFile = useCallback(
    (file: File): string | null => {
      if (!storageSettings) {
        return 'Đang tải cài đặt, vui lòng thử lại sau';
      }

      // Check file size
      const maxSizeMB = Math.round(storageSettings.maxFileSize / (1024 * 1024));
      if (file.size > storageSettings.maxFileSize) {
        return `Tệp "${file.name}" quá lớn (tối đa ${maxSizeMB}MB)`;
      }

      // Check file type
      if (file.type && !storageSettings.allowedFileTypes.includes(file.type)) {
        // Allow files without type (some systems don't set MIME type)
        // But warn if it's a known dangerous type
        const extension = file.name.split('.').pop()?.toLowerCase();
        const dangerousExtensions = ['exe', 'bat', 'cmd', 'com', 'pif', 'scr', 'vbs', 'js'];
        if (extension && dangerousExtensions.includes(extension)) {
          return `Loại tệp "${file.name}" không được phép vì lý do bảo mật`;
        }

        // Show allowed types in error message
        const allowedTypesList = storageSettings.allowedFileTypes
          .map((type) => {
            if (type.startsWith('image/')) return 'ảnh';
            if (type.includes('pdf')) return 'PDF';
            if (type.includes('word') || type.includes('msword')) return 'DOC/DOCX';
            if (type.includes('excel') || type.includes('spreadsheet')) return 'Excel';
            if (type.includes('powerpoint') || type.includes('presentation')) return 'PPT/PPTX';
            if (type.includes('zip') || type.includes('rar') || type.includes('7z'))
              return 'tệp nén';
            if (type.includes('text/plain')) return 'TXT';
            return null;
          })
          .filter(Boolean)
          .join(', ');

        return `Loại tệp "${file.name}" không được phép. Chỉ cho phép: ${allowedTypesList || 'các loại tệp đã cấu hình'}`;
      }

      return null;
    },
    [storageSettings],
  );

  const handleFileUpload = useCallback(
    (files: FileList | null) => {
      if (!files) return;

      const newFiles = Array.from(files);

      // Check total file count
      if (submissionFiles.length + newFiles.length > MAX_FILES) {
        toast.error(`Bạn chỉ có thể tải lên tối đa ${MAX_FILES} tệp`);
        return;
      }

      // Validate each file
      const validFiles: File[] = [];
      const errors: string[] = [];

      newFiles.forEach((file) => {
        const error = validateFile(file);
        if (error) {
          errors.push(error);
        } else {
          validFiles.push(file);
        }
      });

      // Show errors if any
      if (errors.length > 0) {
        errors.forEach((error) => toast.error(error));
      }

      // Add valid files
      if (validFiles.length > 0) {
        setSubmissionFiles((prev) => [...prev, ...validFiles]);
        if (validFiles.length < newFiles.length) {
          toast.error(`${newFiles.length - validFiles.length} tệp đã bị bỏ qua do không hợp lệ`);
        }
      }
    },
    [submissionFiles.length, validateFile],
  );

  const handleDrag = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);

      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFileUpload(e.dataTransfer.files);
      }
    },
    [handleFileUpload],
  );

  const removeFile = useCallback((index: number) => {
    setSubmissionFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleSubmit = useCallback(() => {
    if (!submissionContent.trim() && submissionFiles.length === 0) {
      toast.error('Vui lòng cung cấp nội dung nộp bài hoặc tải lên tệp');
      return;
    }

    // Final validation of files before submit
    const invalidFiles = submissionFiles.filter((file) => validateFile(file) !== null);
    if (invalidFiles.length > 0) {
      toast.error('Một số tệp không hợp lệ. Vui lòng xóa chúng trước khi nộp.');
      return;
    }

    submitTaskMutation.mutate({
      content: submissionContent,
      files: submissionFiles,
    });
  }, [submissionContent, submissionFiles, submitTaskMutation, validateFile]);

  return (
    <details open={open} className="card">
      <summary className="mb-3 cursor-pointer">{title}</summary>
      <div>
        <RichTextEditor
          key={round}
          content={submissionContent}
          onChange={setSubmissionContent}
          placeholder="Bạn đã làm gì, kết quả ra sao?"
        />

        {submissionFiles.length > 0 && (
          <ul className="mt-3 space-y-2">
            {submissionFiles.map((file, index) => (
              <li
                key={index}
                className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-gray-500" />
                  <span className="break-all">{file.name}</span>
                  <span className="shrink-0 text-gray-600">{formatFileSize(file.size)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => removeFile(index)}
                  aria-label={`Bỏ tệp ${file.name}`}
                  className="btn-ghost shrink-0 p-2"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3 transition-colors ${
            dragActive ? 'border-primary-600 bg-primary-50' : 'border-gray-300'
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          <p className="text-sm text-gray-600">
            Kéo tệp vào đây, tối đa {MAX_FILES} tệp
            {storageSettings &&
              `, ${Math.round(storageSettings.maxFileSize / (1024 * 1024))} MB mỗi tệp`}
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={storageSettings?.allowedFileTypes.join(',') || '*/*'}
            onChange={(e) => {
              handleFileUpload(e.target.files);
              e.target.value = ''; // So a removed file can be picked again
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoadingSettings || !storageSettings}
            className="btn-secondary"
          >
            Chọn tệp
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600">Có thể nộp lại cho tới khi bài được duyệt.</p>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitTaskMutation.isPending}
            className="btn-primary w-full sm:w-auto"
          >
            {submitTaskMutation.isPending ? 'Đang nộp...' : 'Nộp bài'}
          </button>
        </div>
      </div>
    </details>
  );
}
