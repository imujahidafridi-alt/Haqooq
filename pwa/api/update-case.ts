import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const header = req.headers.authorization || '';
  const identity = header.startsWith('Bearer ') ? await getAdminAuth().verifyIdToken(header.slice(7), true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
  const { caseId, action, title, description } = req.body || {};
  if (typeof caseId !== 'string' || !caseId || caseId.length > 300 || caseId.includes('/') || !['milestone', 'close'].includes(action) || (action === 'milestone' && (typeof title !== 'string' || !title.trim() || title.trim().length > 150 || typeof description !== 'string' || description.trim().length > 2000))) return res.status(400).json({ error: 'Check the case update details.' });
  const db = getAdminDb();
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection('cases').doc(caseId);
      const [matter, actor] = await tx.getAll(ref, db.collection('users').doc(identity.uid));
      if (!matter.exists || !actor.exists || actor.get('status') === 'suspended' || matter.get('status') !== 'active') throw new Error('This case is no longer active.');
      const isClient = matter.get('clientId') === identity.uid && actor.get('role') === 'client';
      const isLawyer = matter.get('assignedLawyerId') === identity.uid && actor.get('role') === 'lawyer' && actor.get('status') === 'verified';
      if ((!isClient && !isLawyer) || (action === 'milestone' && !isLawyer)) throw new Error('You cannot update this case.');
      const now = Date.now();
      const event = action === 'milestone' ? { id: String(now), title: title.trim(), description: description.trim(), date: now } : { id: String(now), title: 'Case Closed', date: now, description: `This case was closed by the ${isClient ? 'client' : 'lawyer'}.` };
      tx.update(ref, { ...(action === 'close' ? { status: 'closed' } : {}), timeline: FieldValue.arrayUnion(event), updatedAt: now });
      const recipient = isClient ? matter.get('assignedLawyerId') : matter.get('clientId');
      if (typeof recipient === 'string' && recipient) tx.create(db.collection('notifications').doc(), { userId: recipient, title: action === 'close' ? 'Case closed' : 'Case update', body: event.title, message: event.title, caseId, read: false, createdAt: now });
      tx.create(db.collection('audit_logs').doc(), { action: action === 'close' ? 'CASE_CLOSED' : 'CASE_MILESTONE_ADDED', module: 'cases', entityType: 'case', entityId: caseId, actorId: identity.uid, timestamp: now });
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('This case') || message.startsWith('You cannot')) return res.status(400).json({ error: message });
    console.error('Case update failed:', error);
    return res.status(500).json({ error: 'Could not update this case. Please try again.' });
  }
}
