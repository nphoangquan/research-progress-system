import { useId } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import { useDropdown } from '../../hooks/useDropdown';
import Calendar, { showDay, toDay } from './Calendar';

interface DatePickerProps {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  error?: string;
  required?: boolean; // Leaves out the button that clears it
}

export default function DatePicker({
  label,
  value,
  onChange,
  placeholder = 'Chọn ngày',
  error,
  required,
}: DatePickerProps) {
  const id = useId();
  const { isOpen, setIsOpen, close, rootProps } = useDropdown({ columns: 7 });
  const choose = (day: string | null) => {
    onChange(day);
    close();
  };

  return (
    <div {...rootProps}>
      <span id={`${id}-label`} className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
        {required && ' *'}
      </span>
      <div className="relative">
        <button
          type="button"
          id={id}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-labelledby={`${id}-label ${id}`}
          onClick={() => setIsOpen(!isOpen)}
          className={`pick ${error ? 'bad' : ''}`}
        >
          {value ? showDay(value) : <span className="text-gray-500">{placeholder}</span>}
          <CalendarIcon aria-hidden />
        </button>
        {isOpen && (
          <Calendar start={value && value.slice(0, 10)} onPick={choose}>
            <button type="button" onClick={() => choose(toDay(new Date()))} className="btn-ghost">
              Hôm nay
            </button>
            {value && !required && (
              <button type="button" onClick={() => choose(null)} className="btn-ghost">
                Bỏ ngày đã chọn
              </button>
            )}
          </Calendar>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-error-600">
          {error}
        </p>
      )}
    </div>
  );
}
