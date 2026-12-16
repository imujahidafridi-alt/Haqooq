"use client";

import { useMemo, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { UserProfile } from '@/types';
import { Eye, ShieldCheck, UserCheck, UserMinus, FileText, X, ExternalLink, ShieldAlert, Award, Clock, Mail, Phone } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY_USERS: UserProfile[] = [];

function Detail({ label, value, className = '' }: { label: string; value?: React.ReactNode; className?: string }) {
  return <div className={`min-w-0 ${className}`}><dt className="text-xs font-medium text-slate-400">{label}</dt><dd className="mt-1.5 break-words text-sm leading-5 text-slate-100">{value || <span className="text-slate-500">Not provided</span>}</dd></div>;
}

function formatDate(value: unknown, withTime = false) {
  if (!value || (typeof value !== 'string' && typeof value !== 'number')) return 'Not provided';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not provided';
  return withTime ? date.toLocaleString() : date.toLocaleDateString();
}

function statusLabel(status: string) {
  return status.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function statusStyle(status: string) {
  if (status === 'verified') return 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300';
  if (status === 'rejected' || status === 'suspended') return 'border-rose-400/20 bg-rose-400/10 text-rose-300';
  return 'border-amber-400/20 bg-amber-400/10 text-amber-200';
}

export default function UsersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const cursor = cursorStack[cursorStack.length - 1];
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [verificationSource, setVerificationSource] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const { data: applicationResponse, isLoading: applicationLoading, isError: applicationError } = useQuery({
    queryKey: ['lawyer-verification', selectedUser?.id],
    queryFn: () => apiFetch('/api/lawyer-verification?userId=' + encodeURIComponent(selectedUser!.id)),
    enabled: Boolean(selectedUser?.id && selectedUser.role === 'lawyer'),
  });
  const application = applicationResponse?.application || null;
  const [showReasonInput, setShowReasonInput] = useState<'reject' | 'suspend' | 'more_info' | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedUser) {
        setSelectedUser(null);
        setShowReasonInput(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedUser]);

  const { data: usersResponse, isLoading, isError: usersError } = useQuery<{ users: UserProfile[]; nextCursor: string | null }>({
    queryKey: ['users', roleFilter, statusFilter, cursor],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (cursor) params.set('cursor', cursor);
      return apiFetch(`/api/users?${params.toString()}`);
    }
  });
  const users = usersResponse?.users ?? EMPTY_USERS;

  const actionMutation = useMutation({
    mutationFn: async ({ userId, action, reason, reviewConfirmed, verificationSource, reviewNotes }: { userId: string; action: string; reason?: string; reviewConfirmed?: boolean; verificationSource?: string; reviewNotes?: string }) => {
      return apiFetch('/api/users/actions', {
        method: 'POST',
        body: JSON.stringify({ userId, action, reason, reviewConfirmed, verificationSource, reviewNotes })
      });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['lawyer-verification'] });
      toast.success(`User status updated successfully`);
      setSelectedUser(null);
      setShowReasonInput(null);
      setActionReason('');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update user status');
    }
  });

  const filteredUsers = useMemo(() => {
    return users.filter((user) =>
      [user.displayName, user.email, user.role, user.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  }, [users, search]);

  const columns = [
    { header: 'Name', accessorKey: 'displayName' },
    { header: 'Role', accessorKey: 'roleBadge' },
    { header: 'Status', accessorKey: 'statusBadge' },
    { header: 'Email', accessorKey: 'email' },
    { header: 'Joined', accessorKey: 'createdAt' },
    { header: 'Actions', accessorKey: 'actions' }
  ];

  const handleActionClick = (user: UserProfile) => {
    setSelectedUser(user);
    setShowReasonInput(null);
    setActionReason('');
    setReviewConfirmed(false);
    setVerificationSource('');
    setReviewNotes('');

  };

  const handleActionSubmit = (action: 'verify' | 'reject' | 'suspend' | 'unsuspend' | 'more_info') => {
    if (!selectedUser) return;
    
    if (action === 'verify' && !reviewConfirmed) {
      toast.error('Confirm that you checked the license and identity against the relevant Bar Council.');
      return;
    }
    if (action === 'verify' && !verificationSource.trim()) { toast.error('Enter the Bar Council source or contact used.'); return; }
    if ((action === 'reject' || action === 'suspend' || action === 'more_info') && !actionReason.trim()) {
      toast.error('Please enter a reason for this governance action');
      return;
    }

    actionMutation.mutate({
      userId: selectedUser.id,
      action,
      reason: actionReason.trim() || undefined,
      ...(action === 'verify' ? { reviewConfirmed: true, verificationSource: verificationSource.trim(), reviewNotes: reviewNotes.trim() } : {})
    });
  };

  return (
    <PageShell title="User management">
      <div className="space-y-6">
        <div className="rounded-3xl border border-slate-800 bg-slate-900/95 p-6">
          <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-white">Client, lawyer, and admin directory</h2>
              <p className="mt-1 text-sm text-slate-400">Search users, review verification status, and audit access roles.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(event) => { setRoleFilter(event.target.value); setCursorStack([null]); }}
                className="rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-3 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
              >
                <option value="">All roles</option>
                <option value="client">Clients</option>
                <option value="lawyer">Lawyers</option>
                <option value="admin">Admins</option>
              </select>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(event) => { setStatusFilter(event.target.value); setCursorStack([null]); }}
                className="rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-3 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
              >
                <option value="">All statuses</option>
                <option value="pending">Pending</option>
                <option value="under_review">Under review</option>
                <option value="more_info">More information</option>
                <option value="rejected">Rejected</option>
                <option value="verified">Verified</option>
                <option value="suspended">Suspended</option>
              </select>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search this page..."
                className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>
          </div>
          {isLoading ? (
            <div className="h-80 rounded-3xl bg-slate-950/80 animate-pulse" />
          ) : usersError ? (
            <p className="rounded-2xl border border-rose-900/50 bg-rose-950/30 p-5 text-sm text-rose-300">
              Could not load users. Check your connection and try again.
            </p>
          ) : (
            <>
              {filteredUsers.length ? (
                <DataTable
                  columns={columns as any}
                  data={filteredUsers.map((item) => ({
                    ...item,
                    displayName: item.displayName || 'Unnamed User',
                    roleBadge: (
                      <span className={`inline-flex rounded-xl px-2.5 py-0.5 text-xs font-bold capitalize ${
                        item.role === 'admin' ? 'bg-indigo-500/10 text-indigo-400' :
                        item.role === 'lawyer' ? 'bg-amber-500/10 text-amber-400' :
                        'bg-slate-800 text-slate-300'
                      }`}>
                        {item.role}
                      </span>
                    ),
                    createdAt: new Date(item.createdAt).toLocaleDateString(),
                    statusBadge: (
                      <Badge
                        label={item.status}
                        variant={
                          item.status === 'verified' ? 'success' :
                          item.status === 'pending' ? 'warning' :
                          'danger'
                        }
                      />
                    ),
                    actions: (
                      <Button variant="outline" size="sm" onClick={() => handleActionClick(item)} className="flex items-center gap-1.5">
                        <Eye className="h-4 w-4" />
                        Inspect
                      </Button>
                    )
                  }))}
                />
              ) : (
                <p className="rounded-2xl border border-slate-800 p-5 text-sm text-slate-400">No users match these filters on this page.</p>
              )}
              <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
                <span>Page {cursorStack.length} · {filteredUsers.length} users shown</span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={cursorStack.length === 1}
                    onClick={() => setCursorStack((current) => current.slice(0, -1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!usersResponse?.nextCursor}
                    onClick={() => {
                      if (usersResponse?.nextCursor) setCursorStack((current) => [...current, usersResponse.nextCursor]);
                    }}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="review-title">
          <div className="absolute inset-0" onClick={() => { setSelectedUser(null); setShowReasonInput(null); }} aria-hidden="true" />
          <div className="relative flex max-h-[95dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-slate-700/70 bg-slate-900 text-left shadow-2xl sm:max-h-[90vh] sm:rounded-3xl">
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-800 px-5 py-5 sm:px-8">
              <div className="min-w-0">
                <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand-400"><ShieldCheck className="h-4 w-4" /> User management</p>
                <h3 id="review-title" className="text-xl font-bold text-white sm:text-2xl">{selectedUser.role === 'lawyer' ? 'Lawyer verification' : 'Account review'}</h3>
                <p className="mt-1 text-sm text-slate-400">Review account details and verification information.</p>
              </div>
              <button onClick={() => { setSelectedUser(null); setShowReasonInput(null); }} aria-label="Close user review" className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"><X className="h-5 w-5" /></button>
            </header>

            <div className="space-y-5 overflow-y-auto px-5 py-6 sm:px-8">
              <section className="rounded-2xl border border-slate-700/70 bg-slate-950/50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h4 className="break-words text-lg font-semibold text-white">{selectedUser.displayName || 'Unnamed user'}</h4>
                    <p className="mt-1 text-sm capitalize text-slate-400">{selectedUser.role} account <span className="mx-1 text-slate-600">?</span> Joined {formatDate(selectedUser.createdAt)}</p>
                  </div>
                  <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusStyle(selectedUser.status)}`}>{statusLabel(selectedUser.status)}</span>
                </div>
                <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-slate-800 pt-5 sm:grid-cols-2 lg:grid-cols-3">
                  <Detail label="Email" value={selectedUser.email && <span className="flex items-start gap-2"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />{selectedUser.email}</span>} />
                  <Detail label="Phone" value={selectedUser.phone && <span className="flex items-start gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />{selectedUser.phone}</span>} />
                  <Detail label="WhatsApp" value={selectedUser.whatsapp} />
                  <Detail label="User ID" value={<span className="font-mono text-xs text-slate-400">{selectedUser.id}</span>} className="sm:col-span-2 lg:col-span-3" />
                </dl>
              </section>

              {selectedUser.role === 'lawyer' && (
                <section className="rounded-2xl border border-slate-700/70 bg-slate-950/50 p-5">
                  <div className="flex items-start gap-3"><span className="rounded-xl bg-brand-500/10 p-2 text-brand-400"><Award className="h-5 w-5" /></span><div><h4 className="font-semibold text-white">License and professional details</h4><p className="mt-1 text-xs leading-5 text-slate-400">Compare these details with the submitted document and Bar Council records.</p></div></div>
                  {applicationLoading && <p className="mt-5 text-sm text-slate-400">Loading verification application?</p>}
                  {applicationError && <p className="mt-5 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-sm text-rose-300">Could not load the verification application. Close this window and try again.</p>}
                  <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-slate-800 pt-5 sm:grid-cols-2">
                    <Detail label="Name on license" value={application?.fullName} />
                    <Detail label="Enrollment / license number" value={application?.licenseNumber || selectedUser.licenseNumber} />
                    <Detail label="Bar Council" value={application?.barCouncil || selectedUser.barCouncil} />
                    <Detail label="Court level" value={application?.courtLevel && <span className="capitalize">{application.courtLevel.replaceAll('_', ' ')}</span>} />
                    <Detail label="Enrollment date" value={application?.enrollmentDate ? formatDate(application.enrollmentDate) : undefined} />
                    <Detail label="Expiry date" value={application?.expiryDate ? formatDate(application.expiryDate) : undefined} />
                    <Detail label="Father?s or husband?s name" value={application?.relativeName} />
                    <Detail label="Specializations" value={selectedUser.specialization?.join(', ')} />
                    <Detail label="Professional experience (self-reported)" value={selectedUser.professionalExperience && <span className="whitespace-pre-wrap">{selectedUser.professionalExperience}</span>} className="sm:col-span-2" />
                  </dl>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-700 bg-slate-900/70 p-4">
                    <div><p className="text-sm font-medium text-white">License document</p><p className="mt-1 text-xs text-slate-400">Open the uploaded certificate to inspect it.</p></div>
                    {application?.documentUrl || selectedUser.credentialUrl ? <a href={application?.documentUrl || selectedUser.credentialUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-brand-500/30 bg-brand-500/10 px-4 py-2.5 text-sm font-semibold text-brand-300 transition hover:bg-brand-500/20"><FileText className="h-4 w-4" /> View document <ExternalLink className="h-3.5 w-3.5" /></a> : <span className="text-sm text-slate-500">No document uploaded</span>}
                  </div>
                </section>
              )}

              {application && <section className="rounded-2xl border border-slate-700/70 bg-slate-950/50 p-5">
                <div className="flex items-center gap-2"><Clock className="h-4 w-4 text-brand-400" /><h4 className="font-semibold text-white">Review details</h4></div>
                <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                  <Detail label="Submitted" value={application.submittedAt ? formatDate(application.submittedAt, true) : undefined} />
                  {application.reviewedAt && <Detail label="Reviewed" value={formatDate(application.reviewedAt, true)} />}
                  {application.reviewedBy && <Detail label="Reviewer ID" value={<span className="font-mono text-xs text-slate-400">{application.reviewedBy}</span>} />}
                  {application.verificationSource && <Detail label="Verification source" value={application.verificationSource} />}
                  {application.reviewNotes && <Detail label="Review notes" value={<span className="whitespace-pre-wrap">{application.reviewNotes}</span>} className="sm:col-span-2" />}
                  {application.reviewReason && <Detail label="Decision reason" value={<span className="whitespace-pre-wrap">{application.reviewReason}</span>} className="sm:col-span-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4" />}
                </dl>
              </section>}

              {applicationResponse?.history?.length > 0 && <section className="rounded-2xl border border-slate-700/70 bg-slate-950/50 p-5">
                <h4 className="font-semibold text-white">Verification history</h4>
                <ol className="mt-4 space-y-4">{applicationResponse.history.map((event: Record<string, any>) => <li key={event.id} className="border-l-2 border-slate-700 pl-4 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium capitalize text-slate-200">{String(event.type || 'verification update').replace(/_/g, ' ')}</span><time className="text-xs text-slate-400">{event.createdAt ? formatDate(event.createdAt, true) : ''}</time></div>{event.reason && <p className="mt-1 whitespace-pre-wrap text-slate-400">{event.reason}</p>}{event.actorId && <p className="mt-1 break-all text-xs text-slate-500">Actor ID: {event.actorId}</p>}</li>)}</ol>
              </section>}

              {showReasonInput && <section className="space-y-3 rounded-2xl border border-slate-700/70 bg-slate-950/50 p-5">
                <label htmlFor="action-reason" className="block text-sm font-semibold text-white">{showReasonInput === 'reject' ? 'Reason for rejection' : showReasonInput === 'more_info' ? 'What information is needed?' : 'Reason for suspension'}</label>
                <p className="text-xs text-slate-400">Provide a clear explanation for this decision.</p>
                <textarea id="action-reason" placeholder="Enter a reason" rows={3} value={actionReason} onChange={e => setActionReason(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" />
                <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setShowReasonInput(null)}>Cancel</Button><Button variant="danger" size="sm" onClick={() => handleActionSubmit(showReasonInput)} isLoading={actionMutation.isPending}>Confirm decision</Button></div>
              </section>}

              {selectedUser.role === 'lawyer' && selectedUser.status === 'under_review' && !showReasonInput && <section className="space-y-4 rounded-2xl border border-brand-500/20 bg-brand-500/5 p-5">
                <div><h4 className="font-semibold text-white">Verification checklist</h4><p className="mt-1 text-xs leading-5 text-slate-400">Record how you verified the license before approving this lawyer.</p></div>
                <div><label htmlFor="verification-source" className="mb-1.5 block text-sm text-slate-300">Bar Council source or contact <span className="text-rose-300">*</span></label><input id="verification-source" value={verificationSource} onChange={e => setVerificationSource(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" placeholder="Council search or contact" /></div>
                <div><label htmlFor="review-notes" className="mb-1.5 block text-sm text-slate-300">Review notes <span className="text-slate-500">(optional)</span></label><textarea id="review-notes" rows={2} value={reviewNotes} onChange={e => setReviewNotes(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white focus:border-brand-500 focus:outline-none" /></div>
                <label className="flex items-start gap-3 text-sm leading-5 text-slate-300"><input type="checkbox" checked={reviewConfirmed} onChange={e => setReviewConfirmed(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-blue-500" />I checked the applicant?s identity and license with the relevant Bar Council.</label>
              </section>}
            </div>

            {!showReasonInput && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-slate-900 px-5 py-4 sm:px-8">
              <Button variant="ghost" onClick={() => { setSelectedUser(null); setShowReasonInput(null); }}>Close</Button>
              {selectedUser.role === 'lawyer' && ['pending', 'under_review', 'more_info'].includes(selectedUser.status) && <>
                {selectedUser.status === 'under_review' && <Button variant="ghost" onClick={() => setShowReasonInput('more_info')}>Request more information</Button>}
                <Button variant="danger" onClick={() => setShowReasonInput('reject')} disabled={actionMutation.isPending}><UserMinus className="mr-1.5 h-4 w-4" />Reject credentials</Button>
                {selectedUser.status === 'under_review' && <Button variant="primary" onClick={() => handleActionSubmit('verify')} disabled={applicationLoading || applicationError} isLoading={actionMutation.isPending}><UserCheck className="mr-1.5 h-4 w-4" />Verify lawyer</Button>}
              </>}
              {selectedUser.status === 'verified' && <Button variant="danger" onClick={() => setShowReasonInput('suspend')} disabled={actionMutation.isPending}><ShieldAlert className="mr-1.5 h-4 w-4" />Suspend account</Button>}
              {selectedUser.status === 'suspended' && <Button variant="primary" onClick={() => handleActionSubmit('unsuspend')} isLoading={actionMutation.isPending}><UserCheck className="mr-1.5 h-4 w-4" />Lift suspension</Button>}
            </footer>}
          </div>
        </div>
      )}
    </PageShell>
  );
}
