import { collection, addDoc, updateDoc, doc, getDocs, query, where, arrayUnion } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, auth, functions } from '../lib/firebase';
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
  const accept = httpsCallable(functions, 'acceptCaseProposal');
  await accept({ proposalId, caseId });
};

export const closeCase = async (caseId: string, closedBy: string) => {
  const caseRef = doc(db, 'cases', caseId);
  const timelineUpdate = {
    id: Date.now().toString(),
    title: 'Case Closed',
    date: Date.now(),
    description: `This case was officially closed by the ${closedBy}.`
  };

  await updateDoc(caseRef, {
    status: 'closed',
    timeline: arrayUnion(timelineUpdate)
  });
};
