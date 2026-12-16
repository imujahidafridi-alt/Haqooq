import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';

const PAGE_SIZE = 50;

const decodeCursor = (cursor: string) => {
  const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!parsed || typeof parsed.id !== 'string' || !parsed.id || !parsed.value) {
    throw new Error('Invalid cursor.');
  }

  if (parsed.value.type === 'timestamp' && Number.isInteger(parsed.value.seconds) && Number.isInteger(parsed.value.nanoseconds)) {
    return {
      createdAt: new Timestamp(parsed.value.seconds, parsed.value.nanoseconds),
      id: parsed.id
    };
  }
  if (parsed.value.type === 'number' && Number.isFinite(parsed.value.value)) {
    return { createdAt: parsed.value.value as number, id: parsed.id };
  }
  if (parsed.value.type === 'string' && typeof parsed.value.value === 'string') {
    return { createdAt: parsed.value.value as string, id: parsed.id };
  }
  throw new Error('Invalid cursor.');
};

const encodeCursor = (createdAt: unknown, id: string) => {
  const value = createdAt instanceof Timestamp
    ? { type: 'timestamp', seconds: createdAt.seconds, nanoseconds: createdAt.nanoseconds }
    : typeof createdAt === 'number' || typeof createdAt === 'string'
      ? { type: typeof createdAt, value: createdAt }
      : null;
  if (!value) throw new Error('Cannot paginate users with an unsupported createdAt value.');
  return Buffer.from(JSON.stringify({ value, id }), 'utf8').toString('base64url');
};

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const role = params.get('role');
  const status = params.get('status');
  const cursorToken = params.get('cursor');
  if (role && !['client', 'lawyer', 'admin'].includes(role)) {
    return NextResponse.json({ error: 'Invalid role filter.' }, { status: 400 });
  }
  if (status && !['pending', 'under_review', 'more_info', 'rejected', 'verified', 'suspended'].includes(status)) {
    return NextResponse.json({ error: 'Invalid status filter.' }, { status: 400 });
  }

  let cursor: ReturnType<typeof decodeCursor> | null = null;
  if (cursorToken) {
    try {
      cursor = decodeCursor(cursorToken);
    } catch {
      return NextResponse.json({ error: 'Invalid pagination cursor.' }, { status: 400 });
    }
  }

  let query = getAdminDb().collection('users').orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc');
  if (role) query = query.where('role', '==', role);
  if (status) query = query.where('status', '==', status);
  if (cursor) query = query.startAfter(cursor.createdAt, cursor.id);

  const snapshot = await query.limit(PAGE_SIZE + 1).get();
  const pageDocs = snapshot.docs.slice(0, PAGE_SIZE);
  const users = pageDocs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const nextCursor = snapshot.docs.length > PAGE_SIZE
    ? encodeCursor(pageDocs[pageDocs.length - 1].get('createdAt'), pageDocs[pageDocs.length - 1].id)
    : null;

  return NextResponse.json({ users, nextCursor });
};
