import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PwaInstallBanner } from './components/layout/PwaInstallBanner';
import './styles/tokens.css';
import './styles/globals.css';

// Initialize React Query Client with smart defaults for offline-resilience
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
  },
});

// PWA Service Worker Registration
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        console.log('[Haqooq PWA] Service Worker registered with scope:', reg.scope);
      })
      .catch((err) => {
        console.warn('[Haqooq PWA] Service Worker registration failed:', err);
      });
  });
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <PwaInstallBanner />
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

