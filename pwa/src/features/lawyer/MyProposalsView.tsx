import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileText, Pencil, RotateCw, Send, XCircle } from 'lucide-react';
import { Avatar } from '../../components/common/Avatar';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { Modal } from '../../components/common/Modal';
import { useUiStore } from '../../store/uiStore';
import { getMyProposals, LawyerProposalPage, updateProposal } from '../../services/caseService';

type LawyerProposal = LawyerProposalPage['items'][number];
type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';
type StatusFilter = 'all' | ProposalStatus;

const statusLabels: Record<ProposalStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

const formatDate = (value: number) => new Date(value).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const MyProposalsView: React.FC = () => {
  const { addToast } = useUiStore();
  const [items, setItems] = useState<LawyerProposal[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [editing, setEditing] = useState<LawyerProposal | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [message, setMessage] = useState('');

  const loadFirstPage = async () => {
    setLoading(true);
    try {
      const page = await getMyProposals();
      setItems(page.items);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not load your proposals.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFirstPage();
  }, []);

  const visibleItems = useMemo(
    () => filter === 'all' ? items : items.filter((item) => item.status === filter),
    [filter, items]
  );

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getMyProposals(nextCursor);
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not load more proposals.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const openEditor = (proposal: LawyerProposal) => {
    setEditing(proposal);
    setBidAmount(String(proposal.bidAmount));
    setMessage(proposal.message);
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const amount = Number(bidAmount);
    if (!Number.isFinite(amount) || amount <= 0 || !message.trim()) {
      addToast('Enter a valid fee and proposal message.', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateProposal(editing.id, 'edit', { bidAmount: amount, message: message.trim() });
      setItems((current) => current.map((item) => item.id === editing.id
        ? { ...item, bidAmount: amount, message: message.trim(), updatedAt: Date.now() }
        : item));
      setEditing(null);
      addToast('Proposal updated. No additional credit was charged.', 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not update this proposal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const withdraw = async (proposal: LawyerProposal) => {
    const confirmed = window.confirm(
      'Withdraw this proposal? Its 1-credit submission cost is not refunded. If you submit again later, another credit will be charged.'
    );
    if (!confirmed) return;
    setSaving(true);
    try {
      await updateProposal(proposal.id, 'withdraw');
      setItems((current) => current.map((item) => item.id === proposal.id
        ? { ...item, status: 'withdrawn' }
        : item));
      addToast('Proposal withdrawn. The submission credit was not refunded.', 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not withdraw this proposal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-[#1A365D]">My Proposals</h1>
        <Button type="button" variant="outline" onClick={() => void loadFirstPage()} icon={<RotateCw size={15} />}>Refresh</Button>
      </header>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {([
          ['all', 'All'],
          ['pending', 'Pending'],
          ['accepted', 'Accepted'],
          ['rejected', 'Not selected'],
          ['withdrawn', 'Withdrawn'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold ${
              filter === value ? 'bg-[#1A365D] text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 text-center"><LoadingSpinner label="Loading your proposal history..." /></div>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={<FileText size={34} />}
          title={filter === 'all' ? 'No proposals sent yet' : `No ${statusLabels[filter as ProposalStatus].toLowerCase()} proposals`}
        />
      ) : (
        <div className="space-y-3">
          {visibleItems.map((proposal) => {
            const caseIsOpen = proposal.caseSummary?.status === 'open' || proposal.caseSummary?.status === 'paused';
            const canManage = proposal.status === 'pending' && caseIsOpen;
            return (
              <article key={proposal.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={proposal.caseSummary?.title || 'Legal matter'} size="md" />
                    <div className="min-w-0">
                      <h2 className="font-bold text-slate-900">{proposal.caseSummary?.title || 'Legal matter unavailable'}</h2>
                      <p className="mt-1 text-xs text-slate-500">
                        {[proposal.caseSummary?.category, proposal.caseSummary?.city].filter(Boolean).join(' · ') || 'Matter details unavailable'}
                      </p>
                      <p className="mt-2 text-sm text-slate-600">
                        Submitted {typeof proposal.createdAt === 'number' ? formatDate(proposal.createdAt) : 'date unavailable'}
                        {proposal.updatedAt ? ` · Edited ${formatDate(proposal.updatedAt)}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <span className="text-lg font-extrabold text-[#1A365D]">PKR {proposal.bidAmount.toLocaleString()}</span>
                    <Badge variant={proposal.status === 'accepted' ? 'success' : proposal.status === 'pending' ? 'warning' : 'neutral'} size="sm">
                      {statusLabels[proposal.status as ProposalStatus] || proposal.status}
                    </Badge>
                  </div>
                </div>

                <p className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700">{proposal.message}</p>
                {proposal.status === 'withdrawn' && (
                  <p className="mt-3 flex items-start gap-2 text-xs text-amber-800">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    The original submission credit was not refunded. A new submission costs one credit.
                  </p>
                )}
                {canManage && (
                  <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    <Button variant="outline" size="sm" onClick={() => openEditor(proposal)} icon={<Pencil size={14} />}>Edit</Button>
                    <Button variant="danger" size="sm" disabled={saving} onClick={() => void withdraw(proposal)} icon={<XCircle size={14} />}>Withdraw</Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {nextCursor && (
        <div className="flex justify-center border-t border-slate-100 pt-4">
          <Button variant="outline" loading={loadingMore} onClick={() => void loadMore()} icon={<Send size={14} />}>Load more</Button>
        </div>
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title="Edit pending proposal" maxWidth="560px">
        <form onSubmit={saveEdit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Proposed fee (PKR)</span>
            <input
              type="number"
              min="1"
              max="100000000"
              step="1"
              required
              value={bidAmount}
              onChange={(event) => setBidAmount(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#1A365D]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Proposal message</span>
            <textarea
              required
              minLength={15}
              maxLength={2000}
              rows={5}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              className="w-full resize-y rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#1A365D]"
            />
          </label>
          <p className="text-xs text-slate-500">Editing a pending proposal does not cost another credit.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
