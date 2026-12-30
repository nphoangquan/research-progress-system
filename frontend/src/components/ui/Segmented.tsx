import { useLayoutEffect, useRef } from 'react';

interface SegmentedProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  wide?: boolean; // Takes the whole line, the choices share it
}

/** A few choices side by side; the solid block slides to the chosen one */
export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  wide,
}: SegmentedProps<T>) {
  const blockRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const block = blockRef.current;
      const chosen = block?.parentElement?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!block || !chosen) return;
      block.style.transform = `translateX(${chosen.offsetLeft}px)`;
      block.style.width = `${chosen.offsetWidth}px`;
    };
    place();
    document.fonts.ready.then(place);
  }, [value]);

  return (
    <div role="group" aria-label={label} className={`seg ${wide ? 'wide' : ''}`}>
      <span ref={blockRef} aria-hidden className="seg-block" />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
