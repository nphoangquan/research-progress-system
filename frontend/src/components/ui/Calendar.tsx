import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDay } from '../../utils/taskUtils';

const WEEK = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** YYYY-MM-DD in local time; toISOString would give the previous day in Vietnam */
export const toDay = (date: Date) => date.toLocaleDateString('en-CA');
export const showDay = (day: string) => formatDay(new Date(`${day.slice(0, 10)}T00:00`));

interface CalendarProps {
  start: string | null; // Days are YYYY-MM-DD, so comparing the text compares the days
  end?: string | null;
  onPick: (day: string) => void;
  children?: ReactNode; // Buttons under the days
}

/** The pop-up part of a date field. Arrow keys come from useDropdown({ columns: 7 }) */
export default function Calendar({ start, end = start, onPick, children }: CalendarProps) {
  const today = toDay(new Date());
  const [month, setMonth] = useState((start ?? today).slice(0, 7));
  const [year, number] = month.split('-').map(Number);
  const move = (by: number) => setMonth(toDay(new Date(year, number - 1 + by, 1)).slice(0, 7));

  const blanks = new Date(year, number - 1, 1).getDay();
  const days = Array.from(
    { length: new Date(year, number, 0).getDate() },
    (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
  );

  return (
    <div role="dialog" aria-label="Lịch" className="pop raised cal">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" aria-label="Tháng trước" onClick={() => move(-1)} className="iconbtn">
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </button>
        <span aria-live="polite" className="font-medium">
          Tháng {number}, {year}
        </span>
        <button type="button" aria-label="Tháng sau" onClick={() => move(1)} className="iconbtn">
          <ChevronRight aria-hidden className="h-4 w-4" />
        </button>
      </div>
      <div className="cal-days">
        {WEEK.map((name) => (
          <span key={name}>{name}</span>
        ))}
        {days.map((day, index) => {
          const isEdge = day === start || day === end;
          return (
            <button
              key={day}
              type="button"
              data-day
              aria-label={showDay(day)}
              aria-pressed={isEdge}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPick(day)}
              className={start && end && day > start && day < end ? 'between' : undefined}
              style={index === 0 ? { gridColumnStart: blanks + 1 } : undefined}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      {children && (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-200 pt-2 text-sm">
          {children}
        </div>
      )}
    </div>
  );
}
