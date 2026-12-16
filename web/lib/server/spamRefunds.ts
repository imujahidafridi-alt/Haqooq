import { Firestore, Transaction, DocumentReference } from 'firebase-admin/firestore';

type Refund = { userRef: DocumentReference; ledgerRef: DocumentReference; proposalId: string; balance: number };

export async function planSpamRefunds(db: Firestore, transaction: Transaction, caseId: string): Promise<Refund[]> {
  const proposals = await transaction.get(db.collection('proposals').where('caseId', '==', caseId));
  if (proposals.size > 150) throw new Error('This case has too many bids for automatic refunds. Contact support.');
  const refunds: Refund[] = [];
  for (const proposal of proposals.docs) {
    const lawyerId = proposal.get('lawyerId');
    if (typeof lawyerId !== 'string' || !lawyerId || lawyerId.includes('/')) throw new Error('A bid has invalid lawyer details. Contact support.');
    const userRef = db.collection('users').doc(lawyerId);
    const debitRef = db.collection('transactions').doc(`bid_${proposal.id}`);
    const ledgerRef = db.collection('transactions').doc(`refund_${proposal.id}`);
    const [user, debit, previousRefund] = await transaction.getAll(userRef, debitRef, ledgerRef);
    if (previousRefund.exists) continue;
    const balance = user.get('credits');
    if (!user.exists || !Number.isSafeInteger(balance) || balance < 0 || !debit.exists || debit.get('creditsDeducted') !== 1 || debit.get('userId') !== lawyerId) throw new Error('A bid could not be reconciled for a refund. Contact support.');
    refunds.push({ userRef, ledgerRef, proposalId: proposal.id, balance });
  }
  return refunds;
}

export function applySpamRefunds(transaction: Transaction, refunds: Refund[], reportId: string, now: string) {
  const balances = new Map<string, number>();
  for (const refund of refunds) {
    const updated = (balances.get(refund.userRef.id) ?? refund.balance) + 1;
    balances.set(refund.userRef.id, updated);
    transaction.update(refund.userRef, { credits: updated });
    transaction.create(refund.ledgerRef, { userId: refund.userRef.id, amount: 0, type: 'bid_refund', creditsAdded: 1, operationId: refund.proposalId, reportId, status: 'completed', timestamp: now });
    transaction.create(refund.userRef.firestore.collection('notifications').doc(), { userId: refund.userRef.id, title: 'Bidding credit refunded', body: 'A case you bid on was removed as spam. One credit has been returned.', message: 'A case you bid on was removed as spam. One credit has been returned.', read: false, createdAt: now });
  }
}
