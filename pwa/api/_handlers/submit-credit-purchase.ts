import { createHash } from 'node:crypto';
import { head } from '@vercel/blob';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

const PACKS: Record<string, { credits: number; amount: number; name: string }> = {
  starter: { credits: 10, amount: 100, name: 'Starter Pack' },
  professional: { credits: 100, amount: 1000, name: 'Professional Pack' },
  elite: { credits: 200, amount: 1800, name: 'Elite Pack' },
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const token = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '';
  const identity = token ? await getAdminAuth().verifyIdToken(token, true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
  const body = req.body || {};
  const pack = typeof body.packageId === 'string' && Object.prototype.hasOwnProperty.call(PACKS, body.packageId) ? PACKS[body.packageId] : undefined;
  const senderTitle = typeof body.senderTitle === 'string' ? body.senderTitle.trim() : '';
  const senderNumber = typeof body.senderNumber === 'string' ? body.senderNumber.trim() : '';
  const transactionId = typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
  const transactionDateTime = typeof body.transactionDateTime === 'string' ? body.transactionDateTime.trim() : '';
  const proofUrl = body.proofUrl || null;
  if (!pack || Number(body.transactionAmount) !== pack.amount || !senderTitle || senderTitle.length > 150 || !senderNumber || senderNumber.length > 30 || !transactionId || transactionId.length > 100 || !transactionDateTime || transactionDateTime.length > 50 || (proofUrl !== null && (typeof proofUrl !== 'string' || !new RegExp(`^blob:receipts/${identity.uid}/blob-[A-Za-z0-9._-]+$`).test(proofUrl)))) {
    return res.status(400).json({ error: 'Check the payment details and selected package.' });
  }
  const db = getAdminDb();
  const id = createHash('sha256').update(`${identity.uid}:${transactionId.toUpperCase()}`).digest('hex');
  try {
    if (proofUrl) await head(proofUrl.slice(5), { token: process.env.BLOB_READ_WRITE_TOKEN });
    const result = await db.runTransaction(async tx => {
      const user = await tx.get(db.collection('users').doc(identity.uid));
      if (!user.exists || user.get('role') !== 'lawyer' || user.get('status') === 'suspended') throw new Error('A valid lawyer account is required.');
      const ref = db.collection('credit_purchases').doc(id);
      const existing = await tx.get(ref);
      if (existing.exists) {
        if (existing.get('lawyerId') === identity.uid && existing.get('packageId') === body.packageId) return { alreadySubmitted: true };
        throw new Error('This payment reference was already submitted.');
      }
      const now = new Date().toISOString();
      const message = `Your request for ${pack.name} (PKR ${pack.amount}) is pending admin verification.`;
      tx.create(ref, { lawyerId: identity.uid, packageId: body.packageId, planName: pack.name, credits: pack.credits, amount: pack.amount, senderTitle, senderNumber, transactionId, transactionAmount: pack.amount, transactionDateTime, proofUrl, status: 'pending', createdAt: now });
      tx.create(db.collection('notifications').doc(), { userId: identity.uid, title: 'Transaction Submitted', body: message, message, read: false, status: 'pending', createdAt: now });
      return { alreadySubmitted: false };
    });
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error('Credit purchase submission failed:', error);
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('A valid lawyer') || message.startsWith('This payment reference')) return res.status(400).json({ error: message });
    return res.status(500).json({ error: 'Could not submit your payment request. Please try again.' });
  }
}
