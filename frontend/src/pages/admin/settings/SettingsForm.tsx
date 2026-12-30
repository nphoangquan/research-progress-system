import type { FormEventHandler, ReactNode } from 'react';
import { LoadError, LoadingRows } from '../../../components/ui/Page';

interface SettingsFormProps {
  what: string; // "cài đặt chung"...
  query: { isLoading: boolean; isError: boolean; refetch: () => void };
  isSaving: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
}

export default function SettingsForm({
  what,
  query,
  isSaving,
  onSubmit,
  children,
}: SettingsFormProps) {
  if (query.isLoading) return <LoadingRows what={what} />;
  if (query.isError) return <LoadError what={what} onRetry={query.refetch} />;

  return (
    <form onSubmit={onSubmit} className="form">
      {children}
      <div className="form-actions">
        <button type="submit" disabled={isSaving} className="btn-primary">
          {isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
        </button>
      </div>
    </form>
  );
}
