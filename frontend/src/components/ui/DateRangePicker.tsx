import { useId, useState } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import { useDropdown } from '../../hooks/useDropdown';
import Calendar, { showDay } from './Calendar';

export interface DateRange {
  startDate: string | null;
  endDate: string | null;
}

interface DateRangePickerProps {
  label: string;
  value: DateRange | null;
  onChange: (range: DateRange | null) => void;
}

const describe = ({ startDate, endDate }: DateRange) =>
  startDate && endDate
    ? `${showDay(startDate)} đến ${showDay(endDate)}`
    : startDate
      ? `Từ ${showDay(startDate)}`
      : endDate
        ? `Đến ${showDay(endDate)}`
        : '';

/** The first day chosen waits for the second one, in either order */
export default function DateRangePicker({ label, value, onChange }: DateRangePickerProps) {
  const id = useId();
  const [first, setFirst] = useState<string | null>(null);
  const { isOpen, setIsOpen, close, rootProps } = useDropdown({
    columns: 7,
    onClose: () => setFirst(null),
  });
  const text = value && describe(value);
  const choose = (range: DateRange | null) => {
    onChange(range);
    close();
  };

  return (
    <div {...rootProps}>
      <span id={`${id}-label`} className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
      </span>
      <div className="relative">
        <button
          type="button"
          id={id}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-labelledby={`${id}-label ${id}`}
          onClick={() => setIsOpen(!isOpen)}
          className="pick"
        >
          {text || <span className="text-gray-500">Chọn khoảng ngày</span>}
          <CalendarIcon aria-hidden />
        </button>
        {isOpen && (
          <Calendar
            start={first ?? value?.startDate ?? null}
            end={first ?? value?.endDate}
            onPick={(day) => {
              if (!first) return setFirst(day);
              const [startDate, endDate] = [first, day].sort();
              choose({ startDate, endDate });
            }}
          >
            <span className="px-2 text-gray-600">
              {first ? 'Chọn ngày kết thúc' : 'Chọn ngày bắt đầu'}
            </span>
            {first ? (
              <button
                type="button"
                onClick={() => choose({ startDate: first, endDate: null })}
                className="btn-ghost"
              >
                Từ ngày này trở đi
              </button>
            ) : (
              text && (
                <button type="button" onClick={() => choose(null)} className="btn-ghost">
                  Xóa
                </button>
              )
            )}
          </Calendar>
        )}
      </div>
    </div>
  );
}
