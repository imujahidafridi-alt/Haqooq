"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.processCancelledProposalReconciliations = exports.processCaseDeadlineReminders = void 0;
const admin = __importStar(require("firebase-admin"));
const REMINDER_PAGE_SIZE = 100;
const RECONCILIATION_PAGE_SIZE = 200;
const REMINDER_BACKFILL_PAGE_SIZE = 200;
const backfillCaseDeadlineReminders = async (db, now) => {
    const stateRef = db.collection('maintenance_state').doc('case_deadline_reminder_backfill');
    const state = await stateRef.get();
    if (state.get('completed') === true)
        return;
    let query = db.collection('cases')
        .where('targetResponseAt', '>', 0)
        .orderBy('targetResponseAt', 'asc')
        .orderBy(admin.firestore.FieldPath.documentId(), 'asc')
        .limit(REMINDER_BACKFILL_PAGE_SIZE);
    const lastTargetResponseAt = state.get('lastTargetResponseAt');
    const lastCaseId = state.get('lastCaseId');
    if (typeof lastTargetResponseAt === 'number' && typeof lastCaseId === 'string') {
        query = query.startAfter(lastTargetResponseAt, lastCaseId);
    }
    const page = await query.get();
    if (page.empty) {
        await stateRef.set({ completed: true, completedAt: now, updatedAt: now }, { merge: true });
        return;
    }
    const reminderRefs = page.docs.map((matter) => db.collection('case_deadline_reminders').doc(matter.id));
    const existingReminders = await db.getAll(...reminderRefs);
    const batch = db.batch();
    page.docs.forEach((matter, index) => {
        if (existingReminders[index].exists)
            return;
        const data = matter.data();
        const clientId = data.clientId;
        const dueAt = data.targetResponseAt;
        if (typeof clientId !== 'string' || typeof dueAt !== 'number' || !Number.isFinite(dueAt))
            return;
        batch.create(reminderRefs[index], {
            caseId: matter.id,
            userId: clientId,
            dueAt,
            status: data.status === 'open' ? 'pending' : 'cancelled',
            createdAt: now,
            updatedAt: now,
        });
    });
    await batch.commit();
    const lastMatter = page.docs[page.docs.length - 1];
    await stateRef.set({
        lastTargetResponseAt: lastMatter.get('targetResponseAt'),
        lastCaseId: lastMatter.id,
        completed: page.size < REMINDER_BACKFILL_PAGE_SIZE,
        ...(page.size < REMINDER_BACKFILL_PAGE_SIZE ? { completedAt: now } : {}),
        updatedAt: now,
    }, { merge: true });
};
const processCaseDeadlineReminders = async () => {
    const db = admin.firestore();
    const now = Date.now();
    await backfillCaseDeadlineReminders(db, now);
    let lastDocument;
    while (true) {
        let query = db.collection('case_deadline_reminders')
            .where('status', '==', 'pending')
            .where('dueAt', '<=', now)
            .orderBy('dueAt', 'asc')
            .limit(REMINDER_PAGE_SIZE);
        if (lastDocument)
            query = query.startAfter(lastDocument);
        const page = await query.get();
        if (page.empty)
            break;
        for (const reminder of page.docs) {
            try {
                await db.runTransaction(async (transaction) => {
                    const caseId = reminder.get('caseId');
                    if (typeof caseId !== 'string' || !caseId || caseId.includes('/')) {
                        transaction.update(reminder.ref, { status: 'cancelled', updatedAt: now });
                        return;
                    }
                    const caseRef = db.collection('cases').doc(caseId);
                    const notificationRef = db.collection('notifications').doc(`case-response-deadline-${caseId}`);
                    const [currentReminder, matter, notification] = await transaction.getAll(reminder.ref, caseRef, notificationRef);
                    if (!currentReminder.exists || currentReminder.get('status') !== 'pending')
                        return;
                    if (!matter.exists || matter.get('status') !== 'open' || currentReminder.get('dueAt') > now) {
                        transaction.update(reminder.ref, {
                            status: 'cancelled',
                            updatedAt: now,
                        });
                        return;
                    }
                    const clientId = matter.get('clientId');
                    if (typeof clientId !== 'string' || !clientId) {
                        transaction.update(reminder.ref, { status: 'cancelled', updatedAt: now });
                        return;
                    }
                    if (!notification.exists) {
                        const title = matter.get('title') || 'Your matter';
                        transaction.create(notificationRef, {
                            userId: clientId,
                            title: 'Response target reached',
                            body: `The response target for ${title} has passed. Your listing remains open.`,
                            message: `The response target for ${title} has passed. Your listing remains open.`,
                            caseId,
                            read: false,
                            createdAt: now,
                        });
                    }
                    transaction.update(reminder.ref, {
                        status: 'sent',
                        sentAt: now,
                        updatedAt: now,
                    });
                });
            }
            catch (error) {
                console.error(`[caseMaintenance] Deadline reminder failed for ${reminder.id}:`, error);
            }
        }
        lastDocument = page.docs[page.docs.length - 1];
        if (page.size < REMINDER_PAGE_SIZE)
            break;
    }
};
exports.processCaseDeadlineReminders = processCaseDeadlineReminders;
const processCancelledProposalReconciliations = async () => {
    const db = admin.firestore();
    const pending = await db.collection('case_proposal_reconciliations')
        .where('status', '==', 'pending')
        .limit(20)
        .get();
    for (const reconciliation of pending.docs) {
        const caseId = reconciliation.get('caseId');
        if (typeof caseId !== 'string' || !caseId || caseId.includes('/')) {
            await reconciliation.ref.update({
                status: 'failed',
                lastError: 'Invalid case reference.',
                updatedAt: Date.now(),
            });
            continue;
        }
        try {
            let lastDocument;
            while (true) {
                let query = db.collection('proposals')
                    .where('caseId', '==', caseId)
                    .orderBy(admin.firestore.FieldPath.documentId())
                    .limit(RECONCILIATION_PAGE_SIZE);
                if (lastDocument)
                    query = query.startAfter(lastDocument);
                const page = await query.get();
                if (page.empty)
                    break;
                const proposalChats = await db.getAll(...page.docs.map((proposal) => db.collection('chats').doc(`proposal-${caseId}-${proposal.id}`)));
                const batch = db.batch();
                let writes = 0;
                for (let index = 0; index < page.docs.length; index += 1) {
                    const proposal = page.docs[index];
                    if (proposal.get('status') === 'pending') {
                        batch.update(proposal.ref, { status: 'rejected', updatedAt: Date.now() });
                        writes += 1;
                        if (proposalChats[index].exists) {
                            batch.update(proposalChats[index].ref, { status: 'archived', updatedAt: Date.now() });
                            writes += 1;
                        }
                    }
                }
                if (writes > 0)
                    await batch.commit();
                lastDocument = page.docs[page.docs.length - 1];
                if (page.size < RECONCILIATION_PAGE_SIZE)
                    break;
            }
            await reconciliation.ref.update({
                status: 'complete',
                updatedAt: Date.now(),
                completedAt: Date.now(),
                lastError: admin.firestore.FieldValue.delete(),
            });
        }
        catch (error) {
            console.error(`[caseMaintenance] Proposal reconciliation failed for ${caseId}:`, error);
            await reconciliation.ref.update({
                attempts: admin.firestore.FieldValue.increment(1),
                lastError: error instanceof Error ? error.message.slice(0, 500) : 'Unknown reconciliation error.',
                updatedAt: Date.now(),
            });
        }
    }
};
exports.processCancelledProposalReconciliations = processCancelledProposalReconciliations;
//# sourceMappingURL=caseMaintenance.js.map