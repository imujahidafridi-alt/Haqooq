import React, { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { Avatar } from '../common/Avatar';
import { Badge } from '../common/Badge';
import { logoutUser } from '../../services/authService';
import { db } from '../../lib/firebase';
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { Bell, Check, ChevronDown, LogOut, PlusCircle, Scale, UserRound, Zap } from 'lucide-react';

interface UserNotification {
  id: string;
  title?: string;
  body?: string;
  message?: string;
  read?: boolean;
  createdAt?: unknown;
}

export const Header: React.FC = () => {
  const { user, logout } = useAuthStore();
  const { setActiveTab, addToast } = useUiStore();
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [notificationError, setNotificationError] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const unreadCount = notifications.filter((notification) => !notification.read).length;

  const isLawyer = user?.role === 'lawyer';
  const credits = user?.credits ?? 0;
  const roleLabel = user?.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : '';
  const roleVariant = user?.role === 'lawyer' || user?.role === 'client' ? user.role : 'neutral';

  useEffect(() => {
    if (!user?.id) {
      setNotifications([]);
      return;
    }

    return onSnapshot(
      query(
        collection(db, 'notifications'),
        where('userId', '==', user.id),
        orderBy('createdAt', 'desc'),
        limit(20)
      ),
      (snapshot) => {
        setNotifications(snapshot.docs.map((notification) => ({
          id: notification.id,
          ...notification.data()
        })));
        setNotificationError(false);
      },
      (error) => {
        console.error('Could not load notifications:', error);
        setNotificationError(true);
      }
    );
  }, [user?.id]);

  useEffect(() => {
    if (!isAccountMenuOpen) return;

    accountMenuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setIsAccountMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false);
        accountTriggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAccountMenuOpen]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      accountMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | undefined;

    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
    if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = items.length - 1;

    if (nextIndex !== undefined) {
      event.preventDefault();
      items[nextIndex]?.focus();
    }
  };

  const handleSignOut = async () => {
    try {
      await logoutUser();
      logout();
      setIsAccountMenuOpen(false);
      addToast('Signed out successfully.', 'info');
    } catch (error) {
      addToast(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.',
        'error'
      );
    }
  };

  const openProfile = () => {
    setActiveTab('profile');
    setIsAccountMenuOpen(false);
    accountTriggerRef.current?.focus();
  };

  const openModule = (module: string) => {
    setActiveTab(module);
    setIsAccountMenuOpen(false);
  };

  const markNotificationRead = async (notification: UserNotification) => {
    if (notification.read) return;
    try {
      await updateDoc(doc(db, 'notifications', notification.id), { read: true });
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not mark the notification as read.', 'error');
    }
  };

  const markAllNotificationsRead = async () => {
    try {
      await Promise.all(
        notifications
          .filter((notification) => !notification.read)
          .map((notification) => updateDoc(doc(db, 'notifications', notification.id), { read: true }))
      );
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not mark notifications as read.', 'error');
    }
  };

  const formatNotificationDate = (value: unknown) => {
    if (!value) return '';
    const date = typeof value === 'object' && value !== null && 'toDate' in value
      ? (value as { toDate: () => Date }).toDate()
      : new Date(value as string | number);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
  };

  return (
    <header className="sticky top-0 z-50 flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-3 shadow-2xs backdrop-blur-md transition-colors sm:px-6 lg:px-8">
      <button
        type="button"
        aria-label="Haqooq home"
        onClick={() => openModule(isLawyer ? 'feed' : 'cases')}
        className="group flex min-w-0 items-center gap-2 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2 sm:gap-3"
      >
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
          {logoFailed ? (
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1A365D] text-[#C5A880] shadow-xs">
              <Scale size={20} aria-hidden="true" />
            </span>
          ) : (
            <img
              src="/logo.png"
              alt=""
              aria-hidden="true"
              onError={() => setLogoFailed(true)}
              className="h-9 w-9 rounded-xl object-contain shadow-xs transition-transform group-hover:scale-105"
            />
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5">
            <span className="text-lg font-extrabold tracking-tight text-[#1A365D] sm:text-xl">
              Haqooq
            </span>
            <span className="rounded border border-[#C5A880]/30 bg-[#F7F4EF] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8C6D3B] sm:text-[11px]">
              Legal
            </span>
          </span>
          <span className="hidden text-[11px] font-medium text-slate-400 sm:block">
            Empowering Your Legal Rights
          </span>
        </span>
      </button>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {user?.role === 'client' && (
          <button
            type="button"
            aria-label="Post Listing"
            title="Post Listing"
            onClick={() => openModule('post')}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#1A365D] px-3 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-[#234574] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2 active:scale-[0.98] sm:gap-2 sm:px-4 sm:text-sm"
          >
            <PlusCircle size={16} aria-hidden="true" />
            <span aria-hidden="true" className="sm:hidden">Post</span>
            <span aria-hidden="true" className="hidden sm:inline">Post Listing</span>
          </button>
        )}

        {isLawyer && (
          <button
            type="button"
            aria-label={`${credits} credits available. Open Pro Tools`}
            title={`${credits} credits · Pro Tools`}
            onClick={() => openModule('pro')}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-950 shadow-xs transition-colors hover:border-amber-300 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2 sm:gap-2 sm:px-3"
          >
            <Zap size={15} className="shrink-0 fill-amber-500 text-amber-600" aria-hidden="true" />
            <span aria-hidden="true" className="min-w-6 rounded-full bg-white px-1.5 py-0.5 text-center leading-none text-amber-950 shadow-xs">
              {credits}
            </span>
            <span className="hidden font-normal text-amber-700/80 md:inline">Credits</span>
          </button>
        )}

        {user && (
          <div className="relative">
            <button
              type="button"
              aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
              aria-haspopup="dialog"
              aria-expanded={isNotificationOpen}
              onClick={() => setIsNotificationOpen((open) => !open)}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2"
            >
              <Bell size={18} aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-5 text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            {isNotificationOpen && (
              <section
                role="dialog"
                aria-label="Notifications"
                className="absolute right-0 top-full z-50 mt-2 max-h-[min(70vh,32rem)] w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:w-96"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h2 className="text-sm font-bold text-slate-900">Notifications</h2>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A365D] hover:underline"
                    >
                      <Check size={14} aria-hidden="true" />
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-[min(60vh,26rem)] overflow-y-auto">
                  {notificationError ? (
                    <p className="p-5 text-sm text-rose-700">Could not load notifications. Please try again later.</p>
                  ) : notifications.length === 0 ? (
                    <p className="p-5 text-sm text-slate-500">You are all caught up.</p>
                  ) : notifications.map((notification) => (
                    <button
                      key={notification.id}
                      type="button"
                      onClick={() => markNotificationRead(notification)}
                      className={`block w-full border-b border-slate-100 px-4 py-3 text-left last:border-none hover:bg-slate-50 ${
                        notification.read ? 'bg-white' : 'bg-blue-50/60'
                      }`}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span className="text-sm font-semibold text-slate-900">{notification.title || 'Update'}</span>
                        {!notification.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Unread" />}
                      </span>
                      <span className="mt-1 block text-sm text-slate-600">{notification.body || notification.message || ''}</span>
                      <span className="mt-2 block text-xs text-slate-400">{formatNotificationDate(notification.createdAt)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {user && (
          <div className="relative" ref={accountMenuRef}>
            <button
              ref={accountTriggerRef}
              type="button"
              aria-label={`Account menu for ${user.displayName || 'Member'}`}
              aria-haspopup="menu"
              aria-expanded={isAccountMenuOpen}
              aria-controls={isAccountMenuOpen ? 'header-account-menu' : undefined}
              onClick={() => setIsAccountMenuOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && !isAccountMenuOpen) {
                  event.preventDefault();
                  setIsAccountMenuOpen(true);
                }
              }}
              className="flex min-h-10 items-center gap-2 rounded-full border border-transparent py-1 pl-2 pr-1.5 transition-colors hover:border-slate-200 hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] focus-visible:ring-offset-2"
            >
              <span className="hidden max-w-36 flex-col text-right lg:flex">
                <span className="truncate text-xs font-bold leading-tight text-slate-800">
                  {user.displayName || 'Member'}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {roleLabel}
                </span>
              </span>
              <Avatar
                name={user.displayName || 'Member'}
                src={user.photoURL}
                size="sm"
              />
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`hidden text-slate-400 transition-transform sm:block ${
                  isAccountMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isAccountMenuOpen && (
              <div
                id="header-account-menu"
                role="menu"
                aria-label="Account options"
                onKeyDown={handleMenuKeyDown}
                className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
              >
                <div
                  role="group"
                  aria-label="Account details"
                  className="flex items-center gap-3 rounded-xl bg-slate-50 p-3"
                >
                  <Avatar
                    name={user.displayName || 'Member'}
                    src={user.photoURL}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {user.displayName || 'Member'}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {user.email || (isLawyer ? 'Advocate account' : 'Client account')}
                    </p>
                    <Badge variant={roleVariant} size="sm" className="mt-1.5">
                      {roleLabel}
                    </Badge>
                  </div>
                </div>

                <div className="mt-2 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={openProfile}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A365D]"
                  >
                    <UserRound size={17} aria-hidden="true" />
                    Profile &amp; Settings
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-600"
                  >
                    <LogOut size={17} aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
