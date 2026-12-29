import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';

const ITEMS = '[role="option"]:not(:disabled), [data-day]:not(:disabled), .menu-item';

/**
 * Pop-up list or calendar that works from the keyboard. Spread `rootProps` on the element holding
 * both the trigger (marked with aria-haspopup) and the pop-up; the choices are buttons with
 * role="option", or data-day in a calendar (columns = 7).
 */
export function useDropdown({
  columns = 1,
  onClose,
}: { columns?: number; onClose?: () => void } = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const dismiss = () => {
    setIsOpen(false);
    onClose?.();
  };
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  const focusTrigger = useCallback(
    () => ref.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus(),
    [],
  );

  const close = useCallback(() => {
    dismissRef.current();
    focusTrigger();
  }, [focusTrigger]);

  useEffect(() => {
    if (!isOpen) return;

    const root = ref.current!;
    // A field that opens its own list keeps the focus, so typing goes on
    if (!(
      document.activeElement instanceof HTMLInputElement && root.contains(document.activeElement)
    )) {
      (
        root.querySelector<HTMLElement>('input:not([type="color"])') ??
        root.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]') ??
        root.querySelector<HTMLElement>('[aria-current="date"]') ??
        root.querySelector<HTMLElement>(ITEMS)
      )?.focus();
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (!root.contains(event.target as Node)) dismissRef.current();
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' && (e.target as HTMLElement).matches('[aria-haspopup]')) {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.stopPropagation(); // a dialog around the list stays open
      close();
      return;
    }

    const steps: Record<string, number> = { ArrowDown: columns, ArrowUp: -columns };
    if (columns > 1) Object.assign(steps, { ArrowRight: 1, ArrowLeft: -1 });
    const step = steps[e.key];
    if (!step) return;

    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)];
    const current = items.indexOf(document.activeElement as HTMLElement);
    // Up from the first choice goes back to the search field
    const next =
      current === -1
        ? step > 0 && items[0]
        : (items[current + step] ??
          (current === 0 && step < 0 && e.currentTarget.querySelector<HTMLElement>('input')));
    if (current === -1 && !next) return;
    e.preventDefault();
    if (next) next.focus();
  };

  // Tabbing out closes the list. No relatedTarget: a click on plain text, or a chosen item went away
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (isOpen && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) dismiss();
  };

  return { isOpen, setIsOpen, close, focusTrigger, rootProps: { ref, onKeyDown, onBlur } };
}
