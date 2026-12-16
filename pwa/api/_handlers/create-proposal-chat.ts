import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import { getProposalChatId } from '../_lib/proposalChat.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ message: 'Method not allowed.' });

  const header = req.headers?.authorization || '';
  const identity = typeof header === 'string' && header.startsWith('Bearer ')
    ? await getAdminAuth().verifyIdToken(header.slice(7), true).catch(() => null)
    : null;
  if (!identity) return res.status(401).json({ message: 'Please sign in again.' });

  const { caseId, proposalId } = req.body || {};
  if (typeof caseId !== 'string' || !caseId || caseId.length > 300 || caseId.includes('/') ||
    typeof proposalId !== 'string' || !proposalId || proposalId.length > 600 || proposalId.includes('/')) {
    return res.status(400).json({ message: 'Choose a valid proposal.' });
  }

  const db = getAdminDb();
  try {
    const chatId = getProposalChatId(caseId, proposalId);
    await db.runTransaction(async (tx) => {
      const caseRef = db.collection('cases').doc(caseId);
      const proposalRef = db.collection('proposals').doc(proposalId);
      const chatRef = db.collection('chats').doc(chatId);
      const [matter, proposal, client, chat] = await tx.getAll(
        caseRef,
        proposalRef,
        db.collection('users').doc(identity.uid),
        chatRef
      );
      if (!matter.exists || matter.get('clientId') !== identity.uid ||
        client.get('role') !== 'client' || client.get('status') === 'suspended') {
        throw new Error('Only the case owner can contact a bidder.');
      }
      if (!['open', 'paused'].includes(matter.get('status')) ||
        !proposal.exists || proposal.get('caseId') !== caseId || proposal.get('status') !== 'pending') {
        throw new Error('This proposal is no longer accepting questions.');
      }
      const lawyerId = proposal.get('lawyerId');
      if (typeof lawyerId !== 'string' || !lawyerId || lawyerId.includes('/')) {
        throw new Error('The advocate is no longer available.');
      }
      const lawyer = await tx.get(db.collection('users').doc(lawyerId));
      if (lawyer.get('role') !== 'lawyer' || lawyer.get('status') !== 'verified') {
        throw new Error('The advocate is no longer available.');
      }
      if (chat.exists) {
        const participants: string[] = chat.get('participants') || [];
        if (chat.get('caseId') !== caseId || chat.get('proposalId') !== proposalId ||
          !participants.includes(identity.uid) || !participants.includes(lawyerId) ||
          chat.get('status') === 'archived') {
          throw new Error('This proposal conversation is unavailable.');
        }
        return;
      }

      const now = Date.now();
      tx.create(chatRef, {
        caseId,
        proposalId,
        type: 'proposal',
        status: 'negotiating',
        participants: [identity.uid, lawyerId],
        lastMessage: '',
        unreadCount: {},
        createdAt: now,
        updatedAt: now,
      });
    });
    return res.status(200).json({ chatId, caseId, proposalId });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = [
      'Only the case owner',
      'This proposal',
      'The advocate',
    ].some((prefix) => message.startsWith(prefix));
    if (!known) console.error('[create-proposal-chat] Could not open proposal conversation:', error);
    return res.status(known ? 400 : 500).json({
      message: known ? message : 'Could not open this proposal conversation.',
    });
  }
}
