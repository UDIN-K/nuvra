import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome !== 'unavailable') return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Install Nuvra Studio app"
        title="Install Nuvra Studio"
        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#1A1D21] dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="hidden sm:inline">Install</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nuvra-ios-install-title"
          onClick={() => setShowIOSGuide(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-2xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-xl dark:border-zinc-800 dark:bg-[#16181B] dark:text-zinc-100"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-300/80 dark:bg-zinc-700/80 sm:hidden"
            />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="nuvra-ios-install-title"
                  className="text-sm font-semibold tracking-tight"
                >
                  Install Nuvra Studio
                </h2>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Add Nuvra Studio to your iPhone or iPad Home Screen for full-screen access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="inline-flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-700 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-5 w-5 sm:h-4 sm:w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 text-xs text-zinc-700 dark:text-zinc-300">
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <Share className="h-3.5 w-3.5" />
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Tap the <strong className="font-semibold text-zinc-900 dark:text-white">Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <PlusSquare className="h-3.5 w-3.5" />
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Scroll down and tap <strong className="font-semibold text-zinc-900 dark:text-white">Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                  3
                </span>
                <span className="pt-0.5 leading-relaxed">
                  Tap <strong className="font-semibold text-zinc-900 dark:text-white">Add</strong> in the top-right corner to finish installing.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 flex min-h-[44px] sm:min-h-0 w-full items-center justify-center rounded-xl bg-emerald-600 px-3 py-2.5 sm:py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700 active:scale-[0.99]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-3 z-50 inline-flex items-center gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 shadow-md dark:border-amber-800/80 dark:bg-amber-950/95 dark:text-amber-100"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>Offline mode — saved chats remain available</span>
    </div>
  );
};
