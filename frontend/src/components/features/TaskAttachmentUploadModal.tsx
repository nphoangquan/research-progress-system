import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';
import FilePicker from '../ui/FilePicker';
import Modal from '../ui/Modal';

interface TaskAttachmentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskId: string;
  onSuccess?: () => void;
}

const MAX_FILES = 20;

export default function TaskAttachmentUploadModal({
  isOpen,
  onClose,
  taskId,
  onSuccess,
}: TaskAttachmentUploadModalProps) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<{ file: File; description: string }[]>([]);
  const [progress, setProgress] = useState(0);

  const handleClose = () => {
    setItems([]);
    onClose();
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      items.forEach(({ file }) => formData.append('files', file));
      formData.append(
        'descriptions',
        JSON.stringify(items.map(({ description }) => description.trim())),
      );
      setProgress(0);
      return (
        await api.post(`/task-attachments/${taskId}/upload-multiple`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: ({ loaded, total }) => {
            if (total) setProgress(Math.round((loaded * 100) / total));
          },
        })
      ).data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['task-attachments', taskId] });
      toast.success(`Đã tải lên ${data.attachments.length} tệp`);
      if (data.failedUploads?.length > 0) {
        toast.error(`${data.failedUploads.length} tệp tải lên thất bại`);
      }
      handleClose();
      onSuccess?.();
    },
    onError: (error: any) => {
      toast.error(getErrorMessage(error, 'Tải lên tệp đính kèm thất bại'));
    },
  });

  if (!isOpen) return null;

  return (
    <Modal
      title="Tải tệp đính kèm lên"
      size="md"
      busy={uploadMutation.isPending}
      onClose={handleClose}
    >
      <div className="modal-body">
        <FilePicker
          files={items.map(({ file }) => file)}
          onChange={(files) =>
            setItems(
              files.map(
                (file) => items.find((item) => item.file === file) ?? { file, description: '' },
              ),
            )
          }
          max={MAX_FILES}
          renderExtra={(index) => (
            <input
              type="text"
              aria-label={`Mô tả cho ${items[index].file.name}`}
              placeholder="Mô tả (không bắt buộc)"
              value={items[index].description}
              onChange={(event) =>
                setItems(
                  items.map((item, other) =>
                    other === index ? { ...item, description: event.target.value } : item,
                  ),
                )
              }
              className="input mt-2.5"
            />
          )}
        />
      </div>
      <div className="modal-foot">
        {uploadMutation.isPending && (
          <span role="status" className="mr-auto text-sm text-gray-600">
            Đang tải lên, {progress}%
          </span>
        )}
        <button
          type="button"
          onClick={handleClose}
          disabled={uploadMutation.isPending}
          className="btn-secondary"
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={() => uploadMutation.mutate()}
          disabled={items.length === 0 || uploadMutation.isPending}
          className="btn-primary"
        >
          {items.length > 1 ? `Tải lên ${items.length} tệp` : 'Tải lên'}
        </button>
      </div>
    </Modal>
  );
}
