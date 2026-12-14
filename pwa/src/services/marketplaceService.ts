import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  getDoc,
  doc,
  limit,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../lib/firebase';
import { LegalCase } from '../types/models';

export interface ProposalResult {
  success: boolean;
  proposalId: string;
  /** Server-authoritative credit balance after the deduction. */
  credits: number;
}

const submitProposalFn = httpsCallable<
  { caseId: string; bidAmount: number; message: string },
  ProposalResult
>(functions, 'submitProposal');

/**
 * Maps raw callable/network errors into clear, user-facing proposal errors.
 * The Cloud Function is the only writer that may deduct credits, so the client
 * must never mutate the balance itself.
 */
export const formatProposalError = (error: any): Error => {
  const code = (error?.code || '').toString().toLowerCase();
  const message = (error?.message || '').toString();

  if (message.includes('already submitted') || code.includes('already-exists')) {
    return new Error('You have already submitted a proposal for this case.');
  }
  if (message.toLowerCase().includes('credit') || code.includes('failed-precondition')) {
    return new Error(
      message || 'Insufficient bidding credits. You need at least 1 credit to submit a proposal.'
    );
  }
  if (message.includes('longer open') || message.includes('Case not found')) {
    return new Error('This case is no longer open for bidding.');
  }
  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return new Error(
      message || 'Your advocate profile must be verified by the Bar Council to submit proposals.'
    );
  }
  if (code.includes('unavailable') || code.includes('network') || message.includes('offline')) {
    return new Error('Network connection issue. Please check your internet connection.');
  }
  return new Error(message || 'Could not submit proposal. Please try again.');
};

export const getOpenCases = async (pageSize: number = 50): Promise<LegalCase[]> => {
  const q = query(
    collection(db, 'cases'),
    where('status', '==', 'open'),
    orderBy('createdAt', 'desc'),
    limit(pageSize)
  );

  const querySnapshot = await getDocs(q);
  const cases: LegalCase[] = [];

  for (const document of querySnapshot.docs) {
    const data = document.data() as LegalCase;

    // Backfill anonymous/missing names
    if (!data.clientName || data.clientName === 'Unknown Client') {
      try {
        const userDoc = await getDoc(doc(db, 'users', data.clientId));
        if (userDoc.exists()) {
          const u = userDoc.data();
          data.clientName = u.displayName || u.email || 'Client';
        }
      } catch (e) {}
    }

    cases.push({ ...data, id: document.id });
  }

  return cases;
};

export const getLawyerBiddedCaseIds = async (lawyerId: string): Promise<string[]> => {
  try {
    const q = query(collection(db, 'proposals'), where('lawyerId', '==', lawyerId));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data().caseId);
  } catch (e) {
    return [];
  }
};

/**
 * Submits a bid via the server-authoritative `submitProposal` Cloud Function.
 * The function verifies the advocate, checks credits, atomically decrements one
 * credit, creates the proposal and records the immutable ledger entry. The
 * client only receives the resulting balance — it never writes credits itself.
 */
export const submitProposal = async (
  caseId: string,
  bidAmount: number,
  message: string
): Promise<ProposalResult> => {
  try {
    const { data } = await submitProposalFn({ caseId, bidAmount, message });
    return data;
  } catch (err: any) {
    throw formatProposalError(err);
  }
};
