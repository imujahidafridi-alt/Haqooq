import { NextResponse } from 'next/server';
import { getStorage } from 'firebase-admin/storage';
import { privateBlobUrl } from '@/lib/server/blob';
import { getAdminApp, getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const userId = new URL(request.url).searchParams.get('userId');
  if (!userId || userId.includes('/')) return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
  const applicationRef = getAdminDb().collection('lawyer_verifications').doc(userId);
  const [snapshot, historySnapshot] = await Promise.all([
    applicationRef.get(),
    applicationRef.collection('history').orderBy('createdAt', 'desc').limit(30).get()
  ]);
  const history = historySnapshot.docs.map((event) => ({ id: event.id, ...event.data() }));
  if (!snapshot.exists) return NextResponse.json({ application: null, history });
  const application = snapshot.data()!;
  let documentUrl: string | null = null;
  if (typeof application.documentPath === 'string' && application.documentPath.startsWith(`credentials/${userId}/`)) {
    try {
      if (application.documentPath.split('/').pop()?.startsWith('blob-')) {
        documentUrl = await privateBlobUrl(application.documentPath);
      } else {
        const bucket = getStorage(getAdminApp()).bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
        [documentUrl] = await bucket.file(application.documentPath).getSignedUrl({ action: 'read', expires: Date.now() + 5 * 60 * 1000 });
      }
    } catch (error) {
      console.error('Could not create a temporary license link:', error);
    }
  }
  return NextResponse.json({ application: { ...application, documentUrl }, history });
};
