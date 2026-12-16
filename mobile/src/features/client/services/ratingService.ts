import { auth } from '../../../services/firebaseConfig';

export const submitLawyerRating = async (caseId: string, _lawyerId: string, _clientId: string, rating: number, reviewText: string): Promise<void> => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch(`${(process.env.EXPO_PUBLIC_PROPOSAL_API_URL || 'https://www.haqooq.online').replace(/\/+$/, '')}/api/submit-rating`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ caseId, rating, reviewText: reviewText?.trim() || '' }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not submit your review.');
};
