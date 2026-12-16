import { FieldPath, type Firestore } from 'firebase-admin/firestore';

export type PublicProfileRole = 'client' | 'lawyer';

const PUBLIC_USER_FIELDS = [
  'role',
  'status',
  'displayName',
  'name',
  'photoURL',
  'city',
  'specialization',
  'rating',
  'ratingCount',
  'isPremium',
  'discoveryScore',
  'bio',
  'professionalExperience',
  'education',
  'languages',
  'courtLevels',
  'consultationModes',
];

export const PUBLIC_USER_FIELD_PATHS = PUBLIC_USER_FIELDS;

export interface PublicProfile {
  id: string;
  role: PublicProfileRole;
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

export class PublicProfileApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'PublicProfileApiError';
    this.status = status;
    this.code = code;
  }
}

const LAWYER_STATUSES = new Set([
  'pending',
  'under_review',
  'more_info',
  'verified',
  'rejected',
  'suspended',
]);

const ALLOWED_LANGUAGES = new Set([
  'English',
  'Urdu',
  'Punjabi',
  'Pashto',
  'Sindhi',
  'Balochi',
  'Saraiki',
  'Hindko',
  'Kashmiri',
  'Arabic',
]);

const ALLOWED_COURT_LEVELS = new Set([
  'district',
  'high_court',
  'supreme_court',
  'tribunal',
  'other',
]);

const ALLOWED_CONSULTATION_MODES = new Set(['online', 'in_person']);

const publicString = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

const publicStringList = (
  value: unknown,
  maxItems: number,
  maxLength: number,
  allowed?: Set<string>
): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const cleaned = entry.trim().slice(0, maxLength);
    if (!cleaned) continue;
    if (allowed && !allowed.has(cleaned)) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
};

const publicPhotoUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 2000);
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
};

const finiteNumber = (
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

/**
 * Turns a private `users/{uid}` document into the small public projection
 * that clients are allowed to see. Email, phone, license and credential
 * fields are deliberately never read into the result.
 */
export const buildPublicProfile = (
  uid: string,
  raw: FirebaseFirestore.DocumentData | undefined,
  options: { includeUnverifiedDetails?: boolean } = {}
): PublicProfile | null => {
  const data = raw || {};
  const role = data.role === 'lawyer' ? 'lawyer' : data.role === 'client' ? 'client' : null;
  if (!role) return null;

  const displayName =
    publicString(data.displayName, 150) ||
    publicString(data.name, 150) ||
    (role === 'lawyer' ? 'Advocate' : 'Client');
  const photoURL = publicPhotoUrl(data.photoURL);

  if (role === 'client') {
    return {
      id: uid,
      role,
      displayName,
      photoURL,
    };
  }

  const status =
    typeof data.status === 'string' && LAWYER_STATUSES.has(data.status)
      ? data.status
      : 'pending';

  const profile: PublicProfile = {
    id: uid,
    role,
    displayName,
    photoURL,
    status,
  };

  const canExposeDetails = status === 'verified' || options.includeUnverifiedDetails === true;
  if (!canExposeDetails) return profile;

  const rating = finiteNumber(data.rating, 0, 0, 5);
  const ratingCount = Math.floor(finiteNumber(data.ratingCount, 0, 0, 1_000_000));

  profile.city = publicString(data.city, 100) || 'Pakistan';
  profile.specialization = publicStringList(data.specialization, 20, 100);
  profile.rating = rating;
  profile.ratingCount = ratingCount;
  profile.isPremium = data.isPremium === true;
  profile.discoveryScore = finiteNumber(
    data.discoveryScore,
    Number((rating * Math.log10(ratingCount + 2)).toFixed(2)),
    0,
    1000
  );

  const bio = publicString(data.bio, 600);
  if (bio) profile.bio = bio;
  const professionalExperience = publicString(data.professionalExperience, 1200);
  if (professionalExperience) profile.professionalExperience = professionalExperience;
  const education = publicString(data.education, 200);
  if (education) profile.education = education;

  profile.languages = publicStringList(data.languages, 8, 40, ALLOWED_LANGUAGES);
  profile.courtLevels = publicStringList(data.courtLevels, 5, 40, ALLOWED_COURT_LEVELS);
  profile.consultationModes = publicStringList(
    data.consultationModes,
    2,
    40,
    ALLOWED_CONSULTATION_MODES
  );

  return profile;
};

export const isValidDocumentId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 300 &&
  !value.includes('/') &&
  !/[\u0000-\u001f]/.test(value);

export const getBearerToken = (req: any): string => {
  const header = req.headers?.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ')
    ? header.slice('Bearer '.length).trim()
    : '';
};

export const authenticateCaller = async (
  req: any,
  db: Firestore,
  adminAuth: { verifyIdToken: (token: string, checkRevoked?: boolean) => Promise<{ uid: string }> }
): Promise<string> => {
  const token = getBearerToken(req);
  if (!token) {
    throw new PublicProfileApiError(401, 'unauthenticated', 'Please sign in to view profiles.');
  }

  let uid: string;
  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    uid = decoded.uid;
  } catch {
    throw new PublicProfileApiError(
      401,
      'unauthenticated',
      'Your session has expired. Please sign in again.'
    );
  }

  const caller = await db.collection('users').doc(uid).get();
  if (!caller.exists || caller.get('status') === 'suspended') {
    throw new PublicProfileApiError(403, 'permission-denied', 'Your account is not active.');
  }

  return uid;
};

export const readPublicProfiles = async (
  db: Firestore,
  ids: string[],
  callerUid: string
): Promise<Map<string, PublicProfile>> => {
  const uniqueIds = Array.from(new Set(ids.filter(isValidDocumentId)));
  const profiles = new Map<string, PublicProfile>();
  const chunkSize = 30;

  for (let offset = 0; offset < uniqueIds.length; offset += chunkSize) {
    const chunk = uniqueIds.slice(offset, offset + chunkSize);
    const snapshots = await db
      .collection('users')
      .where(FieldPath.documentId(), 'in', chunk)
      .select(...PUBLIC_USER_FIELDS)
      .get();
    snapshots.forEach((snapshot) => {
      const profile = buildPublicProfile(snapshot.id, snapshot.data(), {
        includeUnverifiedDetails: snapshot.id === callerUid,
      });
      if (profile) profiles.set(snapshot.id, profile);
    });
  }

  return profiles;
};

export const parseRequestedIds = (query: any): string[] => {
  const rawEntries: unknown[] = [];
  const collect = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(collect);
    } else if (typeof value === 'string') {
      rawEntries.push(...value.split(','));
    }
  };

  collect(query?.ids);
  collect(query?.id);

  const ids = rawEntries.map((entry) => String(entry).trim()).filter(Boolean);
  if (ids.length === 0) {
    throw new PublicProfileApiError(400, 'invalid-argument', 'Choose a profile to view.');
  }
  if (ids.length > 50) {
    throw new PublicProfileApiError(
      400,
      'invalid-argument',
      'Too many profiles were requested at once.'
    );
  }
  if (ids.some((id) => !isValidDocumentId(id))) {
    throw new PublicProfileApiError(400, 'invalid-argument', 'Choose a valid profile.');
  }

  return Array.from(new Set(ids));
};
