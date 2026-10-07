import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Scale, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Haqooq PWA ErrorBoundary] Uncaught runtime error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-950 bg-[radial-gradient(ellipse_at_50%_0%,#1A365D_0%,#020617_80%)] text-white p-6">
          <div className="max-w-md w-full bg-slate-900/90 border border-white/10 rounded-3xl p-6 sm:p-8 text-center space-y-5 shadow-2xl backdrop-blur-xl">
            <div className="w-14 h-14 rounded-2xl bg-[#1A365D] border border-white/10 inline-flex items-center justify-center text-[#C5A880] shadow-lg">
              <Scale size={28} />
            </div>

            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">
                Something went wrong
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                We encountered an unexpected interface error. Please refresh to restore your legal workspace.
              </p>
            </div>

            {this.state.error && (
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-left">
                <span className="text-[11px] font-mono text-rose-400 break-words block">
                  {this.state.error.message || 'Unknown runtime error'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={this.handleReload}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1A365D] hover:bg-[#234574] text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-md"
            >
              <RefreshCw size={15} />
              <span>Refresh Legal Portal</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
