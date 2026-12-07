import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AtlasErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#09111E] text-slate-100 p-6">
          <div className="max-w-md w-full bg-[#111827] border border-amber-500/50 rounded-lg p-5 space-y-3 shadow-2xl">
            <h1 className="font-display text-lg font-bold text-[#FDE68A]">
              Crownage Atlas Failed to Initialize
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              An unexpected error occurred while starting the map engine. Try reloading the page or
              clearing cached site data.
            </p>
            <pre className="text-[11px] font-mono-num text-red-300 bg-[#09111E] border border-slate-800 rounded p-2.5 overflow-x-auto">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold bg-[#E5A93C] text-[#09111E] rounded hover:bg-[#F2BA52] cursor-pointer"
            >
              Reload Atlas
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AtlasErrorBoundary>
    <App />
  </AtlasErrorBoundary>
);
