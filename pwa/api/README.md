# Proposal API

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

## Required Vercel environment variable

Add `FIREBASE_SERVICE_ACCOUNT` to the Vercel project (Production, Preview and
Development). Its value is the full service-account JSON key for the Firebase
project, on a single line.

Generate a key in Firebase Console → Project settings → Service accounts →
Generate new private key. Never commit the key.

Without this variable the route returns HTTP 500 and the app shows
"The proposal service is unavailable right now."

## Deployment

Vercel detects `api/*.ts` automatically. The SPA rewrite in `vercel.json`
excludes `/api/` so API requests are not rewritten to `index.html`.
