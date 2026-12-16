import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { buildAuditLogPayload } from '@/lib/server/audit';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const snapshot = await getAdminDb().collection('cases').orderBy('createdAt', 'desc').limit(250).get();
  const cases = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

  return NextResponse.json(cases);
};

export const PATCH = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { caseId, reason } = await request.json();
  if (typeof caseId !== 'string' || !caseId || caseId.includes('/') || typeof reason !== 'string' || !reason.trim() || reason.length > 2000) return NextResponse.json({ error: 'A case and reason are required.' }, { status: 400 });
  const db = getAdminDb();
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection('cases').doc(caseId);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.get('status') !== 'hidden') throw new Error('Only a hidden case can be restored.');
      tx.update(ref, { status: 'open', restoredAt: new Date().toISOString(), restoredBy: auth.uid });
      tx.set(db.collection('audit_logs').doc(), buildAuditLogPayload(request, auth, { action: 'CASE_RESTORE', module: 'cases', entityType: 'case', entityId: caseId, previousValue: { status: 'hidden' }, newValue: { status: 'open' }, reason: reason.trim() }));
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Only a hidden')) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error('Case restoration failed:', error);
    return NextResponse.json({ error: 'Could not restore the case.' }, { status: 500 });
  }
};
