import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { getAdminPage, getPageParams } from '@/lib/server/adminPagination';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  try {
  const { cursor, search } = getPageParams(request);
  const collectionRef = db.collection('reports');
  const page = await getAdminPage(collectionRef, collectionRef.orderBy('createdAt', 'desc'), cursor, search, (doc, term) =>
    [doc.id, doc.get('entityId'), doc.get('entityType'), doc.get('category'), doc.get('reason'), doc.get('status'), doc.get('reporterId')]
      .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
  );
  const reports = await Promise.all(page.documents.map(async doc => {
    const report = doc.data();
    const collection = report.entityType === 'case' ? 'cases' : report.entityType === 'user' ? 'users' : null;
    if (!collection || typeof report.entityId !== 'string' || !report.entityId || report.entityId.includes('/')) return { id: doc.id, ...report };
    const target = await db.collection(collection).doc(report.entityId).get();
    const data = target.data();
    return { id: doc.id, ...report, targetSummary: data ? { name: data.title || data.displayName || 'Unnamed', status: data.status || null, description: collection === 'cases' ? data.description || null : null } : null };
  }));

  return NextResponse.json({ reports, nextCursor: page.nextCursor });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load reports.' }, { status: 400 });
  }
};
