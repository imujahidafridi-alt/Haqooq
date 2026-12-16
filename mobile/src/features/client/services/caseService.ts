import { collection, doc, writeBatch } from 'firebase/firestore';
import { db, auth } from '../../../services/firebaseConfig';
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
    proposalCount: 0,
    pendingProposalCount: 0,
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
    const caseRef = doc(collection(db, 'cases'));
    const batch = writeBatch(db);
    batch.set(caseRef, caseData);
    if (targetResponseAt) {
      batch.set(doc(db, 'case_deadline_reminders', caseRef.id), {
        caseId: caseRef.id,
        userId: currentUser.uid,
        dueAt: targetResponseAt,
        status: 'pending',
        createdAt: Date.now(),
      });
    }
    await batch.commit();
    return caseRef.id;
  } catch (error: any) {
    console.error("Error posting case:", error);
    throw new Error(error?.message || "Unable to post case. Please check your connection.");
  }
};
  
const CASE_API_URL = (process.env.EXPO_PUBLIC_PROPOSAL_API_URL || 'https://www.haqooq.online').replace(/\/+$/, '');

const proposalApiRequest = async (path: string, init?: RequestInit) => {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in again.');
  const response = await fetch(`${CASE_API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${await currentUser.getIdToken()}`,
      ...init?.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || result.error || 'The proposal service is unavailable.');
  return result;
};

export interface CaseProposalPage {
  items: Array<CaseProposal & { lawyerSummary?: CaseProposal['lawyerSummary'] }>;
  nextCursor: string | null;
  totalCount: number;
  pendingCount: number;
}

export const getProposalsForCase = async (
  caseId: string,
  options: {
    cursor?: string | null;
    sort?: 'newest' | 'fee_low' | 'fee_high';
    status?: 'all' | CaseProposal['status'];
    search?: string;
    city?: string;
    minFee?: number;
    maxFee?: number;
    minRating?: number;
  } = {}
): Promise<CaseProposalPage> => {
  const params = new URLSearchParams({
    caseId,
    sort: options.sort || 'newest',
    status: options.status || 'all',
  });
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.search?.trim()) params.set('search', options.search.trim());
  if (options.city?.trim()) params.set('city', options.city.trim());
  if (options.minFee !== undefined) params.set('minFee', String(options.minFee));
  if (options.maxFee !== undefined) params.set('maxFee', String(options.maxFee));
  if (options.minRating !== undefined) params.set('minRating', String(options.minRating));
  return proposalApiRequest(`/api/case-proposals?${params.toString()}`);
};

export interface LawyerProposalPage {
  items: Array<CaseProposal & {
    caseSummary: { title: string; category: string; city: string; status: string } | null;
  }>;
  nextCursor: string | null;
}

export const getMyProposals = async (cursor?: string | null): Promise<LawyerProposalPage> => {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  return proposalApiRequest(`/api/my-proposals?${params.toString()}`);
};

export const updateProposal = async (
  proposalId: string,
  action: 'edit' | 'withdraw',
  values?: { bidAmount: number; message: string }
) => proposalApiRequest('/api/update-proposal', {
  method: 'POST',
  body: JSON.stringify({ proposalId, action, ...values }),
});

/**
 * Accepts a specific proposal for a case, updates case status, and initializes chat.
 */
export const acceptProposal = async (proposalId: string, caseId: string, _lawyerId: string, _clientId: string, _agreedAmount = 0) => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch(`${CASE_API_URL}/api/accept-proposal`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` }, body: JSON.stringify({ proposalId, caseId }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Unable to accept the proposal.');
  return typeof result.chatId === 'string' ? result.chatId : caseId;
};

export const createProposalChat = async (caseId: string, proposalId: string): Promise<string> => {
  const result = await proposalApiRequest('/api/create-proposal-chat', {
    method: 'POST',
    body: JSON.stringify({ caseId, proposalId }),
  });
  if (typeof result.chatId !== 'string') throw new Error('The proposal conversation could not be opened.');
  return result.chatId;
};

export const updateCase = async (
  caseId: string,
  action: 'milestone' | 'request_resolution' | 'confirm_resolution' | 'dispute_resolution' | 'withdraw_resolution' | 'pause' | 'resume' | 'cancel' | 'edit',
  values: { title?: string; description?: string; category?: string; city?: string; reason?: string } = {}
) => {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Please sign in again.');
  const base = (process.env.EXPO_PUBLIC_PROPOSAL_API_URL || 'https://www.haqooq.online').replace(/\/+$/, '');
  const response = await fetch(`${base}/api/update-case`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${await currentUser.getIdToken()}`,
    },
    body: JSON.stringify({ caseId, action, ...values }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not update this case.');
};

