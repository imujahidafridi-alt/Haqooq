import { auth } from './firebaseConfig';

export interface PublicProfile {
  id: string;
  role: 'client' | 'lawyer';
  displayName: string;
  photoURL: string | null;
  status?: string;
  city?: string;
  specialization?: string[];
  rating?: number;
  ratingCount?: number;
  isPremium?: boolean;
  discoveryScore?: number;
  bio?: string;
  professionalExperience?: string;
  education?: string;
  languages?: string[];
  courtLevels?: string[];
  consultationModes?: string[];
}

export interface PublicAdvocateSummary {
  id: string;
  displayName: string;
  photoURL: string | null;
  city: string;
  specialization: string[];
  rating: number;
  ratingCount: number;
  isPremium: boolean;
  discoveryScore: number;
  status: 'verified';
}

export interface PublicAdvocateSearchResult {
  advocates: PublicAdvocateSummary[];
  totalCount: number;
  page: number;
  hasMore: boolean;
}

export interface PublicAdvocateSearchParams {
  query?: string;
  specialization?: string;
  category?: string;
  city?: string;
  sortBy?: 'recommended' | 'rating';
  page?: number;
  pageSize?: number;
}

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_PROPOSAL_API_URL || 'https://www.haqooq.online'
).replace(/\/+$/, '');

const PROFILE_CACHE_TTL = 5 * 60 * 1000;
const MISS_CACHE_TTL = 60 * 1000;
const MAX_BATCH_SIZE = 50;

const profileCache = new Map<string, { profile: PublicProfile | null; expiresAt: number }>();

const getAccessToken = async (): Promise<string> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to view profiles.');
  }
  try {
    return await currentUser.getIdToken();
  } catch {
    throw new Error('Your session has expired. Please sign in again.');
  }
};

const apiError = (payload: any, fallback: string, status: number): Error => {
  const error: any = new Error(payload?.message || fallback);
  error.code = payload?.code || `http-${status}`;
  return error;
};

const fetchProfileBatch = async (
  ids: string[],
  options: { forceRefresh?: boolean } = {}
): Promise<Record<string, PublicProfile>> => {
  const result: Record<string, PublicProfile> = {};
  const missing: string[] = [];
  const now = Date.now();

  for (const id of ids) {
    const cached = profileCache.get(id);
    if (!options.forceRefresh && cached && cached.expiresAt > now) {
      if (cached.profile) result[id] = cached.profile;
    } else {
      missing.push(id);
    }
  }

  if (missing.length === 0) return result;

  const token = await getAccessToken();

  for (let offset = 0; offset < missing.length; offset += MAX_BATCH_SIZE) {
    const chunk = missing.slice(offset, offset + MAX_BATCH_SIZE);
    let response: Response;
    try {
      response = await fetch(
        `${API_BASE_URL}/api/public-profile?ids=${encodeURIComponent(chunk.join(','))}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
    } catch {
      throw new Error('Network connection issue. Please check your internet connection.');
    }

    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw apiError(payload, 'Could not load profile details.', response.status);
    }

    const profiles: PublicProfile[] = Array.isArray(payload?.profiles) ? payload.profiles : [];
    const found = new Set<string>();
    for (const profile of profiles) {
      if (!profile || typeof profile.id !== 'string') continue;
      found.add(profile.id);
      result[profile.id] = profile;
      profileCache.set(profile.id, {
        profile,
        expiresAt: now + PROFILE_CACHE_TTL,
      });
    }

    for (const id of chunk) {
      if (!found.has(id)) {
        profileCache.set(id, { profile: null, expiresAt: now + MISS_CACHE_TTL });
      }
    }
  }

  return result;
};

export const getPublicProfiles = async (
  ids: string[],
  options: { forceRefresh?: boolean } = {}
): Promise<Record<string, PublicProfile>> => {
  const uniqueIds = Array.from(
    new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
  );
  if (uniqueIds.length === 0) return {};
  return fetchProfileBatch(uniqueIds, options);
};

export const getPublicProfile = async (
  userId: string,
  options: { forceRefresh?: boolean } = {}
): Promise<PublicProfile | null> => {
  if (!userId) return null;
  const profiles = await getPublicProfiles([userId], options);
  return profiles[userId] ?? null;
};

export const searchPublicAdvocates = async (
  filters: PublicAdvocateSearchParams = {}
): Promise<PublicAdvocateSearchResult> => {
  const params = new URLSearchParams();
  if (filters.query?.trim()) params.set('q', filters.query.trim());
  const specialization = (filters.specialization || filters.category || '').trim();
  if (specialization && specialization.toLowerCase() !== 'all') {
    params.set('specialization', specialization);
  }
  if (filters.city?.trim() && filters.city.trim().toLowerCase() !== 'all cities') {
    params.set('city', filters.city.trim());
  }
  params.set('sortBy', filters.sortBy === 'rating' ? 'rating' : 'recommended');
  params.set('page', String(filters.page ?? 0));
  params.set('pageSize', String(filters.pageSize ?? 15));

  const token = await getAccessToken();

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/search-advocates?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error('Network connection issue. Please check your internet connection.');
  }

  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw apiError(payload, 'Could not load advocates right now.', response.status);
  }

  return {
    advocates: Array.isArray(payload?.advocates) ? payload.advocates : [],
    totalCount: typeof payload?.totalCount === 'number' ? payload.totalCount : 0,
    page: typeof payload?.page === 'number' ? payload.page : filters.page ?? 0,
    hasMore: payload?.hasMore === true,
  };
};

export const clearPublicProfileCache = () => {
  profileCache.clear();
};
