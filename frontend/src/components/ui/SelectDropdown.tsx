import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDropdown } from '../../hooks/useDropdown';
import { MAX_SHOWN, getMatcher } from '../../utils/match';
import { formatNumber } from '../../utils/taskUtils';

export interface Option {
  id: string;
  fullName: string;
  studentId?: string;
  email?: string;
}

interface SelectDropdownProps {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  required?: boolean;
  hideLabel?: boolean; // In a row of filters; still read out
}

const MANY = 8; // Longer lists get a search field

/** What a cut-off list leaves out */
export const MoreOptions = ({ hidden }: { hidden: number }) =>
  hidden > 0 && (
    <p className="px-2.5 py-2 text-sm text-gray-600">
      Còn {formatNumber(hidden)} lựa chọn nữa, gõ để thu hẹp.
    </p>
  );

export const OptionText = ({ option }: { option: Option }) => (
  <>
    <span className="min-w-0 break-words">{option.fullName}</span>
    {(option.studentId || option.email) && (
      <span className="min-w-0 truncate text-sm text-gray-500">
        {option.studentId || option.email}
      </span>
    )}
  </>
);

export default function SelectDropdown({
  label,
  options,
  value,
  onChange,
  error,
  placeholder = 'Chưa chọn',
  required = false,
  hideLabel,
}: SelectDropdownProps) {
  const id = useId();
  const [search, setSearch] = useState('');
  const { isOpen, setIsOpen, close, rootProps } = useDropdown({ onClose: () => setSearch('') });
  const selected = options.find((option) => option.id === value);
  const matches = getMatcher(search);
  const found = isOpen
    ? options.filter((option) => matches(option.fullName, option.studentId, option.email))
    : [];
  // The current choice first, or it could be among the ones that are not drawn
  if (selected && found.indexOf(selected) >= MAX_SHOWN) {
    found.splice(found.indexOf(selected), 1);
    found.unshift(selected);
  }

  return (
    <div {...rootProps}>
      <span
        id={`${id}-label`}
        className={hideLabel ? 'sr-only' : 'mb-1.5 block text-sm font-medium text-gray-700'}
      >
        {label}
        {required && ' *'}
      </span>

      <div className="relative">
        <button
          type="button"
          id={id}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-labelledby={`${id}-label ${id}`}
          className={`pick ${error ? 'bad' : ''}`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {selected ? (
            <OptionText option={selected} />
          ) : (
            <span className="text-gray-500">{placeholder}</span>
          )}
          <ChevronDown aria-hidden />
        </button>

        {isOpen && (
          <div className="pop raised">
            {options.length > MANY && (
              <input
                type="text"
                aria-label={`Tìm trong: ${label}`}
                placeholder="Tìm, không cần dấu"
                className="input pop-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault(); // or it sends the form around it
                }}
              />
            )}
            <div role="listbox" aria-labelledby={`${id}-label`}>
              {found.slice(0, MAX_SHOWN).map((option) => (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={value === option.id}
                  key={option.id}
                  className="opt"
                  onClick={() => {
                    onChange(option.id);
                    close();
                  }}
                >
                  <OptionText option={option} />
                </button>
              ))}
            </div>
            {found.length === 0 && <p className="px-2.5 py-2 text-gray-600">Không tìm thấy</p>}
            <MoreOptions hidden={found.length - MAX_SHOWN} />
          </div>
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
