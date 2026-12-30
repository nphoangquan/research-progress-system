import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Edit, FileText, Trash2 } from 'lucide-react';
import { downloadFile } from '../../lib/files';
import type { DocumentData } from '../../types/document';
import { documentStatusLabels } from '../../pages/analytics/utils';
import { formatDay, formatFileSize } from '../../utils/taskUtils';
import Avatar, { shortName } from '../ui/Avatar';
import { useHoverCard } from '../ui/HoverCard';
import { PersonCard } from './TrackCards';

/** The editor saves HTML; a card only needs the words */
const toText = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';

/** Is this the file I am looking for? */
export function DocumentCard({ document }: { document: DocumentData }) {
  return (
    <>
      <p className="hc-title break-words">{document.fileName}</p>
      <p className="hc-muted">
        {formatFileSize(document.fileSize)}, đăng {formatDay(new Date(document.createdAt))}
      </p>
      {document.description && <p className="mt-1 line-clamp-4">{toText(document.description)}</p>}
      <p className="hc-more">
        {document.indexStatus === 'INDEXED'
          ? 'Tìm kiếm được theo nội dung bên trong.'
          : document.indexStatus === 'FAILED'
            ? 'Không đọc được nội dung, chỉ tìm được theo tên.'
            : 'Đang chờ đọc nội dung để tìm kiếm.'}
      </p>
    </>
  );
}

interface DocumentRowProps {
  document: DocumentData;
  subtitle: ReactNode;
  inLibrary?: boolean; // Everything there is approved
  onDelete?: () => void; // Shows the edit and delete buttons
}

export default function DocumentRow({ document, subtitle, inLibrary, onDelete }: DocumentRowProps) {
  const navigate = useNavigate();
  const hover = useHoverCard();
  const uploader = document.uploader?.fullName ?? 'Không rõ';

  return (
    <li
      className="row"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button')) return;
        if (window.getSelection()?.toString()) return;
        navigate(`/documents/${document.id}`);
      }}
    >
      <FileText aria-hidden className="h-5 w-5 text-gray-600" />
      <div className="min-w-0">
        <Link
          to={`/documents/${document.id}`}
          className="hv row-title"
          {...hover(<DocumentCard document={document} />)}
        >
          {document.fileName}
        </Link>
        <div className="row-sub">{subtitle}</div>
      </div>
      <span className="row-who">
        <span
          className="who"
          {...(document.uploader && hover(<PersonCard person={document.uploader} />))}
        >
          <Avatar name={uploader} />
          <span className="truncate">{inLibrary ? uploader : shortName(uploader)}</span>
        </span>
      </span>
      <span className="row-when">{formatDay(new Date(document.createdAt))}</span>
      <span className="row-act flex items-center gap-1">
        {!inLibrary && (
          <span className={`st ${document.status}`}>{documentStatusLabels[document.status]}</span>
        )}
        <button
          type="button"
          onClick={() => downloadFile(`/documents/${document.id}/file`, document.fileName)}
          aria-label={`Tải xuống: ${document.fileName}`}
          title="Tải xuống"
          className="iconbtn"
        >
          <Download aria-hidden className="h-4 w-4" />
        </button>
        {onDelete && (
          <>
            <Link
              to={`/documents/${document.id}/edit`}
              aria-label={`Chỉnh sửa: ${document.fileName}`}
              title="Chỉnh sửa"
              className="iconbtn"
            >
              <Edit aria-hidden className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Xóa: ${document.fileName}`}
              title="Xóa"
              className="iconbtn hover:text-error-700"
            >
              <Trash2 aria-hidden className="h-4 w-4" />
            </button>
          </>
        )}
      </span>
    </li>
  );
}
