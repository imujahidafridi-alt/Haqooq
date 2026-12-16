import React, { useCallback, useState } from 'react';
import { AlertTriangle, CheckCircle, RotateCcw } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { updateCase } from '../../services/caseService';
import { LegalCase } from '../../types/models';

type ResolutionAction = 'request_resolution' | 'confirm_resolution' | 'dispute_resolution' | 'withdraw_resolution';

interface Props {
  legalCase: LegalCase;
}

const actionLabels: Record<ResolutionAction, string> = {
  request_resolution: 'Request resolution',
  confirm_resolution: 'Confirm resolution',
  dispute_resolution: 'Dispute resolution',
  withdraw_resolution: 'Withdraw request',
};

export const CaseResolutionControls: React.FC<Props> = ({ legalCase }) => {
  const { user } = useAuthStore();
  const { addToast } = useUiStore();
  const [dialogAction, setDialogAction] = useState<ResolutionAction | null>(null);
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolution = legalCase.resolution;
  const isPending = resolution?.status === 'pending';
  const isDisputed = resolution?.status === 'disputed';
  const isRequester = resolution?.requestedBy === user?.id;
  const hasOpenRequest = isPending && Boolean(resolution?.requestedBy);
  const requiresReason = dialogAction === 'request_resolution' || dialogAction === 'dispute_resolution';

  const closeDialog = useCallback(() => {
    if (isSubmitting) return;
    setDialogAction(null);
    setReason('');
  }, [isSubmitting]);

  const submitAction = async () => {
    if (!dialogAction || !user || isSubmitting) return;
    if (requiresReason && reason.trim().length < 10) {
      addToast('Please provide at least 10 characters of detail.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      await updateCase(legalCase.id, dialogAction, requiresReason ? { reason: reason.trim() } : {});
      const message = dialogAction === 'request_resolution'
        ? 'Resolution request sent to the other participant.'
        : dialogAction === 'confirm_resolution'
          ? 'The matter is resolved.'
          : dialogAction === 'dispute_resolution'
            ? 'The request was disputed. The matter remains active.'
            : 'Resolution request withdrawn.';
      addToast(message, 'success');
      setDialogAction(null);
      setReason('');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not update the resolution request.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (legalCase.status === 'closed') {
    return <Badge variant="success" size="sm">Resolved</Badge>;
  }
  if (legalCase.status !== 'active') return null;

  return (
    <div className="flex flex-col items-start gap-2">
      {isDisputed ? (
        <Badge variant="warning" size="sm">Awaiting admin review</Badge>
      ) : hasOpenRequest ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning" size="sm">
            {isRequester ? 'Awaiting confirmation' : 'Resolution requested'}
          </Badge>
          {isRequester ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDialogAction('withdraw_resolution')}
              icon={<RotateCcw size={14} />}
            >
              Withdraw
            </Button>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setDialogAction('confirm_resolution')}
                icon={<CheckCircle size={14} />}
              >
                Confirm
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDialogAction('dispute_resolution')}
                icon={<AlertTriangle size={14} />}
              >
                Dispute
              </Button>
            </>
          )}
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setDialogAction('request_resolution')}
          icon={<CheckCircle size={14} />}
        >
          Request resolution
        </Button>
      )}

      {isDisputed && (
        <div className="max-w-sm rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle size={13} />
            Resolution disputed; matter remains active
          </div>
          {resolution.disputeReason && <p className="mt-1 whitespace-pre-wrap">{resolution.disputeReason}</p>}
        </div>
      )}

      {hasOpenRequest && resolution?.reason && (
        <p className="max-w-sm text-xs text-slate-500">
          Request: <span className="text-slate-700">{resolution.reason}</span>
        </p>
      )}

      <Modal
        isOpen={dialogAction !== null}
        onClose={closeDialog}
        title={dialogAction ? actionLabels[dialogAction] : 'Resolution'}
        maxWidth="480px"
      >
        <div className="space-y-4">
          {dialogAction === 'confirm_resolution' ? (
            <p className="text-sm leading-6 text-slate-600">
              Confirm that the work is complete. This will close the matter and allow the client to submit a review.
            </p>
          ) : dialogAction === 'withdraw_resolution' ? (
            <p className="text-sm leading-6 text-slate-600">
              Withdraw this request? The matter will remain active, and either participant may request resolution again later.
            </p>
          ) : (
            <>
              <p className="text-sm leading-6 text-slate-600">
                {dialogAction === 'dispute_resolution'
                  ? 'Explain why you do not agree that the matter is complete. The case will remain active.'
                  : 'Summarize why you consider the matter complete. The case remains active until the other participant responds.'}
              </p>
              <textarea
                rows={4}
                required
                minLength={10}
                maxLength={2000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={dialogAction === 'dispute_resolution' ? 'Reason for disputing' : 'Completion summary'}
                aria-describedby="resolution-reason-help"
                className="w-full resize-y rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#1A365D] focus:ring-2 focus:ring-[#1A365D]/15"
              />
              <p id="resolution-reason-help" className="flex justify-between gap-3 text-xs text-slate-500">
                <span>Enter at least 10 characters.</span>
                <span>{reason.length}/2000</span>
              </p>
            </>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={dialogAction === 'dispute_resolution' ? 'danger' : 'primary'}
              loading={isSubmitting}
              disabled={!dialogAction || (requiresReason && reason.trim().length < 10)}
              onClick={() => void submitAction()}
            >
              {dialogAction ? actionLabels[dialogAction] : 'Continue'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
