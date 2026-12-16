import React from 'react';
import { Header } from './Header';
import { BottomModuleNav } from './BottomModuleNav';
import { PwaInstallBanner } from './PwaInstallBanner';
import { ToastContainer } from '../common/ToastContainer';

interface ResponsiveLayoutProps {
  children: React.ReactNode;
}

export const ResponsiveLayout: React.FC<ResponsiveLayoutProps> = ({ children }) => {
  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[#F8FAFC] font-sans text-slate-900 antialiased">
      <PwaInstallBanner />
      <Header />

      <div className="relative flex min-h-0 w-full flex-1 overflow-hidden">
        <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto w-full pt-4 sm:pt-6 lg:pt-8">
            {children}
          </div>
        </main>
      </div>

      <BottomModuleNav />
      <ToastContainer />
    </div>
  );
};
