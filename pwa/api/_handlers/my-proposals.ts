import { FieldPath, Query } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

const PAGE_SIZE = 25;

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

  const cursorValue = typeof req.query?.cursor === 'string' ? req.query.cursor : '';
  const cursor = cursorValue ? decodeCursor(cursorValue) : null;
  if (cursorValue && !cursor) return res.status(400).json({ message: 'Invalid proposal page.' });

  const db = getAdminDb();
  try {
    const actor = await db.collection('users').doc(identity.uid).get();
    if (actor.get('role') !== 'lawyer' || actor.get('status') === 'suspended') {
      return res.status(403).json({ message: 'Only active advocates can view sent proposals.' });
    }

    let proposalsQuery: Query = db.collection('proposals')
      .where('lawyerId', '==', identity.uid)
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc')
      .limit(PAGE_SIZE);
    if (cursor) proposalsQuery = proposalsQuery.startAfter(cursor.value, cursor.id);
    const page = await proposalsQuery.get();
    const caseIds = [...new Set(page.docs
      .map((proposalDoc) => proposalDoc.get('caseId'))
      .filter((caseId): caseId is string => typeof caseId === 'string' && Boolean(caseId)))];
    const caseSnapshots = caseIds.length
      ? await db.getAll(...caseIds.map((caseId) => db.collection('cases').doc(caseId)))
      : [];
    const casesById = new Map(caseIds.map((caseId, index) => [caseId, caseSnapshots[index]]));
    const items = page.docs.map((proposalDoc) => {
      const proposal = proposalDoc.data();
      const matter = typeof proposal.caseId === 'string'
        ? casesById.get(proposal.caseId) || null
        : null;
      let status = proposal.status;
      if (status === 'pending' && matter?.exists &&
        matter.get('status') !== 'open' && matter.get('status') !== 'paused') {
        status = matter.get('acceptedProposalId') === proposalDoc.id ? 'accepted' : 'rejected';
      }
      return {
        id: proposalDoc.id,
        ...proposal,
        status,
        caseSummary: matter?.exists ? {
          title: matter.get('title') || 'Legal matter',
          category: matter.get('category') || '',
          city: matter.get('city') || matter.get('jurisdictionCity') || '',
          status: matter.get('status') || 'open',
        } : null,
      };
    });

    const last = page.docs[page.docs.length - 1];
    const lastCreatedAt = last?.get('createdAt');
    const nextCursor = page.size === PAGE_SIZE && typeof lastCreatedAt === 'number'
      ? encodeCursor(lastCreatedAt, last.id)
      : null;
    return res.status(200).json({ items, nextCursor });
  } catch (error) {
    console.error('[my-proposals] Could not load lawyer proposals:', error);
    return res.status(500).json({ message: 'Could not load your proposals.' });
  }
}
