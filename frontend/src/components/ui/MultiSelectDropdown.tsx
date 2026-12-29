import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDropdown } from '../../hooks/useDropdown';
import Chip from './Chip';
import { MoreOptions, OptionText, type Option } from './SelectDropdown';
import { MAX_SHOWN, getMatcher } from '../../utils/match';

interface MultiSelectDropdownProps {
  label: string;
  options?: Option[]; // Without them it says it is loading
  selectedIds: string[];
  onChange: (selectedIds: string[]) => void;
  error?: string;
  placeholder?: string;
  required?: boolean;
  onCreate?: (name: string) => void; // Offers what was typed as a new option
}

/** The chosen ones stand in the box; the list below it holds the others */
export default function MultiSelectDropdown({
  label,
  options,
  selectedIds,
  onChange,
  error,
  placeholder = 'Chưa chọn',
  required = false,
  onCreate,
}: MultiSelectDropdownProps) {
  const id = useId();
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { isOpen, setIsOpen, focusTrigger, rootProps } = useDropdown({
    onClose: () => setSearch(''),
  });

  const term = search.trim().toLowerCase();
  const matches = getMatcher(search);
  const chosen = options?.filter((option) => selectedIds.includes(option.id)) ?? [];
  const found =
    options?.filter(
      (option) =>
        !selectedIds.includes(option.id) &&
        matches(option.fullName, option.studentId, option.email),
    ) ?? [];
  const isNew = term && !options?.some((option) => option.fullName.toLowerCase() === term);

  return (
    <div {...rootProps}>
      <span id={id} className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
        {required && ' *'}
      </span>

      <div className="relative">
        <div
          className={`pick cursor-pointer ${error ? 'bad' : ''}`}
          onClick={() => setIsOpen(!isOpen)}
        >
          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {chosen.length === 0 && <span className="text-gray-500">{placeholder}</span>}
            {chosen.map((option) => (
              <Chip
                key={option.id}
                onRemove={() => {
                  onChange(selectedIds.filter((other) => other !== option.id));
                  focusTrigger();
                }}
              >
                {option.fullName}
              </Chip>
            ))}
          </div>
          {/* The click goes on to the box around it */}
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-labelledby={id}
            className="rounded"
          >
            <ChevronDown aria-hidden />
          </button>
        </div>

        {isOpen && (
          <div className="pop raised">
            <input
              ref={inputRef}
              type="text"
              aria-label={`Tìm trong: ${label}`}
              placeholder={onCreate ? 'Tìm hoặc nhập tên mới' : 'Tìm, không cần dấu'}
              maxLength={50}
              className="input pop-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault(); // or it sends the form around it
              }}
            />
            <div role="listbox" aria-labelledby={id}>
              {found.slice(0, MAX_SHOWN).map((option) => (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={false}
                  key={option.id}
                  className="opt"
                  onClick={() => {
                    onChange([...selectedIds, option.id]);
                    setSearch('');
                    inputRef.current?.focus(); // a chosen one leaves the list
                  }}
                >
                  <OptionText option={option} />
                </button>
              ))}
              {onCreate && isNew && (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={false}
                  className="opt font-medium"
                  onClick={() => {
                    onCreate(search.trim());
                    setSearch('');
                    inputRef.current?.focus();
                  }}
                >
                  Tạo “{search.trim()}”
                </button>
              )}
            </div>
            <MoreOptions hidden={found.length - MAX_SHOWN} />
            {found.length === 0 && !(onCreate && isNew) && (
              <p className="px-2.5 py-2 text-gray-500">
                {!options ? 'Đang tải...' : term ? 'Không tìm thấy' : 'Không còn lựa chọn nào'}
              </p>
            )}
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
