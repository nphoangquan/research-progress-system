import { useState } from 'react';
import type { ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Field } from './Field';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  disabled?: boolean;
}

export default function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  error,
  hint,
  required,
  disabled,
}: PasswordFieldProps) {
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeOff : Eye;

  return (
    <div className="relative">
      <Field label={label} required={required} error={error} hint={hint}>
        <input
          type={isShown ? 'text' : 'password'}
          autoComplete={autoComplete}
          disabled={disabled}
          className={`${error ? 'input-error' : 'input'} pr-11`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
      <button
        type="button"
        onClick={() => setIsShown(!isShown)}
        disabled={disabled}
        aria-label={`${isShown ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
        className="iconbtn absolute right-0.5 top-[29px]"
      >
        <Icon aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}
