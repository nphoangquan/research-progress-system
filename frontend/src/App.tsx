import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { Toaster } from 'react-hot-toast';
import { queryClient } from './lib/queryClient';
import { WebSocketProvider } from './contexts/WebSocketContext';
import ErrorBoundary from './components/ErrorBoundary';
// import { useAuth } from './hooks/useAuth';

import Login from './pages/auth/Login';

// Components
import ProtectedRoute from './components/layout/ProtectedRoute';
import DocumentTitle from './components/layout/DocumentTitle';
import ConfirmHost from './components/ui/Confirm';
import DynamicFavicon from './components/layout/DynamicFavicon';
import PageLoading from './components/layout/PageLoading';

// Each page is its own download, so signing in does not fetch the charts and the editor
const Register = lazy(() => import('./pages/auth/Register'));
const VerifyEmail = lazy(() => import('./pages/auth/VerifyEmail'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const ProjectList = lazy(() => import('./pages/projects/ProjectList'));
const ProjectDetail = lazy(() => import('./pages/projects/ProjectDetail'));
const CreateProject = lazy(() => import('./pages/projects/CreateProject'));
const ProjectSettings = lazy(() => import('./pages/projects/ProjectSettings'));
const TaskList = lazy(() => import('./pages/tasks/TaskList'));
const TaskKanban = lazy(() => import('./pages/tasks/TaskKanban'));
const TaskDetail = lazy(() => import('./pages/tasks/TaskDetail'));
const TaskForm = lazy(() => import('./pages/tasks/TaskForm'));
const DocumentList = lazy(() => import('./pages/documents/DocumentList'));
const DocumentDetail = lazy(() => import('./pages/documents/DocumentDetail'));
const DocumentUpload = lazy(() => import('./pages/documents/DocumentUpload'));
const DocumentEdit = lazy(() => import('./pages/documents/DocumentEdit'));
const PublicLibrary = lazy(() => import('./pages/documents/PublicLibrary'));
const Analytics = lazy(() => import('./pages/Analytics'));
const UserActivity = lazy(() => import('./pages/UserActivity'));
const ProjectProgress = lazy(() => import('./pages/projects/ProjectProgress'));
const AccountSettingsPage = lazy(() => import('./pages/account/AccountSettingsPage'));
const ArchivedProjects = lazy(() => import('./pages/projects/ArchivedProjects'));
const UserManagement = lazy(() => import('./pages/admin/UserManagement'));
const SystemSettings = lazy(() => import('./pages/admin/SystemSettings'));
const ReportsAndLogs = lazy(() => import('./pages/admin/ReportsAndLogs'));
const LabelManagement = lazy(() => import('./pages/admin/LabelManagement'));
const HelpManagement = lazy(() => import('./pages/admin/HelpManagement'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Help = lazy(() => import('./pages/Help'));

function AppContent() {
  return (
    <Router>
      <WebSocketProvider>
        <DocumentTitle />
        <DynamicFavicon />
        <div className="App">
          <Routes>
            {/* Public Routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-email/:token" element={<VerifyEmail />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* Protected Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/notifications"
              element={
                <ProtectedRoute>
                  <Notifications />
                </ProtectedRoute>
              }
            />
            <Route
              path="/help"
              element={
                <ProtectedRoute>
                  <Help />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects"
              element={
                <ProtectedRoute>
                  <ProjectList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/archived"
              element={
                <ProtectedRoute>
                  <ArchivedProjects />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/new"
              element={
                <ProtectedRoute>
                  <CreateProject />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:id/edit"
              element={
                <ProtectedRoute>
                  <ProjectSettings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:id/settings"
              element={
                <ProtectedRoute>
                  <ProjectSettings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/user-activity"
              element={
                <ProtectedRoute>
                  <UserActivity />
                </ProtectedRoute>
              }
            />
            <Route
              path="/analytics"
              element={
                <ProtectedRoute>
                  <Analytics />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <AccountSettingsPage />
                </ProtectedRoute>
              }
            />

            {/* Admin Routes */}
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute adminOnly>
                  <UserManagement />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute adminOnly>
                  <SystemSettings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <ProtectedRoute adminOnly>
                  <ReportsAndLogs />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/labels"
              element={
                <ProtectedRoute adminOnly>
                  <LabelManagement />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/help"
              element={
                <ProtectedRoute adminOnly>
                  <HelpManagement />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:id/progress"
              element={
                <ProtectedRoute>
                  <ProjectProgress />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:id"
              element={
                <ProtectedRoute>
                  <ProjectDetail />
                </ProtectedRoute>
              }
            />

            {/* Task Routes */}
            <Route
              path="/tasks"
              element={
                <ProtectedRoute>
                  <TaskList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tasks/kanban"
              element={
                <ProtectedRoute>
                  <TaskKanban />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tasks/new"
              element={
                <ProtectedRoute>
                  <TaskForm />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tasks/:id"
              element={
                <ProtectedRoute>
                  <TaskDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tasks/:id/edit"
              element={
                <ProtectedRoute>
                  <TaskForm />
                </ProtectedRoute>
              }
            />

            {/* Project Task Routes */}
            <Route
              path="/projects/:projectId/tasks"
              element={
                <ProtectedRoute>
                  <TaskList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:projectId/tasks/kanban"
              element={
                <ProtectedRoute>
                  <TaskKanban />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:projectId/tasks/new"
              element={
                <ProtectedRoute>
                  <TaskForm />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:projectId/tasks/:id"
              element={
                <ProtectedRoute>
                  <TaskDetail />
                </ProtectedRoute>
              }
            />

            {/* Project Document Routes */}
            <Route
              path="/projects/:projectId/documents"
              element={
                <ProtectedRoute>
                  <DocumentList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:projectId/documents/upload"
              element={
                <ProtectedRoute>
                  <DocumentUpload />
                </ProtectedRoute>
              }
            />

            {/* Document Routes */}
            <Route
              path="/documents"
              element={
                <ProtectedRoute>
                  <DocumentList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/documents/upload"
              element={
                <ProtectedRoute>
                  <DocumentUpload />
                </ProtectedRoute>
              }
            />
            <Route
              path="/documents/:id"
              element={
                <ProtectedRoute>
                  <DocumentDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/library"
              element={
                <ProtectedRoute>
                  <PublicLibrary />
                </ProtectedRoute>
              }
            />
            <Route
              path="/documents/:id/edit"
              element={
                <ProtectedRoute>
                  <DocumentEdit />
                </ProtectedRoute>
              }
            />

            {/* Default redirect */}
            <Route path="/" element={<Navigate to="/login" replace />} />

            {/* 404 */}
            <Route
              path="*"
              element={
                <div className="mx-auto max-w-3xl px-6 py-16">
                  <h1 className="page-title">Không có trang này</h1>
                  <p className="page-subtitle">Đường dẫn sai hoặc trang đã bị gỡ.</p>
                  <div className="mt-6 flex gap-2">
                    <Link to="/dashboard" className="btn-primary">
                      Về Việc hôm nay
                    </Link>
                    <button
                      type="button"
                      onClick={() => window.history.back()}
                      className="btn-secondary"
                    >
                      Quay lại
                    </button>
                  </div>
                </div>
              }
            />
          </Routes>

          <ConfirmHost />

          {/* Toast Notifications */}
          {/* In body: an open dialog makes #root inert, and messages must still be read out */}
          {createPortal(
            <Toaster
              position="top-right"
              toastOptions={{
                duration: 4000,
                style: {
                  background: 'var(--ink)',
                  color: 'var(--white)',
                  boxShadow: 'var(--shadow-pop)',
                  borderRadius: '12px',
                },
                success: {
                  duration: 3000,
                  iconTheme: {
                    primary: 'var(--white)',
                    secondary: 'var(--ink)',
                  },
                },
                error: {
                  duration: 5000,
                  iconTheme: {
                    primary: 'var(--late)',
                    secondary: '#fff',
                  },
                },
              }}
            />,
            document.body,
          )}
        </div>
      </WebSocketProvider>
    </Router>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<PageLoading />}>
          <AppContent />
        </Suspense>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
