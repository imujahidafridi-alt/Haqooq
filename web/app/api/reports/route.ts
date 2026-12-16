import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  const cursor = new URL(request.url).searchParams.get('cursor');
  if (cursor && (cursor.includes('/') || cursor.length > 300)) return NextResponse.json({ error: 'Invalid cursor.' }, { status: 400 });
  let query = db.collection('reports').orderBy('createdAt', 'desc');
  if (cursor) {
    const previous = await db.collection('reports').doc(cursor).get();
    if (!previous.exists) return NextResponse.json({ error: 'The previous page is no longer available.' }, { status: 400 });
    query = query.startAfter(previous);
  }
  const snapshot = await query.limit(51).get();
  const page = snapshot.docs.slice(0, 50);
  const reports = await Promise.all(page.map(async doc => {
    const report = doc.data();
    const collection = report.entityType === 'case' ? 'cases' : report.entityType === 'user' ? 'users' : null;
    if (!collection || typeof report.entityId !== 'string' || !report.entityId || report.entityId.includes('/')) return { id: doc.id, ...report };
    const target = await db.collection(collection).doc(report.entityId).get();
    const data = target.data();
    return { id: doc.id, ...report, targetSummary: data ? { name: data.title || data.displayName || 'Unnamed', status: data.status || null, description: collection === 'cases' ? data.description || null : null } : null };
  }));

  return NextResponse.json({ reports, nextCursor: snapshot.size > 50 ? page[page.length - 1].id : null });
};
