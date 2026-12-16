import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { buildAuditLogPayload } from '@/lib/server/audit';
import { applySpamRefunds, planSpamRefunds } from '@/lib/server/spamRefunds';

export const POST = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { reportId, status, actionTaken, hideCase = false } = await request.json();
  if (typeof reportId !== 'string' || !reportId || reportId.includes('/') || !['reviewed', 'resolved'].includes(status) || typeof hideCase !== 'boolean' || (hideCase && status !== 'resolved') || typeof actionTaken !== 'string' || !actionTaken.trim() || actionTaken.length > 2000) {
    return NextResponse.json({ error: 'Choose a valid status and provide moderator remarks.' }, { status: 400 });
  }
  const db = getAdminDb();
  try {
    const refundCount = await db.runTransaction(async transaction => {
      const ref = db.collection('reports').doc(reportId);
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new Error('Report not found.');
      const previousStatus = snapshot.get('status');
      if (!((previousStatus === 'pending' && ['reviewed', 'resolved'].includes(status)) || (previousStatus === 'reviewed' && status === 'resolved'))) {
        throw new Error('This report has already been processed or changed. Refresh and try again.');
      }
      let caseRef = null;
      let refunds: Awaited<ReturnType<typeof planSpamRefunds>> = [];
      if (hideCase) {
        const caseId = snapshot.get('entityId');
        if (snapshot.get('entityType') !== 'case' || typeof caseId !== 'string' || !caseId || caseId.includes('/')) throw new Error('Only reported cases can be hidden.');
        caseRef = db.collection('cases').doc(caseId);
        const reportedCase = await transaction.get(caseRef);
        if (!reportedCase.exists || reportedCase.get('status') !== 'open') throw new Error('Only an open case can be hidden.');
        if (snapshot.get('category') === 'spam') {
          refunds = await planSpamRefunds(db, transaction, caseId);
        }
      }
      const now = new Date().toISOString();
      applySpamRefunds(transaction, refunds, reportId, now);
      if (caseRef) transaction.update(caseRef, { status: 'hidden', moderationReason: actionTaken.trim(), moderatedAt: now, moderatedBy: auth.uid });
      transaction.update(ref, { status, actionTaken: actionTaken.trim(), hideCase, reviewedBy: auth.uid, reviewedAt: now, ...(status === 'resolved' ? { resolvedAt: now } : {}) });
      transaction.set(db.collection('audit_logs').doc(), buildAuditLogPayload(request, auth, {
        action: 'REPORT_RESOLVE', module: 'reports', entityType: 'report', entityId: reportId,
        previousValue: { status: previousStatus }, newValue: { status, actionTaken: actionTaken.trim(), hideCase, creditsRefunded: refunds.length }, reason: actionTaken.trim()
      }));
      return refunds.length;
    });
    return NextResponse.json({ success: true, newStatus: status, creditsRefunded: refundCount });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('Report not found') || message.startsWith('This report has already') || message.startsWith('Only ') || message.startsWith('This case has too many') || message.startsWith('A bid ')) return NextResponse.json({ error: message }, { status: 409 });
    console.error('Report update failed:', error);
    return NextResponse.json({ error: 'Could not update this report.' }, { status: 500 });
  }
};
