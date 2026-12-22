import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isNativeAndroidRuntime } from '../lib/androidBridge';

interface AutoInstallBannerProps {
  logoSrc?: string;
}

export const AutoInstallBanner: React.FC<AutoInstallBannerProps> = ({ logoSrc }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  if (dismissed || isInstalled || isNativeAndroidRuntime()) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setDismissed(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <div
        role="region"
        aria-label="Install Birthday Reminder App"
        className="w-full bg-gradient-to-r from-violet-800 via-purple-700 to-pink-600 text-white shadow-md z-40"
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={logoSrc || '/pwa-192x192.png'}
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-white/25 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold leading-tight truncate">
                Install Birthday Reminder App
              </p>
              <p className="text-[11px] text-white/85 leading-tight truncate">
                One tap to add on your home screen
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-violet-50 text-violet-800 font-bold text-xs px-3.5 py-2 shadow-sm min-h-[36px] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Dismiss install banner"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/15"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Birthday Reminder App"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl text-slate-900 dark:text-slate-100">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Install Birthday Reminder</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Open like a native app from your home screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close instructions"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-300">
              {isIOS ? (
                <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                  <li>
                    Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                  </li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong>Add</strong> in the top-right corner.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                  <li>
                    Tap your browser menu (<strong>⋮</strong>) in Chrome.
                  </li>
                  <li>
                    Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                  <li>
                    Confirm <strong>Install</strong> to place it on your phone.
                  </li>
                </ol>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-xl bg-violet-700 hover:bg-violet-800 text-white py-3 text-sm font-semibold min-h-[44px]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
