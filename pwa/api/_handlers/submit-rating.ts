import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const header = req.headers.authorization;
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  const identity = token ? await getAdminAuth().verifyIdToken(token, true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
  const { caseId, rating, reviewText } = req.body || {};
  if (typeof caseId !== 'string' || !caseId || caseId.length > 300 || caseId.includes('/') || !Number.isInteger(rating) || rating < 1 || rating > 5 || typeof reviewText !== 'string' || reviewText.trim().length > 2000) {
    return res.status(400).json({ error: 'Enter a valid rating and review.' });
  }
  const db = getAdminDb();
  try {
    await db.runTransaction(async tx => {
      const caseRef = db.collection('cases').doc(caseId);
      const reviewRef = db.collection('reviews').doc(caseId);
      const [matter, review, client] = await tx.getAll(caseRef, reviewRef, db.collection('users').doc(identity.uid));
      if (!matter.exists || matter.get('clientId') !== identity.uid || client.get('role') !== 'client' || client.get('status') === 'suspended') throw new Error('Only the case owner can submit a review.');
      if (review.exists || matter.get('hasBeenRated')) throw new Error('This case has already been reviewed.');
      if (matter.get('status') !== 'closed') throw new Error('The case must be closed before rating.');
      const lawyerId = matter.get('assignedLawyerId');
      if (typeof lawyerId !== 'string' || !lawyerId || lawyerId.includes('/')) throw new Error('The assigned lawyer could not be found.');
      const lawyerRef = db.collection('users').doc(lawyerId);
      const lawyer = await tx.get(lawyerRef);
      if (!lawyer.exists || lawyer.get('role') !== 'lawyer') throw new Error('The assigned lawyer could not be found.');
      const previousCount = typeof lawyer.get('ratingCount') === 'number' ? lawyer.get('ratingCount') : 0;
      const previousRating = typeof lawyer.get('rating') === 'number' ? lawyer.get('rating') : 0;
      const count = previousCount + 1;
      const average = Number(((previousRating * previousCount + rating) / count).toFixed(2));
      tx.create(reviewRef, { caseId, lawyerId, clientId: identity.uid, rating, reviewText: reviewText.trim(), createdAt: Date.now(), aggregatedAt: FieldValue.serverTimestamp() });
      tx.update(caseRef, { hasBeenRated: true });
      tx.update(lawyerRef, { rating: average, ratingCount: count, discoveryScore: Number((average * Math.log10(count + 2)).toFixed(2)) });
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = ['Only the case owner', 'This case has already', 'The case must', 'The assigned lawyer'].some(prefix => message.startsWith(prefix));
    if (!known) console.error('Review submission failed:', error);
    return res.status(known ? 400 : 500).json({ error: known ? message : 'Could not submit the review. Please try again.' });
  }
}
