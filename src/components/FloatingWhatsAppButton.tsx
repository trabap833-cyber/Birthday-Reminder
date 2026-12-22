import React, { useState } from 'react';
import { X } from 'lucide-react';

interface FloatingWhatsAppButtonProps {
  phone: string;
  creatorName: string;
  isAdmin: boolean;
  onConfigureNumber: () => void;
}

const WhatsAppLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M16.004 3.2c-7.07 0-12.8 5.73-12.8 12.8 0 2.256.588 4.46 1.706 6.404L3.09 28.8l6.582-1.726A12.74 12.74 0 0 0 16.004 28.8c7.07 0 12.8-5.73 12.8-12.8s-5.73-12.8-12.8-12.8Zm0 23.434a10.6 10.6 0 0 1-5.408-1.482l-.388-.23-3.906 1.024 1.044-3.808-.252-.392a10.585 10.585 0 0 1-1.63-5.746c0-5.872 4.776-10.648 10.648-10.648 2.844 0 5.518 1.108 7.53 3.12a10.58 10.58 0 0 1 3.118 7.528c0 5.872-4.776 10.634-10.648 10.634h-.108Zm5.844-7.968c-.32-.16-1.892-.934-2.186-1.04-.294-.106-.508-.16-.722.16-.214.32-.828 1.04-1.016 1.254-.186.214-.374.24-.694.08-.32-.16-1.352-.498-2.576-1.59-.952-.85-1.596-1.898-1.782-2.218-.186-.32-.02-.494.14-.654.144-.144.32-.374.48-.56.16-.186.214-.32.32-.534.106-.214.054-.4-.026-.56-.08-.16-.722-1.738-.988-2.38-.26-.624-.524-.54-.722-.55l-.614-.01c-.214 0-.56.08-.854.4-.294.32-1.122 1.096-1.122 2.674 0 1.578 1.148 3.102 1.308 3.316.16.214 2.26 3.45 5.476 4.838.764.33 1.362.528 1.826.676.768.244 1.466.21 2.018.128.616-.092 1.892-.774 2.16-1.52.266-.748.266-1.39.186-1.52-.08-.134-.294-.214-.614-.374Z" />
  </svg>
);

export const FloatingWhatsAppButton: React.FC<FloatingWhatsAppButtonProps> = ({
  phone,
  creatorName,
  isAdmin,
  onConfigureNumber,
}) => {
  const [showUnconfigured, setShowUnconfigured] = useState(false);

  const digits = phone.replace(/\D/g, '');
  const hasNumber = digits.length >= 7;
  const message = encodeURIComponent(`Assalam-o-Alaikum ${creatorName || ''}, I am contacting you from the Birthday Reminder app.`.trim());
  const whatsappUrl = hasNumber ? `https://wa.me/${digits}?text=${message}` : '';

  const buttonClasses =
    'fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 w-14 h-14 rounded-full bg-[#25D366] hover:bg-[#1ebe5b] active:scale-95 text-white shadow-lg shadow-emerald-950/30 flex items-center justify-center transition-all ring-2 ring-white/80 dark:ring-slate-900';

  return (
    <>
      {hasNumber ? (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Chat on WhatsApp (${phone})`}
          title={`Chat on WhatsApp`}
          className={buttonClasses}
        >
          <WhatsAppLogoIcon className="w-8 h-8" />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => setShowUnconfigured(true)}
          aria-label="WhatsApp contact"
          title="WhatsApp contact"
          className={buttonClasses}
        >
          <WhatsAppLogoIcon className="w-8 h-8" />
        </button>
      )}

      {showUnconfigured && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="WhatsApp Contact"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl text-slate-900 dark:text-slate-100 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
                  <WhatsAppLogoIcon className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold">WhatsApp Contact</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUnconfigured(false)}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAdmin
                ? 'No WhatsApp number is set yet. Add your WhatsApp number in Admin → About Page so tapping this icon opens your WhatsApp chat directly.'
                : 'The admin has not added a WhatsApp contact number yet.'}
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnconfigured(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[40px]"
              >
                Close
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setShowUnconfigured(false);
                    onConfigureNumber();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5b] text-white text-xs font-bold min-h-[40px]"
                >
                  Set Number in Admin
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
