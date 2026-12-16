import { FieldPath, Query } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

const PAGE_SIZE = 25;
const QUERY_CHUNK_SIZE = 50;
const SORT_FIELDS = {
  newest: ['createdAt', 'desc'],
  fee_low: ['bidAmount', 'asc'],
  fee_high: ['bidAmount', 'desc'],
} as const;

type SortKey = keyof typeof SORT_FIELDS;
type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

const decodeCursor = (cursor: string): { value: number; id: string } | null => {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
    if (typeof parsed.value !== 'number' || !Number.isFinite(parsed.value) ||
      typeof parsed.id !== 'string' || !parsed.id || parsed.id.includes('/')) return null;
    return parsed;
  } catch {
    return null;
  }
};

const encodeCursor = (value: number, id: string) =>
  Buffer.from(JSON.stringify({ value, id })).toString('base64');

const publicString = (value: unknown, maxLength: number) =>
  typeof value === 'string' ? value.slice(0, maxLength) : '';

const publicStringList = (value: unknown, maxItems: number, maxLength: number) =>
  Array.isArray(value)
    ? value
        .filter((entry): entry is string => typeof entry === 'string')
        .slice(0, maxItems)
        .map((entry) => entry.slice(0, maxLength))
    : [];

const publicRevisionHistory = (value: unknown) =>
  Array.isArray(value)
    ? value
        .filter((entry): entry is { bidAmount: number; message: string; updatedAt: number } =>
          entry && Number.isFinite(entry.bidAmount) && typeof entry.message === 'string' &&
          Number.isFinite(entry.updatedAt))
        .slice(-10)
        .map((entry) => ({
          bidAmount: entry.bidAmount,
          message: entry.message.slice(0, 2000),
          updatedAt: entry.updatedAt,
        }))
    : [];

const publicLawyerSummary = (id: string, profile: Record<string, any>) => ({
  id,
  displayName: publicString(profile.displayName, 150) || 'Licensed Advocate',
  photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : null,
  city: publicString(profile.city, 100),
  specialization: publicStringList(profile.specialization, 5, 100),
  rating: typeof profile.rating === 'number' && Number.isFinite(profile.rating)
    ? Math.min(5, Math.max(0, profile.rating))
    : 0,
  ratingCount: typeof profile.ratingCount === 'number' && Number.isFinite(profile.ratingCount)
    ? Math.max(0, Math.floor(profile.ratingCount))
    : 0,
  isPremium: profile.isPremium === true,
  bio: publicString(profile.bio, 600),
  professionalExperience: publicString(profile.professionalExperience, 1200),
  education: publicString(profile.education, 200),
  languages: publicStringList(profile.languages, 8, 40),
  courtLevels: publicStringList(profile.courtLevels, 5, 40),
  consultationModes: publicStringList(profile.consultationModes, 2, 40),
  status: profile.status === 'verified' ? 'verified' : 'unavailable',
});

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ message: 'Method not allowed.' });

  const header = req.headers?.authorization || '';
  const identity = typeof header === 'string' && header.startsWith('Bearer ')
    ? await getAdminAuth().verifyIdToken(header.slice(7), true).catch(() => null)
    : null;
  if (!identity) return res.status(401).json({ message: 'Please sign in again.' });

  const caseId = typeof req.query?.caseId === 'string' ? req.query.caseId : '';
  const cursorValue = typeof req.query?.cursor === 'string' ? req.query.cursor : '';
  const sort = (typeof req.query?.sort === 'string' ? req.query.sort : 'newest') as SortKey;
  const status = typeof req.query?.status === 'string' ? req.query.status : 'all';
  const search = typeof req.query?.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const city = typeof req.query?.city === 'string' ? req.query.city.trim().toLowerCase() : '';
  const minFee = req.query?.minFee === undefined ? undefined : Number(req.query.minFee);
  const maxFee = req.query?.maxFee === undefined ? undefined : Number(req.query.maxFee);
  const minRating = req.query?.minRating === undefined ? undefined : Number(req.query.minRating);
  const cursor = cursorValue ? decodeCursor(cursorValue) : null;

  if (!caseId || caseId.length > 300 || caseId.includes('/') ||
    !(sort in SORT_FIELDS) ||
    !['all', 'pending', 'accepted', 'rejected', 'withdrawn'].includes(status) ||
    search.length > 100 || city.length > 100 ||
    (minFee !== undefined && (!Number.isFinite(minFee) || minFee < 0)) ||
    (maxFee !== undefined && (!Number.isFinite(maxFee) || maxFee < 0)) ||
    (minFee !== undefined && maxFee !== undefined && minFee > maxFee) ||
    (minRating !== undefined && (!Number.isFinite(minRating) || minRating < 0 || minRating > 5)) ||
    (cursorValue && !cursor)) {
    return res.status(400).json({ message: 'Check the proposal search details.' });
  }

  const db = getAdminDb();
  try {
    const caseRef = db.collection('cases').doc(caseId);
    const [matter, actor] = await Promise.all([
      caseRef.get(),
      db.collection('users').doc(identity.uid).get(),
    ]);
    if (!matter.exists || matter.get('clientId') !== identity.uid ||
      actor.get('role') !== 'client' || actor.get('status') === 'suspended') {
      return res.status(403).json({ message: 'Only the case owner can view these proposals.' });
    }

    const [sortField, direction] = SORT_FIELDS[sort];
    const baseQuery: Query = db.collection('proposals').where('caseId', '==', caseId)
      .orderBy(sortField, direction)
      .orderBy(FieldPath.documentId(), direction)
      .limit(QUERY_CHUNK_SIZE);

    const allQuery = db.collection('proposals').where('caseId', '==', caseId);
    const pendingQuery = allQuery.where('status', '==', 'pending');
    const [totalCount, pendingCount] = await Promise.all([
      allQuery.count().get(),
      ['open', 'paused'].includes(matter.get('status'))
        ? pendingQuery.count().get()
        : Promise.resolve({ data: () => ({ count: 0 }) }),
    ]);

    const selectedDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    const lawyerSummaries = new Map<string, ReturnType<typeof publicLawyerSummary>>();
    const loadLawyerSummaries = async (proposalDocs: FirebaseFirestore.QueryDocumentSnapshot[]) => {
      const lawyerIds = [...new Set(proposalDocs
        .map((proposalDoc) => proposalDoc.get('lawyerId'))
        .filter((lawyerId): lawyerId is string => typeof lawyerId === 'string' && Boolean(lawyerId)))]
        .filter((lawyerId) => !lawyerSummaries.has(lawyerId));
      if (lawyerIds.length === 0) return;

      // Fetch each collection in a single Firestore RPC instead of making one
      // network round trip per lawyer profile.
      const publicSnapshots = await db.getAll(...lawyerIds.map((id) => db.collection('public_profiles').doc(id)));
      const missingIds = lawyerIds.filter((_, index) => !publicSnapshots[index].exists);
      const userSnapshots = missingIds.length
        ? await db.getAll(...missingIds.map((id) => db.collection('users').doc(id)))
        : [];
      const userById = new Map(missingIds.map((id, index) => [id, userSnapshots[index]]));
      lawyerIds.forEach((id, index) => {
        const publicSnapshot = publicSnapshots[index];
        const fallbackSnapshot = userById.get(id);
        const profile = publicSnapshot.exists ? publicSnapshot.data() : fallbackSnapshot?.data();
        lawyerSummaries.set(id, publicLawyerSummary(id, profile || {}));
      });
    };
    const matchesFilters = (proposalDoc: FirebaseFirestore.QueryDocumentSnapshot, summary: ReturnType<typeof publicLawyerSummary> | null) => {
      const bidAmount = proposalDoc.get('bidAmount');
      if (typeof bidAmount !== 'number' ||
        (minFee !== undefined && bidAmount < minFee) ||
        (maxFee !== undefined && bidAmount > maxFee)) return false;
      if (city && !summary?.city?.toLowerCase().includes(city)) return false;
      if (minRating !== undefined && (summary?.rating || 0) < minRating) return false;
      if (search) {
        const searchable = [
          summary?.displayName,
          summary?.city,
          summary?.bio,
          summary?.professionalExperience,
          ...(summary?.specialization || []),
          proposalDoc.get('message'),
        ].filter((value): value is string => typeof value === 'string').join(' ').toLowerCase();
        if (!searchable.includes(search)) return false;
      }
      return true;
    };
    let lastScanned: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    let hasMore = false;
    let scanCursor = cursor;
    let finished = false;

    if (!(status === 'pending' && !['open', 'paused'].includes(matter.get('status')))) {
      while (!finished && selectedDocs.length < PAGE_SIZE) {
        let pageQuery: Query = baseQuery;
        if (scanCursor) pageQuery = pageQuery.startAfter(scanCursor.value, scanCursor.id);
        const page = await pageQuery.get();
        if (page.empty) break;

        const mustCheckProfile = Boolean(search || city || minRating !== undefined);
        if (mustCheckProfile) await loadLawyerSummaries(page.docs);
        for (let index = 0; index < page.docs.length; index += 1) {
          const proposalDoc = page.docs[index];
          lastScanned = proposalDoc;
          const rawStatus = proposalDoc.get('status') as ProposalStatus;
          const effectiveStatus = rawStatus === 'pending' && !['open', 'paused'].includes(matter.get('status'))
            ? matter.get('acceptedProposalId') === proposalDoc.id ? 'accepted' : 'rejected'
            : rawStatus;
          const statusMatches = status === 'all' || effectiveStatus === status;
          const lawyerId = proposalDoc.get('lawyerId');
          const summary = mustCheckProfile && typeof lawyerId === 'string'
            ? lawyerSummaries.get(lawyerId) || null
            : null;
          if (statusMatches && matchesFilters(proposalDoc, summary)) selectedDocs.push(proposalDoc);
          if (selectedDocs.length === PAGE_SIZE) {
            hasMore = page.docs[page.docs.length - 1].id !== proposalDoc.id || page.size === QUERY_CHUNK_SIZE;
            finished = true;
            break;
          }
        }

        if (!finished) {
          if (page.size < QUERY_CHUNK_SIZE) {
            finished = true;
          } else if (lastScanned) {
            const lastValue = lastScanned.get(sortField);
            if (typeof lastValue !== 'number') {
              throw new Error('Proposal sorting data is unavailable.');
            }
            scanCursor = { value: lastValue, id: lastScanned.id };
            hasMore = true;
          }
        }
      }
    }

    await loadLawyerSummaries(selectedDocs);
    const items = selectedDocs.map((proposalDoc) => {
      const data = proposalDoc.data();
      const lawyerId = typeof data.lawyerId === 'string' ? data.lawyerId : '';
      const lawyer = lawyerSummaries.get(lawyerId) || null;

      let proposalStatus = data.status as ProposalStatus;
      if (proposalStatus === 'pending' && matter.get('status') !== 'open' &&
        matter.get('status') !== 'paused') {
        proposalStatus = matter.get('acceptedProposalId') === proposalDoc.id ? 'accepted' : 'rejected';
      }
      return {
        id: proposalDoc.id,
        caseId,
        lawyerId,
        bidAmount: typeof data.bidAmount === 'number' ? data.bidAmount : 0,
        message: publicString(data.message, 2000),
        status: proposalStatus,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        revisionCount: typeof data.revisionCount === 'number' ? data.revisionCount : 0,
        revisionHistory: publicRevisionHistory(data.revisionHistory),
        lawyerSummary: lawyer,
      };
    });

    const lastValue = lastScanned?.get(sortField);
    const nextCursor = hasMore && typeof lastValue === 'number' && lastScanned
      ? encodeCursor(lastValue, lastScanned.id)
      : null;
    return res.status(200).json({
      items,
      nextCursor,
      totalCount: totalCount.data().count,
      pendingCount: pendingCount.data().count,
    });
  } catch (error) {
    console.error('[case-proposals] Could not load proposals:', error);
    return res.status(500).json({ message: 'Could not load proposals for this case.' });
  }
}
