import { Component, ErrorInfo, ReactNode } from 'react';
import { reportError } from '../lib/reportError';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    reportError(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback || (
          <div role="alert" className="mx-auto max-w-3xl px-6 py-16">
            <h1 className="page-title">Trang này gặp lỗi</h1>
            <p className="page-subtitle">
              Dữ liệu của bạn không mất. Tải lại trang, nếu vẫn lỗi thì báo cho quản trị viên.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-primary"
              >
                Tải lại trang
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, error: undefined })}
                className="btn-secondary"
              >
                Thử lại
              </button>
            </div>
            {import.meta.env.DEV && this.state.error && (
              <pre className="mt-8 overflow-auto rounded-lg bg-gray-50 p-4 text-sm">
                {this.state.error.stack ?? this.state.error.message}
              </pre>
            )}
          </div>
        )
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
