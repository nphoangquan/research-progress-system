import type { ReactNode } from 'react';
import { formatNumber } from '../../utils/taskUtils';

interface BarsProps {
  rows: { label: ReactNode; value: number; text?: string; tone?: 'wait' | 'late' }[];
  total: number; // What a full bar stands for
}

/** Parts of one whole, each with its number written next to it */
export default function Bars({ rows, total }: BarsProps) {
  return (
    <ul className="bars">
      {rows.map(({ label, value, text, tone }, index) => {
        const percent = total > 0 ? Math.round((value / total) * 100) : 0;
        return (
          <li key={index}>
            <span className="min-w-0 break-words">{label}</span>
            <span>
              <span className={`bar ${tone ?? ''}`} style={{ width: `${percent}%` }} />
            </span>
            <span className="text-right">{text ?? `${formatNumber(value)} (${percent}%)`}</span>
          </li>
        );
      })}
    </ul>
  );
}
