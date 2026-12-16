"use client";

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { formatCurrency } from '@/utils/format';
import { LegalCase } from '@/types';
import toast from 'react-hot-toast';
import { CursorPagination } from '@/components/ui/CursorPagination';

const columns = [
  { header: 'Title', accessorKey: 'title' },
  { header: 'Client', accessorKey: 'clientName' },
  { header: 'Category', accessorKey: 'category' },
  { header: 'Status', accessorKey: 'status' },
  { header: 'Budget', accessorKey: 'budget' },
  { header: 'Actions', accessorKey: 'actions' }
];

export default function CasesPage() {
  const [search, setSearch] = useState('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const queryClient = useQueryClient();
  const restore = useMutation({ mutationFn: ({ caseId, reason }: { caseId: string; reason: string }) => apiFetch('/api/cases', { method: 'PATCH', body: JSON.stringify({ caseId, reason }) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['cases'] }); toast.success('Case restored.'); }, onError: (error: Error) => toast.error(error.message) });
  const { data, isLoading } = useQuery<{ cases: LegalCase[]; nextCursor: string | null }>({
    queryKey: ['cases', cursor, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (search.trim()) params.set('q', search.trim());
      return apiFetch(`/api/cases?${params.toString()}`);
    }
  });

  return (
    <PageShell title="Cases">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-4">
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">All cases</h2>
              <p className="mt-1 text-sm text-slate-400">Search by case, client, category, or status.</p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setCursors([null]); }}
              placeholder="Search all cases"
              className="w-full max-w-sm rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
          {isLoading ? (
            <div className="h-56 animate-pulse rounded-xl bg-slate-950/80" />
          ) : (
            <DataTable
              columns={columns as any}
              data={(data?.cases || []).map((item) => ({
                ...item,
                status: <Badge label={item.status} variant={item.status === 'open' ? 'info' : item.status === 'active' ? 'success' : 'default'} />,
                budget: item.budget ? formatCurrency(item.budget) : '—',
                actions: item.status === 'hidden' ? <button className="text-sm font-medium text-brand-400 hover:underline" disabled={restore.isPending} onClick={() => { const reason = window.prompt('Reason for restoring this case:'); if (reason?.trim()) restore.mutate({ caseId: item.id, reason: reason.trim() }); }}>Restore</button> : null
              }))}
            />
          )}
          {!isLoading && (data?.cases?.length || 0) === 0 && <p className="py-8 text-center text-sm text-slate-400">No cases match this search.</p>}
          <CursorPagination
            page={cursors.length}
            hasPrevious={cursors.length > 1}
            hasNext={Boolean(data?.nextCursor)}
            isLoading={isLoading}
            resultCount={data?.cases.length || 0}
            resultLabel="cases"
            onPrevious={() => setCursors((items) => items.slice(0, -1))}
            onNext={() => { if (data?.nextCursor) setCursors((items) => [...items, data.nextCursor]); }}
          />
        </div>
      </div>
    </PageShell>
  );
}
