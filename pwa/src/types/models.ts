import { ConsultationMode, PracticeArea } from '../constants/legalDomains';
export type { PracticeArea };

export type UserRole = 'guest' | 'client' | 'lawyer' | 'admin';
export type UserStatus = 'pending' | 'under_review' | 'more_info' | 'verified' | 'rejected' | 'suspended';
export type AccountState = 'active' | 'deletion_pending' | 'deleted';

export interface UserProfile {
  id: string;
  role: UserRole;
  email: string | null;
  displayName: string | null;
  status: UserStatus;
  accountState?: AccountState;
  city?: string;
  photoURL?: string | null;
  rejectionReason?: string;
  phone?: string;
  whatsapp?: string;
  barCouncil?: string;
  licenseNumber?: string;
  credentialUrl?: string;
  expoPushToken?: string;
  credits?: number;
  bio?: string;
  termsAcceptedAt?: number;
  termsVersion?: string;
  createdAt: any;
  updatedAt?: any;
}

export interface LawyerProfile extends UserProfile {
  role: 'lawyer';
  specialization: PracticeArea[];
  city: string;
  professionalExperience?: string;
  education?: string;
  languages?: string[];
  courtLevels?: CourtLevel[];
  consultationModes?: ConsultationMode[];
  rating?: number;
  ratingCount?: number;
  isPremium: boolean;
  credits: number;
  discoveryScore?: number;
}

export interface PublicLawyerProfile {
  id: string;
  displayName: string;
  photoURL?: string | null;
  city: string;
  specialization: string[];
  rating: number;
  ratingCount: number;
  isPremium: boolean;
  discoveryScore: number;
  status: 'verified';
  bio?: string;
  professionalExperience?: string;
  education?: string;
  languages?: string[];
  courtLevels?: CourtLevel[];
  consultationModes?: ConsultationMode[];
}

export type CaseStatus = 
  | 'open'
  | 'paused'
  | 'active'
  | 'closed'
  | 'cancelled';

export interface CaseResolution {
  status: 'pending' | 'disputed' | 'confirmed' | 'withdrawn' | 'admin_resolved' | 'admin_returned';
  requestedBy: string;
  requestedAt: number;
  reason: string;
  respondedBy?: string;
  respondedAt?: number;
  disputeReason?: string;
  decisionBy?: string;
  decisionAt?: number;
  decisionReason?: string;
}

export type UrgencyLevel = 'urgent' | 'standard' | 'flexible';
export type CourtLevel = 'district' | 'high_court' | 'supreme_court' | 'tribunal' | 'other';
export type BudgetType = 'fixed' | 'open_to_quotes';

export interface LegalCase {
  id: string;
  clientId: string;
  clientName: string;
  assignedLawyerId?: string;
  chatId?: string;
  title: string;
  description: string;
  category: string;
  city?: string;
  jurisdictionCity?: string;
  courtLevel?: CourtLevel;
  urgency?: UrgencyLevel;
  targetResponseAt?: number;
  budgetType?: BudgetType;
  budgetAmount?: number;
  currency?: 'PKR';
  budget?: number;
  status: CaseStatus;
  hasBeenRated?: boolean;
  resolution?: CaseResolution;
  timeline: TimelineEvent[];
  createdAt: number;
  updatedAt?: number;
  proposalCount?: number;
  pendingProposalCount?: number;
}

export interface TimelineEvent {
  id: string;
  title: string;
  date: number;
  description?: string;
}

export interface CaseProposal {
  id: string;
  caseId: string;
  lawyerId: string;
  bidAmount: number;
  message: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  lawyerSummary?: {
    id: string;
    displayName: string;
    photoURL?: string | null;
    city?: string;
    specialization?: string[];
    rating?: number;
    ratingCount?: number;
    isPremium?: boolean;
    bio?: string;
    professionalExperience?: string;
    status?: string;
  } | null;
  attempt?: number;
  createdAt: number;
  updatedAt?: number;
  revisionCount?: number;
  revisionHistory?: Array<{
    bidAmount: number;
    message: string;
    updatedAt: number;
  }>;
}

export interface ChatThread {
  id: string;
  caseId?: string;
  proposalId?: string;
  type?: 'direct' | 'proposal' | 'case';
  status?: 'negotiating' | 'active' | 'archived';
  participants: string[];
  lastMessage: string;
  updatedAt: any;
  createdAt?: any;
  unreadCount?: Record<string, number>;
}

export interface ChatMessage {
  id?: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: any;
}

export interface Review {
  id: string;
  caseId: string;
  lawyerId: string;
  clientId: string;
  rating: number;
  reviewText?: string;
  createdAt: number;
}

export type ReportEntityType = 'case' | 'user' | 'review' | 'message';
export type ReportCategory = 'scam' | 'spam' | 'harassment' | 'inappropriate' | 'other';

export interface Report {
  id: string;
  reporterId: string;
  entityId: string;
  entityType: ReportEntityType;
  category: ReportCategory;
  reason: string;
  status: 'pending' | 'reviewed' | 'resolved';
  createdAt: number;
}

export interface CreditPurchase {
  id: string;
  lawyerId: string;
  lawyerName?: string;
  packageId?: string;
  planName: string;
  credits: number;
  amount: number;
  senderTitle: string;
  senderNumber: string;
  transactionId: string;
  transactionDateTime: string;
  proofUrl?: string | null;
  receiptUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  createdAt: any;
}
