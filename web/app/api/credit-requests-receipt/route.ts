import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { privateBlobUrl } from '@/lib/server/blob';

export const GET = async (request: Request) => {
  if (!await verifyAdminRequest(request as any)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = new URL(request.url).searchParams.get('id');
  if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const purchase = await getAdminDb().collection('credit_purchases').doc(id).get();
  if (!purchase.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const path = purchase.get('proofUrl');
  const owner = purchase.get('lawyerId');
  if (typeof path !== 'string' || !path.startsWith(`blob:receipts/${owner}/blob-`)) {
    return NextResponse.json({ error: 'No private receipt found' }, { status: 404 });
  }
  try { return NextResponse.json({ url: await privateBlobUrl(path.slice(5)) }); }
  catch { return NextResponse.json({ error: 'Could not open receipt' }, { status: 500 }); }
};
