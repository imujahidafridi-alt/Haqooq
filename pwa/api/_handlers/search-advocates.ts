import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import {
  PUBLIC_USER_FIELD_PATHS,
  PublicProfileApiError,
  authenticateCaller,
  buildPublicProfile,
} from '../_lib/publicProfiles.js';

interface PublicAdvocateSummary {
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

const queryString = (value: unknown, maxLength = 100): string => {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw.trim().slice(0, maxLength) : '';
};

const boundedInt = (
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  label: string
): number => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new PublicProfileApiError(400, 'invalid-argument', `Choose a valid ${label}.`);
  }
  return parsed;
};

const compareAdvocates = (
  a: PublicAdvocateSummary,
  b: PublicAdvocateSummary,
  sortBy: 'recommended' | 'rating'
): number => {
  if (sortBy === 'recommended' && Boolean(a.isPremium) !== Boolean(b.isPremium)) {
    return a.isPremium ? -1 : 1;
  }
  if (sortBy === 'rating') {
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
    return a.id.localeCompare(b.id);
  }
  if (b.discoveryScore !== a.discoveryScore) return b.discoveryScore - a.discoveryScore;
  if (b.rating !== a.rating) return b.rating - a.rating;
  if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
  return a.id.localeCompare(b.id);
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ code: 'method-not-allowed', message: 'Method not allowed.' });
  }

  try {
    const db = getAdminDb();
    await authenticateCaller(req, db, getAdminAuth());

    const searchQuery = queryString(req.query?.q).toLowerCase();
    const specialization = queryString(
      req.query?.specialization ?? req.query?.category
    ).toLowerCase();
    const rawCity = queryString(req.query?.city);
    const city = rawCity && rawCity.toLowerCase() !== 'all cities' ? rawCity.toLowerCase() : '';
    const sortByRaw = queryString(req.query?.sortBy) || 'recommended';
    if (sortByRaw !== 'recommended' && sortByRaw !== 'rating') {
      throw new PublicProfileApiError(400, 'invalid-argument', 'Choose a valid sort order.');
    }
    const sortBy = sortByRaw;
    const page = boundedInt(req.query?.page, 0, 0, 10_000, 'page');
    const pageSize = boundedInt(req.query?.pageSize, 15, 1, 50, 'page size');

    const snapshots = await db
      .collection('users')
      .where('role', '==', 'lawyer')
      .select(...PUBLIC_USER_FIELD_PATHS)
      .get();

    let matches: PublicAdvocateSummary[] = [];

    snapshots.forEach((document) => {
      const profile = buildPublicProfile(document.id, document.data());
      if (!profile || profile.role !== 'lawyer' || profile.status !== 'verified') return;

      const rating = profile.rating ?? 0;
      const ratingCount = profile.ratingCount ?? 0;
      const advocate: PublicAdvocateSummary = {
        id: document.id,
        displayName: profile.displayName,
        photoURL: profile.photoURL,
        city: profile.city || 'Pakistan',
        specialization: profile.specialization || [],
        rating,
        ratingCount,
        isPremium: profile.isPremium === true,
        discoveryScore: Number((rating * Math.log10(ratingCount + 2)).toFixed(2)),
        status: 'verified',
      };

      if (
        specialization &&
        specialization !== 'all' &&
        !advocate.specialization.some((entry) => entry.toLowerCase().includes(specialization))
      ) {
        return;
      }

      if (city && advocate.city.toLowerCase() !== city) return;

      if (searchQuery) {
        const nameMatch = advocate.displayName.toLowerCase().includes(searchQuery);
        const specMatch = advocate.specialization.some((entry) =>
          entry.toLowerCase().includes(searchQuery)
        );
        const cityMatch = advocate.city.toLowerCase().includes(searchQuery);
        if (!nameMatch && !specMatch && !cityMatch) return;
      }

      matches.push(advocate);
    });

    matches.sort((a, b) => compareAdvocates(a, b, sortBy));

    const totalCount = matches.length;
    const startIndex = page * pageSize;
    const endIndex = startIndex + pageSize;

    return res.status(200).json({
      advocates: matches.slice(startIndex, endIndex),
      totalCount,
      page,
      hasMore: endIndex < totalCount,
    });
  } catch (error) {
    if (error instanceof PublicProfileApiError) {
      return res.status(error.status).json({ code: error.code, message: error.message });
    }
    console.error('[search-advocates] Unexpected error:', error);
    return res.status(500).json({
      code: 'internal',
      message: 'Advocate search is unavailable right now. Please try again in a few minutes.',
    });
  }
}
