import React, { useState, useEffect, useCallback } from 'react';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { Avatar } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PublicProfileModal } from '../shared/PublicProfileModal';
import { searchService, SearchFilters } from '../../services/searchService';
import { PublicLawyerProfile } from '../../types/models';
import { useAuthStore } from '../../store/authStore';
import { CITIES } from '../../constants/legalDomains';
import {
  Search,
  Star,
  MapPin,
  ChevronRight,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';

const CATEGORIES = [
  'All',
  'Corporate Law',
  'Criminal Law',
  'Family Law',
  'Property / Real Estate Law',
  'Civil Litigation',
  'Labor & Employment',
];

interface Props {
  onStartChat?: (chatId: string, chatTitle: string) => void;
}

export const SearchAdvocatesView: React.FC<Props> = ({ onStartChat }) => {
  const { user } = useAuthStore();
  const [searchInput, setSearchInput] = useState('');
  const [category, setCategory] = useState('All');
  const [city, setCity] = useState('All Cities');
  const [sortBy, setSortBy] = useState<'recommended' | 'rating'>('recommended');

  const [advocates, setAdvocates] = useState<PublicLawyerProfile[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [selectedLawyerId, setSelectedLawyerId] = useState<string | null>(null);

  // Debounced search trigger
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 350);
    return () => clearTimeout(handler);
  }, [searchInput]);

  const fetchAdvocates = useCallback(
    async (currentPage: number, append = false) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }

      try {
        const filters: SearchFilters = {
          query: debouncedQuery,
          city: city === 'All Cities' ? undefined : city,
          specialization: category === 'All' ? undefined : category,
          sortBy,
          page: currentPage,
          pageSize: 12,
        };

        const result = await searchService.searchAdvocatesPaginated(filters);

        if (append) {
          setAdvocates((prev) => {
            const existingIds = new Set(prev.map((a) => a.id));
            const fresh = result.advocates.filter((a: PublicLawyerProfile) => !existingIds.has(a.id));
            return [...prev, ...fresh];
          });
        } else {
          setAdvocates(result.advocates);
        }

        setTotalCount(result.totalCount);
        setHasMore(result.hasMore);
        setPage(currentPage);
      } catch (err) {
        console.error('Failed to search advocates:', err);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [debouncedQuery, category, city, sortBy]
  );

  useEffect(() => {
    if (user?.role !== 'lawyer') fetchAdvocates(0, false);
  }, [fetchAdvocates, user?.role]);

  const handleLoadMore = () => {
    if (!isLoading && !isLoadingMore && hasMore) {
      fetchAdvocates(page + 1, true);
    }
  };

  if (user?.role === 'lawyer') return null;

  return (
    <div className="w-full space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#1A365D] tracking-tight">Find a lawyer</h1>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <Input
              label="Name or legal issue"
              placeholder="Search advocates..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              icon={<Search size={18} />}
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={13} className="text-slate-400" /> City
              </span>
            </label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 text-slate-900 text-sm font-medium focus:bg-white focus:border-[#1A365D] focus:ring-3 focus:ring-[#1A365D]/10 transition-all outline-none shadow-xs"
            >
              <option value="All Cities">All cities</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal size={13} className="text-slate-400" /> Sort
              </span>
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'recommended' | 'rating')}
              className="w-full h-11 bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 text-slate-900 text-sm font-medium focus:bg-white focus:border-[#1A365D] focus:ring-3 focus:ring-[#1A365D]/10 transition-all outline-none shadow-xs"
            >
              <option value="recommended">Recommended</option>
              <option value="rating">Highest rated</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
          <span className="text-xs font-semibold text-slate-600">Practice area</span>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {CATEGORIES.map((cat) => {
              const isSelected = category === cat;
              return (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  aria-pressed={isSelected}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] ${
                    isSelected
                      ? 'bg-[#1A365D] text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="text-sm font-medium text-slate-600">
        {totalCount} {totalCount === 1 ? 'lawyer' : 'lawyers'}
      </div>

      {/* Advocates Grid */}
      {isLoading ? (
        <div className="flex justify-center items-center py-16 bg-white rounded-xl border border-slate-200">
          <LoadingSpinner size="lg" label="Searching..." />
        </div>
      ) : advocates.length === 0 ? (
        <EmptyState
          title="No lawyers found"
          description="Adjust your search or filters."
          icon={<Search size={36} />}
          action={{
            label: 'Clear filters',
            onClick: () => {
              setSearchInput('');
              setCategory('All');
              setCity('All Cities');
              setSortBy('recommended');
            },
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {advocates.map((advocate) => (
            <article
              key={advocate.id}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5"
            >
              {advocate.isPremium && (
                <div className="mb-3 inline-flex w-fit items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  <Star size={10} className="fill-amber-500 text-amber-500" />
                  <span>Premium</span>
                </div>
              )}

              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <Avatar src={advocate.photoURL} name={advocate.displayName} size="lg" />

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-semibold text-slate-900">
                      {advocate.displayName}
                    </h3>

                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin size={13} className="text-slate-400 shrink-0" />
                      <span>{advocate.city}</span>
                    </div>

                    <div className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700">
                      <Star size={12} className="fill-amber-500 text-amber-500" />
                      <span>{advocate.rating > 0 ? advocate.rating.toFixed(1) : 'New'}</span>
                      <span className="text-slate-400">({advocate.ratingCount})</span>
                    </div>
                  </div>
                </div>

                {advocate.bio && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-500">{advocate.bio}</p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {advocate.specialization.slice(0, 3).map((spec) => (
                    <span
                      key={spec}
                      className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700"
                    >
                      {spec}
                    </span>
                  ))}
                  {advocate.specialization.length > 3 && (
                    <span className="text-xs text-slate-400 self-center pl-1 font-medium">
                      +{advocate.specialization.length - 3} more
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <ShieldCheck size={13} />
                  <span>Verified</span>
                </span>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setSelectedLawyerId(advocate.id)}
                  className="group-hover:bg-[#234574]"
                >
                  <span>View profile</span>
                  <ChevronRight size={14} />
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pagination Load More */}
      {hasMore && !isLoading && (
        <div className="flex justify-center py-6">
          <Button
            variant="outline"
            onClick={handleLoadMore}
            loading={isLoadingMore}
          >
            Load more
          </Button>
        </div>
      )}

      {/* Public Profile Modal */}
      {selectedLawyerId && (
        <PublicProfileModal
          isOpen={!!selectedLawyerId}
          onClose={() => setSelectedLawyerId(null)}
          userId={selectedLawyerId}
          onStartChat={onStartChat}
        />
      )}
    </div>
  );
};
