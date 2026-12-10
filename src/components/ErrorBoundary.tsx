import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Unexpected application error',
    };
  }

  override componentDidCatch(error: unknown) {
    console.error('Unhandled React ErrorBoundary error:', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
            <h1 className="text-xl font-bold text-slate-950">
              حدث خطأ غير متوقع في عرض الصفحة
            </h1>
            <p className="text-sm text-slate-600">
              يمكنك إعادة تحميل الصفحة أو العودة إلى الصفحة الرئيسية لمتابعة استخدام نظام غيمة لوندري.
            </p>
            {this.state.errorMessage && (
              <p dir="ltr" className="rounded-xl bg-slate-100 p-2.5 font-mono text-xs text-slate-600 break-words">
                {this.state.errorMessage}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                إعادة تحميل الصفحة
              </button>
              <a
                href="/"
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                العودة للرئيسية
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
