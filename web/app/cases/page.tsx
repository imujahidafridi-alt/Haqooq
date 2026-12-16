"use client";

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, X } from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CursorPagination } from '@/components/ui/CursorPagination';
import { formatCurrency } from '@/utils/format';
import { LegalCase } from '@/types';
import toast from 'react-hot-toast';

type CaseAction = 'hide' | 'restore';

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
  const [selectedCase, setSelectedCase] = useState<LegalCase | null>(null);
  const [action, setAction] = useState<CaseAction | null>(null);
  const [reason, setReason] = useState('');
  const [isSpam, setIsSpam] = useState(false);
  const cursor = cursors[cursors.length - 1];
  const queryClient = useQueryClient();

  const caseAction = useMutation({
    mutationFn: (input: { caseId: string; action: CaseAction; reason: string; isSpam: boolean }) =>
      apiFetch('/api/cases', { method: 'PATCH', body: JSON.stringify(input) }),
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['audit_logs'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(variables.action === 'hide'
        ? `Case removed from the marketplace${result.creditsRefunded ? `; ${result.creditsRefunded} bid credit(s) refunded` : ''}.`
        : 'Case restored to the marketplace.');
      setSelectedCase(null);
      setAction(null);
      setReason('');
      setIsSpam(false);
    },
    onError: (error: Error) => toast.error(error.message || 'Could not update this case.')
  });

  const { data, isLoading, isError, refetch } = useQuery<{ cases: LegalCase[]; nextCursor: string | null }>({
    queryKey: ['cases', cursor, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (search.trim()) params.set('q', search.trim());
      return apiFetch(`/api/cases?${params.toString()}`);
    }
  });

  const openAction = (item: LegalCase, nextAction: CaseAction) => {
    setSelectedCase(item);
    setAction(nextAction);
    setReason('');
    setIsSpam(false);
  };

  const submitAction = () => {
    if (!selectedCase || !action) return;
    if (reason.trim().length < 10) {
      toast.error('Add a reason with at least 10 characters.');
      return;
    }
    caseAction.mutate({ caseId: selectedCase.id, action, reason: reason.trim(), isSpam: action === 'hide' && isSpam });
  };

  return (
    <PageShell title="Cases">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-4">
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">All cases</h2>
              <p className="mt-1 text-sm text-slate-400">Review case details and manage marketplace visibility.</p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setCursors([null]); }}
              placeholder="Search cases"
              aria-label="Search cases"
              className="w-full max-w-sm rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
          {isLoading ? (
            <div className="h-56 animate-pulse rounded-xl bg-slate-950/80" />
          ) : isError ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-rose-900/60 bg-rose-950/30 p-4 text-sm text-rose-200">
              <span>Cases could not be loaded.</span><Button variant="outline" size="sm" onClick={() => void refetch()}>Try again</Button>
            </div>
          ) : (
            <DataTable
              columns={columns as any}
              data={(data?.cases || []).map((item) => ({
                ...item,
                status: <Badge label={item.status} variant={item.status === 'open' ? 'info' : item.status === 'active' ? 'success' : item.status === 'hidden' ? 'warning' : 'default'} />,
                budget: item.budget ? formatCurrency(item.budget) : '—',
                actions: <div className="flex min-w-max items-center gap-1.5">
                  <Button variant="outline" size="sm" aria-label={`View ${item.title}`} onClick={() => { setSelectedCase(item); setAction(null); }}><Eye size={14} />View</Button>
                  {item.status === 'open' && <Button variant="danger" size="sm" disabled={caseAction.isPending} onClick={() => openAction(item, 'hide')}>Remove</Button>}
                  {item.status === 'hidden' && <Button variant="secondary" size="sm" disabled={caseAction.isPending} onClick={() => openAction(item, 'restore')}>Restore</Button>}
                </div>
              }))}
            />
          )}
          {!isLoading && !isError && (data?.cases?.length || 0) === 0 && <p className="py-8 text-center text-sm text-slate-400">No cases match this search.</p>}
          {!isError && <CursorPagination
            page={cursors.length}
            hasPrevious={cursors.length > 1}
            hasNext={Boolean(data?.nextCursor)}
            isLoading={isLoading}
            resultCount={data?.cases.length || 0}
            resultLabel="cases"
            onPrevious={() => setCursors((items) => items.slice(0, -1))}
            onNext={() => { if (data?.nextCursor) setCursors((items) => [...items, data.nextCursor]); }}
          />}
        </div>
      </div>

      {selectedCase && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3" onMouseDown={(event) => { if (event.target === event.currentTarget && !caseAction.isPending) { setSelectedCase(null); setAction(null); } }}>
        <section role="dialog" aria-modal="true" aria-labelledby="case-dialog-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
          <header className="sticky top-0 flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900 p-4">
            <div className="min-w-0"><h2 id="case-dialog-title" className="text-lg font-semibold text-white">{action === 'hide' ? 'Remove case from marketplace' : action === 'restore' ? 'Restore case' : 'Case details'}</h2><p className="mt-1 text-sm text-slate-400">{selectedCase.title}</p></div>
            <button type="button" aria-label="Close case details" disabled={caseAction.isPending} onClick={() => { setSelectedCase(null); setAction(null); }} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"><X size={18} /></button>
          </header>
          <div className="space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"><p className="text-xs text-slate-500">Client</p><p className="mt-1 text-sm font-medium text-slate-100">{selectedCase.clientName || 'Not provided'}</p></div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"><p className="text-xs text-slate-500">Category and status</p><p className="mt-1 text-sm font-medium text-slate-100">{selectedCase.category || 'Not provided'} · {selectedCase.status}</p></div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"><p className="text-xs text-slate-500">Budget</p><p className="mt-1 text-sm font-medium text-slate-100">{selectedCase.budget ? formatCurrency(selectedCase.budget) : 'Not provided'}</p></div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"><p className="text-xs text-slate-500">Created</p><p className="mt-1 text-sm font-medium text-slate-100">{selectedCase.createdAt ? new Date(selectedCase.createdAt).toLocaleString() : 'Date unavailable'}</p></div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Description</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">{selectedCase.description || 'No description provided.'}</p></div>

            {action && <div className="space-y-3 rounded-lg border border-amber-800/60 bg-amber-950/20 p-3">
              <p className="text-sm text-amber-100">{action === 'hide' ? 'This removes the case from the public marketplace. The case record stays available to admins.' : 'This returns the case to the marketplace as open.'}</p>
              {action === 'hide' && <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={isSpam} onChange={(event) => setIsSpam(event.target.checked)} className="mt-1 accent-amber-500" /><span>Mark as spam. Refund one bidding credit for every affected bid.</span></label>}
              <label htmlFor="case-action-reason" className="block text-xs font-medium text-slate-300">Reason (at least 10 characters)</label>
              <textarea id="case-action-reason" rows={3} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" placeholder={action === 'hide' ? 'Explain why the case is being removed' : 'Explain why the case is being restored'} />
            </div>}
          </div>
          <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-800 p-4">
            {action ? <>
              <Button variant="outline" size="sm" disabled={caseAction.isPending} onClick={() => setAction(null)}>Cancel</Button>
              <Button variant={action === 'hide' ? 'danger' : 'primary'} size="sm" isLoading={caseAction.isPending} disabled={reason.trim().length < 10} onClick={submitAction}>{action === 'hide' ? 'Confirm removal' : 'Confirm restore'}</Button>
            </> : <>
              {selectedCase.status === 'open' && <Button variant="danger" size="sm" onClick={() => openAction(selectedCase, 'hide')}>Remove from marketplace</Button>}
              {selectedCase.status === 'hidden' && <Button variant="secondary" size="sm" onClick={() => openAction(selectedCase, 'restore')}>Restore to marketplace</Button>}
              <Button variant="outline" size="sm" onClick={() => setSelectedCase(null)}>Close</Button>
            </>}
          </footer>
        </section>
      </div>}
    </PageShell>
  );
}
