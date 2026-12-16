import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected rendering error occurred.';
    return {
      hasError: true,
      message: raw.slice(0, 240),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Nuvra Studio render error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleReload = () => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F9F9F9] px-4 py-12 text-zinc-900 dark:bg-[#141619] dark:text-zinc-100">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-[#1A1D21]"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h1 className="font-serif text-lg font-medium text-zinc-950 dark:text-zinc-50">
                Something went wrong
              </h1>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                The workspace ran into an unexpected error. Your saved conversations remain in browser storage.
              </p>
            </div>
          </div>

          {this.state.message && (
            <p className="mt-4 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 py-2 font-mono text-xs break-words text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300">
              {this.state.message}
            </p>
          )}

          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reload page</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
