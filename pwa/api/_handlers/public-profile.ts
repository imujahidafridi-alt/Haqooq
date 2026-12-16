import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';
import {
  PublicProfileApiError,
  authenticateCaller,
  parseRequestedIds,
  readPublicProfiles,
} from '../_lib/publicProfiles.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ code: 'method-not-allowed', message: 'Method not allowed.' });
  }

  try {
    const db = getAdminDb();
    const callerUid = await authenticateCaller(req, db, getAdminAuth());
    const ids = parseRequestedIds(req.query);
    const profiles = await readPublicProfiles(db, ids, callerUid);
    const wantsSingle = typeof req.query?.id === 'string' && !req.query?.ids;

    if (wantsSingle) {
      return res.status(200).json({ profile: profiles.get(ids[0]) ?? null });
    }

    return res.status(200).json({
      profiles: ids
        .map((id) => profiles.get(id))
        .filter((profile): profile is NonNullable<typeof profile> => Boolean(profile)),
    });
  } catch (error) {
    if (error instanceof PublicProfileApiError) {
      return res.status(error.status).json({ code: error.code, message: error.message });
    }
    console.error('[public-profile] Unexpected error:', error);
    return res.status(500).json({
      code: 'internal',
      message: 'Profile details are unavailable right now. Please try again in a few minutes.',
    });
  }
}
