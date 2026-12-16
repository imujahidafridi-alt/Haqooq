import { auth } from '../lib/firebase';

export type BlobKind = 'avatar' | 'license' | 'receipt';

export interface LawyerVerificationSubmission {
  fullName: string;
  barCouncil: string;
  licenseNumber: string;
  courtLevel: string;
  enrollmentDate: string;
  expiryDate: string;
  relativeName: string;
  documentPath: string;
  declaration: true;
}

export async function submitLawyerVerification(application: LawyerVerificationSubmission) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/lawyer-verification-submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await currentUser.getIdToken()}` },
    body: JSON.stringify(application),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Unable to submit your application.');
  return payload as { success: true; status: 'under_review'; cleanupWarning?: string };
}

export async function uploadFile(kind: BlobKind, file: Blob, contentType = file.type) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/blob-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await currentUser.getIdToken()}` },
    body: JSON.stringify({ kind, contentType, size: file.size }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Unable to authorize the upload.');
  const upload = await fetch(payload.uploadUrl, {
    method: 'PUT',
    headers: { 'x-api-version': '13', 'x-vercel-blob-access': payload.access, 'x-content-type': contentType, 'content-type': contentType },
    body: file,
  });
  if (!upload.ok) throw new Error('The file upload failed. Please try again.');
  const result = await upload.json();
  if (result.pathname !== payload.pathname) throw new Error('The uploaded file could not be confirmed.');
  return { pathname: result.pathname, url: result.url };
}

export async function getPrivateFileUrl(pathname: string) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/blob-read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await currentUser.getIdToken()}` },
    body: JSON.stringify({ pathname }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Unable to open this file.');
  return payload.url as string;
}
