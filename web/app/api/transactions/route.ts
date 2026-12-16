import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { AggregateField } from 'firebase-admin/firestore';
import { getAdminPage, getPageParams } from '@/lib/server/adminPagination';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  let page;
  try {
    const { cursor, search } = getPageParams(request);
    const collection = db.collection('transactions');
    page = await getAdminPage(collection, collection.orderBy('timestamp', 'desc'), cursor, search, (doc, term) =>
      [doc.id, doc.get('userId'), doc.get('type'), doc.get('status'), doc.get('description'), doc.get('reference')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load transactions.' }, { status: 400 });
  }
  const [snapshot, total, revenue, pending] = await Promise.all([
    Promise.resolve(page.documents),
    db.collection('transactions').count().get(),
    db.collection('transactions').where('type', '==', 'credit_purchase').where('status', '==', 'completed').aggregate({ amount: AggregateField.sum('amount') }).get(),
    db.collection('credit_purchases').where('status', '==', 'pending').count().get(),
  ]);
  const transactions = snapshot.map((doc) => ({ id: doc.id, ...doc.data() }));

  return NextResponse.json({ transactions, nextCursor: page.nextCursor, total: total.data().count, revenue: revenue.data().amount || 0, pendingPurchases: pending.data().count });
};
