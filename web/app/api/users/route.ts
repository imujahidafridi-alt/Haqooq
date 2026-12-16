import { FieldPath } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { getAdminPage, getPageParams } from '@/lib/server/adminPagination';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const role = params.get('role');
  const status = params.get('status');
  let cursor: string | null = null;
  let search = '';
  try { ({ cursor, search } = getPageParams(request)); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid search.' }, { status: 400 }); }
  if (role && !['client', 'lawyer', 'admin'].includes(role)) {
    return NextResponse.json({ error: 'Invalid role filter.' }, { status: 400 });
  }
  if (status && !['pending', 'under_review', 'more_info', 'rejected', 'verified', 'suspended'].includes(status)) {
    return NextResponse.json({ error: 'Invalid status filter.' }, { status: 400 });
  }

  const collection = getAdminDb().collection('users');
  let query = collection.orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc');
  if (role) query = query.where('role', '==', role);
  if (status) query = query.where('status', '==', status);
  try {
    const page = await getAdminPage(collection, query, cursor, search, (doc, term) =>
      [doc.id, doc.get('displayName'), doc.get('name'), doc.get('email'), doc.get('phone'), doc.get('role'), doc.get('status')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
    return NextResponse.json({ users: page.documents.map((doc) => ({ id: doc.id, ...doc.data() })), nextCursor: page.nextCursor });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load users.' }, { status: 400 });
  }
};
