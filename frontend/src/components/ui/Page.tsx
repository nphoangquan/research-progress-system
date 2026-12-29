import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Search, SlidersHorizontal, X } from 'lucide-react';

/** The parts every page starts from: its header, its toolbar, and what it shows without data */

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  children?: ReactNode; // Buttons on the right
}

export function PageHeader({ title, subtitle, back, children }: PageHeaderProps) {
  return (
    <>
      {back && (
        <Link to={back.to} className="hv mb-2.5 inline-flex items-center gap-1.5 text-gray-500">
          <ArrowLeft aria-hidden className="h-4 w-4" />
          {back.label}
        </Link>
      )}
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div className="min-w-0 max-w-3xl">
          <h1 className="page-title rise">
            <span>{title}</span>
          </h1>
          {subtitle && <div className="page-subtitle">{subtitle}</div>}
        </div>
        {children && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{children}</div>
        )}
      </header>
    </>
  );
}

interface SearchFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  delay?: number; // After the last letter; 0 for lists that are already here
}

export function SearchField({ label, value, onChange, delay = 250, autoFocus }: SearchFieldProps) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const timer = useRef<number | undefined>(undefined);

  // Changed from outside, by "Xóa bộ lọc" for one
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleChange = (next: string) => {
    setText(next);
    window.clearTimeout(timer.current);
    const send = () => {
      sent.current = next.trim();
      onChange(sent.current);
    };
    if (delay === 0 || next === '') send();
    else timer.current = window.setTimeout(send, delay);
  };

  return (
    <div className="relative min-w-0 flex-1 basis-52">
      <Search
        aria-hidden
        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        className="input h-10 pl-9"
        value={text}
        autoFocus={autoFocus}
        onChange={(event) => handleChange(event.target.value)}
      />
    </div>
  );
}

interface FilterToggleProps {
  isOpen: boolean;
  count: number; // Filters in use
  controls: string; // Id of the block it opens
  onToggle: () => void;
  onClear?: () => void; // Shown beside it while filters are in use, also when the block is closed
}

export function FilterToggle({ isOpen, count, controls, onToggle, onClear }: FilterToggleProps) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={controls}
        className="btn-secondary"
      >
        <SlidersHorizontal aria-hidden className="mr-2 h-4 w-4" />
        Bộ lọc
        {count > 0 && <span className="filter-count">{count}</span>}
      </button>
      {count > 0 && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Xóa bộ lọc"
          title="Xóa bộ lọc"
          className="iconbtn"
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** what: "nhiệm vụ", "tài liệu"... */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-4">
      <p className="flex items-center gap-2 text-error-700">
        <AlertCircle aria-hidden className="h-5 w-5 shrink-0" />
        Không tải được {what}. Kiểm tra kết nối rồi thử lại.
      </p>
      <button type="button" onClick={onRetry} className="btn-primary">
        Thử lại
      </button>
    </div>
  );
}

export function LoadingRows({ what, tall }: { what: string; tall?: boolean }) {
  return (
    <div role="status">
      <span className="sr-only">Đang tải {what}...</span>
      {/* The outline of what is coming: a mark, a title with a line under it, something at the end */}
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className={`bone-row ${tall ? 'tall' : ''}`}>
          <span className="bone h-5 w-5 rounded-full" />
          <span className="grid flex-1 gap-2">
            <span className="bone h-3.5" style={{ width: `${62 - row * 7}%` }} />
            <span className="bone h-2.5" style={{ width: `${38 - row * 4}%` }} />
          </span>
          <span className="bone h-3.5 w-24 max-sm:hidden" />
        </div>
      ))}
    </div>
  );
}

export function Empty({ text, children }: { text: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-y border-gray-200 py-9 text-gray-600">
      <p>{text}</p>
      {children && <div className="mt-4 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
