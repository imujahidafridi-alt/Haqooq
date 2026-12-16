import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { ProposalSubmitModal } from './ProposalSubmitModal';
import { ReportModal } from '../shared/ReportModal';
import { getOpenCases, getLawyerBiddedCaseIds } from '../../services/marketplaceService';
import { LegalCase } from '../../types/models';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { CANONICAL_PRACTICE_AREAS, CITIES } from '../../constants/legalDomains';
import {
  Compass,
  Send,
  Clock,
  MapPin,
  AlertCircle,
  Check,
  Search,
  SlidersHorizontal,
  X,
  ArrowRight,
} from 'lucide-react';

const PAGE_SIZE = 9;

type SortOption = 'newest' | 'budget' | 'closing';

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'budget', label: 'Budget: high to low' },
  { value: 'closing', label: 'Closing soon' },
];

const selectClass =
  'h-10 w-full lg:w-auto px-3.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-slate-700 text-xs sm:text-sm font-semibold focus:border-[#1A365D] focus:ring-2 focus:ring-[#1A365D]/10 outline-none transition-all cursor-pointer';

const toMillis = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof (value as any).toMillis === 'function') return (value as any).toMillis();
  if (value && typeof (value as any).seconds === 'number') return (value as any).seconds * 1000;
  return null;
};

const timeAgo = (value?: number): string => {
  const ts = toMillis(value);
  if (!ts) return '';
  const minutes = Math.floor((Date.now() - ts) / 60000);
  if (minutes < 1) return 'Just posted';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

const closingLabel = (value?: number): string | null => {
  const ts = toMillis(value);
  if (!ts) return null;
  const hours = (ts - Date.now()) / 36e5;
  if (hours <= 0) return null;
  if (hours < 1) return `Closes in ${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 24) return `Closes in ${Math.round(hours)}h`;
  if (hours < 72) return `Closes in ${Math.round(hours / 24)}d`;
  return null;
};

const budgetOf = (item: LegalCase): number =>
  item.budgetAmount ?? item.budget ?? 0;

const budgetLabel = (item: LegalCase): string =>
  item.budgetType === 'fixed' && item.budgetAmount
    ? `PKR ${item.budgetAmount.toLocaleString()}`
    : 'Open to offers';

const courtLabel = (item: LegalCase): string | null => {
  switch (item.courtLevel) {
    case 'high_court':
      return 'High Court';
    case 'supreme_court':
      return 'Supreme Court';
    case 'district':
      return 'District Court';
    case 'tribunal':
      return 'Tribunal';
    default:
      return null;
  }
};

const CardSkeleton: React.FC = () => (
  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 animate-pulse">
    <div className="h-2.5 w-24 rounded-full bg-slate-100" />
    <div className="mt-3 h-4 w-4/5 rounded-full bg-slate-200" />
    <div className="mt-2 h-4 w-3/5 rounded-full bg-slate-100" />
    <div className="mt-4 h-3 w-2/5 rounded-full bg-slate-100" />
    <div className="mt-4 h-16 rounded-xl bg-slate-50" />
    <div className="mt-4 h-9 rounded-xl bg-slate-100" />
  </div>
);

export const CaseFeedView: React.FC = () => {
  const { user } = useAuthStore();
  const { setActiveTab, addToast } = useUiStore();

  const [cases, setCases] = useState<LegalCase[]>([]);
  const [biddedIds, setBiddedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedCursor, setFeedCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [onlyUnbidded, setOnlyUnbidded] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Modals
  const [proposalCase, setProposalCase] = useState<LegalCase | null>(null);
  const [reportCase, setReportCase] = useState<LegalCase | null>(null);
  const [briefCase, setBriefCase] = useState<LegalCase | null>(null);

  const isVerified = user?.status === 'verified';

  const loadFeed = async () => {
    setLoading(true);
    try {
      const [page, bids] = await Promise.all([
        getOpenCases(50),
        user ? getLawyerBiddedCaseIds(user.id) : Promise.resolve([]),
      ]);
      setCases(page.items);
      setFeedCursor(page.nextCursor);
      setBiddedIds(new Set(bids));
    } catch (e) {
      addToast('Could not load the case list.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeed();
  }, [user]);

  const loadMoreFeed = async () => {
    if (!feedCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getOpenCases(50, feedCursor);
      setCases((current) => [...current, ...page.items]);
      setFeedCursor(page.nextCursor);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not load more cases.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchQuery, selectedCategory, selectedCity, sortBy, onlyUnbidded]);

  const filteredCases = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();

    const result = cases.filter((item) => {
      if (
        selectedCategory !== 'All' &&
        !(item.category || '').toLowerCase().includes(selectedCategory.toLowerCase())
      ) {
        return false;
      }

      if (selectedCity !== 'All') {
        const target = selectedCity.toLowerCase();
        const city = (item.jurisdictionCity || item.city || '').toLowerCase();
        if (!city.includes(target)) return false;
      }

      if (onlyUnbidded && biddedIds.has(item.id)) return false;

      if (term) {
        const haystack = `${item.title || ''} ${item.description || ''} ${item.category || ''} ${
          item.jurisdictionCity || item.city || ''
        }`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }

      return true;
    });

    if (sortBy === 'budget') {
      result.sort((a, b) => budgetOf(b) - budgetOf(a));
    } else if (sortBy === 'closing') {
      result.sort((a, b) => {
        const aClose = toMillis(a.targetResponseAt) ?? Number.MAX_SAFE_INTEGER;
        const bClose = toMillis(b.targetResponseAt) ?? Number.MAX_SAFE_INTEGER;
        return aClose - bClose;
      });
    } else {
      result.sort(
        (a, b) => (toMillis(b.createdAt) ?? 0) - (toMillis(a.createdAt) ?? 0)
      );
    }

    return result;
  }, [cases, searchQuery, selectedCategory, selectedCity, sortBy, onlyUnbidded, biddedIds]);

  const visibleCases = filteredCases.slice(0, visibleCount);

  const activeFilterCount =
    (selectedCity !== 'All' ? 1 : 0) +
    (selectedCategory !== 'All' ? 1 : 0) +
    (onlyUnbidded ? 1 : 0);

  const hasActiveFilters =
    activeFilterCount > 0 || searchQuery.trim().length > 0 || sortBy !== 'newest';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setSelectedCity('All');
    setSortBy('newest');
    setOnlyUnbidded(false);
  };

  return (
    <div className="w-full space-y-5">
      {/* Verification notice */}
      {!isVerified && (
        <div className="bg-amber-50 border border-amber-200/90 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertCircle size={22} />
            </div>
            <div>
              <div className="font-semibold text-amber-900 text-sm">Verification pending</div>
              <div className="text-xs text-amber-700 mt-0.5">
                You can browse cases; proposals unlock after approval.
              </div>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setActiveTab('profile')}
            className="self-start sm:self-auto shrink-0"
          >
            Check status
          </Button>
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold text-[#1A365D] tracking-tight">Case Feed</h1>
      </div>

      {/* Sticky toolbar */}
      <div className="sticky top-0 z-20 border-b border-slate-200/80 bg-[#F8FAFC]/95 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cases"
              aria-label="Search cases"
              className="w-full h-10 pl-10 pr-9 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1A365D] focus:ring-2 focus:ring-[#1A365D]/10 outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((value) => !value)}
            className="xl:hidden inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-300 transition-all cursor-pointer shrink-0"
          >
            <SlidersHorizontal size={15} />
            <span>Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}</span>
          </button>
        </div>

        <div
          className={`${showFilters ? 'grid' : 'hidden'} xl:grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 mt-2.5`}
        >
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            aria-label="Filter by city"
            className={selectClass}
          >
            <option value="All">All cities</option>
            {CITIES.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter by practice area"
            className={selectClass}
          >
            <option value="All">All practice areas</option>
            {CANONICAL_PRACTICE_AREAS.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort cases"
            className={selectClass}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <label className="h-10 inline-flex items-center gap-2.5 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyUnbidded}
              onChange={(e) => setOnlyUnbidded(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#1A365D] focus:ring-[#1A365D]/20 cursor-pointer"
            />
            Hide cases I've bid on
          </label>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-slate-500">
            {loading
              ? 'Loading cases…'
              : `${filteredCases.length} ${filteredCases.length === 1 ? 'case' : 'cases'} found`}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-[#1A365D] hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Case list */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {Array.from({ length: 6 }).map((_, index) => (
            <CardSkeleton key={index} />
          ))}
        </div>
      ) : filteredCases.length === 0 ? (
        <EmptyState
          icon={<Compass size={36} />}
          title="No cases match your search"
          description="Adjust your search or filters."
          action={
            <Button variant="outline" onClick={resetFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {visibleCases.map((item) => {
              const hasBidded = biddedIds.has(item.id);
              const isUrgent = item.urgency === 'urgent';
              const city = item.jurisdictionCity || item.city || 'Pakistan';
              const court = courtLabel(item);
              const posted = timeAgo(item.createdAt);
              const closing = closingLabel(item.targetResponseAt);
              const description = item.description?.trim();

              return (
                <article
                  key={item.id}
                  className="group flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-md hover:border-slate-300 transition-all duration-200"
                >
                  <div className="flex-1 p-5 space-y-3">
                    {/* Category + urgency */}
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#8C6D3B] truncate">
                        {item.category}
                      </span>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {isUrgent && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                            <Clock size={12} />
                            Urgent
                          </span>
                        )}
                        {closing && (
                          <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                            {closing}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Title */}
                    <button
                      type="button"
                      onClick={() => setBriefCase(item)}
                      className="block w-full text-left cursor-pointer"
                    >
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug line-clamp-2 group-hover:text-[#1A365D] transition-colors">
                        {item.title}
                      </h3>
                    </button>

                    {/* Meta */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={13} className="text-slate-400" />
                        {city}
                      </span>
                      {posted && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>{posted}</span>
                        </>
                      )}
                      {court && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>{court}</span>
                        </>
                      )}
                    </div>

                    {/* Description */}
                    {description && <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">{description}</p>}

                    {/* Budget + details */}
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Budget
                        </div>
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {budgetLabel(item)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBriefCase(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A365D] hover:underline cursor-pointer shrink-0"
                      >
                        View details
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button type="button" onClick={() => setReportCase(item)} className="text-xs font-medium text-slate-500 hover:text-rose-700">Report case</button>
                    {hasBidded ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <Check size={15} />
                        Proposal sent
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        disabled={!isVerified}
                        onClick={() => setProposalCase(item)}
                        icon={<Send size={14} />}
                      >
                        {isVerified ? 'Send Proposal' : 'Verification pending'}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {(filteredCases.length > visibleCount || feedCursor) && (
            <div className="flex flex-col items-center gap-2 pt-2">
              <span className="text-xs text-slate-400">
                Showing {Math.min(visibleCount, filteredCases.length)} of {filteredCases.length}
                {feedCursor ? ' loaded' : ''}
              </span>
              {filteredCases.length > visibleCount ? (
                <Button variant="outline" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                  Show more
                </Button>
              ) : (
                <Button variant="outline" loading={loadingMore} onClick={loadMoreFeed}>
                  Load more cases
                </Button>
              )}
            </div>
          )}
        </>
      )}

      {reportCase && <ReportModal isOpen onClose={() => setReportCase(null)} entityId={reportCase.id} entityType="case" entityTitle={reportCase.title} />}

      {/* Proposal submit modal */}
      {proposalCase && (
        <ProposalSubmitModal
          isOpen={!!proposalCase}
          onClose={() => setProposalCase(null)}
          caseItem={proposalCase}
          onSuccess={loadFeed}
        />
      )}

      {/* Case details modal */}
      {briefCase && (
        <Modal
          isOpen={!!briefCase}
          onClose={() => setBriefCase(null)}
          title="Case details"
          maxWidth="640px"
        >
          <div className="space-y-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8C6D3B]">
                {briefCase.category}
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-1 leading-snug">
                {briefCase.title}
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-2">
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} className="text-slate-400" />
                  {briefCase.jurisdictionCity || briefCase.city || 'Pakistan'}
                </span>
                {courtLabel(briefCase) && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span>{courtLabel(briefCase)}</span>
                  </>
                )}
                {timeAgo(briefCase.createdAt) && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span>{timeAgo(briefCase.createdAt)}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Client's budget
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {budgetLabel(briefCase)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  To send
                </div>
                <div className="text-sm font-bold text-slate-900">1 credit</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                About this case
              </h4>
              <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50 border border-slate-200/80 p-4 rounded-xl">
                {briefCase.description?.trim() ||
                  'The client has not added more details yet.'}
              </div>
            </div>

            {!isVerified && (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-semibold">
                <AlertCircle size={16} className="shrink-0" />
                <span>You can send proposals once your account is verified.</span>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setBriefCase(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                disabled={!isVerified || biddedIds.has(briefCase.id)}
                onClick={() => {
                  const current = briefCase;
                  setBriefCase(null);
                  setProposalCase(current);
                }}
                icon={biddedIds.has(briefCase.id) ? <Check size={16} /> : <Send size={16} />}
              >
                {biddedIds.has(briefCase.id) ? 'Proposal sent' : 'Send Proposal'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};