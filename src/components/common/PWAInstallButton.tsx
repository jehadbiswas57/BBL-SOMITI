import React, { useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Language } from '../../types';
import { ModalPortal } from './ModalPortal';

interface PWAInstallButtonProps {
  lang?: Language;
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang = 'bn',
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const isBn = lang === 'bn';

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm transition-all cursor-pointer font-bengali ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-1.5 text-xs'
        } ${className}`}
        title={isBn ? 'হোম স্ক্রিনে অ্যাপ ইনস্টল করুন' : 'Install App to Home Screen'}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isBn ? 'অ্যাপ ইনস্টল করুন' : 'Install App'}
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 font-bold transition-all cursor-pointer font-bengali ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs'
          } ${className}`}
          title={isBn ? 'iPhone / iPad-এ অ্যাপ ইনস্টল' : 'Install on iOS'}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span className={compact ? 'hidden sm:inline' : ''}>
            {isBn ? 'অ্যাপ ইনস্টল' : 'Install iOS'}
          </span>
        </button>

        {showIOSGuide && (
          <ModalPortal>
            <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 font-bengali">
              <div className="w-full max-w-sm rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 text-slate-900">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-slate-900">
                  {isBn ? 'iPhone / iPad-এ অ্যাপ ইনস্টল' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <p className="flex items-start gap-2">
                  <Share className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    {isBn
                      ? '১. Safari ব্রাউজারের নিচে বা উপরে থাকা Share আইকনে ট্যাপ করুন।'
                      : '1. Tap the Share button in the Safari toolbar.'}
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <PlusSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    {isBn
                      ? '২. স্ক্রল করে "Add to Home Screen" বাটনে ট্যাপ করে Add চাপুন।'
                      : '2. Scroll down and tap "Add to Home Screen", then tap Add.'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 py-2.5 text-xs font-bold text-white transition-colors cursor-pointer"
              >
                {isBn ? 'বুঝেছি' : 'Close'}
              </button>
              </div>
            </div>
          </ModalPortal>
        )}
      </>
    );
  }

  return null;
};
