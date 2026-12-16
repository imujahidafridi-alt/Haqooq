import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { ProposalsModal } from './ProposalsModal';
import { RateLawyerModal } from './RateLawyerModal';
import { updateCase } from '../../services/caseService';
import { Modal } from '../../components/common/Modal';
import { CaseResolutionControls } from '../shared/CaseResolutionControls';
import { LegalCase } from '../../types/models';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { 
  Briefcase, 
  MessageSquare, 
  Star, 
  Clock, 
  Calendar,
  MoreHorizontal,
  Pause,
  Play,
  Pencil,
  XCircle,
} from 'lucide-react';

type CaseFilter = 'all' | 'open' | 'active' | 'closed';
type ConfirmedCaseAction = { item: LegalCase; action: 'cancel' } | null;

interface Props {
  onPostNewCase?: () => void;
}

export const ActiveCasesView: React.FC<Props> = ({ onPostNewCase }) => {
  const { user } = useAuthStore();
  const { setActiveTab, openChat, addToast, caseTimelineTargetId, clearCaseTimelineTarget } = useUiStore();

  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<CaseFilter>('all');
  const [expandedTimelineCaseId, setExpandedTimelineCaseId] = useState<string | null>(null);

  // Modal states
  const [selectedCaseForProposals, setSelectedCaseForProposals] = useState<LegalCase | null>(null);
  const [selectedCaseForRating, setSelectedCaseForRating] = useState<LegalCase | null>(null);
  const [editingCase, setEditingCase] = useState<LegalCase | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editCity, setEditCity] = useState('');
  const [savingCase, setSavingCase] = useState(false);
  const [mutatingCaseId, setMutatingCaseId] = useState<string | null>(null);
  const [confirmedAction, setConfirmedAction] = useState<ConfirmedCaseAction>(null);

  useEffect(() => {
    if (!user) return;
    if (user.role === 'lawyer') {
      setActiveTab('feed');
      return;
    }

    const q = query(collection(db, 'cases'), where('clientId', '==', user.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as LegalCase[];

      data.sort((a, b) => b.createdAt - a.createdAt);
      setCases(data);
      setLoading(false);
    }, (error) => {
      console.warn('Real-time cases sync error:', error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!caseTimelineTargetId || loading) return;
    if (cases.some((item) => item.id === caseTimelineTargetId)) {
      setExpandedTimelineCaseId(caseTimelineTargetId);
    }
    clearCaseTimelineTarget();
  }, [caseTimelineTargetId, loading, cases, clearCaseTimelineTarget]);

  const handleListingAction = async (item: LegalCase, action: 'pause' | 'resume' | 'cancel') => {
    if (action === 'cancel') {
      setConfirmedAction({ item, action });
      return;
    }
    setMutatingCaseId(item.id);
    try {
      await updateCase(item.id, action);
      addToast(action === 'pause' ? 'Listing paused.' : 'Listing reopened.', 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not update this listing.', 'error');
    } finally {
      setMutatingCaseId(null);
    }
  };

  const confirmCaseAction = async () => {
    if (!confirmedAction) return;
    const { item, action } = confirmedAction;
    setMutatingCaseId(item.id);
    try {
      await updateCase(item.id, action);
      addToast('Listing cancelled. Existing proposals are now closed.', 'success');
      setConfirmedAction(null);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not update this matter.', 'error');
    } finally {
      setMutatingCaseId(null);
    }
  };

  const openEditCase = (item: LegalCase) => {
    setEditingCase(item);
    setEditTitle(item.title);
    setEditDescription(item.description);
    setEditCategory(item.category);
    setEditCity(item.jurisdictionCity || item.city || '');
  };

  const saveCaseEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingCase) return;
    setSavingCase(true);
    try {
      await updateCase(editingCase.id, 'edit', {
        title: editTitle.trim(),
        description: editDescription.trim(),
        category: editCategory.trim(),
        city: editCity.trim(),
      });
      setEditingCase(null);
      addToast('Listing details updated.', 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Could not update the listing.', 'error');
    } finally {
      setSavingCase(false);
    }
  };

  const filteredCases = cases.filter((c) => {
    if (filter === 'all') return true;
    if (filter === 'open') return c.status === 'open' || c.status === 'paused';
    if (filter === 'closed') return c.status === 'closed' || c.status === 'cancelled';
    return c.status === filter;
  });

  if (user?.role === 'lawyer') {
    return (
      <div className="p-8 text-center max-w-lg mx-auto space-y-4 my-12 bg-white rounded-3xl border border-slate-200 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-[#1A365D]/10 text-[#1A365D] flex items-center justify-center mx-auto">
          <Briefcase size={28} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Advocate Counsel Workspace</h2>
        <p className="text-sm text-slate-500 leading-relaxed">
          Client matter management is reserved for citizen clients. To discover open cases and submit bids, please visit your Case Marketplace.
        </p>
        <div className="flex gap-3 justify-center">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className="bg-[#1A365D] hover:bg-[#234574] text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-all cursor-pointer shadow-xs"
          >
            Case Marketplace
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('my_cases')}
            className="border border-slate-300 hover:bg-slate-50 text-slate-800 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all cursor-pointer shadow-xs"
          >
            Active Retainers
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="py-5 sm:py-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#1A365D] tracking-tight">My Legal Matters</h1>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 scrollbar-none">
        {[
          { id: 'all', label: 'All', count: cases.length },
          {
            id: 'open',
            label: 'Open',
            count: cases.filter((item) => item.status === 'open' || item.status === 'paused').length,
          },
          { id: 'active', label: 'In progress', count: cases.filter((item) => item.status === 'active').length },
          {
            id: 'closed',
            label: 'Closed',
            count: cases.filter((item) => item.status === 'closed' || item.status === 'cancelled').length,
          },
        ].map((tab) => {
          const isActive = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilter(tab.id as CaseFilter)}
              className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] ${
                isActive
                  ? 'border-[#1A365D] text-[#1A365D]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${isActive ? 'bg-blue-50 text-[#1A365D]' : 'bg-slate-100 text-slate-600'}`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <LoadingSpinner label="Loading matters..." />
        </div>
      ) : filteredCases.length === 0 ? (
        <EmptyState
          icon={<Briefcase size={36} />}
          title={filter === 'all' ? 'No matters yet' : `No ${filter === 'active' ? 'in-progress' : filter} matters`}
          description={filter === 'all' ? 'Your posted matters will appear here.' : undefined}
        />
      ) : (
        <div className="space-y-2">
          {filteredCases.map((item) => {
            const isOpen = item.status === 'open';
            const isPaused = item.status === 'paused';
            const isActive = item.status === 'active';
            const isClosed = item.status === 'closed';
            const canManageListing = isOpen || isPaused;
            const isMutating = mutatingCaseId === item.id;
            const hasTimeline = Boolean(item.timeline?.length);
            const hasMoreActions = canManageListing || (isActive && hasTimeline) || (isClosed && !item.hasBeenRated);
            const statusLabel = isOpen ? 'Open' : isPaused ? 'Paused' : isActive ? 'In progress' : item.status === 'cancelled' ? 'Cancelled' : 'Resolved';

            return (
              <article
                key={item.id}
                className="grid grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-semibold text-slate-900">{item.title}</h2>
                    <Badge variant={isOpen ? 'warning' : isActive ? 'success' : 'neutral'} size="sm">
                      {statusLabel}
                    </Badge>
                    {item.urgency === 'urgent' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                        <Clock size={13} /> Urgent
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{item.category}</span>
                    <span>{item.jurisdictionCity || item.city || 'Pakistan'}</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={12} />
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                    {typeof item.pendingProposalCount === 'number' && (
                      <span>{item.pendingProposalCount} pending {item.pendingProposalCount === 1 ? 'proposal' : 'proposals'}</span>
                    )}
                  </div>
                  {isActive && (
                    <div className="mt-3">
                      <CaseResolutionControls legalCase={item} />
                    </div>
                  )}
                  {!!item.timeline?.length && (
                    <details
                      open={expandedTimelineCaseId === item.id}
                      onToggle={(event) => {
                        if ((event.currentTarget as HTMLDetailsElement).open) setExpandedTimelineCaseId(item.id);
                        else setExpandedTimelineCaseId((current) => current === item.id ? null : current);
                      }}
                      className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70"
                    >
                      <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold text-[#1A365D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A365D]">
                        Case timeline · {item.timeline.length} update{item.timeline.length === 1 ? '' : 's'}
                      </summary>
                      <ol className="space-y-3 border-t border-slate-200 px-3 py-3">
                        {[...item.timeline].reverse().map((event) => {
                          const eventDate = new Date(event.date);
                          const validDate = Number.isFinite(eventDate.getTime());
                          return (
                            <li key={event.id} className="border-l-2 border-[#1A365D]/30 pl-3">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                                <span className="text-sm font-semibold text-slate-800">{event.title}</span>
                                <time className="text-xs text-slate-500" dateTime={validDate ? eventDate.toISOString() : undefined}>
                                  {validDate ? eventDate.toLocaleString() : 'Date unavailable'}
                                </time>
                              </div>
                              {event.description && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{event.description}</p>}
                            </li>
                          );
                        })}
                      </ol>
                    </details>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:justify-end">
                  {canManageListing ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setSelectedCaseForProposals(item)}
                      icon={<MessageSquare size={15} />}
                    >
                      Review proposals
                    </Button>
                  ) : isActive ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => openChat(item.chatId || item.id, `Case: ${item.title}`)}
                      icon={<MessageSquare size={15} />}
                    >
                      Message
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedCaseForProposals(item)}
                    >
                      Proposal history
                    </Button>
                  )}

                  {hasMoreActions && <details className="relative">
                    <summary
                      aria-label={`More actions for ${item.title}`}
                      className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A365D] [&::-webkit-details-marker]:hidden"
                    >
                      <MoreHorizontal size={19} />
                    </summary>
                    <div className="absolute right-0 top-full z-30 mt-1 min-w-44 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                      {canManageListing && (
                        <>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={(event) => {
                              event.currentTarget.closest('details')?.removeAttribute('open');
                              openEditCase(item);
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Pencil size={15} /> Edit
                          </button>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={(event) => {
                              event.currentTarget.closest('details')?.removeAttribute('open');
                              void handleListingAction(item, isOpen ? 'pause' : 'resume');
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {isOpen ? <Pause size={15} /> : <Play size={15} />}
                            {isOpen ? 'Pause listing' : 'Resume listing'}
                          </button>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={(event) => {
                              event.currentTarget.closest('details')?.removeAttribute('open');
                              void handleListingAction(item, 'cancel');
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <XCircle size={15} /> Cancel listing
                          </button>
                        </>
                      )}
                      {isActive && hasTimeline && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.currentTarget.closest('details')?.removeAttribute('open');
                            setExpandedTimelineCaseId(item.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-[#1A365D] hover:bg-blue-50"
                        >
                          <Calendar size={15} /> View case timeline
                        </button>
                      )}
                      {isClosed && !item.hasBeenRated && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.currentTarget.closest('details')?.removeAttribute('open');
                            setSelectedCaseForRating(item);
                          }}
                          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                        >
                          <Star size={15} /> Rate advocate
                        </button>
                      )}
                    </div>
                  </details>}
                  {isMutating && (
                    <span role="status" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-[#1A365D]" />
                      Updating
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Proposals Modal */}
      {selectedCaseForProposals && (
        <ProposalsModal
          isOpen={!!selectedCaseForProposals}
          onClose={() => setSelectedCaseForProposals(null)}
          caseId={selectedCaseForProposals.id}
          caseTitle={selectedCaseForProposals.title}
        />
      )}

      {/* Rate Lawyer Modal */}
      {selectedCaseForRating && (
        <RateLawyerModal
          isOpen={!!selectedCaseForRating}
          onClose={() => setSelectedCaseForRating(null)}
          caseId={selectedCaseForRating.id}
          lawyerId={selectedCaseForRating.assignedLawyerId || ''}
          clientId={user?.id || ''}
          onSuccess={() => setSelectedCaseForRating(null)}
        />
      )}

      <Modal
        isOpen={confirmedAction !== null}
        onClose={() => {
          if (!mutatingCaseId) setConfirmedAction(null);
        }}
        title="Cancel this listing?"
        maxWidth="440px"
      >
        <div className="space-y-5">
          <p className="text-sm leading-6 text-slate-600">
            This will close the listing to new proposals and mark pending proposals as not selected. This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={mutatingCaseId !== null}
              onClick={() => setConfirmedAction(null)}
            >
              Keep open
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={confirmedAction !== null && mutatingCaseId === confirmedAction.item.id}
              disabled={confirmedAction === null || mutatingCaseId !== null}
              onClick={() => void confirmCaseAction()}
            >
              Cancel listing
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={editingCase !== null} onClose={() => setEditingCase(null)} title="Edit case listing" maxWidth="640px">
        <form onSubmit={saveCaseEdit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Title</span>
            <input required minLength={10} maxLength={100} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Description</span>
            <textarea required minLength={25} maxLength={2500} rows={5} value={editDescription} onChange={(event) => setEditDescription(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-slate-700">Practice area</span>
              <input required maxLength={100} value={editCategory} onChange={(event) => setEditCategory(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-slate-700">City</span>
              <input required maxLength={100} value={editCity} onChange={(event) => setEditCity(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingCase(null)}>Cancel</Button>
            <Button type="submit" loading={savingCase}>Save changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
