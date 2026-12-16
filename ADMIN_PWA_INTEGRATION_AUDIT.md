# Admin panel and PWA integration audit

Date: 16 December 2026
Scope: source and configuration review of the admin panel, PWA, relevant mobile integrations, Firestore rules and marketplace functions. This is an audit and proposed implementation plan; it is not an assertion that the entire system is bug-free.

## Implementation update

The findings below record the original audit. Subsequent work added Vercel-backed proposal acceptance, purchase submission and rating aggregation; case-report moderation; queue pagination; and server-calculated finance totals. The PWA and admin updates were deployed, and marketplace endpoint transactions were tested against the Firestore emulator. The stricter Firestore rules have since been deployed for the PWA; older installed mobile apps using the former direct-write workflow need updating. Other function-dependent features and historical rating reconciliation remain to be verified.

## Latest implementation update

The live PWA uses authenticated server operations for account deletion, case reports and case updates. Spam-case moderation refunds eligible bids once and records a ledger entry; cases with more than 150 bids require manual handling. New Firestore rules restrict direct report, notification and case-update writes. Case updates provide in-app notifications; background push notifications remain unavailable without a separate delivery service. No historical reviews were present when checked. Account deletion removes current Blob uploads and anonymizes the profile, while case, chat, financial and legacy storage records may remain. Emulator tests use simulated authentication and mocked Blob operations; real-device installation, full authenticated production journeys and controlled payment verification remain necessary.

## Executive assessment

The purchase approval and proposal-submission implementations contain useful transactional safeguards, but the marketplace cannot yet be considered release-ready. In particular, the production Firebase project reports no deployed Cloud Functions even though accepting proposals depends on one, and PWA bidding does not work through the normal local Vite server. Report handling and admin financial visibility also have significant gaps.

## Findings, ordered by priority

### P0 — Proposal acceptance depends on a function that is not deployed

- Both the PWA and mobile call `acceptCaseProposal` as a Firebase callable function (`pwa/src/services/caseService.ts`, `mobile/src/features/client/services/caseService.ts`). A read-only `firebase functions:list --project haqooq-a3e91 --json` returned an empty list on the audit date. Thus the repository implementation in `mobile/firebase-functions/src/index.ts` is not evidence that it is available in production. Proposal acceptance is expected to fail in that project until a backend is deployed and reachable; this was not tested using a real customer account.
- Mobile bidding falls back to the `submitProposal` Cloud Function when `EXPO_PUBLIC_PROPOSAL_API_URL` is unset (`mobile/src/features/lawyer/services/marketplaceService.ts`). This path is also unavailable if that function is not deployed. Confirm the value compiled into each distributed build; do not infer it from a developer's current environment.
- Other features relying on functions, including review aggregation, need the same deployment inventory and verification. Firebase Spark/Blaze constraints must be considered before selecting a solution.
- Proposed: host the required authenticated server operations on the existing Vercel backend or deploy the functions if the Firebase plan permits. Preserve transactional ownership checks, idempotency and access controls; update both apps to use the chosen backend. Verify client acceptance, competing accepts, case assignment, chat creation and notifications end-to-end.

### P0 — Local PWA bid endpoint is missing

- The PWA sends bids to `/api/submit-proposal` (`pwa/src/services/marketplaceService.ts`). The Vite middleware registers the three Blob/verification routes but not this route (`pwa/vite.config.ts`). A POST to `http://127.0.0.1:3000/api/submit-proposal` returned 404 during the audit.
- Proposed: register the proposal handler in local middleware or use a documented local backend/proxy. Verify success and error responses locally and in production with isolated accounts.

### P1 — Case spam reporting is incomplete in the PWA

- The shared PWA report service writes to `reports`, and the admin list reads the same collection. However, the only PWA `ReportModal` call site is the public user profile; the case feed has no case-report action. Mobile has a case-report action (`mobile/src/features/lawyer/screens/FeedScreen.tsx`).
- The admin report details show IDs and text but provide no linked case/profile context or actual content moderation controls. Marking a report resolved updates the report and audit log only; it does not hide a case, warn or suspend a user (`web/app/api/reports/resolve/route.ts`).
- Admin UI offers actions only while a report is pending, so a report marked reviewed cannot subsequently be resolved through that screen (`web/app/reports/page.tsx`). The API accepts arbitrary nonempty statuses and its read-before-batch update can race between moderators.
- Firestore rules allow any active user to create a report with their own reporter ID without checking allowed fields, category, target existence, initial status, length or rate (`mobile/firestore.rules`).
- Proposed: add report-case entry points, validate and rate-limit submissions, link the reported case and reporter, implement explicit audited moderation actions, define allowed state transitions with transactional conflict handling, and support pending → reviewed → resolved. Make it clear that marking a report resolved does not itself moderate content.

### P1 — Purchase submission is not atomic and client input is loosely constrained

- The PWA writes the purchase and then writes a notification separately (`pwa/src/features/lawyer/EasypaisaCheckoutModal.tsx`). If the first succeeds and the second fails, the UI reports a submission failure although a request already exists; retries can confuse the user. A receipt uploaded before a failed write can become orphaned.
- Firestore allows any active account to create a pending purchase with its own ID, with no rule-level role, field, pack, reference or attachment validation (`mobile/firestore.rules`). Admin approval uses a server-side price catalog and a transactional payment-reference claim, which mitigates granting arbitrary credits, but does not prevent malformed or misleading queue entries. Client duplicate checks are not a security or concurrency guarantee.
- Approval uses manual Easypaisa review; no automated confirmation with the payment provider is implemented. The administrator must independently verify the payment reference and amount.
- Approval creates purchase status, credit increment, ledger, notification and audit entry within a transaction (`web/app/api/credit_requests/route.ts`). It blocks a non-pending request, uses a deterministic ledger entry, validates pack/amount and claims a normalized reference. This is sound intent; concurrency, legacy reference formats, invalid accounts and retry scenarios still require tests.
- Proposed: create a server-owned purchase submission endpoint with a single shared pack catalog (10/PKR 100, 100/PKR 1,000, 200/PKR 1,800), validate lawyer status and payment data, reserve or reconcile references, and treat notifications as part of the transaction or best-effort after success. Add receipt cleanup/reconciliation and server-enforced rejection reasons. Make proof optional or required by an explicit product decision, not an implicit assumption.

### P1 — Credit balance and ledger need end-to-end verification

- The PWA proposal endpoint validates lawyer role and verified status, balance, open case and deterministic proposal ID. It atomically subtracts one credit, creates the bid and writes a `bid_submission` ledger entry (`pwa/api/submit-proposal.ts`). Firestore rules deny client proposal creation and ledger writes. A duplicate, insufficient-balance or closed-case request should not debit; this needs automated endpoint-level concurrent tests rather than only code inspection.
- Finance displays monetary amounts and transaction types but does not show `creditsDeducted`, before/after balance, case or a clear purchase-credit delta (`web/app/finance/page.tsx`). Purchase ledger records currently do not record the amount of credits granted. The balance is initialized with free credits on lawyer registration, so an audit ledger must also represent or explicitly account for opening balances.
- Proposed: show a per-lawyer credit ledger with purchase credits, bid debits, operation ID, case, time and balance; record opening balances and any admin adjustment. Add reconciliation and a defined refund policy for duplicate charges, withdrawn/removed cases and unsuccessful bids. Do not promise refunds without a product decision.

### P1 — Admin queues can hide failures or older requests

- Credits and reports use `data = []` without displaying query errors (`web/app/credits/page.tsx`, `web/app/reports/page.tsx`), so failed requests can resemble an empty queue. Their APIs cap results at 200 without pagination (`web/app/api/credit_requests/route.ts`, `web/app/api/reports/route.ts`).
- Finance metrics are calculated from the latest 200 ledger entries, but are labelled as totals (`web/app/finance/page.tsx`, `web/app/api/transactions/route.ts`). The dashboard sums all transaction amounts without filtering for completed purchases (`web/app/api/dashboard/route.ts`), so its revenue definition is not explicit or resilient to other ledger types/statuses.
- Proposed: show explicit loading/error/empty states and retry controls; paginate and filter on the server; show queue age, total pending counts and timestamps. Compute revenue from correctly filtered server-side aggregates and label the time range and currency. Add pending credit purchases and verification applications to the dashboard.

### P1 — Settings suggest controls that are not connected to the PWA

- Admin settings persist `maintenanceMode` and `brandingTitle` in Firestore, but no PWA or mobile consumer of these fields was found. The admin screen describes maintenance as locked/active, which can mislead an operator (`web/app/settings/page.tsx`, `web/app/api/settings/route.ts`).
- Proposed: either implement and enforce the control consistently at the server and both clients, with an administrator escape path, or relabel/remove it until supported.

### P2 — Authorization, notification and audit hardening

- Rules currently allow any authenticated user to create a notification without validating recipient or fields (`mobile/firestore.rules`), allowing spoofed notifications if clients can access this collection directly. Move privileged/system notification creation to trusted server operations or narrowly validate permitted user-generated events.
- Admin request verification checks the user role and suspended status but does not request revoked-token checking (`web/lib/server/auth.ts`). Define admin access policy, check token revocation where appropriate and consider finer permissions for finance, verification and moderation.
- Reports and financial actions need actor, exact change, reason and consistent timestamps; display the audit trail next to each request. Use server-generated time and an intentional data-retention/privacy policy.

### P2 — Admin UI density and accessibility

- Tables use large padding and rounded containers (`web/components/ui/DataTable.tsx`); on narrow screens the outer table container hides overflow, potentially clipping columns. Some custom colour classes are inconsistent. Several pages expose raw IDs instead of names and linked context; filters and search operate on only the loaded slice.
- Proposed: use compact rows, a consistent spacing and typography scale, meaningful status colours with text labels, sticky headers, horizontal scroll or responsive cards, keyboard-accessible dialogs with focus management, visible loading/error/empty states, server search and pagination. Start with a single operations dashboard and dense queues for verification, purchases and reports; link each row to a focused detail drawer.

## Suggested implementation sequence

1. **Unblock marketplace:** choose a Spark-compatible server deployment, restore acceptance and mobile bidding, add local bid routing, and test authorization and concurrent bidding/acceptance.
2. **Secure purchase lifecycle:** server-validated requests, shared catalog and transaction references, clear payment proof review, reliable status/notifications, and full credit ledger. Preserve the approved package prices above.
3. **Complete case moderation:** case report entry point, validated report submission, linked context, review-to-resolution transitions and explicit audited actions.
4. **Make admin data trustworthy:** paginated queues, correct revenue totals, pending counters, actionable errors and connected settings. Confirm production Firestore indexes before enabling new queries.
5. **Polish and verify UI:** responsive dense tables and detail panels, keyboard and contrast checks, consistent date/currency/status presentation, then full regression on PWA and mobile.

## Acceptance test matrix

- Purchase: each of three packages; invalid amount/reference; missing/invalid proof; rejected request; two admins approving simultaneously; duplicate reference across accounts and retries; forced notification failure; balance, ledger and history consistent.
- Bid: verified lawyer with 1 credit; zero credits; unverified/suspended lawyer; duplicate and concurrent same-case attempts; simultaneous different cases with one remaining credit; closed case; network timeout/retry. Confirm exactly one debit and one ledger record per successful proposal.
- Hire: correct and incorrect client; simultaneous acceptances; repeated acceptance; case assignment, competing proposal states, chat and notifications. Exercise actual deployed endpoint and both applications.
- Reports: PWA and mobile submit case/user report; malformed and unauthorized report; admin opens target, reviews, resolves and performs explicit moderation; competing moderators; error/retry.
- Admin: more than 200 records, pagination and filters, unavailable backend, mobile widths, keyboard navigation, expired document links, financial totals and administrator authorization.
- Re-run tests against isolated Firestore/Auth emulators and then perform a controlled production smoke test with disposable accounts; do not mutate real user purchases or cases for testing.

## Audit verification and limitations

- Read-only production function inventory returned an empty array; production function behavior was not tested with a real client account.
- Local PWA proposal endpoint returned 404.
- Existing `mobile/firebase-functions/test/marketplace.emulator.cjs` failed because it attempts the old direct client verification submission, now denied by the rules. Consequently it did not reach its bidding and hiring assertions. Update it to exercise the current server submission path before treating it as regression coverage.
- This review did not execute a complete authenticated end-to-end journey or inspect all live data, and cannot guarantee the absence of bugs.
