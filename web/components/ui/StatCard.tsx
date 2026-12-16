import { ReactNode } from 'react';

export const StatCard = ({ title, value, subtitle, children }: { title: string; value: string; subtitle?: string; children?: ReactNode }) => {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-3 shadow-card">
      <p className="text-xs font-medium text-slate-400">{title}</p>
      <p className="mt-1 text-2xl font-semibold text-white">{value}</p>
      {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
      {children}
    </div>
  );
};
