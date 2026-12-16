"use client";

import { useMemo, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { apiFetch } from '@/lib/api';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { UserProfile } from '@/types';
import { Eye, ShieldCheck, UserCheck, UserMinus, FileText, X, ExternalLink, ShieldAlert, Award, Phone, Calendar } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY_USERS: UserProfile[] = [];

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

      {/* User Details Modal */}
      {selectedUser && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Governance Review User Details"
        >
          {/* Backdrop click dismissal */}
          <div 
            className="fixed inset-0" 
            onClick={() => {
              setSelectedUser(null);
              setShowReasonInput(null);
            }} 
            aria-hidden="true" 
          />
          <div className="relative w-full max-w-2xl rounded-3xl border border-slate-800 bg-slate-900 p-6 text-left shadow-2xl overflow-y-auto max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
              <div>
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-brand-400" />
                  Governance Review
                </h3>
                <p className="text-xs text-slate-400 mt-1">UID: {selectedUser.id}</p>
              </div>
              <button
                onClick={() => {
                  setSelectedUser(null);
                  setShowReasonInput(null);
                }}
                aria-label="Close user review modal"
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="space-y-6">
              {/* Profile Overview */}
              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 grid grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-brand-400 flex items-center gap-1 mb-2">
                    <UserCheck className="h-3.5 w-3.5" />
                    Account Info
                  </h4>
                  <p className="text-sm font-semibold text-white">{selectedUser.displayName || 'Unnamed User'}</p>
                  <p className="text-xs text-slate-400">{selectedUser.email || 'N/A'}</p>
                  {selectedUser.whatsapp && <p className="text-xs text-slate-400 mt-1">WhatsApp: {selectedUser.whatsapp}</p>}
                  {selectedUser.phone && (
                    <p className="text-xs text-slate-400 flex items-center gap-1 mt-1">
                      <Phone className="h-3 w-3" />
                      {selectedUser.phone}
                    </p>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-brand-400 flex items-center gap-1 mb-2">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Security Details
                  </h4>
                  <p className="text-sm font-semibold text-white capitalize">Role: {selectedUser.role}</p>
                  <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                    Status: <Badge label={selectedUser.status} variant={selectedUser.status === 'verified' ? 'success' : selectedUser.status === 'pending' ? 'warning' : 'danger'} />
                  </p>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-2">
                    <Calendar className="h-3 w-3" />
                    Joined: {new Date(selectedUser.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              {/* Specializations & Lawyer Data (if lawyer) */}
              {selectedUser.role === 'lawyer' && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-brand-400 flex items-center gap-1">
                    <Award className="h-3.5 w-3.5" />
                    Professional Credentials
                  </h4>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div><span className="text-slate-400 block text-xs">Bar Council</span><span className="text-white">{application?.barCouncil || selectedUser.barCouncil || 'Not provided'}</span></div>
                    <div><span className="text-slate-400 block text-xs">Enrollment / license number</span><span className="text-white">{application?.licenseNumber || selectedUser.licenseNumber || 'Not provided'}</span></div>
                    <div>
                      <span className="text-slate-400 block text-xs">Specializations</span>
                      <span className="text-white font-semibold">{selectedUser.specialization?.join(', ') || 'None Listed'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-xs">Professional Experience (Self-reported)</span>
                      <span className="text-white font-semibold whitespace-pre-wrap">
                        {selectedUser.professionalExperience || 'None listed'}
                      </span>
                    </div>
                  </div>

                  {applicationLoading && <p className="text-slate-400 text-sm">Loading application?</p>}
                  {applicationError && <p className="text-rose-400 text-sm">Could not load the verification application.</p>}
                  {application && <div className="grid grid-cols-2 gap-4 text-sm text-slate-300">
                    <div>License name: {application.fullName}</div><div>Court level: {application.courtLevel?.replaceAll('_', ' ')}</div>
                    <div>Enrollment date: {application.enrollmentDate || 'Not provided'}</div><div>Expiry date: {application.expiryDate || 'Not provided'}</div>
                    <div>Father?s or husband?s name: {application.relativeName || 'Not provided'}</div>
                    <div>Submitted: {application.submittedAt ? new Date(application.submittedAt).toLocaleString() : 'Unknown'}</div>
                    {application.reviewedAt && <div>Reviewed: {new Date(application.reviewedAt).toLocaleString()} by {application.reviewedBy}</div>}
                    {application.verificationSource && <div>Source: {application.verificationSource}</div>}
                    {application.reviewNotes && <div>Notes: {application.reviewNotes}</div>}
                    {application.reviewReason && <div>Decision reason: {application.reviewReason}</div>}
                  </div>}
                  <div className="border-t border-slate-850 pt-4">
                    <span className="text-slate-400 block text-xs mb-2">Verification Attachment</span>
                    {application?.documentUrl || selectedUser.credentialUrl ? (
                      <a
                        href={application?.documentUrl || selectedUser.credentialUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-brand-500/10 border border-brand-500/20 px-4 py-2.5 text-xs text-brand-400 hover:bg-brand-500/20 transition font-bold"
                      >
                        <FileText className="h-4 w-4" />
                        View Certificate of Practice
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <p className="text-xs text-slate-500 italic">No practice certificate uploaded yet.</p>
                    )}
                  </div>
                </div>
              )}

              {applicationResponse?.history?.length > 0 && (
                <section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                  <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-brand-400">Verification history</h4>
                  <ol className="space-y-3">
                    {applicationResponse.history.map((event: Record<string, any>) => (
                      <li key={event.id} className="border-l border-slate-700 pl-3 text-sm">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-slate-200">
                          <span className="font-semibold capitalize">{String(event.type || 'verification update').replace(/_/g, ' ')}</span>
                          <time className="text-xs text-slate-500">{event.createdAt ? new Date(event.createdAt).toLocaleString() : ''}</time>
                        </div>
                        {event.reason && <p className="mt-1 whitespace-pre-wrap text-slate-400">{event.reason}</p>}
                        {event.actorId && <p className="mt-1 text-xs text-slate-500">Reviewer: {event.actorId}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Reason Forms */}
              {showReasonInput && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                  <label className="text-xs font-bold text-slate-300 block capitalize">
                    Reason for {showReasonInput === 'reject' ? 'Credentials Rejection' : showReasonInput === 'more_info' ? 'Information Request' : 'Account Suspension'}
                  </label>
                  <textarea
                    placeholder={`Provide a clear reason for the lawyer explaining this decision...`}
                    rows={3}
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-850 rounded-xl px-4 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setShowReasonInput(null)}>
                      Cancel
                    </Button>
                    <Button 
                      variant="danger" 
                      size="sm" 
                      onClick={() => handleActionSubmit(showReasonInput)}
                      isLoading={actionMutation.isPending}
                    >
                      Confirm
                    </Button>
                  </div>
                </div>
              )}

              {selectedUser.role === 'lawyer' && selectedUser.status === 'under_review' && <div className="space-y-2">
                <label className="block text-sm text-slate-300">Bar Council source or contact used for verification</label>
                <input value={verificationSource} onChange={e => setVerificationSource(e.target.value)} className="w-full rounded-xl bg-slate-800 p-3 text-white" placeholder="Council search or contact" />
                <label className="block text-sm text-slate-300">Review notes (optional)</label>
                <textarea value={reviewNotes} onChange={e => setReviewNotes(e.target.value)} className="w-full rounded-xl bg-slate-800 p-3 text-white" />
              </div>}
              {selectedUser.role === 'lawyer' && selectedUser.status === 'under_review' && (
                <label className="flex items-start gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={reviewConfirmed} onChange={e => setReviewConfirmed(e.target.checked)} />
                  I checked the applicant?s identity and license with the relevant Bar Council.
                </label>
              )}
              {/* Action Toolbar */}
              {!showReasonInput && (
                <div className="border-t border-slate-800 pt-5 flex justify-end gap-3">
                  {selectedUser.role === 'lawyer' && ['pending', 'under_review', 'more_info'].includes(selectedUser.status) && (
                    <>
                      {selectedUser.status === 'under_review' && <Button variant="ghost" onClick={() => setShowReasonInput('more_info')}>Request more information</Button>}
                      <Button variant="danger" onClick={() => setShowReasonInput('reject')} disabled={actionMutation.isPending}>
                        <UserMinus className="h-4 w-4 mr-1.5" />
                        Reject Credentials
                      </Button>
                      {selectedUser.status === 'under_review' && (
                        <Button variant="primary" onClick={() => handleActionSubmit('verify')} disabled={applicationLoading || applicationError} isLoading={actionMutation.isPending}>
                          <UserCheck className="h-4 w-4 mr-1.5" />
                          Verify Lawyer
                        </Button>
                      )}
                    </>
                  )}

                  {selectedUser.status === 'verified' && (
                    <Button variant="danger" onClick={() => setShowReasonInput('suspend')} disabled={actionMutation.isPending}>
                      <ShieldAlert className="h-4 w-4 mr-1.5" />
                      Suspend Account
                    </Button>
                  )}

                  {selectedUser.status === 'suspended' && (
                    <Button variant="primary" onClick={() => handleActionSubmit('unsuspend')} isLoading={actionMutation.isPending}>
                      <UserCheck className="h-4 w-4 mr-1.5" />
                      Lift Suspension
                    </Button>
                  )}

                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
