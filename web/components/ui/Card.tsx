import { ReactNode } from 'react';

export const Card = ({ title, children, className }: { title?: string; children: ReactNode; className?: string }) => {
  return (
    <section className={`rounded-xl border border-slate-800 bg-slate-900/95 p-4 shadow-card ${className ?? ''}`}>
      {title && <h3 className="mb-3 text-base font-semibold text-white">{title}</h3>}
      {children}
    </section>
  );
};
