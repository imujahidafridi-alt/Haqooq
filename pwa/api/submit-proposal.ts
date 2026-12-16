import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from './_lib/firebaseAdmin.js';

const MAX_BID_AMOUNT = 100_000_000;
const MIN_MESSAGE_LENGTH = 15;
const MAX_MESSAGE_LENGTH = 2000;

class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const readBody = (body: unknown): any => {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body ?? {};
};

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      code: 'method-not-allowed',
      message: 'Method not allowed.',
    });
  }

  try {
    const authHeader = req.headers?.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';

    if (!token) {
      throw new ApiError(401, 'unauthenticated', 'Please sign in to send a proposal.');
    }

    let decodedToken: { uid: string };
    const adminAuth = getAdminAuth();
    try {
      decodedToken = await adminAuth.verifyIdToken(token, true);
    } catch {
      throw new ApiError(
        401,
        'unauthenticated',
        'Your session has expired. Please sign in again.'
      );
    }

    const body = readBody(req.body);
    const caseId = typeof body.caseId === 'string' ? body.caseId.trim() : '';
    const bidAmount = typeof body.bidAmount === 'number' ? body.bidAmount : NaN;
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (
      !caseId || caseId.includes('/') ||
      caseId.length > 300 ||
      !Number.isFinite(bidAmount) ||
      bidAmount <= 0 ||
      bidAmount > MAX_BID_AMOUNT ||
      message.length < MIN_MESSAGE_LENGTH ||
      message.length > MAX_MESSAGE_LENGTH
    ) {
      throw new ApiError(
        400,
        'invalid-argument',
        'Please enter a valid fee and a short message (at least 15 characters).'
      );
    }

    const lawyerId = decodedToken.uid;
    const db = getAdminDb();

    const result = await db.runTransaction(async (transaction) => {
      // 1. Verify the advocate profile and status.
      const lawyerRef = db.collection('users').doc(lawyerId);
      const lawyerSnap = await transaction.get(lawyerRef);
      if (!lawyerSnap.exists) {
        throw new ApiError(404, 'not-found', 'We could not find your advocate profile.');
      }

      const lawyer = lawyerSnap.data() || {};
      if (lawyer.role !== 'lawyer') {
        throw new ApiError(
          403,
          'permission-denied',
          'Only registered advocates can send proposals.'
        );
      }
      if (lawyer.status === 'suspended') {
        throw new ApiError(403, 'permission-denied', 'Your account has been suspended.');
      }
      if (lawyer.status !== 'verified') {
        throw new ApiError(
          403,
          'permission-denied',
          'Your account must be verified before you can send proposals.'
        );
      }

      const currentCredits = typeof lawyer.credits === 'number' ? lawyer.credits : 0;
      if (currentCredits < 1) {
        throw new ApiError(
          412,
          'failed-precondition',
          'You need at least 1 credit to send a proposal.'
        );
      }

      // 2. Verify the case is still open.
      const caseRef = db.collection('cases').doc(caseId);
      const caseSnap = await transaction.get(caseRef);
      if (!caseSnap.exists) {
        throw new ApiError(404, 'not-found', 'Case not found.');
      }
      const caseData = caseSnap.data() || {};
      if (caseData.status !== 'open') {
        throw new ApiError(
          412,
          'failed-precondition',
          'This case is no longer open.'
        );
      }

      // 3. One proposal per advocate per case.
      const proposalId = `${caseId}_${lawyerId}`;
      const proposalRef = db.collection('proposals').doc(proposalId);
      const existingProposal = await transaction.get(proposalRef);
      if (existingProposal.exists) {
        throw new ApiError(
          409,
          'already-exists',
          'You have already sent a proposal for this case.'
        );
      }

      // 4. Deduct one credit, create the proposal and record the ledger entry.
      transaction.update(lawyerRef, {
        credits: FieldValue.increment(-1),
      });

      transaction.set(proposalRef, {
        id: proposalId,
        caseId,
        lawyerId,
        bidAmount,
        message,
        status: 'pending',
        createdAt: Date.now(),
      });

      const ledgerRef = db.collection('transactions').doc(`bid_${proposalId}`);
      transaction.set(ledgerRef, {
        userId: lawyerId,
        amount: 0,
        type: 'bid_submission',
        creditsDeducted: 1,
        operationId: proposalId,
        status: 'completed',
        timestamp: new Date().toISOString(),
      });

      return {
        success: true,
        proposalId,
        credits: currentCredits - 1,
      };
    });

    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.status).json({
        code: error.code,
        message: error.message,
      });
    }

    console.error('[submit-proposal] Unexpected error:', error);
    return res.status(500).json({
      code: 'internal',
      message:
        'The proposal service is unavailable right now. Please try again in a few minutes.',
    });
  }
}
