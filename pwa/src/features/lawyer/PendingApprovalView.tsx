import React, { useEffect, useState } from 'react';
import { deleteDoc, doc, getDoc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '../../lib/firebase';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { authService } from '../../services/authService';
import { BAR_COUNCILS } from '../../constants/barCouncils';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { SUPPORT_CONFIG } from '../../constants/supportConfig';

export const PendingApprovalView: React.FC = () => {
  const { user, logout } = useAuthStore();
  const { addToast } = useUIStore();
  const [application, setApplication] = useState<any>(null);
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
    let active = true;
    getDoc(doc(db, 'registration_intents', user.id)).then(snapshot => {
      if (!active || !snapshot.exists()) return;
      const data = snapshot.data();
      setBarCouncil(current => current || data.barCouncil || '');
      setLicenseNumber(current => current || data.licenseNumber || '');
    }).catch(() => {});
    const stop = onSnapshot(doc(db, 'lawyer_verifications', user.id), snapshot => {
      const data = snapshot.exists() ? snapshot.data() : null;
      setApplication(data);
      if (data) {
        setFullName(data.fullName || '');
        setBarCouncil(data.barCouncil || '');
        setLicenseNumber(data.licenseNumber || '');
        setCourtLevel(data.courtLevel || '');
        setEnrollmentDate(data.enrollmentDate || '');
        setExpiryDate(data.expiryDate || '');
        setRelativeName(data.relativeName || '');
      }
      setLoading(false);
    }, () => { setLoading(false); addToast('Could not load your application. Please refresh.', 'error'); });
    return () => { active = false; stop(); };
  }, [user?.id]);

  const suspended = user?.status === 'suspended';
  const submitted = user?.status === 'under_review';
  const needsInformation = user?.status === 'more_info';
  const rejected = user?.status === 'rejected';
  const mayEdit = !suspended && !submitted;

  const saveDraft = async () => {
    if (!user || saving) return;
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
    if (enrollmentDate && expiryDate && expiryDate < enrollmentDate) {
      addToast('Expiry date cannot be before enrollment date.', 'error'); return;
    }
    if (!file && !application?.documentPath) { addToast('Choose your license document.', 'error'); return; }
    let uploadedPath: string | null = null;
    try {
      setSaving(true);
      let documentPath = application?.documentPath || '';
      if (file) {
        if (file.size >= 10 * 1024 * 1024 || !(file.type === 'application/pdf' || file.type.startsWith('image/'))) {
          throw new Error('Choose a PDF or image under 10 MB.');
        }
        documentPath = `credentials/${user.id}/${Date.now()}_${Math.random().toString(36).slice(2)}`;
        await uploadBytes(ref(storage, documentPath), file, { contentType: file.type });
        uploadedPath = documentPath;
      }
      const batch = writeBatch(db);
      batch.set(doc(db, 'lawyer_verifications', user.id), {
        fullName: fullName.trim(), barCouncil, licenseNumber: licenseNumber.trim(), courtLevel,
        enrollmentDate, expiryDate, relativeName: relativeName.trim(), documentPath,
        declaration: true, status: 'submitted', submittedAt: Date.now()
      });
      batch.update(doc(db, 'users', user.id), { status: 'under_review', updatedAt: Date.now() });
      await batch.commit();
      uploadedPath = null;
      void deleteDoc(doc(db, 'registration_intents', user.id)).catch(() => {});
      setFile(null);
      addToast('Application submitted for review.', 'success');
    } catch (err: any) {
      if (uploadedPath) void deleteObject(ref(storage, uploadedPath)).catch(() => {});
      addToast(err.message || 'Unable to submit your application.', 'error');
    }
    finally { setSaving(false); }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <Card className="mx-auto w-full max-w-2xl space-y-6 p-6 sm:p-8">
        <div>
          <p className="text-sm font-semibold text-[#1A365D]">Lawyer verification</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">License verification application</h1>
          <p className="mt-2 text-sm text-slate-600">Submit your details and license for a manual review. Your account can access the marketplace after approval.</p>
        </div>
        {loading ? <p>Loading your application…</p> : <>
          {suspended && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">Your account is suspended. Contact support for assistance.</p>}
          {submitted && <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">Your application is under review. We will update your account after the review.</p>}
          {needsInformation && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><strong>More information required.</strong> {application?.reviewReason || user?.rejectionReason} Update your application and submit it again.</p>}
          {rejected && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800"><strong>Application rejected.</strong> {application?.reviewReason || user?.rejectionReason || 'Please check your details and resubmit.'}</p>}
          {mayEdit && <form onSubmit={submit} className="space-y-5">
            <fieldset className="space-y-4"><legend className="text-lg font-semibold">Lawyer and license details</legend>
              <Input label="Full name as shown on license" value={fullName} onChange={e => setFullName(e.target.value)} required maxLength={150} />
              <div><label htmlFor="verification-council" className="block text-xs font-semibold uppercase text-slate-700">Bar Council</label>
                <select id="verification-council" value={barCouncil} onChange={e => setBarCouncil(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-300 px-3">
                  <option value="">Select Bar Council</option>
                  {barCouncil && !BAR_COUNCILS.includes(barCouncil as typeof BAR_COUNCILS[number]) && <option value={barCouncil}>{barCouncil}</option>}
                  {BAR_COUNCILS.map(c => <option key={c}>{c}</option>)}
                </select></div>
              <Input label="Enrollment or license number" value={licenseNumber} onChange={e => setLicenseNumber(e.target.value)} maxLength={100} required />
              <div><label htmlFor="verification-level" className="block text-xs font-semibold uppercase text-slate-700">Court enrollment level</label>
                <select id="verification-level" value={courtLevel} onChange={e => setCourtLevel(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-300 px-3">
                  <option value="">Select level</option><option value="lower_court">Lower court</option><option value="high_court">High Court</option><option value="supreme_court">Supreme Court</option>
                </select></div>
              <Input label="Enrollment date (optional)" type="date" value={enrollmentDate} onChange={e => setEnrollmentDate(e.target.value)} />
              <Input label="License expiry date (optional)" type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} helperText="Leave blank if it is not shown on your license." />
              <Input label="Father’s or husband’s name (optional)" value={relativeName} onChange={e => setRelativeName(e.target.value)} maxLength={150} />
            </fieldset>
            <fieldset className="space-y-3 border-t pt-5"><legend className="text-lg font-semibold">License document</legend>
              <label htmlFor="license-file" className="block text-sm text-slate-700">Bar Council license or enrollment certificate · PDF or image under 10 MB</label>
              <input id="license-file" type="file" accept="application/pdf,image/*" onChange={e => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" />
              {application?.documentPath && !file && <p className="text-sm text-slate-600">Your previously submitted document will be used. Choose a file to replace it.</p>}
            </fieldset>
            <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={declared} onChange={e => setDeclared(e.target.checked)} required /> I confirm these details and the license belong to me and are accurate. Haqooq may contact the relevant Bar Council.</label>
            <Button type="submit" loading={saving} fullWidth>Submit for review</Button>
            <Button type="button" variant="outline" onClick={saveDraft} disabled={saving} fullWidth>Save draft</Button>
          </form>}
        </>}
        <div className="border-t pt-4 text-sm text-slate-600">Need help? <a className="text-[#1A365D] underline" href={`tel:${SUPPORT_CONFIG.phone}`}>{SUPPORT_CONFIG.phone}</a></div>
        <Button variant="outline" onClick={async () => { await authService.logout(); logout(); }}>Sign out</Button>
      </Card>
    </main>
  );
};

