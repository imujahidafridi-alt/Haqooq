import { randomUUID } from 'node:crypto';
import { issueSignedToken, presignUrl } from '@vercel/blob';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

const ALLOWED: Record<string, { access: 'public' | 'private'; maxSize: number; types: string[] }> = {
  avatar: { access: 'public', maxSize: 5 * 1024 * 1024 - 1, types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] },
  receipt: { access: 'private', maxSize: 10 * 1024 * 1024 - 1, types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] },
  license: { access: 'private', maxSize: 10 * 1024 * 1024 - 1, types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'] },
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  try {
    const bearer = req.headers.authorization || '';
    if (!bearer.startsWith('Bearer ')) return res.status(401).json({ error: 'Please sign in again.' });
    const identity = await getAdminAuth().verifyIdToken(bearer.slice(7), true).catch(() => null);
    if (!identity) return res.status(401).json({ error: 'Please sign in again.' });

    const kind = req.body?.kind;
    const contentType = req.body?.contentType;
    const size = req.body?.size;
    const policy = typeof kind === 'string' && Object.hasOwn(ALLOWED, kind) ? ALLOWED[kind] : undefined;
    if (!policy || !policy.types.includes(contentType) || !Number.isSafeInteger(size) || size <= 0 || size > policy.maxSize) {
      return res.status(400).json({ error: 'Choose a JPEG, PNG, WebP or GIF image within the size limit. License documents may also be PDF.' });
    }
    const profile = await getAdminDb().collection('users').doc(identity.uid).get();
    if (!profile.exists || profile.get('status') === 'suspended') return res.status(403).json({ error: 'Account unavailable.' });
    if (kind !== 'avatar' && profile.get('role') !== 'lawyer') return res.status(403).json({ error: 'Lawyer account required.' });
    if (kind === 'license' && !['pending', 'rejected', 'more_info'].includes(profile.get('status'))) {
      return res.status(403).json({ error: 'Your application cannot be edited right now.' });
    }
    const storeToken = policy.access === 'public' ? process.env.AVATARS_READ_WRITE_TOKEN : process.env.BLOB_READ_WRITE_TOKEN;
    if (!storeToken) return res.status(503).json({ error: 'File storage is not configured.' });
    const extension = contentType === 'application/pdf' ? 'pdf' : contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : contentType === 'image/gif' ? 'gif' : 'jpg';
    const prefix = kind === 'avatar' ? 'avatars' : kind === 'receipt' ? 'receipts' : 'credentials';
    const pathname = `${prefix}/${identity.uid}/blob-${randomUUID()}.${extension}`;
    const validUntil = Date.now() + 5 * 60 * 1000;
    const signed = await issueSignedToken({
      token: storeToken, pathname, operations: ['put'], allowedContentTypes: [contentType],
      maximumSizeInBytes: policy.maxSize, validUntil
    });
    const { presignedUrl } = await presignUrl(signed, {
      pathname, operation: 'put', access: policy.access, allowedContentTypes: [contentType],
      maximumSizeInBytes: policy.maxSize, validUntil, addRandomSuffix: false, allowOverwrite: false
    });
    return res.status(200).json({ uploadUrl: presignedUrl, pathname, access: policy.access });
  } catch (error) {
    console.error('Blob upload authorization failed:', error);
    return res.status(500).json({ error: 'Unable to authorize the upload.' });
  }
}
