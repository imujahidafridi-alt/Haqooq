import { del, list } from '@vercel/blob';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

async function deleteFiles(prefix: string, token: string) {
  let cursor: string | undefined;
  do {
    const result = await list({ prefix, token, cursor, limit: 100 });
    if (result.blobs.length) await del(result.blobs.map(blob => blob.url), { token });
    cursor = result.hasMore ? result.cursor : undefined;
  } while (cursor);
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const bearer = req.headers.authorization || '';
  const identity = bearer.startsWith('Bearer ') ? await getAdminAuth().verifyIdToken(bearer.slice(7), true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
  if (!identity.auth_time || Date.now() / 1000 - identity.auth_time > 300) return res.status(401).json({ error: 'Please confirm your identity again before deleting your account.' });
  const privateToken = process.env.BLOB_READ_WRITE_TOKEN;
  const avatarToken = process.env.AVATARS_READ_WRITE_TOKEN;
  if (!privateToken || !avatarToken) return res.status(503).json({ error: 'Account deletion is temporarily unavailable. Please contact support.' });
  const db = getAdminDb();
  const userRef = db.collection('users').doc(identity.uid);
  try {
    const profile = await userRef.get();
    if (!profile.exists || profile.get('role') === 'admin') return res.status(403).json({ error: 'This account cannot be deleted here.' });
    await userRef.update({ status: 'suspended', accountState: 'deletion_pending', deletionRequestedAt: FieldValue.serverTimestamp() });
    await deleteFiles(`credentials/${identity.uid}/`, privateToken);
    await deleteFiles(`receipts/${identity.uid}/`, privateToken);
    await deleteFiles(`avatars/${identity.uid}/`, avatarToken);
    await db.recursiveDelete(db.collection('lawyer_verifications').doc(identity.uid));
    await db.collection('registration_intents').doc(identity.uid).delete();
    await userRef.set({ id: identity.uid, role: profile.get('role'), displayName: 'Deleted User', status: 'suspended', accountState: 'deleted', deletedAt: FieldValue.serverTimestamp() });
    await getAdminAuth().deleteUser(identity.uid);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Account deletion failed:', error);
    return res.status(500).json({ error: 'Deletion could not be completed. Please try again or contact support.' });
  }
}
