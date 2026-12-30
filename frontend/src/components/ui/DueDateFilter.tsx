import { useState } from 'react';
import DateRangePicker from './DateRangePicker';
import SelectDropdown from './SelectDropdown';

interface DueDateFilterProps {
  value: string; // One of the ids below, or 'custom:start|end'
  onChange: (value: string) => void;
}

const OPTIONS = [
  { id: '', fullName: 'Tất cả hạn chót' },
  { id: 'overdue', fullName: 'Quá hạn' },
  { id: 'today', fullName: 'Hôm nay' },
  { id: 'this_week', fullName: 'Tuần này' },
  { id: 'next_week', fullName: 'Tuần sau' },
  { id: 'this_month', fullName: 'Tháng này' },
  { id: 'no_due_date', fullName: 'Không có hạn chót' },
  { id: 'custom', fullName: 'Khoảng ngày khác' },
];

export default function DueDateFilter({ value, onChange }: DueDateFilterProps) {
  const [isPicking, setIsPicking] = useState(false); // "custom" chosen, no days yet
  const isCustom = value.startsWith('custom:');
  const [startDate, endDate] = value
    .replace('custom:', '')
    .split('|')
    .map((day) => (day === 'null' ? null : day));

  return (
    <>
      <SelectDropdown
        label="Hạn chót"
        options={OPTIONS}
        value={isCustom || isPicking ? 'custom' : value}
        onChange={(id) => {
          setIsPicking(id === 'custom' && !isCustom);
          if (id !== 'custom') onChange(id);
          else if (!isCustom) onChange('');
        }}
      />
      {(isCustom || isPicking) && (
        <DateRangePicker
          label="Hạn chót trong khoảng"
          value={isCustom ? { startDate, endDate } : null}
          onChange={(range) => {
            setIsPicking(false);
            onChange(range ? `custom:${range.startDate}|${range.endDate}` : '');
          }}
        />
      )}
    </>
  );
}
