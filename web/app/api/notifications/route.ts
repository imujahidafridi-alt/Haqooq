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
    const collection = db.collection('notifications');
    const page = await getAdminPage(collection, collection.orderBy('createdAt', 'desc'), cursor, search, (doc, term) =>
      [doc.id, doc.get('userId'), doc.get('title'), doc.get('body'), doc.get('message'), doc.get('status')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
    return NextResponse.json({ notifications: page.documents.map((doc) => ({ id: doc.id, ...doc.data() })), nextCursor: page.nextCursor });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load notifications.' }, { status: 400 });
  }
};
