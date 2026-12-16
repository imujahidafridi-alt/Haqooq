"use client";

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { NotificationItem } from '@/types';
import { CursorPagination } from '@/components/ui/CursorPagination';

const columns = [
  { header: 'ID', accessorKey: 'id' },
  { header: 'User', accessorKey: 'userId' },
  { header: 'Title', accessorKey: 'title' },
  { header: 'Status', accessorKey: 'status' },
  { header: 'Created', accessorKey: 'createdAt' }
];

export default function NotificationsPage() {
  const [search, setSearch] = useState('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const { data, isLoading, isError, error } = useQuery<{ notifications: NotificationItem[]; nextCursor: string | null }>({
    queryKey: ['notifications', cursor, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (search.trim()) params.set('q', search.trim());
      return apiFetch(`/api/notifications?${params.toString()}`);
    }
  });

  return (
    <PageShell title="Notifications">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-4">
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Notifications</h2>
              <p className="mt-1 text-sm text-slate-400">Search recent messages sent to users.</p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setCursors([null]); }}
              placeholder="Search user, title, or message"
              className="w-full max-w-sm rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
          {isError ? <p role="alert" className="py-6 text-sm text-rose-300">{error.message}</p> : isLoading ? (
            <div className="h-56 animate-pulse rounded-xl bg-slate-950/80" />
          ) : (
            <DataTable
              columns={columns as any}
              data={(data?.notifications || []).map((item) => ({
                ...item,
                id: item.id.slice(0, 10),
                status: <Badge label={item.status} variant={item.status === 'pending' ? 'warning' : item.status === 'sent' ? 'success' : 'danger'} />,
                createdAt: new Date(item.createdAt).toLocaleString()
              }))}
            />
          )}
          {!isLoading && !isError && data?.notifications.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No notifications match this search.</p>}
          <div className="mt-3"><CursorPagination page={cursors.length} hasPrevious={cursors.length > 1} hasNext={Boolean(data?.nextCursor)} isLoading={isLoading} resultCount={data?.notifications.length || 0} resultLabel="notifications" onPrevious={() => setCursors((items) => items.slice(0, -1))} onNext={() => { if (data?.nextCursor) setCursors((items) => [...items, data.nextCursor]); }} /></div>
        </div>
      </div>
    </PageShell>
  );
}
