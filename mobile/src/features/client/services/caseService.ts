import { collection, addDoc, updateDoc, doc, getDocs, query, where, arrayUnion } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions, auth } from '../../../services/firebaseConfig';
import { LegalCase, CaseProposal, CourtLevel, UrgencyLevel, BudgetType } from '../../../types/models';
import { postCaseInputSchema, PostCaseInput } from '../../../types/schemas';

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

/**
 * Submits a validated and categorized case to the Firestore 'cases' collection.
 * Auth-derived identity prevents UID spoofing.
 */
export const postCaseToMarketplace = async (
  params: CreateCaseParams
): Promise<string> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required. Please sign in to post a case.');
  }

  // Strictly validate input against Zod schema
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

  // Calculate target response turnaround window
  let targetResponseAt: number | undefined;
  if (validated.urgency === 'urgent') {
    targetResponseAt = Date.now() + 48 * 3600 * 1000; // 48 hours target turnaround
  } else if (validated.urgency === 'standard') {
    targetResponseAt = Date.now() + 7 * 24 * 3600 * 1000; // 7 days target turnaround
  }

  // Derive client display name from auth user
  const clientName = currentUser.displayName || 'Client';

  const caseData: Omit<LegalCase, 'id'> = {
    clientId: currentUser.uid,
    clientName,
    title: validated.title,
    description: validated.description,
    category: validated.category,
    city: validated.city,
    jurisdictionCity: validated.jurisdictionCity,
    courtLevel: validated.courtLevel,
    urgency: validated.urgency,
    ...(targetResponseAt === undefined ? {} : { targetResponseAt }),
    budgetType: validated.budgetType,
    ...(validated.budgetAmount === undefined ? {} : { budgetAmount: validated.budgetAmount, budget: validated.budgetAmount }),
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

  try {
    const docRef = await addDoc(collection(db, 'cases'), caseData);
    return docRef.id;
  } catch (error: any) {
    console.error("Error posting case:", error);
    throw new Error(error?.message || "Unable to post case. Please check your connection.");
  }
};
  
/**
 * Fetches all proposals for a specific case
 */
export const getProposalsForCase = async (caseId: string): Promise<CaseProposal[]> => {
  try {
    const q = query(
      collection(db, 'proposals'),
      where('caseId', '==', caseId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as CaseProposal[];
  } catch (error) {
    console.error("Error fetching proposals:", error);
    throw new Error("Unable to fetch proposals.");
  }
};

/**
 * Accepts a specific proposal for a case, updates case status, and initializes chat.
 */
export const acceptProposal = async (proposalId: string, caseId: string, _lawyerId: string, _clientId: string, _agreedAmount = 0) => {
  const accept = httpsCallable(functions, 'acceptCaseProposal');
  await accept({ proposalId, caseId });
};

export const closeCase = async (caseId: string, closedBy: string) => {
  try {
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
  } catch (error) {
    console.error("Error closing case:", error);
    throw new Error("Unable to close case.");
  }
};

