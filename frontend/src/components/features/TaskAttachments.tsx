import { Download, Plus, Paperclip, Trash2 } from 'lucide-react';
import { formatFileSize } from '../../utils/taskUtils';

interface Attachment {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  description: string | null;
  uploadedBy: string;
  uploader: {
    id: string;
    fullName: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

interface TaskAttachmentsProps {
  attachments?: Attachment[];
  currentUserId?: string;
  userRole?: string;
  onUploadClick: () => void;
  onDownload: (attachmentId: string, fileName: string) => void;
  onDelete: (attachmentId: string) => void;
}

export default function TaskAttachments({
  attachments = [],
  currentUserId,
  userRole,
  onUploadClick,
  onDownload,
  onDelete,
}: TaskAttachmentsProps) {
  return (
    <section>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">Tệp đính kèm ({attachments.length})</h2>
        <button type="button" onClick={onUploadClick} className="btn-secondary">
          <Plus aria-hidden className="mr-2 h-4 w-4" />
          Tải tệp lên
        </button>
      </div>
      {attachments.length === 0 ? (
        <p className="border-y border-gray-200 py-6 text-gray-600">Chưa có tệp đính kèm.</p>
      ) : (
        <ul className="border-t border-gray-200">
          {attachments.map((attachment) => (
            <li
              key={attachment.id}
              className="flex items-center gap-4 border-b border-gray-200 py-3"
            >
              <Paperclip aria-hidden className="h-5 w-5 shrink-0 text-gray-600" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium" title={attachment.fileName}>
                  {attachment.fileName}
                </p>
                <p className="text-sm text-gray-500">
                  {formatFileSize(attachment.fileSize)}, {attachment.uploader.fullName} tải lên
                </p>
                {attachment.description && (
                  <p className="break-words text-sm text-gray-600">{attachment.description}</p>
                )}
              </div>
              <div className="flex">
                <button
                  type="button"
                  onClick={() => onDownload(attachment.id, attachment.fileName)}
                  aria-label={`Tải xuống ${attachment.fileName}`}
                  title="Tải xuống"
                  className="iconbtn"
                >
                  <Download aria-hidden className="h-4 w-4" />
                </button>
                {(userRole === 'ADMIN' ||
                  userRole === 'LECTURER' ||
                  attachment.uploadedBy === currentUserId) && (
                  <button
                    type="button"
                    onClick={() => onDelete(attachment.id)}
                    aria-label={`Xóa ${attachment.fileName}`}
                    title="Xóa"
                    className="iconbtn hover:text-error-700"
                  >
                    <Trash2 aria-hidden className="h-4 w-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
