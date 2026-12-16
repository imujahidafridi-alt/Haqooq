"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Users, FileSearch, ShieldCheck, BarChart3, Sparkles, Settings, Bell, History, Scale, X } from 'lucide-react';

const navGroups = [
  {
    group: 'Workspace',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: Home },
      { label: 'Users', href: '/users', icon: Users },
      { label: 'Cases', href: '/cases', icon: FileSearch },
      { label: 'Resolution requests', href: '/case-disputes', icon: Scale }
    ]
  },
  {
    group: 'Review',
    items: [
      { label: 'Message review', href: '/surveillance', icon: ShieldCheck },
      { label: 'Reports', href: '/reports', icon: ShieldCheck },
      { label: 'Notifications', href: '/notifications', icon: Bell }
    ]
  },
  {
    group: 'Payments',
    items: [
      { label: 'Credit requests', href: '/credits', icon: Sparkles },
      { label: 'Transactions', href: '/finance', icon: BarChart3 }
    ]
  },
  {
    group: 'Settings',
    items: [
      { label: 'Activity log', href: '/audit', icon: History },
      { label: 'App settings', href: '/settings', icon: Settings }
    ]
  }
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
  const pathname = usePathname();

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="Haqooq" className="h-10 w-10 rounded-xl object-contain shadow-md" />
            <div>
            <p className="text-xs font-semibold text-slate-400">Haqooq</p>
            <h1 className="text-lg font-bold text-white tracking-tight">Admin</h1>
            </div>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              aria-label="Close navigation sidebar"
              className="rounded-xl border border-slate-800 p-2 text-slate-400 hover:bg-slate-900 hover:text-white lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <nav className="space-y-4" aria-label="Admin navigation">
          {navGroups.map((group) => (
            <div key={group.group} className="space-y-1.5">
              <h3 className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {group.group}
              </h3>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-brand-500/10 text-brand-400 border-l-2 border-brand-500 shadow-md shadow-brand-500/5'
                          : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="mt-auto border-t border-slate-850 pt-4 text-[10px] text-slate-500 font-medium tracking-wider text-center uppercase">
        Admin panel
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (persistent) */}
      <aside className="hidden w-72 min-h-screen border-r border-slate-800 bg-slate-950/85 p-6 lg:block backdrop-blur-xl shrink-0" aria-label="Desktop Navigation">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer (conditional sliding panel) */}
      <div
        className={`fixed inset-0 z-50 flex lg:hidden transition-opacity duration-300 ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!isOpen}
      >
        {/* Backdrop overlay */}
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
          aria-hidden="true"
        />

        {/* Sidebar container */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation Menu"
          className={`relative flex w-72 max-w-xs flex-col border-r border-slate-800 bg-slate-950 p-6 transition-transform duration-300 ease-in-out h-full ${
            isOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <SidebarContent />
        </aside>
      </div>
    </>
  );
};
