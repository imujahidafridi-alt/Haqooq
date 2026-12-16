import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyAdminRequest } from '@/lib/server/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { buildAuditLogPayload } from '@/lib/server/audit';
import { getAdminPage, getPageParams } from '@/lib/server/adminPagination';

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
      console.log(`Push notification sent successfully to user ${userId}`);
    }
  } catch (error) {
    console.error('Error sending push notification:', error);
  }
};

export const GET = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getAdminDb();
  const params = new URL(request.url).searchParams;
  let cursor: string | null = null;
  let search = '';
  try { ({ cursor, search } = getPageParams(request)); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid search.' }, { status: 400 }); }
  const status = params.get('status');
  if (status && !['pending', 'approved', 'rejected'].includes(status)) return NextResponse.json({ error: 'Invalid status.' }, { status: 400 });
  const collection = db.collection('credit_purchases');
  let query = collection.orderBy('createdAt', 'desc');
  if (status) query = query.where('status', '==', status);
  let page;
  try {
    page = await getAdminPage(collection, query, cursor, search, (doc, term) =>
      [doc.id, doc.get('lawyerId'), doc.get('transactionId'), doc.get('senderTitle'), doc.get('status'), doc.get('planName')]
        .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term))
    );
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not load credit requests.' }, { status: 400 }); }
  const [total, pending, approved, rejected] = await Promise.all([
    db.collection('credit_purchases').count().get(),
    db.collection('credit_purchases').where('status', '==', 'pending').count().get(),
    db.collection('credit_purchases').where('status', '==', 'approved').count().get(),
    db.collection('credit_purchases').where('status', '==', 'rejected').count().get(),
  ]);

  const requests = page.documents.map((doc) => ({ id: doc.id, ...doc.data() }));

  const lawyerIds = [...new Set(requests.map((item: any) => item.lawyerId).filter((value: unknown): value is string => typeof value === 'string' && value.length > 0))];
  const lawyerDocs = lawyerIds.length ? await db.getAll(...lawyerIds.map((id) => db.collection('users').doc(id))) : [];
  const lawyerMap = new Map(lawyerIds.map((id, index) => [id, lawyerDocs[index]?.data()]));
  const requestsWithLawyers = requests.map((req: any) => {
    const userData = lawyerMap.get(req.lawyerId);
    return { ...req, lawyerName: userData?.displayName || userData?.name || 'Unknown Lawyer', lawyerEmail: userData?.email || 'N/A' };
  });

  return NextResponse.json({ requests: requestsWithLawyers, nextCursor: page.nextCursor, stats: { total: total.data().count, pending: pending.data().count, approved: approved.data().count, rejected: rejected.data().count } });
};

const PACKAGE_CATALOG: Record<string, { credits: number; amount: number; planName: string }> = {
  starter: { credits: 10, amount: 100, planName: 'Starter Pack' },
  professional: { credits: 100, amount: 1000, planName: 'Professional Pack' },
  elite: { credits: 200, amount: 1800, planName: 'Elite Pack' }
};

export const POST = async (request: Request) => {
  const auth = await verifyAdminRequest(request as any);
  if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { requestId, action, rejectionReason } = await request.json();
  if (typeof requestId !== 'string' || !requestId || requestId.includes('/') || !['approve', 'reject'].includes(action) || (action === 'reject' && (typeof rejectionReason !== 'string' || !rejectionReason.trim() || rejectionReason.length > 2000))) return NextResponse.json({ error: 'Choose a valid action and provide a reason for rejection.' }, { status: 400 });

  const db = getAdminDb();
  const docRef = db.collection('credit_purchases').doc(requestId);

  try {
    const result = await db.runTransaction(async (transaction) => {
      const purchaseSnap = await transaction.get(docRef);
      if (!purchaseSnap.exists) {
        throw new Error('Not found');
      }

      const data = purchaseSnap.data()!;
      if (data.status !== 'pending') {
        throw new Error('Already processed');
      }

      const lawyerId = data.lawyerId;
      const userRef = db.collection('users').doc(lawyerId);
      // Idempotency: Deterministic ledger document ID per credit request
      const transRef = db.collection('transactions').doc(`purchase_${requestId}`);
      const notifRef = db.collection('notifications').doc();
      const auditLogRef = db.collection('audit_logs').doc();

      const existingLedger = await transaction.get(transRef);
      if (existingLedger.exists) {
        throw new Error('Transaction ledger already recorded for this purchase');
      }

      let pushTitle = '';
      let pushBody = '';

      if (action === 'approve') {
        const lawyer = await transaction.get(userRef);
        if (!lawyer.exists || lawyer.get('role') !== 'lawyer' || lawyer.get('status') === 'suspended' || lawyer.get('accountState') === 'deletion_pending' || lawyer.get('accountState') === 'deleted') {
          throw new Error('This lawyer account is unavailable. The purchase cannot be approved.');
        }
        // Authoritative resolution: never trust client-submitted credits or amount
        const packageKey = String(data.packageId || data.planName || '').toLowerCase().replace(/ pack$/, '').trim();
        const matchedPackage = PACKAGE_CATALOG[packageKey];
        if (!matchedPackage || Number(data.transactionAmount ?? data.amount) !== matchedPackage.amount) {
          throw new Error('The submitted payment does not match a current pack. Review the proof before settlement.');
        }
        const reference = String(data.transactionId || '').trim();
        if (!reference) throw new Error('A payment reference is required for approval.');
        const referenceKey = createHash('sha256').update(reference.toUpperCase()).digest('hex');
        const claim = db.collection('payment_references').doc(referenceKey);
        const previous = await transaction.get(claim);
        const history = await transaction.get(db.collection('credit_purchases').where('transactionId', '==', reference));
        if (previous.exists || history.docs.some(entry => entry.id !== requestId && entry.get('status') === 'approved')) {
          throw new Error('This payment reference has already been credited.');
        }
        transaction.create(claim, { requestId, lawyerId });
        const creditsToAdd = matchedPackage.credits;
        const verifiedAmount = matchedPackage.amount;
        
        // 1. Update purchase request
        transaction.update(docRef, { 
          status: 'approved', 
          credits: creditsToAdd,
          amount: verifiedAmount,
          processedAt: new Date().toISOString() 
        });
        
        const updateData: Record<string, FieldValue | boolean> = { credits: FieldValue.increment(creditsToAdd) };
        if (matchedPackage.planName !== 'Starter Pack') updateData.isPremium = true;
        transaction.update(userRef, updateData);
        
        // 3. Create immutable transaction ledger entry with deterministic operationId
        transaction.set(transRef, {
          userId: lawyerId,
          amount: verifiedAmount,
          type: 'credit_purchase',
          creditsAdded: creditsToAdd,
          operationId: requestId,
          status: 'completed',
          timestamp: new Date().toISOString()
        });

        pushTitle = 'Credits Added';
        pushBody = `Your payment was approved. ${creditsToAdd} credits added to your account.`;

        // 4. Create in-app notification
        transaction.set(notifRef, {
          userId: lawyerId,
          title: pushTitle,
          body: pushBody,
          message: pushBody,
          read: false,
          status: 'sent',
          createdAt: new Date().toISOString()
        });

        // 5. Standardized Audit Log Payload
        const auditPayload = buildAuditLogPayload(request, auth, {
          action: 'APPROVE_CREDIT',
          module: 'credits',
          entityType: 'credit_purchase',
          entityId: requestId,
          previousValue: { status: 'pending' },
          newValue: { status: 'approved', creditsAdded: creditsToAdd },
          reason: null
        });
        transaction.set(auditLogRef, auditPayload);

        return { success: true, lawyerId, pushTitle, pushBody };
      } else if (action === 'reject') {
        const reason = rejectionReason.trim();

        // 1. Update purchase request
        transaction.update(docRef, { 
          status: 'rejected', 
          rejectionReason: reason,
          processedAt: new Date().toISOString() 
        });

        pushTitle = 'Payment Rejected';
        pushBody = `Your recent credit purchase request was rejected. Reason: ${reason}`;

        // 2. Create in-app notification
        transaction.set(notifRef, {
          userId: lawyerId,
          title: pushTitle,
          body: pushBody,
          message: pushBody,
          read: false,
          status: 'sent',
          createdAt: new Date().toISOString()
        });

        // 3. Standardized Audit Log Payload
        const auditPayload = buildAuditLogPayload(request, auth, {
          action: 'REJECT_CREDIT',
          module: 'credits',
          entityType: 'credit_purchase',
          entityId: requestId,
          previousValue: { status: 'pending' },
          newValue: { status: 'rejected', rejectionReason: reason },
          reason
        });
        transaction.set(auditLogRef, auditPayload);

        return { success: true, lawyerId, pushTitle, pushBody };
      } else {
        throw new Error('Invalid action parameter');
      }
    });

    // Send push notification in background after transaction succeeds
    if (result.lawyerId && result.pushTitle && result.pushBody) {
      sendPushNotification(result.lawyerId, result.pushTitle, result.pushBody);
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Credit verification transaction failed:', error);
    return NextResponse.json({ error: error.message || 'Transaction failed' }, { status: 400 });
  }
};

