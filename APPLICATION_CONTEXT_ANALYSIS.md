# Haqooq | Application context and requirements analysis

## 1. Executive summary

Haqooq connects people in Pakistan seeking legal help with advocates. The repository contains a native app, a public-facing progressive web app (PWA), a separate web administration panel and Firebase services. The most consequential discrepancy is at the moment a client hires a lawyer. Both clients submit an assignment batch that the checked-in database rules deny. Bidding itself has a stronger implementation: a server transaction records the proposal, debits one credit and writes a ledger entry together.

Two decisions affect customers before any release assessment. Both storefronts advertise different credit entitlements from the approval service. Professional credential review also conflicts with account-creation rules and paid Elite approval. These are verified source discrepancies. Which versions and policies are live remains unknown.

## 2. Application overview

The product offers two paths to legal help: publish a matter and compare proposals, or discover an advocate and open a direct conversation. It monetizes advocate bidding through prepaid credits. The payment under administrative review is for platform credits. Collection or settlement of the lawyer’s agreed professional fee was not evidenced.

## 3. Repository structure

| Path | Responsibility and evidence reviewed |
|---|---|
| Root | Working-copy requirement.md, mobile-specific SRS, pitch, diagrams and privacy policy describe different aspects of intent. Root package metadata is separate from the three application manifests. |
| mobile/ | Expo entry and navigation, feature screens/services, stores, validation schemas, shared UI, Android project, signing/build configuration, Jest and Detox. Firebase rules, indexes and Functions source also live here. |
| pwa/ | Vite client, signed-out landing page, responsive shell, role-specific views, Firebase services, stores, service-worker configuration, Vercel proposal endpoint and migration specification. |
| web/ | Next App Router administration pages and API handlers, Firebase Admin and client initialization, identity checks, audit helper, shared components and setup scripts. Also contains a public privacy page. |
| scripts/maintenance/ | Operational scripts for case-name backfill, credit reconciliation, lawyer verification and Algolia reconciliation. These can change data. None was invoked. |
| .github/, .vscode/, release-artifacts/ | Mobile CI, local editor settings and packaged output respectively. No tracked AGENTS.md was present in the file inventory. |

## 4. Business domain and objectives

Clients need to find relevant legal help, compare fees in PKR and follow matters after engagement. Advocates need qualified leads, visibility, a proposal balance and a channel for client updates. Administrators verify professional credentials, reconcile Easypaisa transfers and investigate complaints. A **case** is a marketplace matter; a **proposal** is a fee quote for one case; a **credit** pays for one submission. Verification status, suspension, premium placement and available balance concern different business decisions even where the implementation couples them. No conversion, revenue, service-time or adoption targets were specified. Evidence: requirement.md §§1–7, pitch.md, mobile/src/types/models.ts and the purchase approval catalog.

## 5. User roles and permissions

| Actor | Intended access | Observed boundary |
|---|---|---|
| Visitor | Learn about the service and enter authentication | Public PWA landing and web privacy page. Native role screens require a session. |
| Client | Own profile and cases, received proposals, directory, conversations, closure and rating | Owner checks exist. Assignment and client closure conflict with case rules. |
| Advocate awaiting review | Profile and credential submission | Mobile registration creates pending lawyers. Open-case read permission checks lawyer role without verified status. Bid endpoints separately require verified status. |
| Verified advocate | Browse leads, buy credits, bid, manage assigned matters and chat | Proposal servers check role, status, case and balance. Assigned-case updates have broad field permissions. |
| Suspended user | Restricted access | Several paths check status, but individual rule predicates differ. Owner profile reads and some owner operations have separate grants. |
| Administrator | Credential review, user actions, finance, moderation, analytics, audit and settings | Next verifies bearer token and active admin profile. Mobile navigation and Firestore also recognize an email exception. Storage uses a role check. |
| Service operator | Privileged server jobs, deployment and reconciliation | Admin SDK functions and scripts are distinct from end-user roles. Production IAM and operator permissions are unknown. |

## 6. Feature and module inventory

The native and PWA feature trees cover auth, client cases, lawyer marketplace, discovery, messaging, profiles, reviews, reports and manual purchases. Native adds push registration and a lightweight admin queue. PWA adds a signed-out landing page, installation UI, offline assets and responsive navigation. The Next panel adds oversight across accounts, cases, credit requests, finance, conversations, reports, notifications, audit and configuration. Functions implement bidding, search synchronization, event-driven audit, timeline push, rating aggregation, reindexing and account deletion. Feature files and their entry points are identified below.

## 7. Functional requirements matrix

Status is scoped to the accessible source. **I = Implemented**, **P = Partially Implemented**, **N = Not Implemented** in the reviewed path, **U = Unknown**. Acceptance criteria describe the intended observable outcome, not test results. D denotes documented intent; E denotes a requirement inferred from an implemented feature. Paths beginning with F refer to mobile/firebase-functions/src/index.ts; R denotes mobile/firestore.rules. Client feature names refer to mobile/src/features/ and pwa/src/features/ unless otherwise specified.

| ID / basis | Module / role | Requirement and expected behavior | Acceptance criterion | Status | Evidence |
|---|---|---|---|---|---|
| FR01 D/E | Entry / visitor | Show public PWA introduction and route to authentication | Signed-out PWA renders landing; native opens auth | I | pwa/src/App.tsx, landing/LandingView.tsx, mobile/src/navigation/RootNavigator.tsx |
| FR02 D | Auth / client, lawyer | Email registration with role, password policy and lawyer onboarding | Password meets eight-character, uppercase, lowercase and digit rule; lawyer provides supported location and practice area; profile links to Auth UID | P | requirement.md:15–19, auth registration screens, authService, R users. Form requirements exceed database create checks. |
| FR03 D | Auth / member | Email or Google login, reset and logout | Valid identity opens appropriate role UI; reset submits an email request; logout clears active session | I | auth screens, mobile and pwa authService; pwa/src/services/authService.ts:183–297 |
| FR04 E | Auth recovery / member | Recover interrupted registration while distinguishing missing data from offline failure | Valid registration intent can restore a profile; transient fetch failure does not establish that the profile is absent | I | mobile authService:111–132, RootNavigator; PWA recoverOrphanProfile, fetchUserProfileWithStatus; R registration_intents |
| FR05 D | Verification / lawyer, admin | Upload license and receive manual verification or rejection | Valid image/PDF can be reviewed; only a professionally approved lawyer obtains verified access | P | lawyer/PendingApprovalScreen:51–57, adminService:39–84, R users, credit_requests route:141–146 |
| FR06 D | Profile / member | Edit identity/contact details and avatar | Allowed edits persist; owner uploads an image within the storage limit; balance and role stay protected | I | shared profile views, mobile/storage.rules avatars, R users update |
| FR07 D | Case posting / client | Publish legal matter with title, narrative, domain and fixed budget or open quotes | Rules accept title 10–100 and description 25–2500 characters, one of six categories, and fixed PKR 5,000–50,000,000 or open quotes | I | R cases create, mobile/client caseService:98, pwa/src/services/caseService.ts:76 |
| FR08 E | Practice area / client | Select a supported legal category manually | A client can choose one of the six canonical practice areas | I | mobile and PWA post-case category controls |
| FR09 D | Feed / lawyer | Browse open matters and see date, details and budget | Open cases display; a newly posted case appears in the documented live feed | P | mobile marketplaceService:getOpenCases and FeedScreen:92, PWA CaseFeedView:129. Fetch/refresh of a bounded list is evidenced. |
| FR10 D | Bidding / verified lawyer | Submit a positive quote and message for one credit | Successful bid creates exactly one proposal and debit ledger record; duplicate, closed case, invalid status or insufficient credit yields no debit | I | F submitProposal, pwa/api/submit-proposal.ts, mobile marketplaceService:106 onward |
| FR11 D | Proposal review / case owner | List proposals for selected matter | Owner can compare pending quotes; unrelated client lacks read permission | I | mobile client caseService:169, PWA caseService:138, R proposals |
| FR12 D | Assignment / case owner | Accept one proposal, reject competitors, assign lawyer, append milestone, initialize chat and notify | One winner and one active assignment survive competing operations; owner can complete flow under deployed rules | P | mobile caseService:189–254, PWA caseService:147–195, R cases and audit_logs. Both read competitors outside the batch. |
| FR13 D | Casework / assigned lawyer, client | View active and closed cases and append milestones | Assigned lawyer can append a milestone; client sees timeline; intended client closure succeeds | P | lawyer case screens, ActiveCases views, both closeCase functions, R cases update, F onCaseUpdate |
| FR14 E | Reviews / client | Rate counsel after closure | One review for assigned lawyer per eligible matter updates count/average exactly once | P | R reviews, ratingService in both clients, F onReviewCreated. PWA also attempts a protected profile aggregate write. |
| FR15 D | Discovery / client | Search verified advocates by name, specialty and city, with ranking | Unverified profiles excluded; filtering and deterministic ordering work; paid entitlement produces promised placement | P | mobile search/services/algoliaService.ts:48–150, pwa/src/services/searchService.ts:43–143, requirement.md:65–69 |
| FR16 D | Chat / participants | Start direct or case chat, list conversations, send and read messages | Messages appear in the correct two-person thread; membership and sender provenance remain trustworthy | P | chat services, PWA chatService:41–214, R chats/messages; membership and message writes are broadly granted |
| FR17 D | Safety / lawyer, admin | Report a case by category and resolve complaints | Attributed report exists; admin can retrieve and resolve it | I | shared ReportModal, reportService, R reports, web/app/api/reports and reports/resolve |
| FR18 D | Checkout / lawyer | Select pack, transfer outside app and submit payer, reference, date/time and optional receipt | Valid pending request is visible in history; a previously claimed transfer cannot be credited twice | P | both EasypaisaCheckoutModal components, pwa checkout:137–177, R credit_purchases. Reference check is per lawyer and separate from creation. |
| FR19 D | Credit decisions / admin | Approve or reject proof and communicate decision | For one request, approval adds catalog credits and ledger once; rejection records reason without crediting; lawyer sees status | I | web/app/api/credit_requests/route.ts:82 onward, mobile ProServicesScreen purchase listener. Catalog correctness is FR20. |
| FR20 D | Sales / lawyer | Honor advertised prices, quantities and benefits | Amount paid, credits issued, expiry, ranking and support terms agree with the purchased offer | P | requirement.md:75–78, both ProServices views, credit_requests:76–79 and 119–146. No expiry enforcement identified. |
| FR21 D | Users / admin | Review profiles, verify/reject and suspend/reactivate accounts | Authorized action persists a status change; ordinary users cannot perform admin actions | P | web/app/api/users/actions/route.ts:33 onward, mobile adminService, R users. Verification exceptions documented in §15. |
| FR22 D/E | Operations / admin | Review platform totals, recent activity, accounts, cases, revenue and ledger | Authenticated admin sees counts and underlying recent records; unauthorized requests are rejected | I | web/app/api/dashboard, users, cases and transactions routes |
| FR23 D | Moderation / admin | Inspect threads and message history through read-only admin UI | Authorized admin can inspect a selected conversation; oversight interface exposes no message editing action | I | web/app/surveillance/page.tsx, web/app/api/chats and chats/[chatId] |
| FR24 D | Audit / admin, system | Record administrative decisions and case transitions with attribution | Each covered action has a durable record and a reliable actor; client cannot alter ledger | P | web/lib/server/audit.ts, web action routes, F onCaseStateChangeAudit, mobile adminService. Case trigger infers actor; mobile status path is separate. |
| FR25 D | Notifications / member | Register token and deliver bid, assignment, chat and timeline alerts | Intended recipient sees the event; missing device token does not undo committed domain action | P | mobile/src/services/notificationService.ts, F onCaseUpdate, credit_requests route, case and chat services. Delivery across devices/platforms unverified. |
| FR26 E | Settings / admin | Read and persist maintenance mode and branding | Authorized update saves app_config and audit change; enforcement by every client is unknown | I for persistence | web/app/api/settings/route.ts:6,23 and web/app/settings/page.tsx |
| FR27 D/E | Privacy / member | Request account deletion and handle retained records | Authentication, profile, discoverability, files and linked records follow one approved retention policy even after partial failure | P | PRIVACY_POLICY.md:45–46, F deleteUserAccount, mobile ProfileScreen:319–324, PWA authService:302–315 |
| FR28 E | Operations / admin | Reconcile derived search and ledger data | Authorized operator can initiate reindex/reconciliation using available tooling; live reconciliation results unknown | I for tooling | F reconcileAlgoliaIndex, scripts/maintenance/ |
| FR29 E | PWA / visitor, member | Install a standalone client and load cached assets where available | Manifest, icons, service worker and install UI available on supported browsers | I for configuration | pwa/vite.config.ts, pwa/src/components/layout/PwaInstallBanner.tsx, pwa/public/offline.html |
| FR30 D | Governance / admin | Audit role changes where role administration is intended | Authorized role change produces attributable audit event | U | requirement.md:96 names role changes; users/actions implements status actions. Approved role-assignment workflow unspecified. |

## 8. Non-functional requirements matrix

| ID | Area and basis | Evidence / measurable criterion or unresolved target |
|---|---|---|
| N01 | Performance / D | TanStack Query and local filtering are present. Search reads the verified set before returning a default page of 15. No latency, device or network benchmark specified. See FR15. |
| N02 | Scalability / inferred | Feed default 50; admin lists commonly cap at 200, cases at 250, messages at 500. These are result limits. Capacity, historical pagination and concurrency targets are unknown. See §11. |
| N03 | Security / D | Token verification, protected balance fields, denied client ledger writes and storage owner checks are testable; multiple guards differ across surfaces. R, storage.rules, web/lib/server/auth.ts. |
| N04 | Privacy / D | Policy covers legal narratives, credentials, communications, receipts, analytics and deletion. No approved retention schedule located. Public profiles and protected records share user documents. See §§10, 13. |
| N05 | Reliability / inferred | Deterministic bid IDs and purchase ledgers support safe retries; external push/index delivery and multi-step deletion have independent failure modes. No availability objective. |
| N06 | Maintainability / inferred | Feature-based TypeScript, shared components per client and lockfiles exist. Separate schemas, package catalogs, SDK generations and duplicate handlers create maintenance costs. |
| N07 | Extensibility / inferred | New legal domains affect rules, constants, schemas and classification prompts; new packs affect two storefronts and approval logic. No documented extension contract. |
| N08 | Accessibility / missing target | Shared input/button components and keyboard-avoidance tests exist. Screen reader, keyboard-only, focus, contrast, scaling and accessibility conformance results unknown. |
| N09 | Usability / D/E | Password feedback, bid error taxonomy, pending/rejected states and PWA responsive layouts provide user feedback. No task-completion or localization acceptance target. |
| N10 | Compatibility / D | Expo Android/iOS and responsive browser UI are design targets. Android CI exists. Tested OS, browser and assistive technology versions unknown. |
| N11 | Integrity / D | One credit per bid and one settlement per request have transactional evidence. Unique bank references, assignment consistency and one review per matter lack equivalent guarantees. |
| N12 | Observability / D | Sentry SDK/config in mobile, function logs, audit records and admin viewer exist. Alert ownership, retention and delivery monitoring unknown. |
| N13 | Backup and recovery / missing | No backup schedule, restore drill, recovery time or recovery point established by repository evidence. Reconciliation scripts cover particular derived data only. |
| N14 | Test quality / inferred | Jest, Detox and PWA test command exist. CI runs mobile type checking and Android build. No checked-in cross-surface acceptance gate or rules emulator suite identified. |
| N15 | Deployment / inferred | Firebase Functions predeploy TypeScript build, rules/index manifest, Expo EAS profiles and Vercel configuration exist. Environment promotion, deployed versions and rollback evidence unknown. |
| N16 | Compliance / documented policy | Privacy policy references Pakistani legal requests and account/data deletion. Applicable obligations, consent basis for third-party case processing, retention and evidence of compliance require owner confirmation. |
| N17 | Resource use and cost / inferred | Broad search reads, real-time listeners, storage caching and external classification incur workload-dependent cost. No traffic forecast, budget ceiling or alert threshold identified. |
| N18 | File handling / explicit code constraint | Storage rules require avatar image under 5 MiB, license image/PDF under 10 MiB and receipt image under 10 MiB. Avatars are public; credential and receipt rules target owner/admin access. |
| N19 | Offline behavior / explicit configuration | Workbox config sets Firestore NetworkFirst cache to 100 entries/24 hours and a five-second network timeout; Storage cache to 150 entries/seven days. These apply to matching cacheable requests. Private-data cleanup on shared devices needs verification. |

## 9. System architecture

| Layer | Stack declared in manifests | Interaction |
|---|---|---|
| Native | App 1.0.4, Expo ~54.0.35, React Native 0.81.5, React 19.1, Firebase ^12.10, React Navigation 7, Zustand 5, Query 5, Zod 3 | Navigation observes Auth/profile state. Feature screens use services, Firestore queries/listeners and Storage. Bidding uses an HTTPS endpoint if configured, otherwise the callable. |
| Browser marketplace | App 1.0.4, React ^19, Vite ^6.2, Firebase ^11.4, Zustand 5, Query 5, Tailwind 4, Workbox via vite-plugin-pwa | App selects role-specific views. Client services access Firebase; bidding posts an ID token to the Vercel API. |
| Administration | App 1.0.0, Next ^14.2.35, React ^18.2, Tailwind 3, Query/Table, Firebase Admin ^12 | Authenticated admin pages call Next route handlers. Handlers verify identity/role and perform privileged database operations. |
| Backend | Firestore, Storage, Auth, Functions ^4.6, Admin ^12, Node 20 in Functions | Rules gate client SDKs. Privileged handlers implement their own authorization. Document changes drive audit, push, ratings and index projections. |

Most state is persisted in Firebase; Zustand coordinates session and local UI, while listeners and query caches reconcile remote data. Types and schemas are repeated in the two marketplace clients. The system has multiple independently deployed entry points sharing one logical data contract. The checked-in architecture and migration documents provide design context; manifest versions are declarations, not proof of production versions.

## 10. Database and data model

| Collection / path | Relationship and lifecycle |
|---|---|
| users/{uid}, registration_intents/{uid} | Auth UID links role, status, identity, contact fields, credential link, credits and discovery aggregates. Registration intent encodes a 30-minute expiry interval. |
| cases/{id} | clientId → user, optional assignedLawyerId → user; category, budget, chronology, status and embedded timeline. Intended transitions open → active → closed. |
| proposals/{caseId}_{lawyerId} | One server-created proposal per pair with fee, message and pending/accepted/rejected state. Clients look up competing proposals by caseId. |
| chats/{id}/messages/{id} | Direct and case threads use participant IDs and summary metadata. Messages live in a subcollection. Case chat uses the case identifier in the acceptance batch. |
| credit_purchases/{id}, transactions/{id} | Pending proof references lawyer and transfer. Approved purchase yields a deterministic purchase ledger; bid ledger uses a distinct deterministic ID. Application references replace relational foreign keys. |
| reviews, reports, notifications | Reviews reference case, client and lawyer; trigger maintains aggregate. Reports identify reporter and subject; notifications identify recipient and read state. |
| audit_logs, settings/app_config | Server audit records track events and actors. Configuration stores maintenance/branding values. |
| Storage and search | avatars/, credentials/, receipts/ hold blobs; documents can retain download URLs. Algolia holds a derived verified-lawyer index. |

No relational migrations identified. Maintenance scripts demonstrate data evolution. mobile/firestore.indexes.json declares an empty composite-index array. Live indexes are unknown. Numeric client times, server timestamps and ISO strings appear in different write paths; report consumers need collection-specific timestamp handling.

## 11. API and integration inventory

| Entry point | Caller and purpose |
|---|---|
| POST /api/submit-proposal (PWA deployment) | Firebase bearer token, verified advocate. Validates payload, active/open state, balance and deterministic slot; handles duplicate/conflict/invalid inputs. Mobile can select this service by configuration. |
| Callable submitProposal, deleteUserAccount, reconcileAlgoliaIndex | Authenticated bid, self-delete and admin-only bulk reindex respectively. |
| onUserUpdate, onCaseStateChangeAudit, onCaseUpdate, onReviewCreated | Database triggers synchronize Algolia, append case status audit, send timeline push and update rating aggregates. |
| Admin GET /api/dashboard, /api/users, /api/cases, /api/transactions, /api/audit-logs, /api/notifications, /api/reports | Read oversight metrics and bounded record sets. The dashboard counts roles/case states, sums transaction amounts and returns recent activity. |
| Admin GET /api/chats and /api/chats/[chatId] | List recent threads and read one thread’s messages for moderation. |
| Admin GET/POST /api/credit_requests, POST /api/users/actions, POST /api/reports/resolve, GET/POST /api/settings | Inspect and decide payments, change user status, resolve reports and manage configuration. |
| Firebase Auth, Firestore and Storage | Identity and Google sign-in, direct SDK CRUD/listeners and uploads. Normal client access and Admin SDK access have different enforcement boundaries. |
| Easypaisa, Expo Push, Sentry, Algolia | Manual off-platform transfer; device notification delivery; native diagnostics; derived search index. No payment gateway callback evidenced. Both search clients query Firestore directly. |

Configuration families include EXPO_PUBLIC_FIREBASE_*, VITE_FIREBASE_*, NEXT_PUBLIC_FIREBASE_*, EXPO_PUBLIC_PROPOSAL_API_URL, EXPO_PUBLIC_SENTRY_DSN, ALGOLIA_APP_ID/API_KEY, FIREBASE_SERVICE_ACCOUNT and CI’s EXPO_TOKEN. Only names and uses were inspected. No live integration verification or secret-value inspection was required.

## 12. End-to-end user workflows

1. **Registration and verification.** A member selects a role, authenticates and receives a UID-linked profile. Mobile lawyer registration starts pending with starter credits. The lawyer uploads credentials; an administrator inspects the submission and verifies or rejects it. Professional verification has the exceptions in §15.
2. **Posting to engagement.** Client enters narrative and budget, optionally classifies it and posts. Advocate fetches open cases and submits a quote. The server debits once and writes both proposal and ledger. Client reviews proposals and selects a winner. Under checked-in rules the assignment batch fails at the case transition; subsequent case chat and timeline must not be assumed available from that attempt.
3. **Directory to consultation.** Client searches verified records, filters by city/specialty/name and opens a direct thread. Inbox and chat listeners reflect messages. This journey can start independently of case assignment.
4. **Casework to review.** Intended assigned lawyer posts progress; timeline trigger attempts delivery to client. Closure makes a matter eligible for review. Client-side closure conflicts with rules; review aggregation has separate failure and retry behavior.
5. **Top-up.** Advocate selects an advertised pack, transfers externally and submits proof. Admin manually verifies and decides the request. Approval atomically updates balance, purchase, ledger, notification and audit. Push is external to the settlement. History displays status or rejection. The two catalogs disagree.
6. **Oversight and exit.** Administrator authenticates, reviews queues, moderates or changes status and consults audit records. Account deletion follows different native/server and browser paths; associated records and files need an approved disposition.

## 13. Security and access control

The strongest shared control is the bid transaction. Both implementations derive the lawyer from authenticated identity, check role/status, available credit, case status and duplicate slot before committing. Firestore forbids client proposal creation and ledger writes. The admin API resolves a verified bearer token to a user profile and rejects suspended/non-admin profiles (web/lib/server/auth.ts:4–22).

The main boundaries requiring decisions are professional verification, public versus private profile fields, case transition authority, chat membership and private document URLs. Whole-user-document reads are allowed for several profile statuses. Hiding fields in search results does not constrain the underlying authorized read. 

## 14. Testing and deployment overview

Mobile Jest tests address proposal authorization/error mappings with mocks and keyboard behavior; Detox login smoke tests cover input visibility and validation. PWA declares Vitest; no tracked PWA test spec was identified. No tracked admin, Functions or Firestore/Storage rules integration suite was identified. The GitHub workflow targets main pushes/PRs, installs mobile dependencies, type-checks and invokes an Android local EAS preview build. The step labeled dry run issues an actual build command. It does not invoke the unit or end-to-end suites.

Firebase configuration declares Functions compilation, rules, Storage and indexes. Expo EAS and local Android Gradle configuration coexist. The PWA includes Vercel routing/API configuration; the Next app requires server-side Firebase Admin configuration. Local build directories establish that artifacts exist, without establishing which source built a release. Tests, builds, deployments, migrations and operational scripts were not run during this read-only review.

## 15. Technical debt and risk register

Verified means the source contains the stated mismatch or behavior. Potential means the impact depends on deployment, traffic, data or an unresolved policy.

| ID / severity | Evidence class | Finding and impact |
|---|---|---|
| R01 High | Verified | Both acceptProposal batches write protected case status, assignee and timeline. Mobile additionally writes a client-forbidden audit record. The ordinary client hiring path cannot commit with these rules. Client closeCase also writes protected fields. See FR12–13 and R cases/audit_logs. |
| R02 High | Verified | Both storefronts show 10/100/200 credits at PKR 100/1,000/1,800. The admin catalog settles 10/50/100 at PKR 250/1,000/1,800. Approval can issue fewer credits or record a different amount from the offer. Mobile ProServicesScreen:145,182,228; PWA ProServicesView; credit_requests:76–79. |
| R03 High | Verified | Lawyer profile creation admits verified status, and Elite approval assigns verified status. Both conflict with mandatory credential review. Open-case read permission also admits unverified lawyers. R users create/cases read; credit_requests:141–146; requirement.md:23–25. |
| R04 High | Verified grant; exposure conditional | Broad user-document reads encompass profiles holding private fields and credential links. This exceeds the public directory projection. R users read; PendingApprovalScreen:54–57; search services and PRIVACY_POLICY.md:32–41. |
| R05 High | Verified design; live use unknown | Native and PWA classifiers reference client-public provider credentials and transmit legal narratives directly when configured. Affected data handling, provider spend and user disclosure depend on deployment. Mobile client caseService:12–31; PWA caseService:6–44. |
| R06 High | Verified | Assigned lawyers can update case fields beyond milestones. Chat participants can update thread metadata, and message writes are broadly granted. Ownership, membership and attribution can diverge from intended records. R cases update and chats/messages. |
| R07 High | Verified | Deletion paths can remove the profile before Auth removal succeeds; server callable retains an anonymized record and does not enumerate uploaded blobs. Direct-client and server outcomes differ. FR27; PRIVACY_POLICY.md:45–46. |
| R08 High | Verified | Duplicate-reference preflight is scoped to lawyer and separated from creation; settlement idempotency is scoped to purchase ID. Distinct requests for one transfer require manual detection. FR18–19. |
| R09 Medium | Verified | Ratings can partially succeed: the PWA creates a review before attempting the protected lawyer aggregate update. Rules do not establish a unique review for the case or bind the reviewed lawyer to its assignee. F onReviewCreated increments on creation. |
| R10 Medium | Verified | Recommended sorting favors discovery score; catalog approval does not grant the documented professional placement. No starter-credit expiry mechanism identified. FR15, FR20. |
| R11 High | Verified | Admin identity policy differs between mobile/Firestore email exception, web active-role check and Storage role check. Revocation and moderation authorization therefore have different boundaries. R isAdmin, RootNavigator, web/lib/server/auth.ts, storage.rules. |
| R12 Medium | Potential | Directory queries read all verified advocates before local pagination. Administrative lists are capped without demonstrated complete historical traversal. User growth affects cost, latency and support visibility. FR15, FR22, §11. |
| R13 Medium | Verified coverage gap | Main CI omits test execution and the PWA/admin/backend build paths. No checked-in evidence that an assignment or purchase completes against the same rules and catalog as clients. .github/workflows/ci.yml and §14. |
| R14 Medium | Potential | Global PWA runtime caches can retain eligible Storage responses on shared devices. User-specific clearing, cache eligibility and actual post-sign-out behavior were not verified. pwa/vite.config.ts workbox. |
| R15 Medium | Verified | The case audit trigger infers actor from target status. Native admin verification writes directly; complete equivalent audit coverage was not established. An operator cannot assume every status change has accurate human attribution. F onCaseStateChangeAudit and mobile adminService:64–84. |
| R16 Medium | Potential | Trigger failures can leave stale search/rating projections; rating aggregation lacks an event-deduplication marker. Index file declares no composite indexes. Deployed indexes, retry behavior and recovery coverage remain unknown. F onUserUpdate/onReviewCreated and mobile/firestore.indexes.json. |
| R17 Low | Verified | Root SRS describes two surfaces and a real-time feed; current source includes a PWA and bounded fetches. Older diagrams/specifications are insufficient as release evidence. requirement.md:3,49–51, git history and FR09. |

## 16. Requirements traceability matrix

| Product objective / source | Functional requirements | Quality dependencies | Findings |
|---|---|---|---|
| Identity and credible advocates, SRS §§1–2 | FR01–06, FR21 | N03, N04, N09, N18 | R03, R04, R11 |
| Find and engage representation, SRS §§3–5 | FR07–16 | N01–03, N07, N11 | R01, R03–06, R09, R10, R12 |
| Trust, case communication and alerts, SRS §§4,7–8 | FR13–17, FR23–25 | N03–05, N11–12 | R06, R09, R15–16 |
| Manual revenue and credit integrity, SRS §§6–7 | FR10, FR18–20, FR22 | N05, N11–12, N17 | R02, R08, R10 |
| Governance and system operation, SRS §§7–8 and admin source | FR21–26, FR28, FR30 | N02–03, N05–07, N12–15 | R11–13, R15–16 |
| Privacy and access channels, policy §§2–6 and PWA migration spec | FR01, FR06, FR08, FR16, FR27, FR29 | N04, N08–10, N16, N18–19 | R04–07, R14, R17 |

## 17. Missing information and open questions

1. Which pack catalog, validity periods and premium benefits govern customer purchases, including previously purchased credits?
2. Must every verified advocate pass credential review? Can payment affect verification, and may pending advocates see open case narratives?
3. Who may assign, close, reopen or correct a case? What should happen to a bid arriving during selection, or a rating submitted twice?
4. Which profile and case fields may be seen before engagement, and who may inspect messages, for what purpose and with what oversight?
5. Which data must be erased, anonymized or retained on account deletion, for how long, including credentials, receipts, messages, cases, audit logs and caches? Is sending narratives to a model provider approved?
6. Which project, deployed rules/functions/indexes, client builds and Vercel releases constitute the production baseline? What evidence is available for tests, backup restoration, operational ownership and service targets?

## 18. Assumptions and constraints

The current working-copy SRS is evidence of intent. Git reported an existing local modification to requirement.md. No priority was assigned to one conflicting commercial or verification policy. The three surfaces were treated as one product because they share entity conventions and workflows. Whether each deployed environment uses the same Firebase project remains unconfirmed. Proposed acceptance wording expresses an observable outcome for review; it does not approve new scope or an architectural change.

## 19. Analysis coverage and limitations

Inventory used the workspace root, Git-tracked files and top-level local application directories, including hidden entries. Source review traced major role/navigation, auth, feature service, payment, admin API, rules, function, build and test paths. README/design and policy documents were compared with those paths. The review used representative screens and shared services; it was not a line-by-line audit of every UI component, dependency or generated native file. No repository source directory was known to be inaccessible using absolute paths. An initial filename listing resolved outside the workspace; it was discarded and the repository inventory was repeated against its explicit path.

Excluded dependency trees, generated JS/maps where TypeScript source existed, caches, binary assets, packaged releases, local credential values, signing material contents and cloud records. No user data, deployed rules, provider dashboards, production builds, live API responses, backup history or CI run results were inspected. A security finding here describes source behavior and does not establish a production incident. No existing file was edited.

## 20. Consolidated context for future development

Use the UID-linked profile, case lifecycle, per-case/lawyer proposal slot, single-credit debit and per-request purchase settlement as the starting vocabulary. Preserve the successful bid transaction invariant and distinguish human payment verification from ledger posting. Trace changes across native, PWA, admin handlers, Firebase rules and triggers together. Git history records the credit deduction fix (02280094), shift to a Vercel proposal API (e7d17da7) and public PWA landing (26cd964d). The native client still supports the callable. Deployment equivalence, package terms, verification authority, case transitions and retention are open decisions. This report completes discovery of the accessible source; implementation and remediation require separate approval.
