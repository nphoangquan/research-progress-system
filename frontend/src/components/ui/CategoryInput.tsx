import { ChevronDown } from 'lucide-react';
import { useDropdown } from '../../hooks/useDropdown';
import { Field } from './Field';

interface CategoryInputProps {
  value: string;
  onChange: (value: string) => void;
  categories: string[];
  error?: string;
}

export default function CategoryInput({ value, onChange, categories, error }: CategoryInputProps) {
  const { isOpen, setIsOpen, close, rootProps } = useDropdown();
  // A category that is already there shows them all, to change to another one
  const found = categories.includes(value)
    ? categories
    : categories.filter((name) => name.toLowerCase().includes(value.trim().toLowerCase()));

  return (
    <div className="relative" {...rootProps}>
      <Field label="Danh mục" required hint="Nhập mới hoặc chọn từ danh sách" error={error}>
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onClick={() => setIsOpen(true)}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={isOpen && found.length > 0}
          className={`${error ? 'input-error' : 'input'} pr-10`}
        />
      </Field>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-3 top-[40px] h-4 w-4 text-gray-500"
      />
      {isOpen && found.length > 0 && (
        <div role="listbox" aria-label="Danh mục" className="pop raised !top-[74px]">
          {found.map((name) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={name === value}
              key={name}
              className="opt"
              onClick={() => {
                onChange(name);
                close();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
