import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { AggregateField } from 'firebase-admin/firestore';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  const cursor = new URL(request.url).searchParams.get('cursor');
  if (cursor && (cursor.includes('/') || cursor.length > 300)) return NextResponse.json({ error: 'Invalid cursor.' }, { status: 400 });
  let query = db.collection('transactions').orderBy('timestamp', 'desc');
  if (cursor) {
    const previous = await db.collection('transactions').doc(cursor).get();
    if (!previous.exists) return NextResponse.json({ error: 'The previous page is no longer available.' }, { status: 400 });
    query = query.startAfter(previous);
  }
  const [snapshot, total, revenue, pending] = await Promise.all([
    query.limit(51).get(),
    db.collection('transactions').count().get(),
    db.collection('transactions').where('type', '==', 'credit_purchase').where('status', '==', 'completed').aggregate({ amount: AggregateField.sum('amount') }).get(),
    db.collection('credit_purchases').where('status', '==', 'pending').count().get(),
  ]);
  const page = snapshot.docs.slice(0, 50);
  const transactions = page.map((doc) => ({ id: doc.id, ...doc.data() }));

  return NextResponse.json({ transactions, nextCursor: snapshot.size > 50 ? page[page.length - 1].id : null, total: total.data().count, revenue: revenue.data().amount || 0, pendingPurchases: pending.data().count });
};
