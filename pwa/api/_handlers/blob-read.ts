import { issueSignedToken, presignUrl } from '@vercel/blob';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const authorization = req.headers.authorization || '';
    const identity = authorization.startsWith('Bearer ')
      ? await getAdminAuth().verifyIdToken(authorization.slice(7), true).catch(() => null) : null;
    if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
    const pathname = req.body?.pathname;
    if (typeof pathname !== 'string' || !/^(credentials|receipts)\/[^/]+\/[A-Za-z0-9.-]+$/.test(pathname)) {
      return res.status(400).json({ error: 'Invalid file.' });
    }
    const ownerId = pathname.split('/')[1];
    const profile = await getAdminDb().collection('users').doc(identity.uid).get();
    if (!profile.exists || profile.get('status') === 'suspended' ||
        (ownerId !== identity.uid && profile.get('role') !== 'admin')) {
      return res.status(403).json({ error: 'You do not have access to this file.' });
    }
    const validUntil = Date.now() + 5 * 60 * 1000;
    const signed = await issueSignedToken({ pathname, operations: ['get'], validUntil });
    const { presignedUrl } = await presignUrl(signed, { pathname, operation: 'get', access: 'private', validUntil });
    return res.status(200).json({ url: presignedUrl });
  } catch (error) {
    console.error('Private file access failed:', error);
    return res.status(500).json({ error: 'Unable to open this file.' });
  }
}
