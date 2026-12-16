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

import submitBid from '../api/_handlers/submit-proposal';
import acceptProposal from '../api/_handlers/accept-proposal';
import updateProposal from '../api/_handlers/update-proposal';
import submitPurchase from '../api/_handlers/submit-credit-purchase';
import submitRating from '../api/_handlers/submit-rating';
import submitReport from '../api/_handlers/submit-report';
import updateCase from '../api/_handlers/update-case';
import getCaseProposals from '../api/_handlers/case-proposals';
import deleteAccount from '../api/_handlers/delete-account';
import submitLawyerVerification from '../api/_handlers/lawyer-verification-submit';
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
  const invokeGet = async (handler: any, uid: string, query: Record<string, string>) => {
    let status = 200;
    let payload: any;
    const res: any = { setHeader: () => {}, status: (code: number) => { status = code; return res; }, json: (body: any) => { payload = body; return res; }, end: () => res };
    await handler({ method: 'GET', headers: { authorization: `Bearer ${uid}` }, query }, res);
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
      const groups = ['users', 'cases', 'proposals', 'transactions', 'notifications', 'credit_purchases', 'chats', 'reviews', 'reports', 'report_limits', 'audit_logs', 'lawyer_verifications', 'case_deadline_reminders', 'case_proposal_reconciliations'];
      for (const group of groups) {
        const docs = await db.collection(group).get();
        const matching = docs.docs.filter(doc => JSON.stringify(doc.data()).includes(id) || doc.id.includes(id));
        await Promise.all(matching.map(doc => group === 'lawyer_verifications' ? db.recursiveDelete(doc.ref) : doc.ref.delete()));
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
  it('rejects letters in license numbers and preserves leading zeroes', async () => {
    const uid = `verification-${id}`;
    await db.collection('users').doc(uid).set({ role: 'lawyer', status: 'pending' });
    const body = { fullName: 'Test Lawyer', barCouncil: 'Punjab Bar Council', licenseNumber: '001A', courtLevel: 'lower_court', enrollmentDate: '', expiryDate: '', relativeName: '', declaration: true, documentPath: `credentials/${uid}/blob-test.pdf` };
    expect((await invoke(submitLawyerVerification, uid, body)).status).toBe(400);
    const result = await invoke(submitLawyerVerification, uid, { ...body, licenseNumber: '00123' });
    expect(result.status).toBe(200);
    expect((await db.collection('lawyer_verifications').doc(uid).get()).get('licenseNumber')).toBe('00123');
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
  it('lets lawyers edit or withdraw pending proposals and charges a new credit on resubmission', async () => {
    const resubmitLawyer = `resubmit-lawyer-${id}`;
    const resubmitCase = `resubmit-case-${id}`;
    await Promise.all([
      db.collection('users').doc(resubmitLawyer).set({ role: 'lawyer', status: 'verified', credits: 3 }),
      db.collection('cases').doc(resubmitCase).set({ clientId: client, status: 'open', proposalCount: 0, pendingProposalCount: 0, timeline: [] }),
    ]);

    const body = { caseId: resubmitCase, bidAmount: 10000, message: 'I can assist with this matter.' };
    expect((await invoke(submitBid, resubmitLawyer, body)).status).toBe(200);
    const proposalId = `${resubmitCase}_${resubmitLawyer}`;
    expect((await invoke(updateProposal, resubmitLawyer, {
      proposalId,
      action: 'edit',
      bidAmount: 12000,
      message: 'I can provide focused legal representation.',
    })).status).toBe(200);
    expect((await db.collection('users').doc(resubmitLawyer).get()).get('credits')).toBe(2);
    expect((await invoke(updateProposal, resubmitLawyer, { proposalId, action: 'withdraw' })).status).toBe(200);
    expect((await db.collection('users').doc(resubmitLawyer).get()).get('credits')).toBe(2);

    expect((await invoke(submitBid, resubmitLawyer, body)).status).toBe(200);
    expect((await db.collection('users').doc(resubmitLawyer).get()).get('credits')).toBe(1);
    expect((await db.collection('proposals').doc(proposalId).get()).get('attempt')).toBe(2);
    expect((await db.collection('transactions').doc(`bid_${proposalId}_2`).get()).get('creditsDeducted')).toBe(1);
    const refundedAttempts = await db.runTransaction(async (tx) => {
      const refunds = await planSpamRefunds(db, tx, resubmitCase);
      applySpamRefunds(tx, refunds, `report-${resubmitCase}`, new Date().toISOString());
      return refunds.length;
    });
    expect(refundedAttempts).toBe(2);
    expect((await db.collection('users').doc(resubmitLawyer).get()).get('credits')).toBe(3);
  });
  it('accepts an existing paused-case proposal beyond the former 450-proposal transaction limit', async () => {
    const largeCaseId = `large-case-${id}`;
    const selectedProposalId = `selected-${largeCaseId}`;
    await db.collection('cases').doc(largeCaseId).set({ clientId: client, status: 'paused', timeline: [] });
    const batch = db.batch();
    for (let index = 0; index < 451; index += 1) {
      const proposalId = index === 0 ? selectedProposalId : `proposal-${largeCaseId}-${index}`;
      batch.set(db.collection('proposals').doc(proposalId), {
        caseId: largeCaseId,
        lawyerId: lawyer,
        status: 'pending',
      });
    }
    await batch.commit();

    const response = await invoke(acceptProposal, client, { caseId: largeCaseId, proposalId: selectedProposalId });
    expect(response.status).toBe(200);
    expect((await db.collection('proposals').doc(selectedProposalId).get()).get('status')).toBe('accepted');
    expect((await db.collection('proposals').where('caseId', '==', largeCaseId).where('status', '==', 'rejected').count().get()).data().count).toBe(450);
  });
  it('paginates proposal review and derives closed-case outcomes', async () => {
    const reviewCaseId = `review-case-${id}`;
    await db.collection('cases').doc(reviewCaseId).set({ clientId: client, status: 'active', acceptedProposalId: `review-proposal-${id}-0` });
    const batch = db.batch();
    for (let index = 0; index < 30; index += 1) {
      batch.set(db.collection('proposals').doc(`review-proposal-${id}-${index}`), {
        caseId: reviewCaseId,
        lawyerId: index === 0 ? lawyer : otherLawyer,
        bidAmount: 10000 + index,
        message: 'A proposal message for review.',
        status: 'pending',
        createdAt: index,
      });
    }
    await batch.commit();

    const first = await invokeGet(getCaseProposals, client, { caseId: reviewCaseId, sort: 'newest', status: 'all' });
    expect(first.status).toBe(200);
    expect(first.payload.items).toHaveLength(25);
    expect(first.payload.items.every((item: any) => item.status === 'rejected')).toBe(true);
    const second = await invokeGet(getCaseProposals, client, {
      caseId: reviewCaseId,
      sort: 'newest',
      status: 'all',
      cursor: first.payload.nextCursor,
    });
    expect(second.status).toBe(200);
    expect(second.payload.items).toHaveLength(5);
    expect(second.payload.items.find((item: any) => item.id === `review-proposal-${id}-0`)?.status).toBe('accepted');
    expect(second.payload.pendingCount).toBe(0);
  });
  it('allows the client to pause, resume, edit, and cancel a listing', async () => {
    const managedCaseId = `managed-case-${id}`;
    await db.collection('cases').doc(managedCaseId).set({
      clientId: client,
      status: 'open',
      title: 'A test legal matter',
      description: 'A sufficiently detailed legal case description.',
      category: 'Family Law',
      city: 'Peshawar',
      timeline: [],
    });
    const pendingProposalId = `managed-proposal-${id}`;
    await db.collection('proposals').doc(pendingProposalId).set({ caseId: managedCaseId, status: 'pending' });

    expect((await invoke(updateCase, client, { caseId: managedCaseId, action: 'pause' })).status).toBe(200);
    expect((await db.collection('cases').doc(managedCaseId).get()).get('status')).toBe('paused');
    expect((await invoke(updateCase, client, { caseId: managedCaseId, action: 'resume' })).status).toBe(200);
    expect((await invoke(updateCase, client, {
      caseId: managedCaseId,
      action: 'edit',
      title: 'Updated legal matter',
      description: 'This is a sufficiently detailed updated legal case.',
      category: 'Civil Litigation',
      city: 'Lahore',
    })).status).toBe(200);
    expect((await db.collection('cases').doc(managedCaseId).get()).get('title')).toBe('Updated legal matter');
    expect((await invoke(updateCase, client, { caseId: managedCaseId, action: 'cancel' })).status).toBe(200);
    expect((await db.collection('proposals').doc(pendingProposalId).get()).get('status')).toBe('rejected');
  });
  it('requires mutual resolution and blocks new requests while a dispute awaits review', async () => {
    const disputedCaseId = `disputed-case-${id}`;
    await db.collection('cases').doc(disputedCaseId).set({
      clientId: client,
      assignedLawyerId: lawyer,
      status: 'active',
      timeline: [],
    });

    expect((await invoke(updateCase, client, {
      caseId: disputedCaseId,
      action: 'request_resolution',
      reason: 'The agreed legal work has been completed.',
    })).status).toBe(200);
    expect((await invoke(updateCase, lawyer, {
      caseId: disputedCaseId,
      action: 'dispute_resolution',
      reason: 'One agreed filing still needs to be completed.',
    })).status).toBe(200);
    const disputedCase = await db.collection('cases').doc(disputedCaseId).get();
    expect(disputedCase.get('status')).toBe('active');
    expect(disputedCase.get('resolution.status')).toBe('disputed');
    expect((await invoke(updateCase, client, {
      caseId: disputedCaseId,
      action: 'request_resolution',
      reason: 'Trying to request again before review.',
    })).status).toBe(400);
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
    expect(notices.docs.some(doc => doc.get('userId') === client && doc.get('title') === 'New case timeline update' && doc.get('body') === 'Hearing: Scheduled')).toBe(true);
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
    const matter = await db.collection('cases').doc(caseId).get();
    const assigned = matter.get('assignedLawyerId');
    expect((await invoke(updateCase, assigned, {
      caseId,
      action: 'request_resolution',
      reason: 'The agreed case work has now been completed.',
    })).status).toBe(200);
    expect((await invoke(updateCase, assigned, { caseId, action: 'confirm_resolution' })).status).toBe(400);
    expect((await invoke(updateCase, client, { caseId, action: 'confirm_resolution' })).status).toBe(200);
    expect((await db.collection('cases').doc(caseId).get()).get('status')).toBe('closed');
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
