import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const gWin = window as unknown as {
  gm_authFailure?: () => void;
  __cuscoGoogleMapsFailed?: boolean;
};
const markGoogleMapsFailed = () => {
  gWin.__cuscoGoogleMapsFailed = true;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
gWin.gm_authFailure = markGoogleMapsFailed;
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('InvalidKeyMapError') ||
    msg.includes('RefererNotAllowedMapError') ||
    msg.includes('ApiNotActivatedMapError') ||
    msg.includes('BillingNotEnabledMapError') ||
    msg.includes('NoApiKeys') ||
    msg.includes('DeletedApiProjectMapError') ||
    msg.includes('KEY REQUIRED')
  ) {
    markGoogleMapsFailed();
  }
};

interface BoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#0E150F] text-[#F5F2E9] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#E11D48]/40 bg-[#141E16] p-6 space-y-3">
            <h1 className="text-xl font-semibold text-[#FB7185]">Error al cargar la interfaz</h1>
            <p className="text-xs text-[#C8CFC4]">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#A6904B] hover:bg-[#917C3D] text-[#0E150F] text-xs font-bold"
            >
              Recargar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
