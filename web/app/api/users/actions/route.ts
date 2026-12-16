import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { buildAuditLogPayload } from '@/lib/server/audit';

const sendPushNotification = async (userId: string, title: string, body: string) => {
  try {
    const db = getAdminDb();
    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) return;
    const token = userDoc.data()?.expoPushToken;
    if (token && token.startsWith('ExponentPushToken')) {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          title,
          body,
          sound: 'default'
        }),
      });
    }
  } catch (error) {
    console.error('Error sending push notification:', error);
  }
};

export const POST = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { userId, action, reason, reviewConfirmed, verificationSource, reviewNotes } = await request.json();
  if (!userId || !action) {
    return NextResponse.json({ error: 'Missing userId or action' }, { status: 400 });
  }

  const db = getAdminDb();
  const userRef = db.collection('users').doc(userId);
  const userSnap = await userRef.get();

  if (!userSnap.exists) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const userData = userSnap.data()!;
  const oldStatus = userData.status || 'pending';
  const verificationRef = db.collection('lawyer_verifications').doc(userId);
  const verificationSnap = await verificationRef.get();
  const application = verificationSnap.data();
  let newStatus = oldStatus;
  let auditAction = 'USER_UPDATE';
  let notificationTitle = '';
  let notificationBody = '';

  if (action === 'verify') {
    if (reviewConfirmed !== true || userData.role !== 'lawyer' || !(application?.documentPath || userData.credentialUrl) || !['pending', 'under_review', 'rejected', 'more_info'].includes(oldStatus) || !String(verificationSource || '').trim()) {
      return NextResponse.json({ error: 'An active lawyer application with uploaded credentials is required.' }, { status: 400 });
    }
    if (application && (application.status !== 'submitted' || oldStatus !== 'under_review')) {
      return NextResponse.json({ error: 'The application must be submitted for review before approval.' }, { status: 400 });
    }
    newStatus = 'verified';
    auditAction = 'USER_VERIFY';
    notificationTitle = 'Account Verified';
    notificationBody = 'Your legal profile has been verified. You can now bid on active client cases.';
  } else if (action === 'more_info') {
    if (userData.role !== 'lawyer' || oldStatus !== 'under_review' || !String(reason || '').trim()) {
      return NextResponse.json({ error: 'An application under review and a reason are required.' }, { status: 400 });
    }
    newStatus = 'more_info';
    auditAction = 'USER_MORE_INFO';
    notificationTitle = 'More information required';
    notificationBody = String(reason).trim();
  } else if (action === 'reject') {
    if (userData.role !== 'lawyer' || !['pending', 'under_review', 'more_info'].includes(oldStatus) || !String(reason || '').trim()) {
      return NextResponse.json({ error: 'An active application and a reason are required.' }, { status: 400 });
    }
    newStatus = 'rejected';
    auditAction = 'USER_REJECT';
    notificationTitle = 'Documents Rejected';
    notificationBody = `Your uploaded verification credentials were rejected. Reason: ${reason || 'Invalid documents'}`;
  } else if (action === 'suspend') {
    newStatus = 'suspended';
    auditAction = 'USER_SUSPEND';
    notificationTitle = 'Account Suspended';
    notificationBody = `Your account has been suspended for compliance review. Reason: ${reason || 'Policy violation'}`;
  } else if (action === 'unsuspend') {
    if (oldStatus !== 'suspended') return NextResponse.json({ error: 'Account is not suspended.' }, { status: 400 });
    newStatus = userData.statusBeforeSuspension || (userData.role === 'lawyer' ?
      (userData.verifiedAt ? 'verified' : userData.credentialUrl ? 'under_review' : 'pending') : 'verified');
    auditAction = 'USER_UNSUSPEND';
    notificationTitle = 'Suspension Lifted';
    notificationBody = 'Your account suspension has been lifted. Full permissions are restored.';
  } else {
    return NextResponse.json({ error: 'Invalid action parameter' }, { status: 400 });
  }

  const batch = db.batch();

  // 1. Update user profile status
  batch.update(userRef, {
    status: newStatus,
    ...(action === 'verify' ? {
      verifiedAt: Date.now(), verifiedBy: auth.uid, verificationMethod: 'manual_bar_council',
      rejectionReason: FieldValue.delete()
    } : {}),
    ...((action === 'reject' || action === 'more_info') ? { rejectionReason: String(reason).trim() } : {}),
    ...(action === 'suspend' && oldStatus !== 'suspended' ? { statusBeforeSuspension: oldStatus } : {})
  }, { lastUpdateTime: userSnap.updateTime! });

  const isVerificationDecision = ['verify', 'reject', 'more_info'].includes(action);
  if (verificationSnap.exists && ['verify', 'reject', 'more_info'].includes(action)) {
    batch.update(verificationRef, {
      status: action === 'verify' ? 'approved' : action === 'reject' ? 'rejected' : 'more_info',
      reviewReason: action === 'verify' ? null : String(reason).trim(),
      verificationSource: action === 'verify' ? String(verificationSource || '').trim() : null,
      reviewNotes: reviewNotes || null, reviewedBy: auth.uid, reviewedAt: Date.now()
    }, { lastUpdateTime: verificationSnap.updateTime! });
  }
  if (isVerificationDecision) {
    batch.set(verificationRef.collection('history').doc(), {
      type: action,
      actorId: auth.uid,
      createdAt: Date.now(),
      previousUserStatus: oldStatus,
      userStatus: newStatus,
      previousApplicationStatus: application?.status || null,
      applicationStatus: action === 'verify' ? 'approved' : action === 'reject' ? 'rejected' : 'more_info',
      reason: action === 'verify' ? null : String(reason).trim(),
      verificationSource: action === 'verify' ? String(verificationSource || '').trim() : null,
      reviewNotes: reviewNotes || null,
      documentPath: application?.documentPath || userData.credentialUrl || null
    });
  }

  // 2. Commit log into append-only governance trail
  const logRef = db.collection('audit_logs').doc();
  const auditPayload = buildAuditLogPayload(request, auth, {
    action: auditAction,
    module: 'users',
    entityType: 'user',
    entityId: userId,
    previousValue: { status: oldStatus },
    newValue: { status: newStatus, verificationSource: verificationSource || null, reviewNotes: reviewNotes || null },
    reason: reason || null
  });
  batch.set(logRef, auditPayload);

  // 3. Queue Notification in Firestore
  const notifRef = db.collection('notifications').doc();
  batch.set(notifRef, {
    userId,
    title: notificationTitle,
    body: notificationBody,
    message: notificationBody,
    read: false,
    status: 'sent',
    createdAt: new Date().toISOString()
  });

  await batch.commit();

  // Send push notification in background
  sendPushNotification(userId, notificationTitle, notificationBody);

  return NextResponse.json({ success: true, newStatus });
};
