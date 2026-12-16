import React, { useCallback, useEffect, useState } from 'react';
import { Modal } from '../../components/common/Modal';
import { Button } from '../../components/common/Button';
import { Avatar } from '../../components/common/Avatar';
import { Badge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import {
  CaseProposalPageOptions,
  createProposalChat,
  getProposalsForCase,
  acceptProposal,
} from '../../services/caseService';
import { CaseProposal } from '../../types/models';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { AlertCircle, Check, ChevronDown, Eye, GitCompare, MessageSquare, RefreshCw, Search, Star } from 'lucide-react';
import { PublicProfileModal } from '../shared/PublicProfileModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  caseId: string;
  caseTitle: string;
}

type ProposalStatusFilter = NonNullable<CaseProposalPageOptions['status']>;
type ProposalSort = NonNullable<CaseProposalPageOptions['sort']>;
type ProposalItem = CaseProposal & {
  lawyerSummary?: {
    displayName?: string;
    photoURL?: string | null;
    city?: string;
    specialization?: string[];
    rating?: number;
    ratingCount?: number;
    isPremium?: boolean;
    bio?: string;
    professionalExperience?: string;
    education?: string;
    languages?: string[];
    courtLevels?: string[];
    consultationModes?: string[];
    status?: string;
  } | null;
};

const statusLabels: Record<ProposalStatusFilter, string> = {
  all: 'All proposals',
  pending: 'Awaiting review',
  accepted: 'Accepted',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

const formatDate = (value: number) => new Date(value).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const ProposalsModal: React.FC<Props> = ({ isOpen, onClose, caseId, caseTitle }) => {
  const { user } = useAuthStore();
  const { openChat, addToast } = useUiStore();
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [proposalToAccept, setProposalToAccept] = useState<ProposalItem | null>(null);
  const [selectedLawyerId, setSelectedLawyerId] = useState<string | null>(null);
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [sort, setSort] = useState<ProposalSort>('newest');
  const [status, setStatus] = useState<ProposalStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [minFee, setMinFee] = useState('');
  const [maxFee, setMaxFee] = useState('');
  const [minRating, setMinRating] = useState('');
  const [debouncedFilters, setDebouncedFilters] = useState({
    search: '',
    city: '',
    minFee: '',
    maxFee: '',
    minRating: '',
  });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextFilters = {
        search: search.trim(),
        city: city.trim(),
        minFee: minFee.trim(),
        maxFee: maxFee.trim(),
        minRating: minRating.trim(),
      };
      setDebouncedFilters((current) => Object.keys(nextFilters).every((key) =>
        current[key as keyof typeof nextFilters] === nextFilters[key as keyof typeof nextFilters]
      ) ? current : nextFilters);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, city, minFee, maxFee, minRating]);

  const pageOptions = useCallback((cursor?: string | null): CaseProposalPageOptions => ({
    sort,
    status,
    search: debouncedFilters.search,
    city: debouncedFilters.city,
    ...(debouncedFilters.minFee ? { minFee: Number(debouncedFilters.minFee) } : {}),
    ...(debouncedFilters.maxFee ? { maxFee: Number(debouncedFilters.maxFee) } : {}),
    ...(debouncedFilters.minRating ? { minRating: Number(debouncedFilters.minRating) } : {}),
    ...(cursor ? { cursor } : {}),
  }), [sort, status, debouncedFilters]);

  useEffect(() => {
    if (!isOpen || !caseId) return;
    let active = true;
    setLoading(true);
    setProposals([]);
    setNextCursor(null);

    setSelectedForCompare([]);
    getProposalsForCase(caseId, pageOptions())
      .then((page) => {
        if (!active) return;
        setProposals(page.items as ProposalItem[]);
        setNextCursor(page.nextCursor);
        setTotalCount(page.totalCount);
        setPendingCount(page.pendingCount);
      })
      .catch((error: unknown) => {
        if (active) addToast(error instanceof Error ? error.message : 'Could not load proposals for this case.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [isOpen, caseId, pageOptions, refreshKey, addToast]);

  const visibleProposals = proposals;

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getProposalsForCase(caseId, pageOptions(nextCursor));
      setProposals((current) => [...current, ...page.items as ProposalItem[]]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not load more proposals.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleAccept = async (proposal: ProposalItem) => {
    if (!user || proposal.status !== 'pending') return;
    setAcceptingId(proposal.id);
    try {
      const chatId = await acceptProposal(proposal.id, caseId, proposal.lawyerId, user.id, proposal.bidAmount);
      addToast(`Proposal accepted! ${proposal.lawyerSummary?.displayName || 'The advocate'} has been assigned.`, 'success');
      closeProposals();
      openChat(chatId, `Case: ${caseTitle}`);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Failed to accept proposal.', 'error');
      setAcceptingId(null);
    }
  };

  const handleAsk = async (proposal: ProposalItem) => {
    try {
      const chatId = await createProposalChat(caseId, proposal.id);
      closeProposals();
      openChat(chatId, `Proposal: ${proposal.lawyerSummary?.displayName || 'Advocate'}`);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not open proposal conversation.', 'error');
    }
  };

  const toggleComparison = (proposalId: string) => {
    setSelectedForCompare((selected) => {
      if (selected.includes(proposalId)) return selected.filter((id) => id !== proposalId);
      if (selected.length >= 3) {
        addToast('Compare up to three proposals at a time.', 'info');
        return selected;
      }
      return [...selected, proposalId];
    });
  };

  const comparedProposals = selectedForCompare
    .map((id) => proposals.find((proposal) => proposal.id === id))
    .filter((proposal): proposal is ProposalItem => Boolean(proposal));
  const closeProposals = () => {
    setProposalToAccept(null);
    setCompareOpen(false);
    onClose();
  };

  return (
    <>
    <Modal isOpen={isOpen} onClose={closeProposals} title={`Proposals for: ${caseTitle}`} maxWidth="820px">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-slate-600">
              {totalCount} proposal{totalCount === 1 ? '' : 's'} · {pendingCount} awaiting review
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setRefreshKey((key) => key + 1)} icon={<RefreshCw size={14} />}>
              Refresh
            </Button>
            <label className="relative min-w-44 flex-1 sm:flex-none">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search all proposals"
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#1A365D]"
              />
            </label>
            <label className="relative">
              <span className="sr-only">Sort proposals</span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as ProposalSort)}
                className="appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm text-slate-700 outline-none focus:border-[#1A365D]"
              >
                <option value="newest">Newest first</option>
                <option value="fee_low">Lowest fee</option>
                <option value="fee_high">Highest fee</option>
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input
            value={city}
            onChange={(event) => setCity(event.target.value)}
            placeholder="City"
            aria-label="Filter by city"
            className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#1A365D]"
          />
          <input
            type="number"
            min="0"
            value={minFee}
            onChange={(event) => setMinFee(event.target.value)}
            placeholder="Min fee"
            aria-label="Minimum fee in PKR"
            className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#1A365D]"
          />
          <input
            type="number"
            min="0"
            value={maxFee}
            onChange={(event) => setMaxFee(event.target.value)}
            placeholder="Max fee"
            aria-label="Maximum fee in PKR"
            className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#1A365D]"
          />
          <input
            type="number"
            min="0"
            max="5"
            step="0.1"
            value={minRating}
            onChange={(event) => setMinRating(event.target.value)}
            placeholder="Min rating"
            aria-label="Minimum rating"
            className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#1A365D]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(Object.keys(statusLabels) as ProposalStatusFilter[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatus(value)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                status === value ? 'bg-[#1A365D] text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {statusLabels[value]}
            </button>
          ))}
        </div>
          <Button
            variant="outline"
            size="sm"
            disabled={selectedForCompare.length < 2}
            onClick={() => setCompareOpen(true)}
            icon={<GitCompare size={14} />}
          >
            Compare ({selectedForCompare.length}/3)
          </Button>
        </div>

        {loading ? (
          <div className="py-12 text-center"><LoadingSpinner label="Loading proposals..." /></div>
        ) : visibleProposals.length === 0 ? (
          <EmptyState
            icon={<MessageSquare size={34} />}
            title={search || city || minFee || maxFee || minRating ? 'No matching proposals' : status === 'pending' ? 'No proposals awaiting review' : 'No proposals yet'}
            description={search || city || minFee || maxFee || minRating
              ? 'Adjust or clear your filters and try again.'
              : status === 'pending'
                ? 'There are no pending bids on this listing.'
                : 'Verified advocates’ proposals and their status history will appear here.'}
          />
        ) : (
          <div className="space-y-3">
            {visibleProposals.map((proposal) => {
              const lawyer = proposal.lawyerSummary;
              const isAccepting = acceptingId === proposal.id;
              const isSelectedForCompare = selectedForCompare.includes(proposal.id);
              return (
                <article key={proposal.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={lawyer?.displayName} imageUrl={lawyer?.photoURL} size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{lawyer?.displayName || 'Licensed Advocate'}</span>
                          {lawyer?.status === 'verified' && <Badge variant="success" size="sm">Verified</Badge>}
                          {lawyer?.isPremium && <Badge variant="secondary" size="sm">PRO</Badge>}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span>{lawyer?.city || 'Pakistan'}</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                            <Star size={12} fill="#D97706" />
                            {lawyer?.rating ? lawyer.rating.toFixed(1) : 'New'}
                            {lawyer?.ratingCount ? ` (${lawyer.ratingCount})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <div className="text-xl font-extrabold text-[#1A365D]">PKR {proposal.bidAmount.toLocaleString()}</div>
                      <Badge variant={proposal.status === 'accepted' ? 'success' : proposal.status === 'pending' ? 'warning' : 'neutral'} size="sm">
                        {statusLabels[proposal.status as ProposalStatusFilter] || proposal.status}
                      </Badge>
                    </div>
                  </div>

                  {lawyer?.specialization?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {lawyer.specialization.slice(0, 5).map((specialty) => (
                        <span key={specialty} className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-[#1A365D]">{specialty}</span>
                      ))}
                    </div>
                  ) : null}
                  {lawyer?.professionalExperience && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {lawyer.professionalExperience}
                    </p>
                  )}
                  {lawyer?.bio && <p className="text-sm leading-relaxed text-slate-600">{lawyer.bio}</p>}
                  <p className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700">{proposal.message}</p>
                  {!!proposal.revisionHistory?.length && (
                    <details className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                      <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                        Offer history ({proposal.revisionCount || proposal.revisionHistory.length} edits)
                      </summary>
                      <div className="mt-3 space-y-2">
                        {proposal.revisionHistory.slice().reverse().map((revision, index) => (
                          <div key={`${revision.updatedAt}-${index}`} className="rounded-lg bg-slate-50 p-3">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span className="font-bold text-slate-700">PKR {revision.bidAmount.toLocaleString()}</span>
                              <span className="text-slate-500">{formatDate(revision.updatedAt)}</span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{revision.message}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-xs text-slate-500">
                      Submitted {typeof proposal.createdAt === 'number' ? formatDate(proposal.createdAt) : 'date unavailable'}
                      {proposal.updatedAt ? ` · Edited ${formatDate(proposal.updatedAt)}` : ''}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant={isSelectedForCompare ? 'secondary' : 'outline'}
                        size="sm"
                        onClick={() => toggleComparison(proposal.id)}
                        icon={<GitCompare size={14} />}
                      >
                        {isSelectedForCompare ? 'Selected' : 'Compare'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedLawyerId(proposal.lawyerId)}
                        icon={<Eye size={14} />}
                      >
                        View profile
                      </Button>
                      {proposal.status === 'pending' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleAsk(proposal)}
                            icon={<MessageSquare size={14} />}
                          >
                            Ask about bid
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={isAccepting}
                            disabled={acceptingId !== null}
                            onClick={() => setProposalToAccept(proposal)}
                            icon={<Check size={16} />}
                          >
                            Accept
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {nextCursor && (
          <div className="flex justify-center border-t border-slate-100 pt-4">
            <Button variant="outline" loading={loadingMore} onClick={loadMore}>Load more proposals</Button>
          </div>
        )}
      </div>
    </Modal>
    <Modal
      isOpen={compareOpen}
      onClose={() => setCompareOpen(false)}
      title="Compare proposals"
      maxWidth="1080px"
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {comparedProposals.map((proposal) => {
          const lawyer = proposal.lawyerSummary;
          return (
            <article key={proposal.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={lawyer?.displayName} imageUrl={lawyer?.photoURL} size="sm" />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{lawyer?.displayName || 'Licensed Advocate'}</p>
                  <p className="text-xs text-slate-500">{lawyer?.city || 'Pakistan'}</p>
                </div>
              </div>
              <dl className="space-y-2 border-y border-slate-100 py-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-slate-500">Proposed fee</dt><dd className="font-bold text-[#1A365D]">PKR {proposal.bidAmount.toLocaleString()}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-slate-500">Rating</dt><dd>{lawyer?.rating ? `${lawyer.rating.toFixed(1)} (${lawyer.ratingCount || 0})` : 'New'}</dd></div>
                <div><dt className="text-slate-500">Practice areas</dt><dd className="mt-1 text-slate-800">{lawyer?.specialization?.join(', ') || 'Not listed'}</dd></div>
                <div><dt className="text-slate-500">Experience</dt><dd className="mt-1 line-clamp-3 text-slate-800">{lawyer?.professionalExperience || 'Not listed'}</dd></div>
              </dl>
              <p className="line-clamp-5 whitespace-pre-wrap text-sm text-slate-700">{proposal.message}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => { setCompareOpen(false); setSelectedLawyerId(proposal.lawyerId); }} icon={<Eye size={14} />}>
                  Profile
                </Button>
                {proposal.status === 'pending' && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => { setCompareOpen(false); void handleAsk(proposal); }} icon={<MessageSquare size={14} />}>
                      Ask
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => { setCompareOpen(false); setProposalToAccept(proposal); }} icon={<Check size={14} />}>
                      Accept
                    </Button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </Modal>
    <PublicProfileModal
      isOpen={Boolean(selectedLawyerId)}
      onClose={() => setSelectedLawyerId(null)}
      userId={selectedLawyerId}
      showConsultationAction={false}
    />
    <Modal
      isOpen={Boolean(proposalToAccept)}
      onClose={() => setProposalToAccept(null)}
      title="Confirm proposal acceptance"
      maxWidth="520px"
    >
      {proposalToAccept && (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <AlertCircle size={20} className="mt-0.5 shrink-0" />
            <p>Accepting assigns this advocate to the matter and starts the active case. Review the agreed fee and scope before proceeding.</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">{proposalToAccept.lawyerSummary?.displayName || 'Licensed Advocate'}</p>
                <p className="mt-1 text-xs text-slate-500">Proposal for {caseTitle}</p>
              </div>
              <p className="shrink-0 font-bold text-[#1A365D]">PKR {proposalToAccept.bidAmount.toLocaleString()}</p>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{proposalToAccept.message}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setProposalToAccept(null)}>Review more</Button>
            <Button
              variant="primary"
              loading={acceptingId === proposalToAccept.id}
              disabled={acceptingId !== null}
              onClick={() => void handleAccept(proposalToAccept)}
              icon={<Check size={15} />}
            >
              Confirm and hire
            </Button>
          </div>
        </div>
      )}
    </Modal>
    </>
  );
};
