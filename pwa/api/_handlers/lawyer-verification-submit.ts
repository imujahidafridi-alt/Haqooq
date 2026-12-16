import { randomUUID } from 'node:crypto';
import { del, head } from '@vercel/blob';
import { FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { getAdminApp, getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import { BAR_COUNCILS } from '../../src/constants/barCouncils.js';
import { isValidLicenseNumber, isValidVerificationDate } from '../../src/features/lawyer/verificationPolicy.js';

const ALLOWED_LEVELS = new Set(['lower_court', 'high_court', 'supreme_court']);
const ALLOWED_COUNCILS = new Set<string>(BAR_COUNCILS);

const isOwnedCredentialPath = (pathname: unknown, userId: string): pathname is string => {
  if (typeof pathname !== 'string') return false;
  const parts = pathname.split('/');
  return parts.length === 3 &&
    parts[0] === 'credentials' &&
    parts[1] === userId &&
    /^[A-Za-z0-9._-]+$/.test(parts[2]);
};

const getStorageBucket = () => {
  const bucketName = process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) throw new Error('Firebase Storage bucket is not configured.');
  return getStorage(getAdminApp()).bucket(bucketName);
};

const assertDocumentExists = async (pathname: string) => {
  if (pathname.split('/').pop()?.startsWith('blob-')) {
    await head(pathname, { token: process.env.BLOB_READ_WRITE_TOKEN });
    return;
  }
  const [exists] = await getStorageBucket().file(pathname).exists();
  if (!exists) throw new Error('The selected license document could not be found.');
};

const deleteSupersededDocument = async (pathname: string) => {
  if (pathname.split('/').pop()?.startsWith('blob-')) {
    await del(pathname, { token: process.env.BLOB_READ_WRITE_TOKEN });
    return;
  }
  await getStorageBucket().file(pathname).delete({ ignoreNotFound: true });
};

const sendJson = (res: any, status: number, body: Record<string, unknown>) => res.status(status).json(body);

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });

  const authorization = req.headers.authorization || '';
  if (!authorization.startsWith('Bearer ')) {
    return sendJson(res, 401, { error: 'Please sign in again.' });
  }

  const identity = await getAdminAuth().verifyIdToken(authorization.slice(7), true).catch(() => null);
  if (!identity) return sendJson(res, 401, { error: 'Please sign in again.' });

  const body = req.body || {};
  const fields = {
    fullName: typeof body.fullName === 'string' ? body.fullName.trim() : '',
    barCouncil: typeof body.barCouncil === 'string' ? body.barCouncil.trim() : '',
    licenseNumber: typeof body.licenseNumber === 'string' ? body.licenseNumber.trim() : '',
    courtLevel: typeof body.courtLevel === 'string' ? body.courtLevel : '',
    enrollmentDate: typeof body.enrollmentDate === 'string' ? body.enrollmentDate : '',
    expiryDate: typeof body.expiryDate === 'string' ? body.expiryDate : '',
    relativeName: typeof body.relativeName === 'string' ? body.relativeName.trim() : '',
  };
  const documentPath = body.documentPath;

  if (!isValidLicenseNumber(fields.licenseNumber)) {
    return sendJson(res, 400, { error: 'Enter a license number containing digits only.' });
  }

  if (!fields.fullName || fields.fullName.length > 150 ||
  !ALLOWED_COUNCILS.has(fields.barCouncil) ||
      !ALLOWED_LEVELS.has(fields.courtLevel) ||
      fields.relativeName.length > 150 ||
      !isValidVerificationDate(fields.enrollmentDate) || !isValidVerificationDate(fields.expiryDate) ||
      (fields.enrollmentDate && fields.expiryDate && fields.expiryDate < fields.enrollmentDate) ||
      body.declaration !== true ||
      !isOwnedCredentialPath(documentPath, identity.uid)) {
    return sendJson(res, 400, { error: 'Check the required application details and license document.' });
  }

  const db = getAdminDb();
  const userRef = db.collection('users').doc(identity.uid);
  const applicationRef = db.collection('lawyer_verifications').doc(identity.uid);
  const historyRef = applicationRef.collection('history').doc(randomUUID());
  const submittedAt = Date.now();
  let previousPath: string | null = null;
  let previousStatus = '';

  try {
    await assertDocumentExists(documentPath);

    await db.runTransaction(async transaction => {
      const [userSnapshot, applicationSnapshot] = await Promise.all([
        transaction.get(userRef),
        transaction.get(applicationRef),
      ]);
      if (!userSnapshot.exists || userSnapshot.get('role') !== 'lawyer') {
        throw new Error('A lawyer account is required to submit verification.');
      }

      previousStatus = userSnapshot.get('status') || 'pending';
      if (!['pending', 'rejected', 'more_info'].includes(previousStatus)) {
        throw new Error('Your application cannot be submitted while it is under review or suspended.');
      }

      const currentApplication = applicationSnapshot.data();
      previousPath = typeof currentApplication?.documentPath === 'string'
        ? currentApplication.documentPath
        : null;
      if (previousStatus === 'rejected' && documentPath === previousPath) {
        throw new Error('Choose a new license document to replace the rejected one.');
      }
      if (previousPath && !isOwnedCredentialPath(previousPath, identity.uid)) {
        throw new Error('The existing license document path is invalid.');
      }

      const application = {
        ...fields,
        documentPath,
        declaration: true,
        status: 'submitted',
        submittedAt,
      };
      transaction.set(applicationRef, application);
      transaction.update(userRef, {
        status: 'under_review',
        updatedAt: submittedAt,
        rejectionReason: FieldValue.delete(),
      });
      transaction.create(historyRef, {
        type: previousStatus === 'pending' ? 'submitted' : 'resubmitted',
        previousStatus,
        status: 'under_review',
        actorId: identity.uid,
        createdAt: submittedAt,
        application: fields,
        documentPath,
        previousDocumentPath: previousPath,
        documentReplaced: Boolean(previousPath && previousPath !== documentPath),
        cleanupStatus: previousPath && previousPath !== documentPath ? 'pending' : 'not_required',
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Choose a new license')) {
      return sendJson(res, 400, { error: error.message });
    }
    if (error instanceof Error && (
      error.message.includes('account is required') ||
      error.message.includes('cannot be submitted') ||
      error.message.includes('path is invalid') ||
      error.message.includes('could not be found')
    )) {
      return sendJson(res, 400, { error: error.message });
    }
    console.error('Lawyer verification submission failed:', error);
    return sendJson(res, 500, { error: 'Unable to submit your application. Please try again.' });
  }

  let cleanupWarning: string | undefined;
  if (previousPath && previousPath !== documentPath) {
    try {
      await deleteSupersededDocument(previousPath);
      await historyRef.update({ cleanupStatus: 'deleted' });
    } catch (error) {
      console.error('Could not delete the superseded license document:', error);
      try {
        await historyRef.update({ cleanupStatus: 'failed' });
      } catch (historyError) {
        console.error('Could not record license document cleanup status:', historyError);
      }
      cleanupWarning = 'Your application was submitted, but the previous license file could not be removed. Please contact support.';
    }
  }

  return sendJson(res, 200, { success: true, status: 'under_review', cleanupWarning });
}
