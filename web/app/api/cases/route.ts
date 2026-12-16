import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { buildAuditLogPayload } from '@/lib/server/audit';
import { getAdminPage, getPageParams } from '@/lib/server/adminPagination';
import { applySpamRefunds, planSpamRefunds } from '@/lib/server/spamRefunds';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  try {
    const { cursor, search } = getPageParams(request);
    const collection = db.collection('cases');
    const page = await getAdminPage(collection, collection.orderBy('createdAt', 'desc'), cursor, search, (doc, term) =>
      [doc.id, doc.get('title'), doc.get('clientName'), doc.get('clientId'), doc.get('category'), doc.get('status')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
    return NextResponse.json({ cases: page.documents.map((doc) => ({ id: doc.id, ...doc.data() })), nextCursor: page.nextCursor });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load cases.' }, { status: 400 });
  }
};

export const PATCH = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Enter valid case details.' }, { status: 400 }); }
  const { caseId, reason, action = 'restore', isSpam = false } = body;
  if (typeof caseId !== 'string' || !caseId || caseId.includes('/') || typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 2000 || !['hide', 'restore'].includes(action) || typeof isSpam !== 'boolean' || (action === 'restore' && isSpam)) {
    return NextResponse.json({ error: 'Choose a valid action and provide a reason of at least 10 characters.' }, { status: 400 });
  }
  const db = getAdminDb();
  try {
    const refundedCredits = await db.runTransaction(async tx => {
      const ref = db.collection('cases').doc(caseId);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new Error('Case not found. Refresh the list and try again.');
      const previousStatus = snapshot.get('status');
      if (action === 'restore' && previousStatus !== 'hidden') throw new Error('Only a hidden case can be restored. Refresh the list and try again.');
      if (action === 'hide' && previousStatus !== 'open') throw new Error('Only an open case can be removed from the marketplace. Refresh the list and try again.');
      const now = new Date().toISOString();
      let refunds: Awaited<ReturnType<typeof planSpamRefunds>> = [];
      if (action === 'hide' && isSpam) refunds = await planSpamRefunds(db, tx, caseId);
      applySpamRefunds(tx, refunds, `case_${caseId}`, now);
      const nextStatus = action === 'hide' ? 'hidden' : 'open';
      tx.update(ref, action === 'hide'
        ? { status: 'hidden', moderationReason: reason.trim(), moderatedAt: now, moderatedBy: auth.uid }
        : { status: 'open', restoredAt: now, restoredBy: auth.uid, restorationReason: reason.trim() });
      tx.set(db.collection('audit_logs').doc(), buildAuditLogPayload(request, auth, {
        action: action === 'hide' ? 'CASE_HIDE' : 'CASE_RESTORE', module: 'cases', entityType: 'case', entityId: caseId,
        previousValue: { status: previousStatus }, newValue: { status: nextStatus, creditsRefunded: refunds.length }, reason: reason.trim()
      }));
      return refunds.length;
    });
    return NextResponse.json({ success: true, creditsRefunded: refundedCredits });
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('Only ') || error.message.startsWith('Case not found'))) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error('Case restoration failed:', error);
    return NextResponse.json({ error: 'Could not restore the case.' }, { status: 500 });
  }
};
