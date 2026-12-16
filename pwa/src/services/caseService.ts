import { collection, addDoc, updateDoc, doc, getDocs, query, where, arrayUnion } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { LegalCase, CaseProposal, CourtLevel, UrgencyLevel, BudgetType } from '../types/models';
import { postCaseInputSchema } from '../types/schemas';

export interface CreateCaseParams {
  title: string;
  description: string;
  category: string;
  city: string;
  jurisdictionCity: string;
  courtLevel?: CourtLevel;
  urgency?: UrgencyLevel;
  budgetType?: BudgetType;
  budgetAmount?: number;
}

export const postCaseToMarketplace = async (params: CreateCaseParams): Promise<string> => {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in to publish your case.');

  const validated = postCaseInputSchema.parse({
    title: params.title.trim(),
    description: params.description.trim(),
    category: params.category,
    city: params.city.trim(),
    jurisdictionCity: params.jurisdictionCity.trim(),
    courtLevel: params.courtLevel || 'district',
    urgency: params.urgency || 'standard',
    budgetType: params.budgetType || 'open_to_quotes',
    budgetAmount: params.budgetType === 'fixed' ? params.budgetAmount : undefined,
  });

  let targetResponseAt: number | undefined;
  if (validated.urgency === 'urgent') {
    targetResponseAt = Date.now() + 48 * 3600 * 1000;
  } else if (validated.urgency === 'standard') {
    targetResponseAt = Date.now() + 7 * 24 * 3600 * 1000;
  }

  const clientName = currentUser.displayName || 'Client';

  const caseData: any = {
    clientId: currentUser.uid,
    clientName,
    title: validated.title,
    description: validated.description,
    category: validated.category,
    city: validated.city,
    jurisdictionCity: validated.jurisdictionCity,
    courtLevel: validated.courtLevel,
    urgency: validated.urgency,
    budgetType: validated.budgetType,
    currency: 'PKR',
    status: 'open',
    timeline: [
      {
        id: Date.now().toString(),
        title: 'Matter Published',
        date: Date.now(),
        description: 'Your legal matter is published to verified advocates on the marketplace.'
      }
    ],
    createdAt: Date.now(),
  };

  if (targetResponseAt) {
    caseData.targetResponseAt = targetResponseAt;
  }

  if (validated.budgetType === 'fixed' && typeof validated.budgetAmount === 'number') {
    caseData.budgetAmount = validated.budgetAmount;
    caseData.budget = validated.budgetAmount;
  }

  const docRef = await addDoc(collection(db, 'cases'), caseData);
  return docRef.id;
};

export const getProposalsForCase = async (caseId: string): Promise<CaseProposal[]> => {
  const q = query(collection(db, 'proposals'), where('caseId', '==', caseId));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  })) as CaseProposal[];
};

export const acceptProposal = async (proposalId: string, caseId: string, _lawyerId: string, _clientId: string, _agreedAmount = 0) => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/accept-proposal', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` }, body: JSON.stringify({ proposalId, caseId }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Unable to accept the proposal.');
};

export const updateCase = async (caseId: string, action: 'milestone' | 'close', title = '', description = '') => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/update-case', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` }, body: JSON.stringify({ caseId, action, title, description }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not update this case.');
};

export const closeCase = async (caseId: string, _closedBy: string) => updateCase(caseId, 'close');
