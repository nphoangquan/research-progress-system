import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { HoverCardProvider } from '../ui/HoverCard';
import TopBar from './TopBar';

interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  const { getCurrentUser } = useAuth();

  if (!getCurrentUser()) {
    return <>{children}</>;
  }

  return (
    <HoverCardProvider>
      <a href="#main" className="skip">
        Tới nội dung chính
      </a>
      <TopBar />
      <main id="main" tabIndex={-1} className="page">
        {children}
      </main>
    </HoverCardProvider>
  );
}
