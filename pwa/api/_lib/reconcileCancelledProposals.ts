import { FieldPath, Firestore } from 'firebase-admin/firestore';

export const reconcileCancelledProposals = async (db: Firestore, caseId: string) => {
  let lastDocument: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  const pageSize = 200;

  while (true) {
    let proposalsQuery = db.collection('proposals')
      .where('caseId', '==', caseId)
      .orderBy(FieldPath.documentId())
      .limit(pageSize);
    if (lastDocument) proposalsQuery = proposalsQuery.startAfter(lastDocument);

    const page = await proposalsQuery.get();
    if (page.empty) break;

    const chats = await db.getAll(...page.docs.map((proposal) =>
      db.collection('chats').doc(`proposal-${caseId}-${proposal.id}`)
    ));
    const batch = db.batch();
    let writes = 0;
    for (let index = 0; index < page.docs.length; index += 1) {
      const proposal = page.docs[index];
      if (proposal.get('status') === 'pending') {
        batch.update(proposal.ref, { status: 'rejected', updatedAt: Date.now() });
        writes += 1;
        if (chats[index].exists) {
          batch.update(chats[index].ref, { status: 'archived', updatedAt: Date.now() });
          writes += 1;
        }
      }
    }
    if (writes > 0) await batch.commit();

    lastDocument = page.docs[page.docs.length - 1];
    if (page.size < pageSize) break;
  }

  await db.collection('case_proposal_reconciliations').doc(caseId).update({
    status: 'complete',
    updatedAt: Date.now(),
    completedAt: Date.now(),
  });
};
