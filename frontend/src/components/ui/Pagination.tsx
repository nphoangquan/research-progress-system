import { useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../../utils/taskUtils';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  limit: number;
  onPageChange: (page: number) => void;
  className?: string;
}

const AROUND = 2; // Page numbers on each side of the current one
const MANY = 7; // From here on the numbers in view no longer reach every page

export default function Pagination({
  currentPage,
  totalPages,
  totalCount,
  limit,
  onPageChange,
  className = '',
}: PaginationProps) {
  const jumpRef = useRef<HTMLInputElement>(null);
  const goTo = (page: number) => {
    if (page < 1 || page > totalPages || page === currentPage) return;
    onPageChange(page);
    window.scrollTo({ top: 0 });
  };

  // Arrow keys turn the page, unless a field or a dialog is using them
  useEffect(() => {
    if (totalPages <= 1) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[aria-modal], .menu, .pop')) return;
      const focused = document.activeElement;
      if (focused?.closest('input, textarea, select, [contenteditable]')) return;
      const page = { ArrowLeft: currentPage - 1, ArrowRight: currentPage + 1 }[event.key];
      if (page) goTo(page);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (totalPages <= 1) return null;

  const pages: number[] = [];
  for (let page = 1; page <= totalPages; page++) {
    if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= AROUND) {
      pages.push(page);
    }
  }

  const handleJump = (event: FormEvent) => {
    event.preventDefault();
    const page = Number(jumpRef.current!.value);
    jumpRef.current!.value = '';
    goTo(Math.min(totalPages, page));
  };

  return (
    <nav
      aria-label="Phân trang"
      className={`flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <p className="text-sm text-gray-600">
        {formatNumber((currentPage - 1) * limit + 1)} đến{' '}
        {formatNumber(Math.min(currentPage * limit, totalCount))} trong {formatNumber(totalCount)}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => goTo(currentPage - 1)}
          disabled={currentPage === 1}
          aria-label="Trang trước"
          title="Trang trước (phím ←)"
          className="iconbtn"
        >
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </button>
        {pages.map((page, index) => (
          <span
            key={page}
            // A phone has room for the ends and the current page
            className={`flex items-center gap-1 ${
              page === 1 || page === totalPages || page === currentPage ? '' : 'max-sm:hidden'
            }`}
          >
            {index > 0 && page - pages[index - 1] > 1 && (
              <span aria-hidden className="px-1 text-gray-500">
                …
              </span>
            )}
            <button
              type="button"
              onClick={() => goTo(page)}
              aria-label={`Trang ${page}`}
              aria-current={page === currentPage ? 'page' : undefined}
              className="iconbtn w-auto min-w-9 px-2 text-sm font-medium"
            >
              {formatNumber(page)}
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={() => goTo(currentPage + 1)}
          disabled={currentPage === totalPages}
          aria-label="Trang sau"
          title="Trang sau (phím →)"
          className="iconbtn"
        >
          <ChevronRight aria-hidden className="h-4 w-4" />
        </button>
        {totalPages > MANY && (
          <form onSubmit={handleJump} className="ml-2 flex items-center gap-2 text-sm">
            <label className="flex items-center gap-2 whitespace-nowrap text-gray-600">
              Tới trang
              <input
                ref={jumpRef}
                type="number"
                min={1}
                max={totalPages}
                required
                inputMode="numeric"
                className="input h-9 w-[72px] py-1"
              />
            </label>
            <button type="submit" className="btn-secondary btn-sm">
              Tới
            </button>
          </form>
        )}
      </div>
    </nav>
  );
}

interface ListTopProps extends Omit<PaginationProps, 'limit' | 'className'> {
  what: string; // "nhiệm vụ", "tài liệu"...
}

/** How many there are, and the next page without scrolling down to it */
export function ListTop({ what, currentPage, totalPages, totalCount, onPageChange }: ListTopProps) {
  return (
    <div className="mb-2 flex min-h-9 items-center justify-between gap-3 text-sm text-gray-600">
      <p role="status">
        <b className="font-semibold text-gray-900">{formatNumber(totalCount)}</b> {what}
      </p>
      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
            aria-label="Trang trước, đầu danh sách"
            className="iconbtn"
          >
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </button>
          <span className="whitespace-nowrap">
            Trang {formatNumber(currentPage)} / {formatNumber(totalPages)}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            aria-label="Trang sau, đầu danh sách"
            className="iconbtn"
          >
            <ChevronRight aria-hidden className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
