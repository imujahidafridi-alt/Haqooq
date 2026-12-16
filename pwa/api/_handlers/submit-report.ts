import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const header = req.headers.authorization || '';
  const identity = header.startsWith('Bearer ') ? await getAdminAuth().verifyIdToken(header.slice(7), true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
  const { entityId, entityType, category, reason } = req.body || {};
  if (typeof entityId !== 'string' || !entityId || entityId.length > 300 || entityId.includes('/') || !['case', 'user'].includes(entityType) || !['scam', 'spam', 'harassment', 'inappropriate', 'other'].includes(category) || typeof reason !== 'string' || reason.trim().length > 2000) return res.status(400).json({ error: 'Check the report details.' });
  const db = getAdminDb();
  try {
    await db.runTransaction(async tx => {
      const user = await tx.get(db.collection('users').doc(identity.uid));
      if (!user.exists || user.get('status') === 'suspended' || user.get('accountState') === 'deletion_pending') throw new Error('Your account cannot submit reports.');
      const target = await tx.get(db.collection(entityType === 'case' ? 'cases' : 'users').doc(entityId));
      if (!target.exists || (entityType === 'case' && (target.get('status') !== 'open' || user.get('role') !== 'lawyer' || user.get('status') !== 'verified')) || (entityType === 'user' && !['verified', 'pending', 'under_review'].includes(target.get('status')))) throw new Error('This item is no longer available to report.');
      const throttle = db.collection('report_limits').doc(identity.uid);
      const last = await tx.get(throttle);
      const now = Date.now();
      if (now - (last.get('lastSubmittedAt') || 0) < 30000) throw new Error('Please wait 30 seconds before submitting another report.');
      tx.set(throttle, { lastSubmittedAt: now });
      tx.create(db.collection('reports').doc(), { entityId, entityType, reporterId: identity.uid, category, reason: reason.trim(), status: 'pending', createdAt: now });
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (['Your account', 'This item', 'Please wait'].some(prefix => message.startsWith(prefix))) return res.status(400).json({ error: message });
    console.error('Report submission failed:', error);
    return res.status(500).json({ error: 'Could not submit your report. Please try again.' });
  }
}
