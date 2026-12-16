"use client";

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { formatCurrency } from '@/utils/format';
import { Transaction } from '@/types';

const columns = [
  { header: 'Transaction ID', accessorKey: 'id' },
  { header: 'User', accessorKey: 'userId' },
  { header: 'Type', accessorKey: 'type' },
  { header: 'Amount', accessorKey: 'amount' },
  { header: 'Credit change', accessorKey: 'creditChange' },
  { header: 'Status', accessorKey: 'status' }
];

export default function FinancePage() {
  const [search, setSearch] = useState('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const { data, isLoading, isError, refetch } = useQuery<{ transactions: Transaction[]; nextCursor: string | null; total: number; revenue: number; pendingPurchases: number }>({
    queryKey: ['transactions', cursor],
    queryFn: async () => apiFetch(`/api/transactions${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
  });

  const filteredTransactions = useMemo(() => {
    if (!data) return [] as Transaction[];
    return data.transactions.filter((item) =>
      [item.id, item.userId, item.type, item.status, item.metadata ? JSON.stringify(item.metadata) : '']
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  }, [data, search]);

  return (
    <PageShell title="Financial operations">
      <div className="space-y-6">
        <Card title="Revenue analytics">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-3xl border border-slate-800 bg-slate-950/95 p-6">
              <p className="text-sm text-slate-400">Total transactions</p>
              <p className="mt-4 text-3xl font-semibold text-white">{data ? data.total : '—'}</p>
            </div>
            <div className="rounded-3xl border border-slate-800 bg-slate-950/95 p-6">
              <p className="text-sm text-slate-400">Completed credit purchase revenue</p>
              <p className="mt-4 text-3xl font-semibold text-white">{data ? formatCurrency(data.revenue) : '?'}</p>
            </div>
            <div className="rounded-3xl border border-slate-800 bg-slate-950/95 p-6">
              <p className="text-sm text-slate-400">Pending purchase requests</p>
              <p className="mt-4 text-3xl font-semibold text-white">{data ? data.pendingPurchases : '—'}</p>
            </div>
          </div>
        </Card>

        <div className="rounded-3xl border border-slate-800 bg-slate-900/95 p-6">
          <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-white">Transaction ledger</h2>
              <p className="mt-1 text-sm text-slate-400">Search applies to the current page.</p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search this page..."
              className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
          {isLoading ? (
            <div className="h-80 rounded-3xl bg-slate-950/80" />
          ) : isError ? (
            <p className="text-sm text-rose-300">Could not load financial data. <button onClick={() => refetch()} className="underline">Try again</button></p>
          ) : (
            <DataTable
              columns={columns as any}
              data={filteredTransactions.map((item) => ({
                ...item,
                amount: formatCurrency(item.amount),
                creditChange: (item as any).creditsAdded ? `+${(item as any).creditsAdded}` : (item as any).creditsDeducted ? `-${(item as any).creditsDeducted}` : '?'
              }))}
            />
          )}
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-400"><span>Page {cursors.length}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={cursors.length === 1 || isLoading} onClick={() => setCursors(items => items.slice(0, -1))}>Previous</Button><Button variant="outline" size="sm" disabled={!data?.nextCursor || isLoading} onClick={() => { if (data?.nextCursor) setCursors(items => [...items, data.nextCursor]); }}>Next</Button></div></div>
        </div>
      </div>
    </PageShell>
  );
}
