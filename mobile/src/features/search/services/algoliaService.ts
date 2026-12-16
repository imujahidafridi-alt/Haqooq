import { PublicLawyerProfile } from '../../../types/models';
import { searchFiltersSchema } from '../../../types/schemas';
import { searchPublicAdvocates } from '../../../services/publicProfileService';

export interface SearchFilters {
  query: string;
  category: string;
  city: string;
  sortBy: 'recommended' | 'rating';
  page?: number;
  pageSize?: number;
}

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  query: '',
  category: 'All',
  city: '',
  sortBy: 'recommended',
  page: 0,
  pageSize: 15,
};

export interface SearchResultPage {
  advocates: PublicLawyerProfile[];
  totalCount: number;
  page: number;
  hasMore: boolean;
}

/**
 * Precomputes discovery quality score from verified customer ratings and review volume.
 * Note: isPremium is strictly reserved for presentation (PRO badge) and does NOT distort organic scores.
 */
export const calculateDiscoveryScore = (
  rating: number = 0,
  ratingCount: number = 0
): number => {
  return Number((rating * Math.log10(ratingCount + 2)).toFixed(2));
};

/**
 * Executes paginated advocate discovery against verified records.
 * Enforces verified-only security invariants and sanitizes PII server-side.
 */
export const searchAdvocatesPaginated = async (
  rawFilters: Partial<SearchFilters> = {}
): Promise<SearchResultPage> => {
  try {
    const filters = searchFiltersSchema.parse({
      ...DEFAULT_SEARCH_FILTERS,
      ...rawFilters,
    });

    const result = await searchPublicAdvocates({
      query: filters.query,
      category: filters.category,
      city: filters.city,
      sortBy: filters.sortBy,
      page: filters.page,
      pageSize: filters.pageSize,
    });

    return {
      advocates: result.advocates as PublicLawyerProfile[],
      totalCount: result.totalCount,
      page: result.page,
      hasMore: result.hasMore,
    };
  } catch (error) {
    console.error('[DiscoveryService Error] Failed to search advocates:', error);
    return {
      advocates: [],
      totalCount: 0,
      page: 0,
      hasMore: false,
    };
  }
};

/**
 * Backwards compatibility wrapper for simple query execution.
 */
export const executeAlgoliaSearch = async (rawFilters: any): Promise<PublicLawyerProfile[]> => {
  const result = await searchAdvocatesPaginated({
    query: rawFilters?.query || '',
    category: rawFilters?.category || 'All',
    city: rawFilters?.city || '',
    sortBy: rawFilters?.sortBy || 'recommended',
    page: 0,
    pageSize: 50,
  });
  return result.advocates;
};
