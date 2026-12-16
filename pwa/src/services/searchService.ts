import { PublicLawyerProfile } from '../types/models';
import { searchFiltersSchema } from '../types/schemas';
import { searchPublicAdvocates } from './publicProfileService';

export interface SearchFilters {
  query?: string;
  category?: string;
  specialization?: string;
  city?: string;
  sortBy?: 'recommended' | 'rating';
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

export const calculateDiscoveryScore = (
  rating: number = 0,
  ratingCount: number = 0
): number => {
  return Number((rating * Math.log10(ratingCount + 2)).toFixed(2));
};

export const searchAdvocatesPaginated = async (
  rawFilters: Partial<SearchFilters> = {}
): Promise<SearchResultPage> => {
  const filters = searchFiltersSchema.parse({
    ...DEFAULT_SEARCH_FILTERS,
    ...rawFilters,
  });

  const targetCategory = (rawFilters.specialization || filters.category || '').trim();
  const city =
    filters.city && filters.city.trim() && filters.city.trim().toLowerCase() !== 'all cities'
      ? filters.city.trim()
      : undefined;

  const result = await searchPublicAdvocates({
    query: filters.query,
    specialization:
      targetCategory && targetCategory.toLowerCase() !== 'all' ? targetCategory : undefined,
    city,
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
};

export const searchService = {
  searchAdvocatesPaginated,
};
