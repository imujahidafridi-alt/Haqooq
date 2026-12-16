import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { getApps, initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

vi.mock('../api/_lib/firebaseAdmin.js', async () => {
  const { getApps, initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const app = getApps().find(item => item.name === 'marketplace-test') || initializeApp({ projectId: 'demo-haqooq' }, 'marketplace-test');
  return { getAdminDb: () => getFirestore(app), getAdminAuth: () => ({ verifyIdToken: async (token: string) => ({ uid: token, auth_time: Date.now() / 1000 - (token.startsWith('stale-') ? 600 : 0) }), deleteUser: async () => undefined }) };
});
vi.mock('@vercel/blob', () => ({ list: async () => ({ blobs: [], hasMore: false }), del: async () => undefined, head: async () => ({}) }));

import submitBid from '../api/submit-proposal';
import acceptProposal from '../api/accept-proposal';
import submitPurchase from '../api/submit-credit-purchase';
import submitRating from '../api/submit-rating';
import submitReport from '../api/submit-report';
import updateCase from '../api/update-case';
import deleteAccount from '../api/delete-account';
import { applySpamRefunds, planSpamRefunds } from '../../web/lib/server/spamRefunds';

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });
const enabled = /^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '');
const suite = enabled ? describe : describe.skip;

suite('Vercel marketplace endpoints against Firestore emulator', () => {
  const id = randomUUID();
  const lawyer = `lawyer-${id}`;
  const otherLawyer = `lawyer2-${id}`;
  const client = `client-${id}`;
  const caseId = `case-${id}`;
  let db: FirebaseFirestore.Firestore;
  const invoke = async (handler: any, uid: string, body: unknown) => {
    let status = 200;
    let payload: any;
    const res: any = { setHeader: () => {}, status: (code: number) => { status = code; return res; }, json: (body: any) => { payload = body; return res; }, end: () => res };
    await handler({ method: 'POST', headers: { authorization: `Bearer ${uid}` }, body }, res);
    return { status, payload };
  };
  beforeAll(async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'test-private';
    process.env.AVATARS_READ_WRITE_TOKEN = 'test-public';
    const app = getApps().find(item => item.name === 'marketplace-test') || initializeApp({ projectId: 'demo-haqooq' }, 'marketplace-test');
    db = getFirestore(app);
    await Promise.all([
      db.collection('users').doc(lawyer).set({ role: 'lawyer', status: 'verified', credits: 1 }),
      db.collection('users').doc(otherLawyer).set({ role: 'lawyer', status: 'verified', credits: 1 }),
      db.collection('users').doc(client).set({ role: 'client', status: 'verified' }),
      db.collection('cases').doc(caseId).set({ clientId: client, status: 'open', timeline: [] }),
    ]);
  });
  afterAll(async () => {
    if (db) {
      const groups = ['users', 'cases', 'proposals', 'transactions', 'notifications', 'credit_purchases', 'chats', 'reviews', 'reports', 'report_limits', 'audit_logs'];
      for (const group of groups) {
        const docs = await db.collection(group).get();
        const matching = docs.docs.filter(doc => JSON.stringify(doc.data()).includes(id) || doc.id.includes(id));
        await Promise.all(matching.map(doc => doc.ref.delete()));
      }
    }
    const app = getApps().find(item => item.name === 'marketplace-test');
    if (app) await deleteApp(app);
  });
  it('creates a payment request once and derives pack values server-side', async () => {
    const body = { packageId: 'professional', transactionAmount: 1000, transactionId: `TX-${id}`, senderTitle: 'Test', senderNumber: '03000000000', transactionDateTime: '2026-12-16 10:00', credits: 9999 };
    const results = await Promise.all([invoke(submitPurchase, lawyer, body), invoke(submitPurchase, lawyer, body)]);
    expect(results.map(result => result.status)).toEqual([200, 200]);
    expect(results.filter(result => result.payload.alreadySubmitted)).toHaveLength(1);
    const entries = await db.collection('credit_purchases').where('lawyerId', '==', lawyer).get();
    expect(entries.size).toBe(1);
    expect(entries.docs[0].get('credits')).toBe(100);
    expect((await invoke(submitPurchase, lawyer, { ...body, transactionAmount: 100 })).status).toBe(400);
  });
  it('deducts exactly once for duplicate concurrent bids and rejects bids without credits', async () => {
    const body = { caseId, bidAmount: 6000, message: 'I can assist with this matter.' };
    const results = await Promise.all([invoke(submitBid, lawyer, body), invoke(submitBid, lawyer, body)]);
    expect(results.filter(result => result.status === 200)).toHaveLength(1);
    expect((await db.collection('users').doc(lawyer).get()).get('credits')).toBe(0);
    expect((await db.collection('transactions').doc(`bid_${caseId}_${lawyer}`).get()).get('creditsDeducted')).toBe(1);
    expect((await invoke(submitBid, lawyer, { ...body, caseId: `other-${id}` })).status).toBe(412);
    expect((await invoke(submitBid, otherLawyer, body)).status).toBe(200);
  });
  it('allows only the case owner to accept and permits only one competing hire', async () => {
    const first = `${caseId}_${lawyer}`;
    const second = `${caseId}_${otherLawyer}`;
    expect((await invoke(acceptProposal, otherLawyer, { caseId, proposalId: first })).status).toBe(400);
    const results = await Promise.all([invoke(acceptProposal, client, { caseId, proposalId: first }), invoke(acceptProposal, client, { caseId, proposalId: second })]);
    expect(results.filter(result => result.status === 200)).toHaveLength(1);
    const matter = await db.collection('cases').doc(caseId).get();
    expect(matter.get('status')).toBe('active');
    expect((await db.collection('chats').doc(caseId).get()).exists).toBe(true);
    expect((await invoke(acceptProposal, client, { caseId, proposalId: matter.get('acceptedProposalId') })).status).toBe(200);
  });
  it('limits reports and creates case updates with a notification', async () => {
    const openCase = `report-${id}`;
    await db.collection('cases').doc(openCase).set({ status: 'open', clientId: client });
    const body = { entityId: openCase, entityType: 'case', category: 'spam', reason: 'Test report' };
    expect((await invoke(submitReport, lawyer, body)).status).toBe(200);
    expect((await invoke(submitReport, lawyer, body)).status).toBe(400);
    const assigned = (await db.collection('cases').doc(caseId).get()).get('assignedLawyerId');
    expect((await invoke(updateCase, assigned, { caseId, action: 'milestone', title: 'Hearing', description: 'Scheduled' })).status).toBe(200);
    const notices = await db.collection('notifications').where('caseId', '==', caseId).get();
    expect(notices.docs.some(doc => doc.get('userId') === client && doc.get('title') === 'Case update')).toBe(true);
  });
  it('refunds each spam-case bid once, even if moderators retry concurrently', async () => {
    const spamCase = `spam-${id}`;
    const bidder = `refund-lawyer-${id}`;
    const proposalId = `${spamCase}_${bidder}`;
    await db.collection('users').doc(bidder).set({ credits: 0 });
    await db.collection('proposals').doc(proposalId).set({ caseId: spamCase, lawyerId: bidder });
    await db.collection('transactions').doc(`bid_${proposalId}`).set({ userId: bidder, creditsDeducted: 1 });
    const refund = () => db.runTransaction(async tx => {
      const entries = await planSpamRefunds(db, tx, spamCase);
      applySpamRefunds(tx, entries, `report-${id}`, new Date().toISOString());
      return entries.length;
    });
    const results = await Promise.all([refund(), refund()]);
    expect(results.sort()).toEqual([0, 1]);
    expect((await db.collection('users').doc(bidder).get()).get('credits')).toBe(1);
    expect((await db.collection('transactions').doc(`refund_${proposalId}`).get()).exists).toBe(true);
    const notifications = await db.collection('notifications').where('userId', '==', bidder).get();
    expect(notifications.size).toBe(1);
  });
  it('records one rating and updates the assigned lawyer exactly once', async () => {
    expect((await invoke(updateCase, client, { caseId, action: 'close' })).status).toBe(200);
    const matter = await db.collection('cases').doc(caseId).get();
    const assigned = matter.get('assignedLawyerId');
    const body = { caseId, rating: 5, reviewText: 'Helpful advice' };
    expect((await invoke(submitRating, otherLawyer, body)).status).toBe(400);
    const results = await Promise.all([invoke(submitRating, client, body), invoke(submitRating, client, body)]);
    expect(results.filter(result => result.status === 200)).toHaveLength(1);
    const profile = await db.collection('users').doc(assigned).get();
    expect(profile.get('ratingCount')).toBe(1);
    expect(profile.get('rating')).toBe(5);
    expect((await db.collection('reviews').doc(caseId).get()).get('aggregatedAt')).toBeTruthy();
  });
  it('anonymizes the profile through the server before removing authentication', async () => {
    const uid = `deletion-${id}`;
    await db.collection('users').doc(uid).set({ id: uid, role: 'client', status: 'verified', email: 'private@example.test', phone: '03000000000' });
    expect((await invoke(deleteAccount, `stale-${uid}`, {})).status).toBe(401);
    expect((await invoke(deleteAccount, uid, {})).status).toBe(200);
    const profile = await db.collection('users').doc(uid).get();
    expect(profile.get('accountState')).toBe('deleted');
    expect(profile.get('email')).toBeUndefined();
    expect(profile.get('phone')).toBeUndefined();
  });
});
