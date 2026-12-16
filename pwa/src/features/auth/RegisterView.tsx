import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { registerUser, signInWithGoogle } from '../../services/authService';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { UserRole, PracticeArea } from '../../types/models';
import { CANONICAL_PRACTICE_AREAS, CITIES } from '../../constants/legalDomains';
import { BAR_COUNCILS } from '../../constants/barCouncils';
import { isValidLicenseNumber } from '../lawyer/verificationPolicy';
import { User, Briefcase, Mail, Lock, CheckCircle2, Scale, MapPin, ChevronDown, ArrowLeft, X } from 'lucide-react';

const TERMS_VERSION = '2026-12-16';

interface Props {
  onSwitchToLogin: () => void;
  initialRole?: UserRole;
  onBackToLanding?: () => void;
}

export const RegisterView: React.FC<Props> = ({ onSwitchToLogin, initialRole = 'client', onBackToLanding }) => {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [barCouncil, setBarCouncil] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [city, setCity] = useState<string>('');
  const [selectedSpecs, setSelectedSpecs] = useState<PracticeArea[]>([]);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [method, setMethod] = useState<'email' | 'google'>('email');
  const [step, setStep] = useState(0);
  const [sameNumber, setSameNumber] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (sameNumber) setWhatsapp(phone); }, [phone, sameNumber]);

  const validate = (includeAccount: boolean, includeProfessional: boolean) => {
    const next: Record<string, string> = {};
    const validNumber = (value: string) => /^03[0-9]{9}$/.test(value.trim());
    if (includeAccount && method === 'email') {
      if (!displayName.trim()) next.displayName = 'Enter your full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
      const passwordError = validatePassword(password);
      if (passwordError) next.password = passwordError;
      if (!confirmPassword) next.confirmPassword = 'Re-enter your password.';
      else if (password !== confirmPassword) next.confirmPassword = 'Passwords do not match.';
    }
    if (includeAccount && !validNumber(phone)) next.phone = 'Enter an 11-digit mobile number starting with 03.';
    if (includeAccount && !validNumber(whatsapp)) next.whatsapp = 'Enter an 11-digit WhatsApp number starting with 03.';
    if (includeProfessional && role === 'lawyer') {
      if (!barCouncil) next.barCouncil = 'Select your Bar Council.';
      if (!isValidLicenseNumber(licenseNumber)) next.licenseNumber = 'Enter your enrollment or license number using digits only.';
      if (!city) next.city = 'Select your primary practice city.';
      if (!selectedSpecs.length) next.specialization = 'Select at least one practice area.';
    }
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return false;
    }
    return true;
  };

  const { setUser } = useAuthStore();
  const { addToast } = useUiStore();

  const toggleSpec = (spec: PracticeArea) => {
    if (selectedSpecs.includes(spec)) {
      setSelectedSpecs(selectedSpecs.filter(s => s !== spec));
    } else {
      if (selectedSpecs.length < 5) {
        setSelectedSpecs([...selectedSpecs, spec]);
      } else {
        addToast('You can select up to 5 legal practice areas.', 'info');
      }
    }
  };

  const validatePassword = (pass: string) => {
    if (pass.length < 8) return 'Password must be at least 8 characters long.';
    if (!/[A-Z]/.test(pass)) return 'Password must contain at least one uppercase letter.';
    if (!/[a-z]/.test(pass)) return 'Password must contain at least one lowercase letter.';
    if (!/[0-9]/.test(pass)) return 'Password must contain at least one number.';
    return null;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === 'lawyer' && step === 0) {
      if (validate(true, false)) { setStep(1); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      return;
    }
    if (!validate(role !== 'lawyer', true)) return;
    if (!termsAccepted) {
      setErrors(current => ({ ...current, termsAccepted: 'You must accept the Terms and Conditions to create an account.' }));
      requestAnimationFrame(() => document.getElementById('termsAccepted')?.focus());
      return;
    }
    if (method === 'google') { await handleGoogleSignUp(); return; }

    setLoading(true);
    try {
      const profile = await registerUser(
        email,
        password,
        role,
        displayName,
        city,
        role === 'lawyer' ? selectedSpecs : undefined,
        { phone: phone.trim(), whatsapp: whatsapp.trim(), termsAcceptedAt: Date.now(), termsVersion: TERMS_VERSION, ...(role === 'lawyer' ? { barCouncil: barCouncil.trim(), licenseNumber: licenseNumber.trim() } : {}) }
      );
      useUiStore.getState().setActiveTab(role === 'lawyer' ? 'feed' : 'cases');
      setUser(profile);
      addToast(`Account created! Welcome to Haqooq, ${displayName}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Registration could not be completed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true);
    try {
      const profile = await signInWithGoogle(
        role,
        true,
        { city, specialization: role === 'lawyer' ? selectedSpecs : [], phone: phone.trim(), whatsapp: whatsapp.trim(), termsAcceptedAt: Date.now(), termsVersion: TERMS_VERSION, ...(role === 'lawyer' ? { barCouncil: barCouncil.trim(), licenseNumber: licenseNumber.trim() } : {}) }
      );
      useUiStore.getState().setActiveTab(profile.role === 'lawyer' ? 'feed' : 'cases');
      setUser(profile);
      addToast(`Account registered with Google as ${profile.displayName}!`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Google registration was interrupted.', 'error');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full py-8 sm:py-12 px-4 sm:px-6 flex flex-col items-center justify-start bg-slate-950 bg-[radial-gradient(ellipse_at_50%_0%,#1A365D_0%,#020617_80%)] overflow-y-auto">
      <div className="w-full max-w-lg bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-100 my-auto flex flex-col gap-6">
        {onBackToLanding && (
          <button
            type="button"
            onClick={onBackToLanding}
            className="mx-auto flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 hover:text-[#1A365D] transition-colors cursor-pointer"
          >
            <ArrowLeft size={14} /> Back to home
          </button>
        )}
        {/* Brand header */}
        <div className="text-center flex flex-col items-center gap-2">
          <div className="w-14 h-14 rounded-2xl bg-[#1A365D] inline-flex items-center justify-center text-[#C5A880] shadow-md ring-4 ring-blue-50/50">
            <Scale size={30} />
          </div>
          <div>
            <h1 className="text-2xl font-black text-[#1A365D] tracking-tight">
              Create Your Account
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Find legal help or connect with clients across Pakistan.
            </p>
          </div>
        </div>

        {/* Role Selector */}
        <div className="flex flex-col gap-2 w-full">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 select-none">
            I am joining as:
          </label>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 w-full">
            <button
              type="button"
              aria-pressed={role === 'client'}
              onClick={() => { setRole('client'); setStep(0); setErrors({}); }}
              className={`flex flex-col items-center justify-center gap-1.5 px-2.5 py-3 sm:px-4 sm:py-4 rounded-2xl border-2 transition-all cursor-pointer text-center min-h-[96px] min-w-0 ${
                role === 'client'
                  ? 'border-[#1A365D] bg-blue-50/70 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <User size={22} className={`shrink-0 ${role === 'client' ? 'text-[#1A365D]' : 'text-slate-400'}`} />
              <div className={`font-bold text-xs sm:text-sm leading-tight break-words ${role === 'client' ? 'text-[#1A365D]' : 'text-slate-800'}`}>
                Client
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 leading-tight">
                Looking for legal help
              </div>
            </button>

            <button
              type="button"
              aria-pressed={role === 'lawyer'}
              onClick={() => { setRole('lawyer'); setStep(0); setErrors({}); }}
              className={`flex flex-col items-center justify-center gap-1.5 px-2.5 py-3 sm:px-4 sm:py-4 rounded-2xl border-2 transition-all cursor-pointer text-center min-h-[96px] min-w-0 ${
                role === 'lawyer'
                  ? 'border-[#C5A880] bg-amber-50/50 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <Briefcase size={22} className={`shrink-0 ${role === 'lawyer' ? 'text-[#8C6D3B]' : 'text-slate-400'}`} />
              <div className={`font-bold text-xs sm:text-sm leading-tight break-words ${role === 'lawyer' ? 'text-[#8C6D3B]' : 'text-slate-800'}`}>
                Lawyer
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 leading-tight">
                Practice law and connect with clients
              </div>
            </button>
          </div>
        </div>

        <form onSubmit={handleRegister} noValidate className="flex flex-col gap-4 w-full">
          {role === 'lawyer' && (
            <p className="text-sm font-semibold text-slate-600" aria-live="polite">
              {step === 0 ? 'Step 1 of 2 ? Account and contact' : 'Step 2 of 2 ? Professional details'}
            </p>
          )}
          {(role !== 'lawyer' || step === 0) && (
            <>
              <fieldset className="flex flex-col gap-3">
                <legend className="text-base font-bold text-slate-900 mb-2">Account details</legend>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" aria-pressed={method === 'email'} onClick={() => { setMethod('email'); setErrors({}); }} className={`rounded-xl border p-3 text-sm font-semibold ${method === 'email' ? 'border-[#1A365D] bg-blue-50 text-[#1A365D]' : 'border-slate-200'}`}>Email</button>
                  <button type="button" aria-pressed={method === 'google'} onClick={() => { setMethod('google'); setErrors({}); }} className={`rounded-xl border p-3 text-sm font-semibold ${method === 'google' ? 'border-[#1A365D] bg-blue-50 text-[#1A365D]' : 'border-slate-200'}`}>Google</button>
                </div>
                {method === 'email' ? <>
                  <Input id="displayName" label="Full legal name" value={displayName} onChange={e => setDisplayName(e.target.value)} autoComplete="name" error={errors.displayName} />
                  <Input id="email" label="Email address" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" error={errors.email} />
                  <Input id="password" label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" error={errors.password} helperText="At least 8 characters, including uppercase, lowercase and a number." />
                  <Input id="confirmPassword" label="Re-type password" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" error={errors.confirmPassword} />
                </> : <p className="text-sm text-slate-600">You will choose your Google account after entering your details.</p>}
              </fieldset>
              <fieldset className="flex flex-col gap-3 border-t border-slate-200 pt-4">
                <legend className="text-base font-bold text-slate-900">Contact details</legend>
                <Input id="phone" label="Phone number" type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="03XXXXXXXXX" autoComplete="tel" error={errors.phone} helperText="Enter 11 digits starting with 03." />
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={sameNumber} onChange={e => setSameNumber(e.target.checked)} /> WhatsApp number is the same as my phone
                </label>
                <Input id="whatsapp" label="WhatsApp number" type="tel" value={whatsapp} onChange={e => setWhatsapp(e.target.value)} disabled={sameNumber} placeholder="03XXXXXXXXX" error={errors.whatsapp} />
              </fieldset>
            </>
          )}
          {(role !== 'lawyer' || step === 1) && <>
            {role === 'lawyer' && <>
              <h2 className="text-base font-bold text-slate-900">Professional details</h2>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="barCouncil" className="text-xs font-semibold uppercase tracking-wider text-slate-700">Bar Council</label>
                <select id="barCouncil" value={barCouncil} onChange={e => setBarCouncil(e.target.value)} aria-invalid={Boolean(errors.barCouncil)} aria-describedby={errors.barCouncil ? 'barCouncil-error' : undefined} className="w-full h-11 px-3.5 bg-white border border-slate-200 rounded-xl text-slate-900 text-sm focus:border-[#1A365D] focus:ring-3 focus:ring-[#1A365D]/10 outline-none">
                  <option value="">Select your Bar Council</option>
                  {BAR_COUNCILS.map(council => <option key={council} value={council}>{council}</option>)}
                </select>
                {errors.barCouncil && <p id="barCouncil-error" role="alert" className="text-xs text-rose-600">{errors.barCouncil}</p>}
              </div>
              <Input id="licenseNumber" label="Enrollment / license number" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={100} value={licenseNumber} onChange={e => setLicenseNumber(e.target.value.replace(/[^0-9]/g, ''))} error={errors.licenseNumber} helperText="Digits only" />
            </>}
        {/* City Selection */}
          <div className="flex flex-col gap-1.5 w-full">
            <label htmlFor="city" className="text-xs font-semibold uppercase tracking-wider text-slate-700 select-none">
              {role === 'lawyer' ? 'Primary Practice City' : 'City (optional)'}
            </label>
            <div className="relative flex items-center w-full">
              <div className="absolute inset-y-0 left-0 w-11 flex items-center justify-center pointer-events-none text-slate-400 z-10">
                <MapPin size={16} />
              </div>
              <select
                id="city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                aria-invalid={Boolean(errors.city)}
                className="w-full h-11 pl-11 pr-10 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-slate-900 text-sm font-medium focus:bg-white focus:border-[#1A365D] focus:ring-3 focus:ring-[#1A365D]/10 transition-all outline-none shadow-xs appearance-none cursor-pointer"
              >
                <option value="">
                  {role === 'lawyer' ? 'Select your practice city' : 'Choose a city'}
                </option>
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <div className="absolute inset-y-0 right-0 w-10 flex items-center justify-center pointer-events-none text-slate-400 z-10">
                <ChevronDown size={16} />
              </div>
            </div>
          </div>

          {errors.city && <p className="text-xs text-rose-600" role="alert">{errors.city}</p>}
          {/* Lawyer Practice Areas Multi-Select */}
          {role === 'lawyer' && (
            <div className="flex flex-col gap-2 pt-1 w-full">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 select-none">
                  Practice Areas (Select 1 to 5)
                </label>
                <span className="text-[11px] text-slate-400 font-medium">
                  {selectedSpecs.length}/5 selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2 w-full">
                {CANONICAL_PRACTICE_AREAS.map((spec) => {
                  const isSelected = selectedSpecs.includes(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      id={spec === CANONICAL_PRACTICE_AREAS[0] ? 'specialization' : undefined}
                      aria-pressed={isSelected}
                      onClick={() => toggleSpec(spec)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 border max-w-full ${
                        isSelected
                          ? 'bg-[#1A365D] text-white border-[#1A365D] shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {isSelected ? (
                        <CheckCircle2 size={13} className="shrink-0 text-[#C5A880]" />
                      ) : (
                        <div className="w-3 h-3 rounded-full border border-slate-300 shrink-0" />
                      )}
                      <span className="truncate">{spec}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {errors.specialization && <p className="text-xs text-rose-600" role="alert">{errors.specialization}</p>}
          {role === 'lawyer' && (
            <p className="text-xs leading-relaxed text-slate-500">
              After signup, upload your Bar Council license or enrollment certificate for review.
              Lawyer accounts remain pending until credentials are approved.
            </p>
          )}

          </>}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-start gap-2.5 text-sm text-slate-700">
              <input
                id="termsAccepted"
                type="checkbox"
                aria-label="I agree to the Terms and Conditions and Privacy Policy"
                checked={termsAccepted}
                onChange={event => {
                  setTermsAccepted(event.target.checked);
                  if (event.target.checked) setErrors(current => { const { termsAccepted: _removed, ...rest } = current; return rest; });
                }}
                aria-invalid={Boolean(errors.termsAccepted)}
                aria-describedby={errors.termsAccepted ? 'termsAccepted-error' : undefined}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1A365D]"
              />
              <p>I have read and agree to Haqooq&apos;s <button type="button" onClick={() => setTermsOpen(true)} className="font-semibold text-[#1A365D] underline underline-offset-2">Terms and Conditions</button> and <a href="https://admin.haqooq.online/privacy" target="_blank" rel="noreferrer" className="font-semibold text-[#1A365D] underline underline-offset-2">Privacy Policy</a>.</p>
            </div>
            {errors.termsAccepted && <p id="termsAccepted-error" role="alert" className="mt-2 text-xs text-rose-600">{errors.termsAccepted}</p>}
          </div>
          <div className="pt-2 flex flex-col gap-2">
            {role === 'lawyer' && step === 1 && <button type="button" onClick={() => { setStep(0); setErrors({}); }} className="text-sm font-semibold text-[#1A365D]">Back to account details</button>}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading || googleLoading}
              fullWidth
            >
              {role === 'lawyer' && step === 0 ? 'Continue' : method === 'google' ? 'Continue with Google' : 'Create account'}
            </Button>
          </div>
        </form>

        {termsOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3" onMouseDown={event => { if (event.target === event.currentTarget) setTermsOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="terms-title" className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div><h2 id="terms-title" className="text-lg font-bold text-[#1A365D]">Terms and Conditions</h2><p className="mt-0.5 text-xs text-slate-500">Effective 16 December 2026 · Version {TERMS_VERSION}</p></div>
              <button type="button" aria-label="Close Terms and Conditions" onClick={() => setTermsOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </header>
            <div className="max-h-[65vh] space-y-4 overflow-y-auto px-5 py-4 text-sm leading-relaxed text-slate-700">
              <p>These Terms apply when you create or use a Haqooq account. By selecting the acceptance box and creating an account, you agree to follow them. If you do not agree, do not create an account.</p>
              <section><h3 className="font-bold text-slate-900">1. Haqooq&apos;s role</h3><p>Haqooq helps clients find lawyers and supports case enquiries, proposals, communication and case updates. Haqooq is a technology platform, not a law firm, and does not provide legal advice or guarantee a particular result. Clients and lawyers make their own decisions about representation and fees.</p></section>
              <section><h3 className="font-bold text-slate-900">2. Account information</h3><p>Provide accurate information, keep your sign-in details secure and use only your own account. Tell us if your contact details change or you suspect someone has accessed your account without permission.</p></section>
              <section><h3 className="font-bold text-slate-900">3. Lawyer accounts</h3><p>Lawyers must provide accurate Bar Council and license information and current supporting documents when asked. Haqooq may review credentials and restrict marketplace access while an application is pending, rejected or under review. Verification is a platform review and is not a guarantee of ongoing license status or legal work quality.</p></section>
              <section><h3 className="font-bold text-slate-900">4. Safe and lawful use</h3><p>Do not post false, unlawful, misleading, abusive or private information you are not entitled to share. Do not harass, threaten, impersonate, spam, manipulate reviews or misuse another person&apos;s case information. You are responsible for the content and documents you submit.</p></section>
              <section><h3 className="font-bold text-slate-900">5. Cases, proposals and credits</h3><p>Clients should provide a truthful case summary and avoid sharing unnecessary sensitive details. Lawyers should submit genuine proposals relevant to the case. Credits are platform units used for eligible actions such as submitting bids; they are not cash and cannot be transferred. If a case is removed as spam, Haqooq will return one credit for each affected bid. Other refunds are handled according to the applicable purchase terms and support review.</p></section>
              <section><h3 className="font-bold text-slate-900">6. Reports and account restrictions</h3><p>Users may report suspected misuse. Haqooq may review reports, remove content or suspend accounts where needed to protect users or comply with law. We will provide an account notice where appropriate. Contact support to ask about a restriction or request a review.</p></section>
              <section><h3 className="font-bold text-slate-900">7. Privacy and service availability</h3><p>Our <a href="https://admin.haqooq.online/privacy" target="_blank" rel="noreferrer" className="font-semibold text-[#1A365D] underline">Privacy Policy</a> explains how account and case information is handled. We work to keep Haqooq available and secure but cannot promise uninterrupted access; features may change or be temporarily unavailable for maintenance or safety reasons.</p></section>
              <section><h3 className="font-bold text-slate-900">8. Changes and contact</h3><p>We may update these Terms as the service changes. For material changes, we will provide notice in the app or ask you to accept the updated Terms. For help, contact Haqooq at {/** Keep contact details consistent with in-app support. */} <a href="tel:03139330041" className="font-semibold text-[#1A365D]">03139330041</a> or <a href="mailto:imujahidafridi@gmail.com" className="font-semibold text-[#1A365D]">imujahidafridi@gmail.com</a>.</p></section>
            </div>
            <footer className="flex justify-end border-t border-slate-200 p-4"><Button type="button" onClick={() => setTermsOpen(false)}>Close</Button></footer>
          </section>
        </div>}

        <div className="text-center text-xs sm:text-sm text-slate-500 pt-2 border-t border-slate-100">
          Already have an account?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="font-bold text-[#1A365D] hover:underline cursor-pointer ml-1"
          >
            Sign In
          </button>
        </div>
      </div>
    </div>
  );
};
