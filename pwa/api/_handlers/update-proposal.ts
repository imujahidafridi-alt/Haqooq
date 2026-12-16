import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import { getProposalChatId } from '../_lib/proposalChat.js';

const MAX_BID_AMOUNT = 100_000_000;
const MIN_MESSAGE_LENGTH = 15;
const MAX_MESSAGE_LENGTH = 2000;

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

  const { proposalId, action, bidAmount, message } = req.body || {};
  if (typeof proposalId !== 'string' || !proposalId || proposalId.length > 600 ||
    proposalId.includes('/') || !['edit', 'withdraw'].includes(action) ||
    (action === 'edit' && (!Number.isFinite(bidAmount) || bidAmount <= 0 ||
      bidAmount > MAX_BID_AMOUNT || typeof message !== 'string' ||
      message.trim().length < MIN_MESSAGE_LENGTH || message.trim().length > MAX_MESSAGE_LENGTH))) {
    return res.status(400).json({ message: 'Check the proposal update details.' });
  }

  const db = getAdminDb();
  try {
    await db.runTransaction(async (tx) => {
      const proposalRef = db.collection('proposals').doc(proposalId);
      const proposal = await tx.get(proposalRef);
      if (!proposal.exists || proposal.get('lawyerId') !== identity.uid) {
        throw new Error('You can only manage your own proposals.');
      }
      if (proposal.get('status') !== 'pending') {
        throw new Error('Only pending proposals can be edited or withdrawn.');
      }

      const caseId = proposal.get('caseId');
      if (typeof caseId !== 'string') throw new Error('This proposal is no longer available.');
      const caseRef = db.collection('cases').doc(caseId);
      const threadRef = db.collection('chats').doc(getProposalChatId(caseId, proposalId));
      const [matter, actor, thread] = await tx.getAll(
        caseRef,
        db.collection('users').doc(identity.uid),
        threadRef
      );
      if (!matter.exists || !['open', 'paused'].includes(matter.get('status')) ||
        actor.get('role') !== 'lawyer' || actor.get('status') !== 'verified') {
        throw new Error('This proposal can no longer be changed.');
      }

      const now = Date.now();
      if (action === 'edit') {
        const history = Array.isArray(proposal.get('revisionHistory'))
          ? proposal.get('revisionHistory').filter((entry: any) =>
              entry && Number.isFinite(entry.bidAmount) && typeof entry.message === 'string' &&
              Number.isFinite(entry.updatedAt))
          : [];
        tx.update(proposalRef, {
          revisionHistory: [
            ...history.slice(-9),
            {
              bidAmount: proposal.get('bidAmount'),
              message: proposal.get('message'),
              updatedAt: proposal.get('updatedAt') || proposal.get('createdAt'),
            },
          ],
          revisionCount: (typeof proposal.get('revisionCount') === 'number' ? proposal.get('revisionCount') : 0) + 1,
          bidAmount,
          message: message.trim(),
          updatedAt: now,
        });
      } else {
        tx.update(proposalRef, { status: 'withdrawn', withdrawnAt: now, updatedAt: now });
        if (thread.exists) tx.update(threadRef, { status: 'archived', updatedAt: now });
        const pendingCount = matter.get('pendingProposalCount');
        if (typeof pendingCount === 'number') {
          tx.update(caseRef, { pendingProposalCount: Math.max(0, pendingCount - 1), updatedAt: now });
        }
      }
      const clientId = matter.get('clientId');
      if (typeof clientId === 'string' && clientId) {
        const notificationTitle = action === 'edit' ? 'Proposal updated' : 'Proposal withdrawn';
        const notificationBody = action === 'edit'
          ? 'An advocate updated their fee or proposal details.'
          : 'An advocate withdrew their proposal.';
        tx.create(db.collection('notifications').doc(), {
          userId: clientId,
          title: notificationTitle,
          body: notificationBody,
          message: notificationBody,
          caseId,
          proposalId,
          read: false,
          createdAt: now,
        });
      }
      tx.create(db.collection('audit_logs').doc(), {
        action: action === 'edit' ? 'PROPOSAL_REVISED' : 'PROPOSAL_WITHDRAWN',
        module: 'proposals',
        entityType: 'proposal',
        entityId: proposalId,
        actorId: identity.uid,
        timestamp: now,
        previousValue: { status: proposal.get('status'), bidAmount: proposal.get('bidAmount') },
        newValue: { status: action === 'edit' ? 'pending' : 'withdrawn', bidAmount: action === 'edit' ? bidAmount : proposal.get('bidAmount') },
      });
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = ['You can only', 'Only pending', 'This proposal'].some(prefix => message.startsWith(prefix));
    if (!known) console.error('[update-proposal] Proposal update failed:', error);
    return res.status(known ? 400 : 500).json({
      message: known ? message : 'Could not update this proposal. Please try again.',
    });
  }
}
