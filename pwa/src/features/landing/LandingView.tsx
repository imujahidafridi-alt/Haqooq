import React, { useEffect, useRef, useState } from 'react';
import {
  Scale,
  ShieldCheck,
  Gavel,
  MessagesSquare,
  MapPin,
  Search,
  FileText,
  Coins,
  ArrowRight,
  CheckCircle2,
  Landmark,
  Lock,
  Sparkles,
  Briefcase,
  User,
  PhoneCall,
  Mail,
  ChevronRight,
  BadgeCheck,
  Clock,
  Menu,
  X,
} from 'lucide-react';
import { SUPPORT_CONFIG } from '../../constants/supportConfig';
import { UserRole } from '../../types/models';

interface Props {
  onLogin: () => void;
  onRegister: (role?: UserRole) => void;
}

const BrandMark: React.FC = () => (
  <div className="flex items-center gap-2.5">
    <div className="relative h-9 w-9 rounded-xl bg-[#1A365D] border border-white/10 flex items-center justify-center shadow-md">
      <img
        src="/logo.png"
        alt="Haqooq"
        className="h-7 w-7 rounded-lg object-contain"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
          const fallback = e.currentTarget.parentElement?.querySelector('.fallback-mark');
          if (fallback) (fallback as HTMLElement).style.display = 'flex';
        }}
      />
      <span className="fallback-mark hidden absolute inset-0 items-center justify-center text-[#C5A880]">
        <Scale size={20} />
      </span>
    </div>
    <div className="leading-none">
      <span className="text-lg font-black tracking-tight text-white">Haqooq</span>
      <span className="ml-1.5 align-middle text-[9px] font-bold uppercase tracking-widest text-[#C5A880] bg-white/10 border border-[#C5A880]/30 px-1.5 py-0.5 rounded max-[380px]:hidden">
        Legal
      </span>
    </div>
  </div>
);

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#1A365D] bg-blue-50 px-3 py-1 rounded-full">
    <Sparkles size={13} />
    {children}
  </span>
);

const LANDING_NAV_ITEMS = [
  { id: 'problem', label: 'Why Haqooq' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'features', label: 'Features' },
  { id: 'trust', label: 'Trust & Safety' },
] as const;

export const LandingView: React.FC<Props> = ({ onLogin, onRegister }) => {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  const scrollTo = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
    setIsMobileNavOpen(false);
  };

  useEffect(() => {
    if (!isMobileNavOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileNavOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileNavOpen]);

  return (
    <div className="min-h-screen w-full bg-white text-slate-900">
      {/* ================= NAV ================= */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0B1526]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            aria-label="Haqooq home"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A880] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1526]"
          >
            <BrandMark />
          </button>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 lg:flex">
            {LANDING_NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className="rounded-md transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A880] focus-visible:ring-offset-4 focus-visible:ring-offset-[#0B1526] cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onLogin}
              className="min-h-11 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A880] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1526] cursor-pointer max-[380px]:px-2 max-[380px]:text-xs"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onRegister('client')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#C5A880] px-3.5 py-2 text-sm font-bold text-[#0B1526] shadow-sm transition-all hover:bg-[#d4bb98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1526] active:scale-[0.99] cursor-pointer max-[380px]:gap-1 max-[380px]:px-2.5 max-[380px]:text-xs"
            >
              <span className="max-[380px]:hidden">Get Started</span>
              <span className="hidden max-[380px]:inline">Join</span>
              <ArrowRight size={15} />
            </button>
            <button
              ref={mobileMenuButtonRef}
              type="button"
              aria-label={isMobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isMobileNavOpen}
              aria-controls={isMobileNavOpen ? 'landing-mobile-nav' : undefined}
              onClick={() => setIsMobileNavOpen((open) => !open)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/15 text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A880] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1526] lg:hidden"
            >
              {isMobileNavOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {isMobileNavOpen && (
          <nav
            id="landing-mobile-nav"
            aria-label="Landing page sections"
            className="absolute inset-x-0 top-full border-t border-white/10 bg-[#0B1526] px-4 py-3 shadow-xl lg:hidden"
          >
            <div className="mx-auto max-w-7xl space-y-1">
              {LANDING_NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollTo(item.id)}
                  className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A880] cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden bg-[#0B1526] text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_-10%,#1A365D_0%,transparent_55%),radial-gradient(ellipse_at_90%_0%,#1A365D_0%,transparent_45%)]" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              'linear-gradient(#ffffff 1px, transparent 1px), linear-gradient(90deg, #ffffff 1px, transparent 1px)',
            backgroundSize: '52px 52px',
          }}
        />
        <div className="pointer-events-none absolute -top-24 right-0 h-96 w-96 rounded-full bg-[#C5A880]/20 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-20 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
          {/* Copy */}
          <div className="animate-fade-in">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C5A880]/30 bg-white/5 px-3.5 py-1.5 text-[11px] font-semibold text-[#E7D9BE]">
              <BadgeCheck size={14} className="text-[#C5A880]" />
              Pakistan&apos;s Bar Council–verified legal marketplace
            </div>

            <h1 className="mt-6 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Legal help you can{' '}
              <span className="bg-gradient-to-r from-[#C5A880] to-[#E9D9BA] bg-clip-text text-transparent">trust</span>
              {' '}— without the guesswork.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Haqooq connects citizens with verified advocates across Pakistan. Post your legal matter,
              compare transparent proposals, and manage your case in one secure workspace.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => onRegister('client')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C5A880] px-6 py-3.5 text-sm font-bold text-[#0B1526] shadow-lg shadow-black/20 transition-all hover:bg-[#d4bb98] active:scale-[0.99] cursor-pointer"
              >
                Post your legal matter
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                onClick={() => onRegister('lawyer')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition-all hover:bg-white/10 cursor-pointer"
              >
                <Briefcase size={17} className="text-[#C5A880]" />
                I&apos;m an advocate
              </button>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-slate-400">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={15} className="text-emerald-400" /> Bar Council verification</span>
              <span className="inline-flex items-center gap-1.5"><Lock size={15} className="text-[#C5A880]" /> Private case workspace</span>
              <span className="inline-flex items-center gap-1.5"><Landmark size={15} className="text-sky-400" /> Built for Pakistan</span>
            </div>
          </div>

          {/* Product preview */}
          <div className="hidden animate-fade-in lg:block lg:justify-self-end">
            <div className="relative mx-auto w-full max-w-md">
              <div className="absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-[#C5A880]/30 via-transparent to-sky-500/10 blur-xl" />
              <div className="relative rounded-3xl border border-white/10 bg-white/[0.06] p-3 shadow-2xl backdrop-blur-sm">
                <div className="rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Sample matter · Property / Real Estate Law</div>
                      <div className="mt-1 text-base font-bold leading-snug text-[#1A365D]">Commercial lease dispute — Lahore</div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">Example</span>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-slate-500">Example budget</span>
                    <span className="font-bold text-slate-800">PKR 45,000</span>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                      <span>Example proposals</span>
                      <span>Compare fees &amp; fit</span>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1A365D] text-xs font-bold text-white">AK</div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-slate-800">Adv. Ayesha Khan</span>
                            <BadgeCheck size={14} className="shrink-0 text-emerald-600" />
                          </div>
                          <div className="text-[11px] text-slate-500">Property &amp; Civil Law</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-[#1A365D]">PKR 38,000</div>
                          <div className="text-[10px] text-slate-400">Proposal</div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-3 opacity-80">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#C5A880] text-xs font-bold text-[#0B1526]">MR</div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-slate-800">Adv. Muhammad Raza</span>
                            <BadgeCheck size={14} className="shrink-0 text-emerald-600" />
                          </div>
                          <div className="text-[11px] text-slate-500">Real Estate Law</div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-[#1A365D]">PKR 42,500</div>
                          <div className="text-[10px] text-slate-400">Proposal</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <button type="button" className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A365D] py-2.5 text-xs font-bold text-white">
                    Compare &amp; hire <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              {/* Floating trust chip */}
              <div className="absolute -bottom-5 -left-4 hidden items-center gap-2 rounded-2xl border border-white/10 bg-[#0F1F38]/95 px-3.5 py-2.5 shadow-xl backdrop-blur xl:flex">
                <ShieldCheck size={18} className="text-emerald-400" />
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Credential check</div>
                  <div className="text-xs font-semibold text-white">Bar Council verified</div>
                </div>
              </div>
              <div className="absolute -right-3 -top-4 hidden items-center gap-2 rounded-2xl border border-[#C5A880]/30 bg-[#0F1F38]/95 px-3.5 py-2.5 shadow-xl backdrop-blur xl:flex">
                <Coins size={17} className="text-[#C5A880]" />
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Fair bidding</div>
                  <div className="text-xs font-semibold text-white">1 credit per proposal</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= PILLARS STRIP ================= */}
      <div id="problem" className="scroll-mt-20 border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-slate-200 px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6">
          {[
            { icon: ShieldCheck, title: 'Verified advocates', text: 'Credentials reviewed before bidding' },
            { icon: Gavel, title: 'Transparent proposals', text: 'Compare fees and approach side by side' },
            { icon: MessagesSquare, title: 'One workspace', text: 'Chat, documents and case timeline' },
          ].map((item) => (
            <div key={item.title} className="flex items-center gap-3 py-5 sm:justify-center sm:px-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1A365D]">
                <item.icon size={19} />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">{item.title}</div>
                <div className="text-xs text-slate-500">{item.text}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ================= HOW IT WORKS ================= */}
      <section id="how-it-works" className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <SectionLabel>How it works</SectionLabel>
            <h2 className="mt-4 text-3xl font-black tracking-tight text-[#1A365D] sm:text-4xl">
              One platform. Two sides of the case.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              Whether you need legal help or you provide it, everything happens in one clear workflow.
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-2">
            {/* Clients */}
            <div className="rounded-3xl border border-slate-200 bg-gradient-to-b from-white to-slate-50 p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1A365D]">
                  <User size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#1A365D]">For clients &amp; citizens</h3>
                  <p className="text-xs text-slate-500">Get matched with the right advocate</p>
                </div>
              </div>

              <ol className="mt-6 space-y-5">
                {[
                  { title: 'Post your legal matter', text: 'Describe your issue in plain language, choose the relevant practice area, and keep your details private.' },
                  { title: 'Compare verified proposals', text: 'Review fees, practice-area fit, and each advocate’s proposed approach.' },
                  { title: 'Hire and collaborate', text: 'Chat securely, share documents and follow your case timeline in one place.' },
                ].map((step, i) => (
                  <li key={step.title} className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1A365D] text-xs font-bold text-white">{i + 1}</span>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{step.title}</div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <button
                type="button"
                onClick={() => onRegister('client')}
                className="mt-7 inline-flex items-center gap-1.5 text-sm font-bold text-[#1A365D] hover:underline cursor-pointer"
              >
                Post your first matter <ArrowRight size={15} />
              </button>
            </div>

            {/* Advocates */}
            <div className="rounded-3xl border border-[#C5A880]/40 bg-gradient-to-b from-[#FBF7F0] to-white p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#C5A880]/20 text-[#8C6D3B]">
                  <Briefcase size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#8C6D3B]">For advocates</h3>
                  <p className="text-xs text-slate-500">Reach clients who are actively hiring</p>
                </div>
              </div>

              <ol className="mt-6 space-y-5">
                {[
                  { title: 'Get Bar-verified', text: 'Submit your Bar Council credentials for review and unlock the marketplace.' },
                  { title: 'Browse real matters', text: 'See open cases matched to your city and practice areas — not cold leads.' },
                  { title: 'Bid with confidence', text: 'Spend one bidding credit to send a tailored proposal and win clients on merit.' },
                ].map((step, i) => (
                  <li key={step.title} className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C5A880] text-xs font-bold text-[#0B1526]">{i + 1}</span>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{step.title}</div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <button
                type="button"
                onClick={() => onRegister('lawyer')}
                className="mt-7 inline-flex items-center gap-1.5 text-sm font-bold text-[#8C6D3B] hover:underline cursor-pointer"
              >
                Join as an advocate <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ================= FEATURES ================= */}
      <section id="features" className="scroll-mt-20 bg-[#F8FAFC] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <SectionLabel>What you get</SectionLabel>
            <h2 className="mt-4 text-3xl font-black tracking-tight text-[#1A365D] sm:text-4xl">
              Everything a modern legal marketplace needs
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              Purpose-built for the way legal work actually happens in Pakistan.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: ShieldCheck, title: 'Bar Council verification', text: 'Advocate credentials are reviewed before bidding access is granted.' },
              { icon: Gavel, title: 'Transparent bidding', text: 'Clients compare proposal fees and approach; advocates compete on merit.' },
              { icon: MessagesSquare, title: 'Real-time messaging', text: 'Secure, in-app chat keeps every conversation attached to the case.' },
              { icon: Search, title: 'Find relevant counsel', text: 'Browse verified advocates by city and legal practice area.' },
              { icon: FileText, title: 'Case timeline', text: 'Track milestones, hearings and updates with a shared case history.' },
              { icon: Coins, title: 'Bidding credits', text: 'A fair credit system prevents spam and keeps proposals serious.' },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:border-[#1A365D]/30 hover:shadow-md">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1A365D]">
                  <item.icon size={21} />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= TRUST ================= */}
      <section id="trust" className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <SectionLabel>Trust &amp; safety</SectionLabel>
            <h2 className="mt-4 text-3xl font-black tracking-tight text-[#1A365D] sm:text-4xl">
              Built around verification, not advertising
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              Haqooq is a marketplace, not a directory. Every advocate is reviewed before they can bid,
              and every transaction is designed to be accountable.
            </p>

            <div className="mt-7 space-y-4">
              {[
                { icon: BadgeCheck, title: 'Credential review before bidding', text: 'Advocates submit Bar Council credentials; unverified profiles cannot send proposals.' },
                { icon: Lock, title: 'Private, role-based workspace', text: 'Clients and advocates only see the cases, chats and documents they are part of.' },
                { icon: Clock, title: 'Accountable, atomic records', text: 'Proposals and bidding credits are processed server-side so balances always match reality.' },
              ].map((item) => (
                <div key={item.title} className="flex gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                    <item.icon size={18} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{item.title}</div>
                    <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-3xl bg-[#0B1526] p-8 text-white shadow-2xl">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#C5A880]/20 blur-3xl" />
            <div className="relative">
              <div className="flex items-center gap-2 text-[#C5A880]">
                <Landmark size={20} />
                <span className="text-xs font-bold uppercase tracking-widest">Haqooq standard</span>
              </div>
              <h3 className="mt-4 text-2xl font-black leading-snug">
                The right advocate.<br />A fair fee.<br />One clear record.
              </h3>
              <div className="mt-6 space-y-3 text-sm text-slate-300">
                {[
                  'Verified advocates only',
                  'Transparent, comparable proposals',
                  'Secure messaging and case history',
                  'Server-authoritative bidding credits',
                ].map((line) => (
                  <div key={line} className="flex items-center gap-2.5">
                    <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
                    {line}
                  </div>
                ))}
              </div>
              <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-4 text-xs leading-relaxed text-slate-300">
                Haqooq connects clients and advocates. It does not itself provide legal advice or
                replace professional judgement.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= FINAL CTA ================= */}
      <section className="bg-[#F8FAFC] pb-16 pt-4 sm:pb-20 lg:pb-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1A365D] to-[#0B1526] px-6 py-12 text-center shadow-2xl sm:px-12 sm:py-16">
            <div className="pointer-events-none absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                Ready to get legal help you can trust?
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                Join Haqooq as a client to post your first matter, or as an advocate to reach clients
                who are actively hiring.
              </p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => onRegister('client')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C5A880] px-6 py-3.5 text-sm font-bold text-[#0B1526] shadow-lg transition-all hover:bg-[#d4bb98] active:scale-[0.99] cursor-pointer"
                >
                  Create a client account <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => onRegister('lawyer')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition-all hover:bg-white/10 cursor-pointer"
                >
                  <Briefcase size={16} className="text-[#C5A880]" /> Join as an advocate
                </button>
              </div>
              <p className="mt-5 text-xs text-slate-400">
                Already have an account?{' '}
                <button type="button" onClick={onLogin} className="font-bold text-[#C5A880] hover:underline cursor-pointer">Sign in</button>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= FOOTER ================= */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1A365D] text-[#C5A880]">
                  <Scale size={19} />
                </div>
                <span className="text-lg font-black tracking-tight text-[#1A365D]">Haqooq</span>
              </div>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-slate-600">
                Pakistan&apos;s verified legal marketplace — connecting citizens with trusted advocates
                through transparent proposals and a secure workspace.
              </p>
            </div>

            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Platform</div>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {LANDING_NAV_ITEMS.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => scrollTo(item.id)} className="hover:text-[#1A365D] cursor-pointer">
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Get started</div>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li><button type="button" onClick={() => onRegister('client')} className="hover:text-[#1A365D] cursor-pointer">For clients</button></li>
                <li><button type="button" onClick={() => onRegister('lawyer')} className="hover:text-[#1A365D] cursor-pointer">For advocates</button></li>
                <li><button type="button" onClick={onLogin} className="hover:text-[#1A365D] cursor-pointer">Sign in</button></li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Support</div>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <a href={`tel:${SUPPORT_CONFIG.phone}`} className="inline-flex items-center gap-2 hover:text-[#1A365D]">
                    <PhoneCall size={14} /> {SUPPORT_CONFIG.phone}
                  </a>
                </li>
                <li>
                  <a href={`mailto:${SUPPORT_CONFIG.email}`} className="inline-flex items-center gap-2 hover:text-[#1A365D] break-all">
                    <Mail size={14} /> {SUPPORT_CONFIG.email}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} Haqooq. All rights reserved.</span>
            <span>Haqooq is a legal marketplace, not a law firm. It does not provide legal advice.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
