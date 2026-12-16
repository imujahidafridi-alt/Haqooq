import React from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import {
  Search,
  Briefcase,
  PlusCircle,
  MessageSquare,
  User,
  Compass,
  Zap,
} from 'lucide-react';

export const BottomModuleNav: React.FC = () => {
  const { user } = useAuthStore();
  const { activeTab, setActiveTab } = useUiStore();

  const isLawyer = user?.role === 'lawyer';

  const clientNavItems = [
    { id: 'post', label: 'Post Listing', icon: PlusCircle },
    { id: 'search', label: 'Find Lawyer', icon: Search },
    { id: 'cases', label: 'My Cases', icon: Briefcase },
    { id: 'inbox', label: 'Inbox', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const lawyerNavItems = [
    { id: 'feed', label: 'Case Feed', icon: Compass },
    { id: 'my_cases', label: 'My Clients', icon: Briefcase },
    { id: 'pro', label: 'Pro Tools', icon: Zap },
    { id: 'search', label: 'Find Lawyer', icon: Search },
    { id: 'inbox', label: 'Inbox', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const navItems = isLawyer ? lawyerNavItems : clientNavItems;

  return (
    <nav
      aria-label="Main modules"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-4"
    >
      <div className="pointer-events-auto flex w-full max-w-4xl items-stretch justify-center gap-1 rounded-3xl border border-slate-200/90 bg-white/95 px-1 py-1.5 shadow-[0_12px_40px_rgba(15,23,42,0.18)] backdrop-blur-xl sm:gap-2 sm:px-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-1.5 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2 ${
                isActive
                  ? 'bg-[#1A365D] text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-[#1A365D]'
              }`}
            >
              <Icon size={18} className="shrink-0" />
              <span className="max-w-full break-words text-[10px] font-semibold leading-3 tracking-tight sm:whitespace-nowrap sm:text-[11px]">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
