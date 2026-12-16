"use client";

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import toast from 'react-hot-toast';
import { CursorPagination } from '@/components/ui/CursorPagination';

interface CaseDispute {
  id: string;
  title: string;
  clientId: string;
  assignedLawyerId?: string;
  status: string;
  resolution?: {
    requestedBy?: string;
    requestedAt?: number;
    reason?: string;
    respondedAt?: number;
    disputeReason?: string;
  };
}

interface DecisionForm {
  item: CaseDispute;
  decision: 'resolve' | 'return';
}

const formatDate = (timestamp?: number) => (
  typeof timestamp === 'number' && Number.isFinite(timestamp)
    ? new Date(timestamp).toLocaleString()
    : 'Date unavailable'
);

export default function CaseDisputesPage() {
  const [decisionForm, setDecisionForm] = useState<DecisionForm | null>(null);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const queryClient = useQueryClient();
  const disputes = useQuery<{ disputes: CaseDispute[]; nextCursor: string | null }>({
    queryKey: ['case-disputes', cursor, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (search.trim()) params.set('q', search.trim());
      return apiFetch(`/api/case-disputes?${params.toString()}`);
    },
  });
  const decide = useMutation({
    mutationFn: (input: { caseId: string; decision: DecisionForm['decision']; reason: string }) =>
      apiFetch('/api/case-disputes', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['case-disputes'] }),
        queryClient.invalidateQueries({ queryKey: ['cases'] }),
      ]);
      setDecisionForm(null);
      setReason('');
      toast.success('Dispute decision saved.');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const submitDecision = () => {
    if (!decisionForm || reason.trim().length < 10) {
      toast.error('Enter a decision reason of at least 10 characters.');
      return;
    }
    decide.mutate({
      caseId: decisionForm.item.id,
      decision: decisionForm.decision,
      reason: reason.trim(),
    });
  };

  return (
    <PageShell title="Resolution disputes">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/95 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Cases awaiting review</h2>
              <p className="mt-1 text-sm text-slate-400">Read both sides and record your decision.</p>
            </div>
          </div>
          <input aria-label="Search cases awaiting review" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setCursors([null]); }} placeholder="Search case, client, lawyer, or reason" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none sm:max-w-sm" />
        </div>

        {disputes.isLoading ? (
          <div className="h-48 animate-pulse rounded-3xl bg-slate-900" />
        ) : disputes.isError ? (
          <div className="rounded-2xl border border-rose-900/60 bg-rose-950/30 p-5 text-sm text-rose-200">
            Could not load resolution disputes. {disputes.error.message}
            <button type="button" className="ml-2 underline" onClick={() => void disputes.refetch()}>Retry</button>
          </div>
        ) : disputes.data?.disputes.length ? (
          disputes.data.disputes.map((item) => (
            <article key={item.id} className="rounded-xl border border-slate-800 bg-slate-900/95 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">Needs review</p>
                  <h3 className="mt-2 text-lg font-semibold text-white">{item.title || 'Untitled matter'}</h3>
                  <p className="mt-1 text-xs text-slate-500">Reference: {item.id}</p>
                </div>
                <p className="text-xs text-slate-400">Disputed {formatDate(item.resolution?.respondedAt)}</p>
              </div>
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Resolution request</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-200">{item.resolution?.reason || 'No request reason recorded.'}</p>
                  <p className="mt-2 text-xs text-slate-500">Requested {formatDate(item.resolution?.requestedAt)}</p>
                </div>
                <div className="rounded-2xl border border-amber-900/50 bg-amber-950/10 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">Dispute reason</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-200">{item.resolution?.disputeReason || 'No dispute reason recorded.'}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-500">
                <span>Client: {item.clientId}</span>
                {item.assignedLawyerId && <span>Lawyer: {item.assignedLawyerId}</span>}
              </div>
              <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => { setDecisionForm({ item, decision: 'resolve' }); setReason(''); }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  <CheckCircle2 className="h-4 w-4" /> Mark resolved
                </button>
                <button
                  type="button"
                  onClick={() => { setDecisionForm({ item, decision: 'return' }); setReason(''); }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" /> Return to active work
                </button>
              </div>
            </article>
          ))
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-8 text-center text-sm text-slate-400">No cases match this search.</div>
        )}
        <CursorPagination page={cursors.length} hasPrevious={cursors.length > 1} hasNext={Boolean(disputes.data?.nextCursor)} isLoading={disputes.isLoading} resultCount={disputes.data?.disputes.length || 0} resultLabel="cases" onPrevious={() => setCursors((items) => items.slice(0, -1))} onNext={() => { if (disputes.data?.nextCursor) setCursors((items) => [...items, disputes.data.nextCursor]); }} />
      </div>

      {decisionForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="decision-title" className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h2 id="decision-title" className="text-lg font-semibold text-white">
              {decisionForm.decision === 'resolve' ? 'Mark matter resolved' : 'Return matter to active work'}
            </h2>
            <p className="mt-2 text-sm text-slate-400">{decisionForm.item.title}</p>
            <label htmlFor="decision-reason" className="mt-5 block text-sm font-medium text-slate-200">Decision reason</label>
            <textarea
              id="decision-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={2000}
              rows={5}
              placeholder="Record the basis for this decision (10-2,000 characters)."
              className="mt-2 w-full resize-y rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" disabled={decide.isPending} onClick={() => setDecisionForm(null)} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800">
                Cancel
              </button>
              <button type="button" disabled={decide.isPending || reason.trim().length < 10} onClick={submitDecision} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {decide.isPending ? 'Saving...' : 'Save decision'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
