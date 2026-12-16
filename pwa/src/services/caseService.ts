import { collection, doc, writeBatch } from 'firebase/firestore';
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

  if (targetResponseAt) {
    caseData.targetResponseAt = targetResponseAt;
  }

  if (validated.budgetType === 'fixed' && typeof validated.budgetAmount === 'number') {
    caseData.budgetAmount = validated.budgetAmount;
    caseData.budget = validated.budgetAmount;
  }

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
};

export interface CaseProposalPage {
  items: CaseProposal[];
  nextCursor: string | null;
  totalCount: number;
  pendingCount: number;
}

export interface CaseProposalPageOptions {
  cursor?: string | null;
  sort?: 'newest' | 'fee_low' | 'fee_high';
  status?: 'all' | 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  search?: string;
  city?: string;
  minFee?: number;
  maxFee?: number;
  minRating?: number;
}

const proposalApiRequest = async (path: string, init?: RequestInit) => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${await auth.currentUser.getIdToken()}`,
      ...init?.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'The proposal service is unavailable.');
  return result;
};

export const getProposalsForCase = async (
  caseId: string,
  options: CaseProposalPageOptions = {}
): Promise<CaseProposalPage> => {
  const params = new URLSearchParams({ caseId, sort: options.sort || 'newest', status: options.status || 'all' });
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

export const acceptProposal = async (proposalId: string, caseId: string, _lawyerId: string, _clientId: string, _agreedAmount = 0) => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/accept-proposal', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` }, body: JSON.stringify({ proposalId, caseId }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Unable to accept the proposal.');
  return typeof result.chatId === 'string' ? result.chatId : caseId;
};

export const createProposalChat = async (caseId: string, proposalId: string): Promise<string> => {
  const result = await proposalApiRequest('/api/create-proposal-chat', {
    method: 'POST',
    body: JSON.stringify({ caseId, proposalId }),
  });
  return result.chatId;
};

export const updateCase = async (
  caseId: string,
  action: 'milestone' | 'request_resolution' | 'confirm_resolution' | 'dispute_resolution' | 'withdraw_resolution' | 'pause' | 'resume' | 'cancel' | 'edit',
  values: { title?: string; description?: string; category?: string; city?: string; reason?: string } = {}
) => {
  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/update-case', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ caseId, action, ...values }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not update this case.');
};
