import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  inline?: boolean;
  label?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected studio error.' };
  }

  render() {
    if (this.state.hasError) {
      if (this.props.inline) {
        return (
          <div className="w-full h-full min-h-[160px] bg-[#131417] text-slate-100 flex items-center justify-center p-4">
            <div className="max-w-sm w-full bg-[#1b1d22] border border-white/10 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-amber-400">
                {this.props.label ? `${this.props.label} Recovery` : 'Module Recovery'}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">{this.state.message}</p>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
              >
                Retry Module
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen w-full bg-[#131417] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#1b1d22] border border-white/10 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-amber-400">Studio Recovery</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
