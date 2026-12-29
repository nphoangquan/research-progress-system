import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface ChipProps {
  children: string;
  onRemove?: () => void;
}

/** A chosen person or a label */
export default function Chip({ children, onRemove }: ChipProps): ReactNode {
  return (
    <span className="st max-w-full gap-1">
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Bỏ ${children}`}
          className="-mr-1 rounded p-0.5 hover:text-gray-900"
        >
          <X aria-hidden className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  );
}
