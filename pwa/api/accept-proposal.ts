import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed.' });
  const token = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '';
  const identity = token ? await getAdminAuth().verifyIdToken(token, true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ message: 'Please sign in again.' });
  const { caseId, proposalId } = req.body || {};
  if (![caseId, proposalId].every(id => typeof id === 'string' && id.length > 0 && id.length <= 300 && !id.includes('/'))) {
    return res.status(400).json({ message: 'Choose a valid case and proposal.' });
  }
  const db = getAdminDb();
  try {
    await db.runTransaction(async tx => {
      const caseRef = db.collection('cases').doc(caseId);
      const proposalRef = db.collection('proposals').doc(proposalId);
      const [matter, proposal, client] = await tx.getAll(caseRef, proposalRef, db.collection('users').doc(identity.uid));
      if (!matter.exists || matter.get('clientId') !== identity.uid || client.get('role') !== 'client' || client.get('status') === 'suspended') throw new Error('Only the case owner can hire a lawyer.');
      if (!proposal.exists || proposal.get('caseId') !== caseId) throw new Error('Proposal does not belong to this case.');
      if (matter.get('acceptedProposalId') === proposalId) return;
      if (matter.get('status') !== 'open' || proposal.get('status') !== 'pending') throw new Error('This case or proposal is no longer open.');
      const lawyerId = proposal.get('lawyerId');
      if (typeof lawyerId !== 'string' || !lawyerId || lawyerId.includes('/')) throw new Error('This lawyer is no longer available.');
      const lawyer = await tx.get(db.collection('users').doc(lawyerId));
      if (lawyer.get('role') !== 'lawyer' || lawyer.get('status') !== 'verified') throw new Error('This lawyer is no longer available.');
      const proposals = await tx.get(db.collection('proposals').where('caseId', '==', caseId));
      if (proposals.size > 450) throw new Error('This case has too many proposals to process automatically. Contact support.');
      for (const entry of proposals.docs) tx.update(entry.ref, { status: entry.id === proposalId ? 'accepted' : 'rejected' });
      const now = Date.now();
      tx.update(caseRef, { status: 'active', assignedLawyerId: lawyerId, acceptedProposalId: proposalId, timeline: FieldValue.arrayUnion({ id: String(now), date: now, title: 'Lawyer Assigned', description: 'The client accepted a proposal.' }) });
      tx.set(db.collection('chats').doc(caseId), { id: caseId, caseId, participants: [identity.uid, lawyerId], updatedAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp(), lastMessage: 'Chat started. You can now discuss the case.' }, { merge: true });
      tx.set(db.collection('notifications').doc(), { userId: lawyerId, title: 'Proposal accepted', body: 'A client has hired you.', caseId, read: false, createdAt: now });
      tx.create(db.collection('audit_logs').doc(), { action: 'CASE_LAWYER_ASSIGNED', module: 'cases', entityType: 'case', entityId: caseId, actorId: identity.uid, timestamp: now, newValue: { status: 'active', assignedLawyerId: lawyerId } });
    });
    return res.status(200).json({ accepted: true });
  } catch (error) {
    console.error('Proposal acceptance failed:', error);
    const message = error instanceof Error ? error.message : '';
    const known = ['Only the case owner', 'Proposal does not belong', 'This case or proposal', 'This lawyer', 'This case has too many'].some(prefix => message.startsWith(prefix));
    return res.status(known ? 400 : 500).json({ message: known ? message : 'Unable to accept the proposal. Please try again.' });
  }
}
