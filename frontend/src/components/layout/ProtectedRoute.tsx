import { Fragment, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { ReactNode } from 'react';
import AppLayout from './AppLayout';
import PageLoading from './PageLoading';
import { PageHeader } from '../ui/Page';

interface ProtectedRouteProps {
  children: ReactNode;
  adminOnly?: boolean;
}

export default function ProtectedRoute({ children, adminOnly }: ProtectedRouteProps) {
  const { isAuthenticated, getCurrentUser } = useAuth();
  const { pathname } = useLocation();

  if (!isAuthenticated()) {
    return <Navigate to="/login" replace />;
  }

  if (adminOnly && getCurrentUser()?.role !== 'ADMIN') {
    return (
      <AppLayout>
        <PageHeader
          title="Không có quyền truy cập"
          subtitle="Chỉ quản trị viên mới xem được trang này."
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Suspense fallback={<PageLoading />}>
        {/* Two routes can show the same page: a new address starts empty, so a grade typed for one task never reaches the next */}
        <Fragment key={pathname}>{children}</Fragment>
      </Suspense>
    </AppLayout>
  );
}
