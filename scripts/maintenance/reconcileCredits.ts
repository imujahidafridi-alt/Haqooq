/**
 * Operational Maintenance Script: Reconcile Advocate Bidding Credits
 *
 * The legacy PWA/mobile clients created proposals and "bid_submission" ledger
 * entries WITHOUT actually decrementing the server-owned `users.credits` field
 * (Firestore rules correctly forbid client-side balance writes). This script
 * rebuilds each advocate's balance from the immutable ledger so the numbers
 * match reality after the server-authoritative fix is deployed.
 *
 * Formula (per advocate):
 *   expectedCredits = BASE_CREDITS
 *                   + sum(approved credit_purchases.credits)
 *                   - count(transactions where type == 'bid_submission')
 *
 * Usage:
 *   npx ts-node scripts/maintenance/reconcileCredits.ts            # dry-run (report only)
 *   npx ts-node scripts/maintenance/reconcileCredits.ts --apply    # write corrected balances
 *
 * Auth:
 *   Uses Application Default Credentials by default, or FIREBASE_SERVICE_ACCOUNT
 *   (a JSON string) when provided. Requires admin access because `credits` is a
 *   server-owned field.
 */

import * as admin from 'firebase-admin';

const BASE_CREDITS = Number(process.env.BASE_CREDITS ?? 10);
const APPLY = process.argv.includes('--apply');

function initializeAdmin() {
  if (admin.apps.length) return;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (serviceAccountJson) {
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(serviceAccountJson)) });
  } else {
    // Falls back to GOOGLE_APPLICATION_CREDENTIALS / ADC.
    admin.initializeApp();
  }
}

interface LawyerReconciliation {
  uid: string;
  name: string;
  currentCredits: number | null;
  approvedPurchaseCredits: number;
  bids: number;
  expectedCredits: number;
}

async function reconcileCredits() {
  initializeAdmin();
  const db = admin.firestore();

  console.log('==========================================');
  console.log('  Haqooq Legal Operations: Credit Reconciler');
  console.log('==========================================');
  console.log(`Mode: ${APPLY ? 'APPLY (writes balances)' : 'DRY-RUN (report only)'}`);
  console.log(`Base registration credits: ${BASE_CREDITS}\n`);

  const lawyersSnap = await db.collection('users').where('role', '==', 'lawyer').get();
  console.log(`Found ${lawyersSnap.docs.length} advocate record(s).\n`);

  const results: LawyerReconciliation[] = [];
  let mismatches = 0;

  for (const lawyerDoc of lawyersSnap.docs) {
    const data = lawyerDoc.data();
    const uid = lawyerDoc.id;

    // Sum credits from approved purchases. Fetch by lawyerId only to avoid
    // requiring a composite index, then filter status in memory.
    const purchasesSnap = await db.collection('credit_purchases')
      .where('lawyerId', '==', uid)
      .get();
    const approvedPurchaseCredits = purchasesSnap.docs.reduce((sum, doc) => {
      const p = doc.data();
      if (p.status !== 'approved') return sum;
      const credits = typeof p.credits === 'number' ? p.credits : 0;
      return sum + credits;
    }, 0);

    // Count bid submissions. Same index-free strategy: filter type in memory.
    const txSnap = await db.collection('transactions')
      .where('userId', '==', uid)
      .get();
    const bids = txSnap.docs.reduce((count, doc) => {
      const t = doc.data();
      if (t.type !== 'bid_submission') return count;
      return count + (typeof t.creditsDeducted === 'number' ? t.creditsDeducted : 1);
    }, 0);

    const expectedCredits = Math.max(0, BASE_CREDITS + approvedPurchaseCredits - bids);
    const currentCredits = typeof data.credits === 'number' ? data.credits : null;

    results.push({
      uid,
      name: data.displayName || data.email || uid,
      currentCredits,
      approvedPurchaseCredits,
      bids,
      expectedCredits,
    });

    if (currentCredits !== expectedCredits) {
      mismatches += 1;
      console.log(
        `[MISMATCH] ${data.displayName || data.email || uid} (${uid})\n` +
        `           current=${currentCredits ?? 'missing'} expected=${expectedCredits} ` +
        `(base ${BASE_CREDITS} + purchases ${approvedPurchaseCredits} - bids ${bids})`
      );

      if (APPLY) {
        await lawyerDoc.ref.update({
          credits: expectedCredits,
          creditsReconciledAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log('           -> balance updated');
      }
    }
  }

  console.log('\n------------------------------------------');
  console.log(`Advocates checked : ${results.length}`);
  console.log(`Mismatches found  : ${mismatches}`);
  console.log(`Balances written  : ${APPLY ? mismatches : 0} (dry-run)`);
  if (!APPLY && mismatches > 0) {
    console.log('\nRe-run with --apply to correct the balances.');
  }

  return results;
}

reconcileCredits()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Credit reconciliation failed:', err);
    process.exit(1);
  });
