# Server API

These Vercel API routes replace the undeployed Firebase Cloud Functions for the
PWA and mobile clients. All routes verify the caller's Firebase ID token with
the Admin SDK before reading or writing private Firestore collections.

## Proposal API

`POST /api/submit-proposal`

The PWA sends proposals here instead of calling a Firebase Cloud Function.
The route verifies the caller's Firebase ID token, then runs one Firestore
transaction that:

1. verifies the advocate is a verified lawyer,
2. checks they have at least 1 credit,
3. checks the case is still open,
4. rejects duplicate proposals (`{caseId}_{lawyerId}`),
5. deducts 1 credit,
6. creates the proposal and the immutable ledger entry.

## Public profile API

`GET /api/public-profile?ids=uid1,uid2` (or `?id=uid`)

Returns the small public projection of the requested user documents. The
response only includes the display name, avatar, role and, for verified
lawyers, the public practice details. Email, phone, license, credential and
other private fields are never selected from Firestore and are never returned.

Inbox names, chat participant lookups and public profile views use this route
instead of reading `public_profiles` directly.

## Advocate search API

`GET /api/search-advocates?q=&specialization=&city=&sortBy=&page=&pageSize=`

Searches verified lawyers from the authoritative `users` collection and returns
only sanitized public fields. Used by the PWA and mobile advocate search.

## Required Vercel environment variable

Add `FIREBASE_SERVICE_ACCOUNT` to the Vercel project (Production, Preview and
Development). Its value is the full service-account JSON key for the Firebase
project, on a single line.

Generate a key in Firebase Console → Project settings → Service accounts →
Generate new private key. Never commit the key.

Without this variable the Admin SDK routes return HTTP 500 and the app shows a
service-unavailable message.

## Deployment

Vercel detects `api/*.ts` automatically. All handlers live in `api/_handlers/`
and are dispatched through the single `api/[...path].ts` function so the project
stays within the Vercel Hobby plan's 12-function limit. The SPA rewrite in
`vercel.json` excludes `/api/` so API requests are not rewritten to `index.html`.
The local Vite dev server routes `/api/` through `api/_lib/router.ts` so the
endpoints can be tested with `npm run dev`.
