import { auth } from '../lib/firebase';
import { ReportEntityType, ReportCategory } from '../types/models';

export interface SubmitReportParams {
  entityId: string;
  entityType: ReportEntityType;
  reporterId: string;
  category: ReportCategory;
  reason: string;
}

export const submitReport = async (
  entityIdOrParams: string | SubmitReportParams,
  entityType?: ReportEntityType,
  reporterId?: string,
  category?: ReportCategory,
  reason?: string
) => {
  const payload = typeof entityIdOrParams === 'object'
    ? entityIdOrParams
    : {
        entityId: entityIdOrParams,
        entityType: entityType!,
        reporterId: reporterId!,
        category: category!,
        reason: reason || '',
      };

  if (!auth.currentUser) throw new Error('Please sign in again.');
  const response = await fetch('/api/submit-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ entityId: payload.entityId, entityType: payload.entityType, category: payload.category, reason: payload.reason.trim() }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not submit your report.');
};

export const reportService = {
  submitReport,
};
