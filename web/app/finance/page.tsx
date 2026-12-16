"use client";

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { CursorPagination } from '@/components/ui/CursorPagination';
import { Badge } from '@/components/ui/Badge';
import { Transaction } from '@/types';
import { formatCurrency } from '@/utils/format';

const columns = [
  { header: 'Reference', accessorKey: 'idShort' },
  { header: 'User', accessorKey: 'userShort' },
  { header: 'Type', accessorKey: 'type' },
  { header: 'Amount', accessorKey: 'amount' },
  { header: 'Credit change', accessorKey: 'creditChange' },
  { header: 'Status', accessorKey: 'statusBadge' },
  { header: 'Date', accessorKey: 'created' },
];

export default function FinancePage() {
  const [search, setSearch] = useState('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const { data, isLoading, isError, refetch } = useQuery<{ transactions: Transaction[]; nextCursor: string | null; total: number; revenue: number; pendingPurchases: number }>({
    queryKey: ['transactions', cursor, search],
    queryFn: () => { const params = new URLSearchParams(); if (cursor) params.set('cursor', cursor); if (search.trim()) params.set('q', search.trim()); return apiFetch(`/api/transactions?${params.toString()}`); },
  });

  return (
    <PageShell title="Transactions">
      <div className="space-y-4">
        <section className="grid gap-3 sm:grid-cols-3" aria-label="Payment summary">
          {[
            { label: 'All transactions', value: data?.total },
            { label: 'Credit sales', value: data ? formatCurrency(data.revenue) : undefined },
            { label: 'Credit requests waiting', value: data?.pendingPurchases },
          ].map((item) => <div key={item.label} className="rounded-xl border border-slate-800 bg-slate-900 p-3"><p className="text-xs text-slate-400">{item.label}</p><p className="mt-1 text-xl font-semibold text-white">{item.value ?? '—'}</p></div>)}
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-base font-semibold text-white">Transaction history</h2><p className="text-xs text-slate-400">Search across all transactions.</p></div>
            <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setCursors([null]); }} placeholder="Search reference, user, or type" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none sm:max-w-sm" />
          </div>
          {isLoading ? <div className="h-48 animate-pulse rounded-lg bg-slate-950" /> : isError ? <p role="alert" className="py-6 text-sm text-rose-300">Could not load transactions. <button className="underline" onClick={() => void refetch()}>Try again</button></p> : <DataTable columns={columns as any} data={(data?.transactions || []).map((item) => ({
            ...item,
            idShort: item.id.slice(0, 10),
            userShort: item.userId ? item.userId.slice(0, 10) : '—',
            amount: formatCurrency(item.amount),
            creditChange: (item as any).creditsAdded ? `+${(item as any).creditsAdded}` : (item as any).creditsDeducted ? `-${(item as any).creditsDeducted}` : '—',
            statusBadge: <Badge label={item.status || 'Unknown'} variant={item.status === 'completed' ? 'success' : item.status === 'pending' ? 'warning' : 'default'} />,
            created: item.timestamp ? new Date(item.timestamp as any).toLocaleString() : '—',
          }))} />}
          {!isLoading && !isError && !data?.transactions.length && <p className="py-6 text-center text-sm text-slate-400">No transactions match this search.</p>}
          <div className="mt-3"><CursorPagination page={cursors.length} hasPrevious={cursors.length > 1} hasNext={Boolean(data?.nextCursor)} isLoading={isLoading} resultCount={data?.transactions.length || 0} resultLabel="transactions" onPrevious={() => setCursors((items) => items.slice(0, -1))} onNext={() => { if (data?.nextCursor) setCursors((items) => [...items, data.nextCursor]); }} /></div>
        </section>
      </div>
    </PageShell>
  );
}
