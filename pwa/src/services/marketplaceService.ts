import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  limit,
  startAfter,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { LegalCase } from '../types/models';
import { getPublicProfiles } from './publicProfileService';

export interface ProposalResult {
  success: boolean;
  proposalId: string;
  /** Server-authoritative credit balance after the deduction. */
  credits: number;
}

/**
 * Maps backend, network and authorization errors into clear, user-facing
 * proposal errors. The server is the only writer that may deduct credits, so
 * the client must never mutate the balance itself.
 */
export const formatProposalError = (error: any): Error => {
  const code = (error?.code || '').toString().toLowerCase();
  const message = (error?.message || '').toString();

  if (message.includes('already submitted') || code.includes('already-exists')) {
    return new Error('You have already submitted a proposal for this case.');
  }
  if (message.toLowerCase().includes('credit') || code.includes('failed-precondition')) {
    return new Error(
      message || 'You need at least 1 credit to send a proposal. Add credits to continue.'
    );
  }
  if (message.includes('longer open') || message.includes('Case not found')) {
    return new Error('This case is no longer open.');
  }
  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return new Error(
      message || 'Your account must be verified before you can send proposals.'
    );
  }
  if (code.includes('unavailable') || code.includes('network') || message.includes('offline')) {
    return new Error('Network connection issue. Please check your internet connection.');
  }
  if (code.includes('internal') || message.trim().toLowerCase() === 'internal') {
    return new Error('The proposal service is unavailable right now. Please try again in a few minutes.');
  }
  return new Error(message || 'Could not send your proposal. Please try again.');
};

export interface OpenCasePage {
  items: LegalCase[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
}

export const getOpenCases = async (
  pageSize: number = 50,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<OpenCasePage> => {
  const constraints = [
    where('status', '==', 'open'),
    orderBy('createdAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ];
  const q = query(
    collection(db, 'cases'),
    ...constraints
  );

  const querySnapshot = await getDocs(q);
  const cases: LegalCase[] = querySnapshot.docs.map(
    (document) => ({ ...(document.data() as LegalCase), id: document.id })
  );

  const clientIdsToResolve = cases
    .filter((item) => (!item.clientName || item.clientName === 'Unknown Client') && item.clientId)
    .map((item) => item.clientId);

  if (clientIdsToResolve.length > 0) {
    try {
      const profiles = await getPublicProfiles(clientIdsToResolve);
      for (const item of cases) {
        if (!item.clientName || item.clientName === 'Unknown Client') {
          const displayName = profiles[item.clientId]?.displayName;
          if (displayName) item.clientName = displayName;
        }
      }
    } catch (error) {
      console.warn('[marketplaceService] Could not resolve client names:', error);
    }
  }

  return {
    items: cases,
    nextCursor: querySnapshot.size === pageSize
      ? querySnapshot.docs[querySnapshot.docs.length - 1]
      : null,
  };
};

export const getLawyerBiddedCaseIds = async (lawyerId: string): Promise<string[]> => {
  try {
    const q = query(collection(db, 'proposals'), where('lawyerId', '==', lawyerId));
    const snap = await getDocs(q);
    return snap.docs
      .filter((document) => document.get('status') !== 'withdrawn')
      .map(document => document.get('caseId'));
  } catch (e) {
    return [];
  }
};

/**
 * Sends a proposal through the Vercel API route (`/api/submit-proposal`).
 * The API verifies the signed-in advocate, checks credits, atomically
 * decrements one credit, creates the proposal and records the ledger entry.
 * The client only receives the resulting balance — it never writes credits.
 */
export const submitProposal = async (
  caseId: string,
  bidAmount: number,
  message: string
): Promise<ProposalResult> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  let token: string;
  try {
    token = await currentUser.getIdToken();
  } catch (error) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  let response: Response;
  try {
    response = await fetch('/api/submit-proposal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ caseId, bidAmount, message: message.trim() }),
    });
  } catch (error) {
    throw new Error('Network connection issue. Please check your internet connection.');
  }

  let payload: any = null;
  try {
    payload = await response.json();
  } catch (error) {
    payload = null;
  }

  if (!response.ok) {
    const requestError: any = new Error(
      payload?.message || 'Could not send your proposal. Please try again.'
    );
    requestError.code = payload?.code || `http-${response.status}`;
    throw formatProposalError(requestError);
  }

  return payload as ProposalResult;
};

