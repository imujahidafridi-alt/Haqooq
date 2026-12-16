import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import { reconcileCancelledProposals } from '../_lib/reconcileCancelledProposals.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const header = req.headers.authorization || '';
  const identity = header.startsWith('Bearer ') ? await getAdminAuth().verifyIdToken(header.slice(7), true).catch(() => null) : null;
  if (!identity) return res.status(401).json({ error: 'Please sign in again.' });
  const { caseId, action, title, description, category, city } = req.body || {};
  const { reason } = req.body || {};
  const allowedActions = [
    'milestone',
    'request_resolution',
    'confirm_resolution',
    'dispute_resolution',
    'withdraw_resolution',
    'pause',
    'resume',
    'cancel',
    'edit',
  ];
  const reasonRequired = ['request_resolution', 'dispute_resolution'].includes(action);
  if (typeof caseId !== 'string' || !caseId || caseId.length > 300 || caseId.includes('/') ||
    !allowedActions.includes(action) ||
    (reasonRequired && (typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 2000)) ||
    (action === 'milestone' && (typeof title !== 'string' || !title.trim() ||
      title.trim().length > 150 || typeof description !== 'string' ||
      description.trim().length > 2000)) ||
    (action === 'edit' && (typeof title !== 'string' || !title.trim() ||
      title.trim().length > 100 || typeof description !== 'string' ||
      description.trim().length < 25 || description.trim().length > 2500 ||
      typeof category !== 'string' || !category.trim() || category.trim().length > 100 ||
      typeof city !== 'string' || !city.trim() || city.trim().length > 100))) {
    return res.status(400).json({ error: 'Check the case update details.' });
  }
  const db = getAdminDb();
  try {
    await db.runTransaction(async tx => {
      const ref = db.collection('cases').doc(caseId);
      const reminderRef = db.collection('case_deadline_reminders').doc(caseId);
      const reads = [ref, db.collection('users').doc(identity.uid)];
      if (['resume', 'cancel'].includes(action)) reads.push(reminderRef);
      const snapshots = await tx.getAll(...reads);
      const [matter, actor, reminder] = snapshots;
      if (!matter.exists || !actor.exists || actor.get('status') === 'suspended') throw new Error('This case is no longer available.');
      const isClient = matter.get('clientId') === identity.uid && actor.get('role') === 'client';
      const isLawyer = matter.get('assignedLawyerId') === identity.uid && actor.get('role') === 'lawyer' && actor.get('status') === 'verified';
      if (!isClient && !isLawyer) throw new Error('You cannot update this case.');
      const currentStatus = matter.get('status');
      if (['milestone', 'request_resolution', 'confirm_resolution', 'dispute_resolution', 'withdraw_resolution'].includes(action) && currentStatus !== 'active') {
        throw new Error('This case is no longer active.');
      }
      if (['pause', 'resume', 'cancel', 'edit'].includes(action) && !isClient) throw new Error('Only the case owner can manage this listing.');
      if (action === 'pause' && currentStatus !== 'open') throw new Error('Only an open listing can be paused.');
      if (['resume', 'cancel', 'edit'].includes(action) && !['open', 'paused'].includes(currentStatus)) throw new Error('This listing can no longer be changed.');
      const now = Date.now();
      const currentResolution = matter.get('resolution') || {};
      if (['request_resolution', 'confirm_resolution', 'dispute_resolution', 'withdraw_resolution'].includes(action)) {
        const clientId = matter.get('clientId');
        const lawyerId = matter.get('assignedLawyerId');
        const otherPartyId = isClient ? lawyerId : clientId;
        if (typeof otherPartyId !== 'string' || !otherPartyId) throw new Error('The other case participant could not be found.');

        if (action === 'request_resolution' && ['pending', 'disputed'].includes(currentResolution.status)) {
          throw new Error(currentResolution.status === 'disputed'
            ? 'The resolution request is awaiting admin review.'
            : 'A resolution request is already awaiting a response.');
        }
        if (action !== 'request_resolution' && currentResolution.status !== 'pending') {
          throw new Error('There is no pending resolution request to respond to.');
        }
        if (action === 'withdraw_resolution' && currentResolution.requestedBy !== identity.uid) {
          throw new Error('Only the requester can withdraw this resolution request.');
        }
        if (['confirm_resolution', 'dispute_resolution'].includes(action) &&
          currentResolution.requestedBy === identity.uid) {
          throw new Error('The other participant must respond to the resolution request.');
        }
        if (action !== 'request_resolution' &&
          ![clientId, lawyerId].includes(currentResolution.requestedBy)) {
          throw new Error('The resolution request is invalid.');
        }

        const resolution = action === 'request_resolution'
          ? {
              status: 'pending',
              requestedBy: identity.uid,
              requestedAt: now,
              reason: reason.trim(),
            }
          : {
              ...currentResolution,
              status: action === 'confirm_resolution'
                ? 'confirmed'
                : action === 'dispute_resolution'
                  ? 'disputed'
                  : 'withdrawn',
              respondedBy: identity.uid,
              respondedAt: now,
              ...(action === 'dispute_resolution' ? { disputeReason: reason.trim() } : {}),
            };
        const eventTitle = action === 'request_resolution'
          ? 'Resolution Requested'
          : action === 'confirm_resolution'
            ? 'Matter Resolved'
            : action === 'dispute_resolution'
              ? 'Resolution Disputed'
              : 'Resolution Request Withdrawn';
        const eventDescription = action === 'request_resolution'
          ? reason.trim()
          : action === 'dispute_resolution'
            ? reason.trim()
            : `${isClient ? 'The client' : 'The lawyer'} ${action === 'confirm_resolution' ? 'confirmed' : action === 'withdraw_resolution' ? 'withdrew' : 'updated'} the resolution request.`;
        const recipientId = action === 'request_resolution' || action === 'withdraw_resolution'
          ? otherPartyId
          : currentResolution.requestedBy;
        const notificationTitle = action === 'request_resolution'
          ? 'Resolution requested'
          : action === 'confirm_resolution'
            ? 'Matter resolved'
            : action === 'dispute_resolution'
              ? 'Resolution disputed'
              : 'Resolution request withdrawn';
        const notificationBody = action === 'request_resolution'
          ? `Review the resolution request for ${matter.get('title') || 'your matter'}.`
          : action === 'confirm_resolution'
            ? `${matter.get('title') || 'Your matter'} has been marked resolved.`
            : action === 'dispute_resolution'
              ? `The resolution request for ${matter.get('title') || 'your matter'} was disputed.`
              : `The resolution request for ${matter.get('title') || 'your matter'} was withdrawn.`;

        tx.update(ref, {
          resolution,
          ...(action === 'confirm_resolution' ? { status: 'closed', statusChangedBy: identity.uid } : {}),
          timeline: FieldValue.arrayUnion({
            id: String(now),
            title: eventTitle,
            description: eventDescription,
            date: now,
          }),
          updatedAt: now,
        });
        tx.create(db.collection('notifications').doc(), {
          userId: recipientId,
          title: notificationTitle,
          body: notificationBody,
          message: notificationBody,
          caseId,
          read: false,
          createdAt: now,
        });
        tx.create(db.collection('audit_logs').doc(), {
          action: `CASE_${action.toUpperCase()}`,
          module: 'cases',
          entityType: 'case',
          entityId: caseId,
          actorId: identity.uid,
          timestamp: now,
          previousValue: { status: currentStatus, resolution: currentResolution.status || null },
          newValue: { status: action === 'confirm_resolution' ? 'closed' : currentStatus, resolution: resolution.status },
          ...(['request_resolution', 'dispute_resolution'].includes(action) ? { reason: reason.trim() } : {}),
        });
        return;
      }

      if (action === 'edit') {
        tx.update(ref, {
          title: title.trim(),
          description: description.trim(),
          category: category.trim(),
          city: city.trim(),
          jurisdictionCity: city.trim(),
          updatedAt: now,
        });
        tx.create(db.collection('audit_logs').doc(), { action: 'CASE_LISTING_EDITED', module: 'cases', entityType: 'case', entityId: caseId, actorId: identity.uid, timestamp: now });
        return;
      }

      const status = action === 'pause' ? 'paused'
        : action === 'resume' ? 'open'
        : action === 'cancel' ? 'cancelled'
        : undefined;
      const eventTitle = action === 'milestone' ? title.trim()
        : action === 'pause' ? 'Listing Paused'
        : action === 'resume' ? 'Listing Reopened'
        : action === 'cancel' ? 'Listing Cancelled'
        : '';
      const event = {
        id: String(now),
        title: eventTitle,
        ...(action === 'milestone' ? { description: description.trim() } : { description: `This listing was ${action === 'cancel' ? 'cancelled' : action === 'resume' ? 'reopened' : action === 'pause' ? 'paused' : 'closed'} by the ${isClient ? 'client' : 'lawyer'}.` }),
        date: now,
      };
      tx.update(ref, {
        ...(status ? { status } : {}),
        ...(status ? { statusChangedBy: identity.uid } : {}),
        ...(action === 'cancel' && typeof matter.get('pendingProposalCount') === 'number' ? { pendingProposalCount: 0 } : {}),
        timeline: FieldValue.arrayUnion(event),
        updatedAt: now,
      });
      if (action === 'cancel' && reminder?.exists) {
        tx.update(reminderRef, { status: 'cancelled', updatedAt: now });
      } else if (action === 'resume' && typeof matter.get('targetResponseAt') === 'number') {
        const reminderData = {
          caseId,
          userId: matter.get('clientId'),
          dueAt: matter.get('targetResponseAt'),
          status: 'pending',
          updatedAt: now,
        };
        if (reminder?.exists) {
          if (reminder.get('status') !== 'sent') tx.set(reminderRef, reminderData, { merge: true });
        } else {
          tx.create(reminderRef, { ...reminderData, createdAt: now });
        }
      }
      if (action === 'cancel') {
        tx.set(db.collection('case_proposal_reconciliations').doc(caseId), {
          caseId,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        });
      }
      const recipient = isClient ? matter.get('assignedLawyerId') : matter.get('clientId');
      if (typeof recipient === 'string' && recipient) {
        const isTimelineUpdate = action === 'milestone';
        const notificationBody = isTimelineUpdate && description.trim()
          ? `${event.title}: ${description.trim().slice(0, 400)}`
          : event.title;
        tx.create(db.collection('notifications').doc(), {
          userId: recipient,
          title: isTimelineUpdate ? 'New case timeline update' : 'Case update',
          body: notificationBody,
          message: notificationBody,
          caseId,
          read: false,
          createdAt: now,
        });
      }
      const auditAction: Record<string, string> = {
        milestone: 'CASE_MILESTONE_ADDED',
        pause: 'CASE_PAUSED',
        resume: 'CASE_RESUMED',
        cancel: 'CASE_CANCELLED',
      };
      tx.create(db.collection('audit_logs').doc(), {
        action: auditAction[action],
        module: 'cases',
        entityType: 'case',
        entityId: caseId,
        actorId: identity.uid,
        timestamp: now,
      });
    });
    if (action === 'cancel') {
      try {
        await reconcileCancelledProposals(db, caseId);
      } catch (reconciliationError) {
        console.error('[update-case] Cancelled proposal reconciliation failed:', reconciliationError);
      }
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const clientErrorPrefixes = [
      'This case',
      'You cannot',
      'Only the case owner',
      'Only an open',
      'This listing',
      'A resolution request',
      'The resolution request is awaiting admin review',
      'There is no pending',
      'Only the requester',
      'The other participant',
      'The resolution request',
    ];
    if (clientErrorPrefixes.some(prefix => message.startsWith(prefix))) {
      return res.status(400).json({ error: message });
    }
    console.error('Case update failed:', error);
    return res.status(500).json({ error: 'Could not update this case. Please try again.' });
  }
}
