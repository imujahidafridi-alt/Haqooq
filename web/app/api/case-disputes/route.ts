import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { buildAuditLogPayload } from '@/lib/server/audit';
import { getAdminPage, getPageParams } from '@/lib/server/adminPagination';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getAdminDb();
  try {
    const { cursor, search } = getPageParams(request);
    const collection = db.collection('cases');
    const query = collection.where('resolution.status', '==', 'disputed').orderBy('resolution.respondedAt', 'asc');
    const page = await getAdminPage(collection, query, cursor, search, (doc, term) =>
      [doc.id, doc.get('title'), doc.get('clientId'), doc.get('assignedLawyerId'), doc.get('resolution.reason'), doc.get('resolution.disputeReason')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
    return NextResponse.json({ disputes: page.documents.map((document) => ({ id: document.id, ...document.data() })), nextCursor: page.nextCursor });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load disputes.' }, { status: 400 });
  }
};

export const POST = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'A valid decision is required.' }, { status: 400 });
  }

  const { caseId, decision, reason } = body || {};
  if (typeof caseId !== 'string' || !caseId || caseId.length > 300 || caseId.includes('/') ||
    !['resolve', 'return'].includes(decision) ||
    typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 2000) {
    return NextResponse.json({ error: 'Choose a decision and provide a reason of 10-2,000 characters.' }, { status: 400 });
  }

  const db = getAdminDb();
  try {
    await db.runTransaction(async (transaction) => {
      const caseRef = db.collection('cases').doc(caseId);
      const caseSnapshot = await transaction.get(caseRef);
      const resolution = caseSnapshot.get('resolution');
      if (!caseSnapshot.exists || caseSnapshot.get('status') !== 'active' || resolution?.status !== 'disputed') {
        throw new Error('This disputed matter has already changed and must be refreshed.');
      }

      const now = Date.now();
      const status = decision === 'resolve' ? 'closed' : 'active';
      const resolutionStatus = decision === 'resolve' ? 'admin_resolved' : 'admin_returned';
      const eventTitle = decision === 'resolve' ? 'Matter Resolved by Admin' : 'Matter Returned to Active Work';
      const participants = [caseSnapshot.get('clientId'), caseSnapshot.get('assignedLawyerId')]
        .filter((userId): userId is string => typeof userId === 'string' && userId.length > 0);
      const notificationRefs = participants.map(() => db.collection('notifications').doc());

      transaction.update(caseRef, {
        status,
        ...(decision === 'resolve' ? { statusChangedBy: auth.uid } : {}),
        resolution: {
          ...resolution,
          status: resolutionStatus,
          decisionBy: auth.uid,
          decisionAt: now,
          decisionReason: reason.trim(),
        },
        timeline: FieldValue.arrayUnion({
          id: String(now),
          title: eventTitle,
          description: reason.trim(),
          date: now,
        }),
        updatedAt: now,
      });

      participants.forEach((userId, index) => {
        const message = decision === 'resolve'
          ? `An administrator reviewed the resolution dispute for ${caseSnapshot.get('title') || 'your matter'} and marked it resolved.`
          : `An administrator reviewed the resolution dispute for ${caseSnapshot.get('title') || 'your matter'} and returned the matter to active work.`;
        transaction.create(notificationRefs[index], {
          userId,
          title: eventTitle,
          body: message,
          message,
          caseId,
          read: false,
          createdAt: now,
        });
      });

      transaction.set(db.collection('audit_logs').doc(), buildAuditLogPayload(request, auth, {
        action: decision === 'resolve' ? 'CASE_DISPUTE_RESOLVED' : 'CASE_DISPUTE_RETURNED',
        module: 'cases',
        entityType: 'case',
        entityId: caseId,
        previousValue: { status: 'active', resolutionStatus: 'disputed' },
        newValue: { status, resolutionStatus },
        reason: reason.trim(),
      }));
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('This disputed matter')) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error('Case dispute decision failed:', error);
    return NextResponse.json({ error: 'Could not save the dispute decision.' }, { status: 500 });
  }
};
