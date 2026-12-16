import React, { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { submitLawyerVerification, uploadFile } from '../../services/blobService';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { authService } from '../../services/authService';
import { BAR_COUNCILS } from '../../constants/barCouncils';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { SUPPORT_CONFIG } from '../../constants/supportConfig';
import { CheckCircle2, FileText, Upload } from 'lucide-react';
import { getLicenseSubmissionError, isValidLicenseNumber } from './verificationPolicy';

const formatDateTime = (value: unknown) => {
  if (!value) return '';
  const date = typeof value === 'object' && value !== null && 'toDate' in value
    ? (value as { toDate: () => Date }).toDate()
    : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
};

export const PendingApprovalView: React.FC = () => {
  const { user, logout } = useAuthStore();
  const { addToast } = useUIStore();
  const [application, setApplication] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationsError, setNotificationsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [barCouncil, setBarCouncil] = useState(user?.barCouncil || '');
  const [licenseNumber, setLicenseNumber] = useState(user?.licenseNumber || '');
  const [courtLevel, setCourtLevel] = useState('');
  const [enrollmentDate, setEnrollmentDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [relativeName, setRelativeName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [declared, setDeclared] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    const stopIntent = onSnapshot(doc(db, 'registration_intents', user.id), snapshot => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      setBarCouncil(current => current || data.barCouncil || '');
      setLicenseNumber(current => current || data.licenseNumber || '');
    }, error => console.error('Could not load the registration intent:', error));
    const stop = onSnapshot(doc(db, 'lawyer_verifications', user.id), snapshot => {
      const data = snapshot.exists() ? snapshot.data() : null;
      setApplication(data);
      if (data) {
        setFullName(data.fullName || '');
        setBarCouncil(current => data.barCouncil || current);
        setLicenseNumber(current => data.licenseNumber || current);
        setCourtLevel(data.courtLevel || '');
        setEnrollmentDate(data.enrollmentDate || '');
        setExpiryDate(data.expiryDate || '');
        setRelativeName(data.relativeName || '');
      }
      setLoading(false);
    }, () => { setLoading(false); addToast('Could not load your application. Please refresh.', 'error'); });
    const stopHistory = onSnapshot(
      query(collection(db, 'lawyer_verifications', user.id, 'history'), orderBy('createdAt', 'desc'), limit(10)),
      snapshot => setHistory(snapshot.docs.map(event => ({ id: event.id, ...event.data() }))),
      error => {
        console.error('Could not load verification history:', error);
        addToast('Could not load your verification history.', 'error');
      }
    );
    const stopNotifications = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', user.id), orderBy('createdAt', 'desc'), limit(5)),
      snapshot => {
        setNotifications(snapshot.docs.map(notification => ({ id: notification.id, ...notification.data() })));
        setNotificationsError(false);
      },
      error => {
        console.error('Could not load verification notifications:', error);
        setNotificationsError(true);
      }
    );
    return () => { stopIntent(); stop(); stopHistory(); stopNotifications(); };
  }, [user?.id]);

  const suspended = user?.status === 'suspended';
  const submitted = user?.status === 'under_review';
  const needsInformation = user?.status === 'more_info';
  const rejected = user?.status === 'rejected';
  const mayEdit = !suspended && !submitted;

  const saveDraft = async () => {
    if (!user || saving) return;
    if (licenseNumber && !isValidLicenseNumber(licenseNumber)) { addToast('License number must contain digits only.', 'error'); return; }
    try {
      setSaving(true);
      await setDoc(doc(db, 'lawyer_verifications', user.id), {
        fullName: fullName.trim(), barCouncil, licenseNumber: licenseNumber.trim(), courtLevel,
        enrollmentDate, expiryDate, relativeName: relativeName.trim(), status: 'draft'
      }, { merge: true });
      addToast('Draft saved. Upload the document when you submit.', 'success');
    } catch (error: any) { addToast(error.message || 'Unable to save your draft.', 'error'); }
    finally { setSaving(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || saving) return;
    if (!fullName.trim() || !barCouncil || !licenseNumber.trim() || !courtLevel || !declared) {
      addToast('Complete the required fields and declaration.', 'error'); return;
    }
    if (!isValidLicenseNumber(licenseNumber)) { addToast('License number must contain digits only.', 'error'); return; }
    if (enrollmentDate && expiryDate && expiryDate < enrollmentDate) {
      addToast('Expiry date cannot be before enrollment date.', 'error'); return;
    }
    const fileError = getLicenseSubmissionError(user.status, Boolean(file), application?.documentPath);
    if (fileError) { addToast(fileError, 'error'); return; }
    try {
      setSaving(true);
      let documentPath = application?.documentPath || '';
      if (file) {
        if (file.size >= 10 * 1024 * 1024 || !(file.type === 'application/pdf' || file.type.startsWith('image/'))) {
          throw new Error('Choose a PDF or image under 10 MB.');
        }
        const uploaded = await uploadFile('license', file, file.type);
        documentPath = uploaded.pathname;
      }
      const result = await submitLawyerVerification({
        fullName: fullName.trim(), barCouncil, licenseNumber: licenseNumber.trim(), courtLevel,
        enrollmentDate, expiryDate, relativeName: relativeName.trim(), documentPath, declaration: true
      });
      void deleteDoc(doc(db, 'registration_intents', user.id)).catch(error => {
        console.error('Could not clear the registration intent after verification submission:', error);
      });
      setFile(null);
      addToast(
        result.cleanupWarning || 'Application submitted for review.',
        result.cleanupWarning ? 'error' : 'success'
      );
    } catch (err: any) {
      addToast(err.message || 'Unable to submit your application.', 'error');
    }
    finally { setSaving(false); }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <Card className="mx-auto w-full max-w-2xl space-y-6 p-6 sm:p-8">
        <div>
          <p className="text-sm font-semibold text-[#1A365D]">{suspended ? 'Account status' : 'Lawyer verification'}</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{suspended ? 'Account suspended' : 'License verification application'}</h1>
          <p className="mt-2 text-sm text-slate-600">{suspended
            ? 'Your lawyer account is suspended and cannot use the marketplace. You can still review account updates below. Contact support if you need help.'
            : 'Submit your details and license for a manual review. Your account can access the marketplace after approval.'}</p>
        </div>
        {notifications.length > 0 && <section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
          <h2 className="text-sm font-bold text-slate-800">Latest updates</h2>
          <ul className="mt-2 space-y-2">
            {notifications.map(notification => {
              const dateTime = formatDateTime(notification.createdAt);
              return <li key={notification.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (notification.read) return;
                    updateDoc(doc(db, 'notifications', notification.id), { read: true }).catch(error => {
                      console.error('Could not mark notification as read:', error);
                      addToast('Could not mark the notification as read.', 'error');
                    });
                  }}
                  className={`w-full rounded-lg p-2 text-left ${notification.read ? 'bg-white/60' : 'bg-white'}`}
                >
                  <span className="block text-sm font-semibold text-slate-800">{notification.title || 'Update'}</span>
                  <span className="mt-1 block text-sm text-slate-600">{notification.body || notification.message || ''}</span>
                  {dateTime && <time className="mt-2 block text-xs text-slate-400">{dateTime}</time>}
                </button>
              </li>;
            })}
          </ul>
        </section>}
        {notificationsError && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Your account is available, but updates could not be loaded right now. Please try again later.</p>}
        {loading ? <p>Loading your application…</p> : <>
          {suspended && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">Your account is suspended. Contact support at {SUPPORT_CONFIG.phone} for assistance.</p>}
          {submitted && <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">Your application is under review. We will update your account after the review.</p>}
          {submitted && application?.licenseNumber && <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase text-slate-500">Enrollment or license number</p><p className="mt-1 break-all text-sm font-medium text-slate-900">{application.licenseNumber}</p></div>}
          {needsInformation && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><strong>More information required.</strong> {application?.reviewReason || user?.rejectionReason} Update your application and submit it again.</p>}
          {rejected && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800"><strong>Application rejected.</strong> {application?.reviewReason || user?.rejectionReason || 'Please check your details and resubmit.'} A new license file is required.</p>}
          {mayEdit && <form onSubmit={submit} className="space-y-5">
            <fieldset className="space-y-4"><legend className="text-lg font-semibold">Lawyer and license details</legend>
              <Input label="Full name as shown on license" value={fullName} onChange={e => setFullName(e.target.value)} required maxLength={150} />
              <div><label htmlFor="verification-council" className="block text-xs font-semibold uppercase text-slate-700">Bar Council</label>
                <select id="verification-council" value={barCouncil} onChange={e => setBarCouncil(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-300 px-3">
                  <option value="">Select Bar Council</option>
                  {barCouncil && !BAR_COUNCILS.includes(barCouncil as typeof BAR_COUNCILS[number]) && <option value={barCouncil}>{barCouncil}</option>}
                  {BAR_COUNCILS.map(c => <option key={c}>{c}</option>)}
                </select></div>
              <Input label="Enrollment or license number" type="text" inputMode="numeric" pattern="[0-9]*" value={licenseNumber} onChange={e => setLicenseNumber(e.target.value.replace(/[^0-9]/g, ''))} maxLength={100} helperText="Digits only" required />
              <div><label htmlFor="verification-level" className="block text-xs font-semibold uppercase text-slate-700">Court enrollment level</label>
                <select id="verification-level" value={courtLevel} onChange={e => setCourtLevel(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-300 px-3">
                  <option value="">Select level</option><option value="lower_court">Lower court</option><option value="high_court">High Court</option><option value="supreme_court">Supreme Court</option>
                </select></div>
              <Input label="Enrollment date (optional)" type="date" value={enrollmentDate} onChange={e => setEnrollmentDate(e.target.value)} />
              <Input label="License expiry date (optional)" type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} helperText="Leave blank if it is not shown on your license." />
              <Input label="Father’s or husband’s name (optional)" value={relativeName} onChange={e => setRelativeName(e.target.value)} maxLength={150} />
            </fieldset>
            <fieldset className="space-y-3 border-t pt-5"><legend className="text-lg font-semibold">License document</legend>
              <label htmlFor="license-file" className="block text-sm text-slate-700">Bar Council license or enrollment certificate</label>
              <p id="license-file-help" className="text-xs text-slate-500">PDF, JPEG, PNG, WebP or GIF · Under 10 MB</p>
              <label className={`relative flex min-h-20 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 transition focus-within:border-[#1A365D] focus-within:outline-none focus-within:ring-4 focus-within:ring-[#1A365D]/10 ${saving ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-[#1A365D]/40 hover:bg-white'}`}>
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${file ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-[#1A365D]'}`}>
                  {file ? <CheckCircle2 size={20} aria-hidden="true" /> : <FileText size={20} aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">
                    {file?.name || (rejected ? 'New license document required' : application?.documentPath ? 'License document already uploaded' : 'Choose your license document')}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {file
                      ? 'File selected · Choose another to replace it'
                      : rejected
                        ? 'The rejected file cannot be reused. Select a replacement.'
                        : application?.documentPath
                        ? 'Your previous document will be used unless you replace it.'
                        : 'Select a file from your device'}
                  </span>
                </span>
                <span className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#1A365D] shadow-xs transition">
                  <Upload size={15} aria-hidden="true" />
                  {file || application?.documentPath ? 'Replace' : 'Browse'}
                </span>
                <input
                  id="license-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
                  aria-label="Choose or replace license document"
                  aria-describedby="license-file-help"
                  onChange={e => setFile(e.target.files?.[0] || null)}
                  disabled={saving}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                />
              </label>
            </fieldset>
            <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={declared} onChange={e => setDeclared(e.target.checked)} required /> I confirm these details and the license belong to me and are accurate. Haqooq may contact the relevant Bar Council.</label>
            <Button type="submit" loading={saving} fullWidth>Submit for review</Button>
            <Button type="button" variant="outline" onClick={saveDraft} disabled={saving} fullWidth>Save draft</Button>
          </form>}
        </>}
        {history.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-800">Verification history</h2>
          <ol className="mt-3 space-y-3">
            {history.map(event => {
              const date = event.createdAt && typeof event.createdAt === 'object' && 'toDate' in event.createdAt
                ? (event.createdAt as { toDate: () => Date }).toDate()
                : new Date(event.createdAt);
              return <li key={event.id} className="border-l-2 border-slate-200 pl-3">
                <p className="text-sm font-semibold capitalize text-slate-800">{String(event.type || 'verification update').replaceAll('_', ' ')}</p>
                {event.reason && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{event.reason}</p>}
                {event.createdAt && !Number.isNaN(date.getTime()) && <time className="mt-1 block text-xs text-slate-400">{date.toLocaleString()}</time>}
              </li>;
            })}
          </ol>
        </section>}
        <div className="border-t pt-4 text-sm text-slate-600">Need help? <a className="text-[#1A365D] underline" href={`tel:${SUPPORT_CONFIG.phone}`}>{SUPPORT_CONFIG.phone}</a></div>
        <Button variant="outline" onClick={async () => { await authService.logout(); logout(); }}>Sign out</Button>
      </Card>
    </main>
  );
};

