import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '../common/Button';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const PwaInstallBanner: React.FC = () => {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone || window.matchMedia('(display-mode: standalone)').matches;
    if (standalone) return;

    let dismissed = false;
    try { dismissed = sessionStorage.getItem('haqooq_install_dismissed') === 'true'; } catch { /* Storage may be unavailable. */ }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) {
      setIsIos(true);
      if (!dismissed) setShowBanner(true);
    }

    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
      if (!dismissed) setShowBanner(true);
    };
    const handleInstalled = () => { setPrompt(null); setShowBanner(false); };
    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!prompt) return;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') setShowBanner(false);
    } catch {
      // The browser can withdraw an installation prompt; its own install menu remains available.
    } finally {
      setPrompt(null);
    }
  };

  const dismiss = () => {
    setShowBanner(false);
    try { sessionStorage.setItem('haqooq_install_dismissed', 'true'); } catch { /* Dismiss for this view. */ }
  };

  if (!showBanner) return null;
  return (
    <aside aria-label="Install Haqooq" className="relative z-50 flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white">
      <div className="flex min-w-0 items-center gap-3">
        <img src="/favicon.png" alt="" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-100">Install Haqooq</p>
          <p className="text-xs leading-5 text-slate-300">{isIos ? 'In Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown.' : 'Add Haqooq to your home screen or desktop for quick access.'}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {!isIos && prompt && <Button size="sm" variant="secondary" onClick={handleInstall} leftIcon={<Download size={14} />}>Install</Button>}
        <button type="button" onClick={dismiss} className="rounded-md p-1 text-slate-400 hover:text-white" aria-label="Dismiss installation instructions"><X size={18} /></button>
      </div>
    </aside>
  );
};
