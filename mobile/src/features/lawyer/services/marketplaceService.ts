import { collection, query, where, getDocs, addDoc, orderBy, limit, startAfter, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '../../../services/firebaseConfig';
import { LegalCase } from '../../../types/models';
import { getPublicProfiles } from '../../../services/publicProfileService';

const PROPOSAL_API_URL = (process.env.EXPO_PUBLIC_PROPOSAL_API_URL || 'https://www.haqooq.online').replace(/\/+$/, '');

export interface ProposalResult {
  success: boolean;
  proposalId: string;
  /** Server-authoritative credit balance after the deduction. */
  credits: number;
}

export type ProposalErrorCode =
  | 'NOT_LAWYER'
  | 'VERIFICATION_PENDING'
  | 'SUSPENDED'
  | 'CASE_NOT_OPEN'
  | 'DUPLICATE_PROPOSAL'
  | 'INSUFFICIENT_CREDITS'
  | 'UNAUTHORIZED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export class ProposalError extends Error {
  code: ProposalErrorCode;

  constructor(code: ProposalErrorCode, message: string) {
    super(message);
    this.name = 'ProposalError';
    this.code = code;
  }
}

/**
 * Maps raw backend, transaction, or network error codes into clear semantic ProposalErrors.
 * Adheres to the 8-point error taxonomy:
 * 1. NOT_LAWYER
 * 2. VERIFICATION_PENDING
 * 3. SUSPENDED
 * 4. CASE_NOT_OPEN
 * 5. DUPLICATE_PROPOSAL
 * 6. INSUFFICIENT_CREDITS
 * 7. UNAUTHORIZED
 * 8. NETWORK_ERROR
 */
export const formatProposalError = (error: any): ProposalError => {
  if (error instanceof ProposalError) {
    return error;
  }

  const code = (error?.code || '').toString().toLowerCase();
  const msg = (error?.message || '').toString();

  // 1. Role & Verification errors
  if (msg.includes('registered advocates') || msg.includes('Only registered advocates') || msg.includes('Lawyer profile not found')) {
    return new ProposalError('NOT_LAWYER', msg || 'Only registered advocates can submit proposals.');
  }
  if (msg.includes('suspended')) {
    return new ProposalError('SUSPENDED', msg || 'Your advocate account has been suspended. Please contact support.');
  }
  if (msg.includes('awaiting Bar Council verification') || msg.includes('re-upload your license') || msg.includes('Bar credentials') || msg.includes('verified by the Bar Council')) {
    return new ProposalError('VERIFICATION_PENDING', msg || 'Your advocate profile must be verified by the Bar Council.');
  }

  // 2. Proposal uniqueness
  if (msg.includes('already submitted') || code === 'functions/already-exists' || code === 'already-exists') {
    return new ProposalError('DUPLICATE_PROPOSAL', 'You have already submitted a proposal for this case.');
  }

  // 3. Credits
  if (msg.includes('Insufficient bidding credits') || msg.toLowerCase().includes('credit')) {
    return new ProposalError('INSUFFICIENT_CREDITS', 'Insufficient bidding credits. You need at least 1 credit to submit a proposal.');
  }

  // 4. Case status
  if (msg.includes('longer open') || msg.includes('Case not found') || msg.toLowerCase().includes('bidding')) {
    return new ProposalError('CASE_NOT_OPEN', 'This case is no longer open for bidding.');
  }

  // 5. Network errors
  if (code.includes('unavailable') || code.includes('network') || msg.includes('network') || msg.includes('offline')) {
    return new ProposalError('NETWORK_ERROR', 'Network connection issue. Please check your internet connection.');
  }

  // 6. Authentication / Authorization failures
  if (code.includes('unauthenticated')) {
    return new ProposalError('UNAUTHORIZED', 'Authentication required. Please sign in again.');
  }
  if (code.includes('permission-denied') || msg.includes('permission-denied')) {
    if (msg.includes('Only verified lawyers')) {
      return new ProposalError('VERIFICATION_PENDING', 'Permission denied. Your advocate profile must be verified by the Bar Council.');
    }
    return new ProposalError('UNAUTHORIZED', 'Authorization failed. Please ensure you are signed in with an active verified advocate account.');
  }

  // 7. Missing or failing backend function
  if (code.includes('internal') || msg.trim().toLowerCase() === 'internal') {
    return new ProposalError('UNKNOWN', 'The proposal service is unavailable right now. Please try again in a few minutes.');
  }

  return new ProposalError('UNKNOWN', msg || 'Unable to submit your proposal. Please check your credentials or credits.');
};

const submitProposalFn = httpsCallable<
  { caseId: string; bidAmount: number; message: string },
  ProposalResult
>(functions, 'submitProposal');

/**
 * Fetches cases currently open in the marketplace (paginated / limited).
 */
export interface OpenCasePage {
  items: LegalCase[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
}

export const getOpenCases = async (
  pageSize: number = 50,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<OpenCasePage> => {
  try {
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
        console.warn('Could not fetch old user profile for case.');
      }
    }

    return {
      items: cases,
      nextCursor: querySnapshot.size === pageSize
        ? querySnapshot.docs[querySnapshot.docs.length - 1]
        : null,
    };
  } catch (error) {
    throw error;
  }
};

/**
 * Submits a proposal through the server-authoritative endpoint.
 *
 * When `EXPO_PUBLIC_PROPOSAL_API_URL` is set (for example the PWA's Vercel
 * URL), the app calls the Vercel API route. Otherwise it falls back to the
 * equivalent `submitProposal` Cloud Function.
 *
 * The server verifies verification status, checks the credit balance, verifies
 * single-proposal uniqueness, atomically decrements a credit, creates the
 * proposal, and logs the ledger entry. The client never mutates credits.
 */
export const submitProposal = async (
  caseId: string,
  _lawyerId: string,
  bidAmount: number,
  message: string
): Promise<ProposalResult> => {
  if (PROPOSAL_API_URL) {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new ProposalError('UNAUTHORIZED', 'Please sign in again to send a proposal.');
    }

    let token: string;
    try {
      token = await currentUser.getIdToken();
    } catch (error) {
      throw new ProposalError('UNAUTHORIZED', 'Your session has expired. Please sign in again.');
    }

    let response: Response;
    try {
      response = await fetch(`${PROPOSAL_API_URL}/api/submit-proposal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ caseId, bidAmount, message: message.trim() }),
      });
    } catch (error) {
      throw new ProposalError('NETWORK_ERROR', 'Network connection issue. Please check your internet connection.');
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
  }

  try {
    const { data } = await submitProposalFn({ caseId, bidAmount, message: message.trim() });
    return data;
  } catch (err: any) {
    throw formatProposalError(err);
  }
};

/**
 * Gets all Case IDs that the current lawyer has already submitted proposals for.
 */
export const getLawyerBiddedCaseIds = async (lawyerId: string): Promise<string[]> => {
  try {
    const q = query(
      collection(db, 'proposals'),
      where('lawyerId', '==', lawyerId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .filter(document => document.get('status') !== 'withdrawn')
      .map(document => document.get('caseId') as string);
  } catch (error) {
    throw error;
  }
};

export const reportCase = async (caseId: string, reporterId: string, reason: string): Promise<void> => {
  try {
    await addDoc(collection(db, 'reports'), {
      caseId,
      reporterId,
      reason,
      createdAt: new Date().toISOString(),
      status: 'pending'
    });
  } catch (error) {
    console.error('Error reporting case:', error);
    throw error;
  }
};
