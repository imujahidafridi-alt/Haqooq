"use client";

import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { LogOut, Menu } from 'lucide-react';

interface TopbarProps {
  title: string;
  onMenuClick?: () => void;
}

export const Topbar = ({ title, onMenuClick }: TopbarProps) => {
  const router = useRouter();
  const { signOutAdmin } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/95 px-3 py-2.5 backdrop-blur-xl sm:px-5">
      <div className="flex items-center gap-3">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Open navigation"
            className="inline-flex lg:hidden items-center justify-center rounded-lg border border-slate-800 bg-slate-900/60 p-2 text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <h1 className="text-lg font-semibold text-white sm:text-xl">{title}</h1>
      </div>
      
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={async () => {
            await signOutAdmin();
            router.push('/login');
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </header>
  );
};
