// Run from mobile with firebase emulators:exec --config firebase.emulator.json --only firestore --project demo-haqooq "node firebase-functions/test/marketplace.emulator.cjs".
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase/app');
const {
  getFirestore, connectFirestoreEmulator, setDoc, doc, getDoc, getDocs, updateDoc,
  writeBatch, collection, query, where, orderBy, terminate
} = require('firebase/firestore');

const projectId = 'demo-haqooq';
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
process.env.GCLOUD_PROJECT = projectId;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId });
const backend = require('../lib/index.js');
const admin = require('firebase-admin');
const server = admin.firestore();
const apps = [];

function account(role) {
  const uid = randomUUID();
  const app = initializeApp({ projectId, apiKey: 'demo' }, uid);
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, email: uid + '@example.test' } });
  apps.push({ app, db });
  return { uid, db, profile: { id: uid, role, status: role === 'client' ? 'verified' : 'pending',
    isPremium: false, credits: role === 'client' ? 0 : 10 } };
}

async function testWorkflow() {
  const owner = account('client');
  const advocates = [account('lawyer'), account('lawyer')];
  const caseId = randomUUID();
  for (const actor of [owner, ...advocates]) {
    const ref = doc(actor.db, 'users', actor.uid);
    await setDoc(ref, actor.profile);
    if (actor.profile.role === 'lawyer') {
      await assert.rejects(updateDoc(ref, { status: 'verified' }), { code: 'permission-denied' });
      const verification = doc(actor.db, 'lawyer_verifications', actor.uid);
      await setDoc(verification, { fullName: 'Draft Lawyer', barCouncil: '', licenseNumber: '',
        courtLevel: '', enrollmentDate: '', expiryDate: '', relativeName: '', status: 'draft' });
      assert.equal((await getDoc(verification)).get('status'), 'draft');
      await assert.rejects(updateDoc(verification, { licenseNumber: '12A' }), { code: 'permission-denied' });
      await updateDoc(verification, { licenseNumber: '00123' });
      assert.equal((await getDoc(verification)).get('licenseNumber'), '00123');
      const details = { fullName: 'Test Lawyer', barCouncil: 'Punjab Bar Council', licenseNumber: '1234',
        courtLevel: 'lower_court', enrollmentDate: '', expiryDate: '', relativeName: '',
        documentPath: 'credentials/' + actor.uid + '/license', declaration: true, status: 'submitted', submittedAt: Date.now() };
      const submit = writeBatch(actor.db);
      submit.set(verification, details);
      submit.update(ref, { status: 'under_review', updatedAt: Date.now() });
      await assert.rejects(submit.commit(), { code: 'permission-denied' });
      await server.doc('lawyer_verifications/' + actor.uid).set(details);
      await server.doc('users/' + actor.uid).update({ status: 'under_review', updatedAt: Date.now() });
      assert.equal((await getDoc(verification)).data().licenseNumber, '1234');
      await assert.rejects(getDoc(doc(owner.db, 'lawyer_verifications', actor.uid)), { code: 'permission-denied' });
      await assert.rejects(setDoc(verification, { ...details, fullName: 'Changed' }), { code: 'permission-denied' });
      await server.doc('lawyer_verifications/' + actor.uid).update({ status: 'more_info', reviewReason: 'Please clarify.' });
      await server.doc('users/' + actor.uid).update({ status: 'more_info' });
      const resubmit = writeBatch(actor.db);
      resubmit.set(verification, { ...details, fullName: 'Updated Lawyer' });
      resubmit.update(ref, { status: 'under_review', updatedAt: Date.now() });
      await assert.rejects(resubmit.commit(), { code: 'permission-denied' });
      await server.doc('lawyer_verifications/' + actor.uid).set({ ...details, fullName: 'Updated Lawyer' });
      await server.doc('users/' + actor.uid).update({ status: 'verified' });
    }
  }
  await assert.rejects(setDoc(doc(advocates[0].db, 'credit_purchases', randomUUID()), {
    lawyerId: advocates[0].uid, status: 'pending'
  }), { code: 'permission-denied' });
  await assert.rejects(setDoc(doc(advocates[0].db, 'reports', randomUUID()), {
    reporterId: advocates[0].uid, entityId: caseId, entityType: 'case',
    category: 'spam', reason: '', status: 'resolved', createdAt: Date.now()
  }), { code: 'permission-denied' });
  const matter = doc(owner.db, 'cases', caseId);
  await setDoc(matter, { clientId: owner.uid, title: 'Family law consultation',
    description: 'I would like a consultation regarding a family matter.', category: 'Family Law',
    status: 'open', budgetType: 'open_to_quotes', timeline: [], createdAt: Date.now() });
  const feed = await getDocs(query(collection(advocates[0].db, 'cases'), where('status', '==', 'open'), orderBy('createdAt', 'desc')));
  assert.ok(feed.docs.some(entry => entry.id === caseId));
  const bid = lawyer => backend.submitProposal.run({ caseId, bidAmount: 6000, message: 'Available for consultation' }, { auth: { uid: lawyer.uid } });
  await Promise.all(advocates.map(bid));
  await assert.rejects(bid(advocates[0]), { code: 'already-exists' });
  for (const lawyer of advocates) assert.equal((await server.doc('users/' + lawyer.uid).get()).get('credits'), 9);
  const proposals = await getDocs(query(collection(owner.db, 'proposals'), where('caseId', '==', caseId)));
  assert.equal(proposals.size, 2);
  const accept = (proposalId, uid = owner.uid) => backend.acceptCaseProposal.run({ caseId, proposalId }, { auth: { uid } });
  await assert.rejects(accept(proposals.docs[0].id, advocates[0].uid), { code: 'permission-denied' });
  const decisions = await Promise.allSettled(proposals.docs.map(entry => accept(entry.id)));
  assert.equal(decisions.filter(result => result.status === 'fulfilled').length, 1);
  const assigned = (await getDoc(matter)).data();
  await accept(assigned.acceptedProposalId);
  const states = await server.collection('proposals').where('caseId', '==', caseId).get();
  assert.deepEqual(states.docs.map(entry => entry.get('status')).sort(), ['accepted', 'rejected']);
  const lawyer = advocates.find(actor => actor.uid === assigned.assignedLawyerId);
  const loser = advocates.find(actor => actor !== lawyer);
  const thread = doc(owner.db, 'chats', caseId);
  assert.deepEqual((await getDoc(thread)).get('participants'), [owner.uid, lawyer.uid]);
  await assert.rejects(getDoc(doc(loser.db, 'chats', caseId)), { code: 'permission-denied' });
  const message = doc(collection(thread, 'messages'));
  const send = writeBatch(owner.db);
  send.update(thread, { lastMessage: 'Hello' });
  send.set(message, { chatId: caseId, senderId: owner.uid, text: 'Hello' });
  await send.commit();
  assert.equal((await getDoc(doc(lawyer.db, message.path))).get('text'), 'Hello');
  await assert.rejects(updateDoc(doc(lawyer.db, matter.path), { timeline: ['Hearing scheduled'] }), { code: 'permission-denied' });
  await assert.rejects(updateDoc(matter, { status: 'closed', timeline: ['Hearing scheduled', 'Closed'] }), { code: 'permission-denied' });
  await server.doc(matter.path).update({ status: 'closed', timeline: ['Hearing scheduled', 'Closed'] });
  const review = doc(owner.db, 'reviews', caseId);
  const rate = writeBatch(owner.db);
  rate.set(review, { caseId, lawyerId: lawyer.uid, clientId: owner.uid, rating: 5 });
  rate.update(matter, { hasBeenRated: true });
  await assert.rejects(rate.commit(), { code: 'permission-denied' });
  await server.doc(review.path).set({ caseId, lawyerId: lawyer.uid, clientId: owner.uid, rating: 5 });
  await server.doc(matter.path).update({ hasBeenRated: true });
  await assert.rejects(setDoc(review, { rating: 1 }), { code: 'permission-denied' });
  const snapshot = await server.doc(review.path).get();
  await backend.onReviewCreated.run(snapshot, { params: { reviewId: caseId } });
  await backend.onReviewCreated.run(snapshot, { params: { reviewId: caseId } });
  assert.equal((await server.doc('users/' + lawyer.uid).get()).get('ratingCount'), 1);
  console.log('PASS registration, verification, marketplace query, bid debit, competing hires, chat, closure and review replay');
}

testWorkflow().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await Promise.all(apps.map(async ({ app, db }) => { await terminate(db); await deleteApp(app); }));
  await admin.app().delete();
});
