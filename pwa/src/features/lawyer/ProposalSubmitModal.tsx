import React, { useState } from 'react';
import { Modal } from '../../components/common/Modal';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { submitProposal } from '../../services/marketplaceService';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { LegalCase } from '../../types/models';
import { Send, AlertCircle, Coins } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  caseItem: LegalCase;
  onSuccess: () => void;
}

export const ProposalSubmitModal: React.FC<Props> = ({
  isOpen,
  onClose,
  caseItem,
  onSuccess,
}) => {
  const { user, setUser } = useAuthStore();
  const { addToast, setActiveTab } = useUiStore();

  const [bidAmount, setBidAmount] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const credits = (user as any)?.credits ?? 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (credits < 1) {
      addToast('You need at least 1 credit to send a proposal. Add credits first.', 'error');
      onClose();
      setActiveTab('pro');
      return;
    }

    const amount = parseFloat(bidAmount.replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      addToast('Please enter a valid fee in PKR.', 'error');
      return;
    }

    if (!message.trim() || message.trim().length < 15 || message.trim().length > 2000) {
      addToast('Please write a short message (15 to 2,000 characters).', 'error');
      return;
    }

    setLoading(true);
    try {
      const result = await submitProposal(caseItem.id, amount, message);
      // Trust the server-returned balance; the real-time user snapshot will confirm it.
      const latestUser = useAuthStore.getState().user;
      if (latestUser && typeof result.credits === 'number') {
        setUser({ ...latestUser, credits: result.credits } as any);
      }
      addToast('Proposal sent to the client. 1 credit used.', 'success');
      onSuccess();
      onClose();
    } catch (err: any) {
      addToast(err?.message || 'Could not send your proposal.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Send Your Proposal" maxWidth="560px">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Case summary */}
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs font-bold text-[#1A365D] uppercase tracking-wider">
            {caseItem.category} • {caseItem.jurisdictionCity || caseItem.city || 'Pakistan'}
          </div>
          <div className="font-bold text-base text-slate-900 mt-1">
            {caseItem.title}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Client's budget:{' '}
            <strong className="text-slate-900 font-semibold">
              {caseItem.budgetType === 'fixed' && caseItem.budgetAmount
                ? `PKR ${caseItem.budgetAmount.toLocaleString()}`
                : 'Open to offers'}
            </strong>
          </div>
        </div>

        {/* Credit cost notice */}
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-semibold">
          <Coins size={18} className="shrink-0 text-amber-600" />
          <span>
            Sending this proposal uses <strong className="font-bold">1 credit</strong>.
            You have <strong className="font-bold">{credits}</strong> left.
          </span>
        </div>

        {/* Fee quote */}
        <Input
          label="Your fee (PKR)"
          type="number"
          placeholder="e.g. 25000"
          value={bidAmount}
          onChange={(e) => setBidAmount(e.target.value)}
          required
        />

        {/* Message */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 block">
            Your message to the client
          </label>
          <textarea
            rows={4}
            placeholder="Tell the client about your experience, how you would handle the case, and the expected timeline."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50/50 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#1A365D]/20 focus:border-[#1A365D] placeholder:text-slate-400 resize-none transition-all leading-relaxed"
            required
          />
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-2 border-t border-slate-100">
          <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="flex-1"
            loading={loading}
            icon={<Send size={16} />}
          >
            Send Proposal
          </Button>
        </div>
      </form>
    </Modal>
  );
};
