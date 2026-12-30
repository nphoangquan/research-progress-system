import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { FocusEvent, PointerEvent, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

const WIDTH = 320;
const FIRST_DELAY = 320; // Passing over the page does not open cards
const CLOSE_DELAY = 160;
const STILL_WARM = 300; // The next card opens at once when the last one just closed

type HoverProps = {
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
};

const HoverCardContext = createContext<(content: ReactNode) => HoverProps>(() => {
  throw new Error('useHoverCard needs a HoverCardProvider');
});

/** Spread hover(<Card />) on an element. Read-only: a card never holds anything to click */
export const useHoverCard = () => useContext(HoverCardContext);

/** One card for the whole app: it slides and resizes from one place to the next */
export function HoverCardProvider({ children }: { children: ReactNode }) {
  const [card, setCard] = useState<{ target: HTMLElement; content: ReactNode } | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [bodyHeight, setBodyHeight] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const target = useRef<HTMLElement | null>(null); // Set while the card is open
  const closedAt = useRef(0);
  const lastPoint = useRef('');
  const { pathname } = useLocation();

  const close = useCallback(() => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    if (!target.current) return;
    target.current.removeAttribute('aria-describedby');
    target.current = null;
    closedAt.current = Date.now();
    setIsOpen(false);
  }, []);

  const hover = useCallback(
    (content: ReactNode): HoverProps => {
      const open = (element: HTMLElement) => {
        window.clearTimeout(closeTimer.current);
        if (target.current === element || !element.isConnected) return;
        target.current?.removeAttribute('aria-describedby');
        element.setAttribute('aria-describedby', 'hover-card');
        target.current = element;
        setCard({ target: element, content });
        setIsOpen(true);
      };
      return {
        onPointerEnter: (event) => {
          // A page that changes under a still pointer is not a hover
          const point = `${event.clientX},${event.clientY}`;
          if (event.pointerType === 'touch' || point === lastPoint.current) return;
          lastPoint.current = point;
          const element = event.currentTarget;
          window.clearTimeout(openTimer.current);
          if (target.current || Date.now() - closedAt.current < STILL_WARM) open(element);
          else openTimer.current = window.setTimeout(() => open(element), FIRST_DELAY);
        },
        onPointerLeave: () => {
          window.clearTimeout(openTimer.current);
          closeTimer.current = window.setTimeout(close, CLOSE_DELAY);
        },
        onFocus: (event) => {
          if (event.target.matches(':focus-visible')) open(event.currentTarget);
        },
        onBlur: close,
      };
    },
    [close],
  );

  useEffect(() => close, [pathname, close]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !target.current) return;
      event.stopPropagation(); // The panel under it stays open
      close();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('click', close, true);
    document.addEventListener('dragstart', close, true);
    document.addEventListener('scroll', close, { capture: true, passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('click', close, true);
      document.removeEventListener('dragstart', close, true);
      document.removeEventListener('scroll', close, { capture: true });
    };
  }, [close]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!card || !isOpen || !box) return;
    const height = bodyRef.current!.offsetHeight;
    const rect = card.target.getBoundingClientRect();
    const isAbove = rect.bottom + height + 14 > window.innerHeight && rect.top > height + 14;
    let left = Math.max(8, Math.min(window.innerWidth - WIDTH - 8, rect.left - 16));
    let top = isAbove ? rect.top - height - 8 : rect.bottom + 8;
    // Beside a card on the board, or it would cover the next ones in the column
    const isRoomRight = rect.right + WIDTH + 16 < window.innerWidth;
    if (card.target.matches('.board-card') && (isRoomRight || rect.left > WIDTH + 16)) {
      left = isRoomRight ? rect.right + 8 : rect.left - WIDTH - 8;
      top = Math.max(8, Math.min(window.innerHeight - height - 8, rect.top));
    }
    const isFirst = !box.classList.contains('on');

    // The first card unrolls in place, later ones slide over from the last place
    if (isFirst) {
      box.style.transition = 'none';
      box.classList.toggle('up', isAbove);
    }
    box.style.height = `${height}px`;
    box.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    if (isFirst) {
      void box.offsetWidth;
      box.style.transition = '';
    }
    box.classList.add('on');
  }, [card, isOpen, bodyHeight]);

  // Some cards fetch: when more comes in, the box grows with it
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => setBodyHeight(contentRect.height));
    observer.observe(bodyRef.current!);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) boxRef.current?.classList.remove('on');
  }, [isOpen]);

  return (
    <HoverCardContext.Provider value={hover}>
      {children}
      <div
        ref={boxRef}
        id="hover-card"
        role="tooltip"
        className="hc raised"
        onPointerEnter={() => window.clearTimeout(closeTimer.current)}
        onPointerLeave={close}
      >
        <div ref={bodyRef} className="hc-body">
          {card?.content}
        </div>
      </div>
    </HoverCardContext.Provider>
  );
}
