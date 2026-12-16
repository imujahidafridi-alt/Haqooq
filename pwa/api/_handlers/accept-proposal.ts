import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import { getProposalChatId } from '../_lib/proposalChat.js';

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
  let acceptedChatId = caseId;
  try {
    await db.runTransaction(async tx => {
      const caseRef = db.collection('cases').doc(caseId);
      const proposalRef = db.collection('proposals').doc(proposalId);
      const proposalChatRef = db.collection('chats').doc(getProposalChatId(caseId, proposalId));
      const [matter, proposal, client, proposalChat] = await tx.getAll(
        caseRef,
        proposalRef,
        db.collection('users').doc(identity.uid),
        proposalChatRef
      );
      if (!matter.exists || matter.get('clientId') !== identity.uid || client.get('role') !== 'client' || client.get('status') === 'suspended') throw new Error('Only the case owner can hire a lawyer.');
      if (!proposal.exists || proposal.get('caseId') !== caseId) throw new Error('Proposal does not belong to this case.');
      if (matter.get('acceptedProposalId') === proposalId) {
        const existingChatId = matter.get('chatId');
        if (typeof existingChatId === 'string' && existingChatId) acceptedChatId = existingChatId;
        return;
      }
      if (!['open', 'paused'].includes(matter.get('status')) || proposal.get('status') !== 'pending') throw new Error('This case or proposal is no longer open.');
      const lawyerId = proposal.get('lawyerId');
      if (typeof lawyerId !== 'string' || !lawyerId || lawyerId.includes('/')) throw new Error('This lawyer is no longer available.');
      const lawyer = await tx.get(db.collection('users').doc(lawyerId));
      if (lawyer.get('role') !== 'lawyer' || lawyer.get('status') !== 'verified') throw new Error('This lawyer is no longer available.');
      if (proposalChat.exists &&
        (proposalChat.get('type') !== 'proposal' ||
          proposalChat.get('caseId') !== caseId ||
          proposalChat.get('proposalId') !== proposalId ||
          !(proposalChat.get('participants') || []).includes(identity.uid) ||
          !(proposalChat.get('participants') || []).includes(lawyerId))) {
        throw new Error('The proposal conversation is invalid.');
      }
      const now = Date.now();
      const chatId = proposalChat.exists ? proposalChat.id : caseId;
      acceptedChatId = chatId;
      const acceptedChatRef = proposalChat.exists ? proposalChatRef : db.collection('chats').doc(caseId);
      tx.update(proposal.ref, { status: 'accepted', updatedAt: now });
      tx.update(caseRef, {
        status: 'active',
        statusChangedBy: identity.uid,
        assignedLawyerId: lawyerId,
        acceptedProposalId: proposalId,
        chatId,
        ...(typeof matter.get('pendingProposalCount') === 'number' ? { pendingProposalCount: 0 } : {}),
        timeline: FieldValue.arrayUnion({ id: String(now), date: now, title: 'Lawyer Assigned', description: 'The client accepted a proposal.' }),
      });
      tx.set(acceptedChatRef, {
        id: chatId,
        caseId,
        proposalId,
        type: 'case',
        status: 'active',
        participants: [identity.uid, lawyerId],
        updatedAt: FieldValue.serverTimestamp(),
        ...(proposalChat.exists ? {} : {
          createdAt: FieldValue.serverTimestamp(),
          lastMessage: 'Case conversation started.',
          unreadCount: {},
        }),
      }, { merge: true });
      tx.set(db.collection('notifications').doc(), { userId: lawyerId, title: 'Proposal accepted', body: 'A client has hired you.', caseId, read: false, createdAt: now });
      tx.create(db.collection('audit_logs').doc(), { action: 'CASE_LAWYER_ASSIGNED', module: 'cases', entityType: 'case', entityId: caseId, actorId: identity.uid, timestamp: now, newValue: { status: 'active', assignedLawyerId: lawyerId } });
    });
    try {
      let lastDocument: FirebaseFirestore.QueryDocumentSnapshot | undefined;
      while (true) {
        let query = db.collection('proposals')
          .where('caseId', '==', caseId)
          .orderBy(FieldPath.documentId())
          .limit(200);
        if (lastDocument) query = query.startAfter(lastDocument);
        const page = await query.get();
        if (page.empty) break;
        const proposalChats = await db.getAll(...page.docs.map((entry) =>
          db.collection('chats').doc(getProposalChatId(caseId, entry.id))
        ));
        const batch = db.batch();
        let writes = 0;
        for (let index = 0; index < page.docs.length; index += 1) {
          const entry = page.docs[index];
          if (entry.id !== proposalId && entry.get('status') === 'pending') {
            batch.update(entry.ref, { status: 'rejected', updatedAt: Date.now() });
            writes += 1;
            if (proposalChats[index].exists) {
              batch.update(proposalChats[index].ref, { status: 'archived', updatedAt: Date.now() });
              writes += 1;
            }
          }
        }
        if (writes > 0) await batch.commit();

        lastDocument = page.docs[page.docs.length - 1];
        if (page.size < 200) break;
      }
    } catch (reconciliationError) {
      console.error('[accept-proposal] Proposal status reconciliation failed:', reconciliationError);
    }
    return res.status(200).json({ accepted: true, chatId: acceptedChatId });
  } catch (error) {
    console.error('Proposal acceptance failed:', error);
    const message = error instanceof Error ? error.message : '';
    const known = ['Only the case owner', 'Proposal does not belong', 'This case or proposal', 'This lawyer', 'This case has too many'].some(prefix => message.startsWith(prefix));
    return res.status(known ? 400 : 500).json({ message: known ? message : 'Unable to accept the proposal. Please try again.' });
  }
}
