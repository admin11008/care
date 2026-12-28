import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, Sparkles, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'care_install_dismissed_at';

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
  );
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneMode());
  const [showPopup, setShowPopup] = useState<boolean>(false);
  const [showManualGuide, setShowManualGuide] = useState<boolean>(false);
  const ios = isIosDevice();

  useEffect(() => {
    if (isStandaloneMode()) {
      setInstalled(true);
      return;
    }

    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    const recentlyDismissed = Date.now() - dismissedAt < 1000 * 60 * 60 * 12; // 12 hours

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!recentlyDismissed) {
        setShowPopup(true);
      }
    };

    const handleAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowPopup(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Show gentle popup on mobile / iOS after 2.5s if not already installed
    const timer = window.setTimeout(() => {
      if (!isStandaloneMode() && !recentlyDismissed) {
        const isMobile = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
        if (isMobile || ios) {
          setShowPopup(true);
        }
      }
    }, 2500);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.clearTimeout(timer);
    };
  }, [ios]);

  const triggerInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
        setShowPopup(false);
      }
      setDeferredPrompt(null);
      return;
    }
    // Fallback guide for iOS Safari or browsers where native prompt isn't fired yet
    setShowManualGuide(true);
    setShowPopup(true);
  };

  const dismissPopup = () => {
    setShowPopup(false);
    setShowManualGuide(false);
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  };

  return {
    installed,
    canInstall: !installed,
    hasNativePrompt: Boolean(deferredPrompt),
    ios,
    showPopup,
    showManualGuide,
    openPopup: () => setShowPopup(true),
    triggerInstall,
    dismissPopup,
  };
}

export const InstallPopup: React.FC<{
  open: boolean;
  ios: boolean;
  hasNativePrompt: boolean;
  showManualGuide: boolean;
  onInstall: () => void;
  onDismiss: () => void;
}> = ({ open, ios, hasNativePrompt, showManualGuide, onInstall, onDismiss }) => {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-x-3 bottom-20 lg:bottom-6 lg:left-auto lg:right-6 lg:max-w-sm z-[9500] animate-pop">
      <div className="rounded-3xl bg-white border-2 border-amber-400 shadow-2xl shadow-indigo-950/35 p-4 space-y-3">
        <div className="flex items-start gap-3">
          <img
            src="/icon-192.png?v=3"
            alt="Care App Icon"
            className="w-14 h-14 rounded-2xl shadow-md border-2 border-amber-400 shrink-0 object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1">
                Install Care App
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              </h3>
              <button
                type="button"
                onClick={onDismiss}
                className="p-1 rounded-lg text-slate-400 hover:bg-pink-50 hover:text-slate-600 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] font-semibold text-slate-500 mt-0.5 leading-snug">
              Add <strong>Care</strong> to your home screen for fast one-tap app access!
            </p>
          </div>
        </div>

        {ios || (showManualGuide && !hasNativePrompt) ? (
          <div className="rounded-2xl bg-purple-50/90 border border-purple-100 p-3 text-[11px] font-semibold text-slate-700 space-y-1.5">
            {ios ? (
              <>
                <p className="font-extrabold text-violet-700">Install on iPhone / iPad:</p>
                <p className="flex items-center gap-1.5">
                  1. Tap the <Share className="w-3.5 h-3.5 text-sky-600 inline" />{' '}
                  <strong>Share</strong> button in Safari
                </p>
                <p>
                  2. Tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> → <strong>Add</strong>
                </p>
              </>
            ) : (
              <>
                <p className="font-extrabold text-violet-700">Install on Phone / Chrome:</p>
                <p>
                  1. Open browser menu (<strong>⋮</strong> top-right)
                </p>
                <p>
                  2. Tap <strong>&ldquo;Install app&rdquo;</strong> or{' '}
                  <strong>&ldquo;Add to Home screen&rdquo;</strong>
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onInstall}
              className="flex-1 care-btn-primary text-white text-xs font-extrabold py-2.5 px-4 rounded-2xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Install Now
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="px-3.5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
            >
              Later
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
