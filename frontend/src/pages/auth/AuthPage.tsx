import type { ReactNode } from 'react';
import { useGeneralSettings } from '../../hooks/useGeneralSettings';
import { useMaintenanceStatus } from '../../hooks/useMaintenanceStatus';
import Logo from '../../components/ui/Logo';
import { formatDateTime } from '../../utils/taskUtils';
import AuthArt from './AuthArt';

interface AuthPageProps {
  title: string;
  subtitle: ReactNode;
  maintenanceNote?: string; // Shown with the notice while maintenance is on
  children?: ReactNode;
}

export default function AuthPage({ title, subtitle, maintenanceNote, children }: AuthPageProps) {
  const { data: settings } = useGeneralSettings();
  const { data: maintenance } = useMaintenanceStatus();
  const systemName = settings?.systemName || 'Hệ thống Quản lý Tiến độ Nghiên cứu';

  return (
    <div className="auth">
      <div className="auth-side">
        <Logo />

        <main className="auth-form">
          <h1 className="page-title rise">
            <span>{title}</span>
          </h1>
          <div className="page-subtitle mb-7">{subtitle}</div>

          {maintenanceNote && maintenance?.isActive && (
            <div role="status" className="mb-6 rounded-lg bg-warning-100 p-4 text-warning-800">
              <p className="font-semibold">Hệ thống đang bảo trì</p>
              <p className="mt-1">{maintenance.message}</p>
              {(maintenance.scheduledStart || maintenance.scheduledEnd || maintenance.duration) && (
                <p className="mt-1">
                  {maintenance.scheduledStart &&
                    `Từ ${formatDateTime(maintenance.scheduledStart)}. `}
                  {maintenance.duration
                    ? `Kéo dài ${maintenance.duration} phút.`
                    : maintenance.scheduledEnd &&
                      `Đến ${formatDateTime(maintenance.scheduledEnd)}.`}
                </p>
              )}
              <p className="mt-1">{maintenanceNote}</p>
            </div>
          )}

          {children}
        </main>
        <p className="text-sm text-gray-600">{systemName}</p>
      </div>

      <AuthArt />
    </div>
  );
}
