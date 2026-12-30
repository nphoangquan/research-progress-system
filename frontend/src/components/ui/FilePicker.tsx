import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useStorageSettings } from '../../hooks/useStorageSettings';
import { formatFileSize } from '../../utils/taskUtils';

const TYPE_NAMES: [RegExp, string][] = [
  [/^image\//, 'Ảnh'],
  [/pdf/, 'PDF'],
  [/word/, 'Word'],
  [/excel|spreadsheet/, 'Excel'],
  [/powerpoint|presentation/, 'PowerPoint'],
  [/zip|rar|7z/, 'tệp nén'],
  [/text\/plain/, 'TXT'],
];
const nameTypes = (types: string[]) =>
  TYPE_NAMES.filter(([pattern]) => types.some((type) => pattern.test(type)))
    .map(([, name]) => name)
    .join(', ');

interface FilePickerProps {
  files: File[];
  onChange: (files: File[]) => void;
  max?: number;
  renderExtra?: (index: number) => ReactNode; // Under each chosen file
}

/** Drop files here or choose them. Turns away what the server would refuse */
export default function FilePicker({ files, onChange, max = 1, renderExtra }: FilePickerProps) {
  const id = useId();
  const { data: settings, isError } = useStorageSettings();
  const [isOver, setIsOver] = useState(false);
  const maxSize = settings && `${Math.round(settings.maxFileSize / (1024 * 1024))} MB`;

  const add = (chosen: File[]) => {
    if (!settings || chosen.length === 0) return;
    const valid = chosen.filter((file) => {
      const problem =
        file.size > settings.maxFileSize
          ? `lớn hơn ${maxSize}`
          : // Some systems do not name the type; the server looks at the content anyway
            file.type && !settings.allowedFileTypes.includes(file.type)
            ? 'thuộc loại không được phép'
            : '';
      if (problem) toast.error(`"${file.name}" ${problem}`);
      return !problem;
    });
    if (max === 1) {
      if (valid.length > 0) onChange([valid[0]]);
      return;
    }
    if (files.length + valid.length > max)
      toast.error(`Chỉ tải lên được tối đa ${max} tệp một lần`);
    onChange([...files, ...valid].slice(0, max));
  };

  return (
    <div>
      {(max > 1 || files.length === 0) && (
        <div
          className={`rounded-lg border border-dashed px-6 py-7 text-center ${
            isOver ? 'border-gray-900 bg-gray-100' : 'border-gray-400'
          }`}
          onDragOver={(event) => {
            event.preventDefault();
            setIsOver(true);
          }}
          onDragLeave={() => setIsOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsOver(false);
            add([...event.dataTransfer.files]);
          }}
        >
          <input
            id={id}
            type="file"
            multiple={max > 1}
            accept={settings?.allowedFileTypes.join(',')}
            disabled={!settings}
            className="peer sr-only"
            onChange={(event) => {
              add([...(event.target.files ?? [])]);
              event.target.value = ''; // The same file can be chosen again
            }}
          />
          <label
            htmlFor={id}
            className="btn-secondary cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gray-900"
          >
            <Upload aria-hidden className="mr-2 h-4 w-4" />
            Chọn tệp
          </label>
          <p className="mt-2.5 text-gray-600">hoặc kéo tệp thả vào đây</p>
          <p className="mt-1 text-sm text-gray-500">
            {settings
              ? `${nameTypes(settings.allowedFileTypes)}. Tối đa ${maxSize} mỗi tệp${max > 1 ? `, ${max} tệp một lần` : ''}.`
              : isError
                ? 'Không tải được cài đặt tệp. Hãy tải lại trang.'
                : 'Đang tải cài đặt tệp...'}
          </p>
        </div>
      )}
      {files.length > 0 && (
        <ul className={max > 1 ? 'mt-4 border-t border-gray-200' : 'border-t border-gray-200'}>
          {files.map((file, index) => (
            <li key={index} className="border-b border-gray-200 py-3">
              <div className="flex items-center gap-4">
                <FileText aria-hidden className="h-5 w-5 shrink-0 text-gray-600" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <p className="text-sm text-gray-500">{formatFileSize(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onChange(files.filter((_, other) => other !== index))}
                  aria-label={`Bỏ ${file.name}`}
                  title="Bỏ tệp này"
                  className="iconbtn"
                >
                  <X aria-hidden className="h-4 w-4" />
                </button>
              </div>
              {renderExtra?.(index)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
