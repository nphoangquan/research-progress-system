import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  tone?: 'danger';
  size?: 'md' | 'lg';
  busy?: boolean; // Work is under way: it cannot be closed
  onClose: () => void;
  children: ReactNode; // .modal-body and .modal-foot; a form around them takes the class "contents"
}

const wraps: HTMLElement[] = []; // Open dialogs, the last one on top

// Render it only while it is open: it takes the focus on mount and gives it back on unmount
export default function Modal({
  title,
  description,
  icon,
  tone,
  size,
  busy,
  onClose,
  children,
}: ModalProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hasInput = useRef(false);
  // Read during the first render: an autoFocus field has already moved the focus when effects run
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  const close = () => {
    if (!busy) onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const wrap = wrapRef.current!;
    const panel = panelRef.current!;
    // Everything else is out of reach, a dialog under this one as well
    const others = [...document.body.children].filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && element !== wrap && !element.inert,
    );
    others.forEach((element) => (element.inert = true));
    wraps.push(wrap);
    document.body.style.overflow = 'hidden';
    if (!panel.contains(document.activeElement)) panel.focus();

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && wraps.at(-1) === wrap) {
        event.stopImmediatePropagation(); // Or the dialog under it, now the last one, closes too
        closeRef.current();
      }
    };
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('keydown', handleEscape);
      others.forEach((element) => (element.inert = false));
      wraps.splice(wraps.indexOf(wrap), 1);
      if (wraps.length === 0) document.body.style.overflow = '';
      opener?.focus();
    };
  }, [opener]);

  return createPortal(
    <div
      ref={wrapRef}
      className="modal-wrap"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault(); // or the click takes the focus away from where it belongs
        if (!hasInput.current) return close();
        // Something was typed or chosen: a click that missed the dialog must not lose it
        const panel = panelRef.current!;
        panel.classList.remove('held');
        void panel.offsetWidth;
        panel.classList.add('held');
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onInput={() => (hasInput.current = true)}
        className={`modal raised ${size ? `modal-${size}` : ''}`}
      >
        <header className="modal-head">
          {icon && (
            <span aria-hidden className={`modal-icon ${tone ?? ''}`}>
              {icon}
            </span>
          )}
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Đóng"
            title="Đóng (Esc)"
            className="iconbtn"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
