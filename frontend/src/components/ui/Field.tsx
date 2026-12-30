import type { ReactNode } from 'react';

interface FieldProps {
  label: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  children: ReactNode; // The input, select or textarea
}

/** An input with its name above it, and what went wrong under it */
export function Field({ label, required, hint, error, children }: FieldProps) {
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-gray-700">
          {label}
          {required && ' *'}
        </span>
        {children}
      </label>
      {hint && <p className="mt-1.5 text-sm text-gray-500">{hint}</p>}
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-error-600">
          {error}
        </p>
      )}
    </div>
  );
}

interface CheckProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}

export function Check({ checked, onChange, disabled, children }: CheckProps) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-[3px] h-[18px] w-[18px] shrink-0 accent-gray-900"
      />
      <span>{children}</span>
    </label>
  );
}
