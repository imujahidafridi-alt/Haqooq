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
    const collection = db.collection('audit_logs');
    const params = new URL(request.url).searchParams;
    const moduleFilter = params.get('module') || 'all';
    const since = params.get('since');
    if (moduleFilter !== 'all' && !/^[a-z_]{1,40}$/.test(moduleFilter)) return NextResponse.json({ error: 'Choose a valid activity type.' }, { status: 400 });
    const sinceNumber = since ? Number(since) : null;
    if (sinceNumber !== null && (!Number.isFinite(sinceNumber) || sinceNumber < 0)) return NextResponse.json({ error: 'Choose a valid date range.' }, { status: 400 });
    let query = collection.orderBy('timestamp', 'desc');
    if (moduleFilter !== 'all') query = query.where('module', '==', moduleFilter);
    if (sinceNumber !== null) query = query.where('timestamp', '>=', sinceNumber);
    const page = await getAdminPage(collection, query, cursor, search, (doc, term) =>
      [doc.id, doc.get('adminName'), doc.get('action'), doc.get('module'), doc.get('entityId'), doc.get('ipAddress'), doc.get('reason')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
    return NextResponse.json({ logs: page.documents.map((doc) => ({ id: doc.id, ...doc.data() })), nextCursor: page.nextCursor });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load activity.' }, { status: 400 });
  }
};
