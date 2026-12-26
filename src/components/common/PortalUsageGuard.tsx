import React, { useEffect, useRef, useState } from 'react';
import { Language } from '../../types';
import {
  portalUsageService,
  PortalActorRole,
  PortalUsageStatus,
  PORTAL_USAGE_UPDATED_EVENT,
} from '../../services/portalUsageService';
import { cloudSyncService } from '../../services/cloudSyncService';

export function usePortalUsageGuard(
  role: PortalActorRole,
  actorId: string,
  uid?: string | null,
  skipForAdmin = false
): PortalUsageStatus {
  const [status, setStatus] = useState<PortalUsageStatus>(() =>
    portalUsageService.evaluateUsage(role, actorId, uid || '')
  );
  const dirtySecondsRef = useRef<number>(0);

  useEffect(() => {
    if (skipForAdmin || !actorId) {
      setStatus(portalUsageService.evaluateUsage(role, actorId, uid || ''));
      return;
    }

    const initial = portalUsageService.beginPortalSession(role, actorId, uid || '');
    setStatus(initial);

    const syncFromStore = () => {
      const next = portalUsageService.evaluateUsage(role, actorId, uid || '');
      setStatus(next);
    };

    window.addEventListener(PORTAL_USAGE_UPDATED_EVENT, syncFromStore);
    window.addEventListener('storage', syncFromStore);

    const ticker = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const { status: nextStatus, shouldCheckpointCloud } =
        portalUsageService.addActiveUsageSeconds(role, actorId, 5, uid || '');
      dirtySecondsRef.current += 5;
      setStatus(nextStatus);

      if (shouldCheckpointCloud) {
        dirtySecondsRef.current = 0;
        void cloudSyncService.syncPortalUsageCheckpoint(role, actorId);
      }
    }, 5000);

    const flushCheckpointIfDirty = () => {
      if (dirtySecondsRef.current >= 60) {
        dirtySecondsRef.current = 0;
        void cloudSyncService.syncPortalUsageCheckpoint(role, actorId);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushCheckpointIfDirty();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushCheckpointIfDirty);

    return () => {
      window.clearInterval(ticker);
      window.removeEventListener(PORTAL_USAGE_UPDATED_EVENT, syncFromStore);
      window.removeEventListener('storage', syncFromStore);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushCheckpointIfDirty);
      flushCheckpointIfDirty();
    };
  }, [role, actorId, uid, skipForAdmin]);

  return status;
}

export const PortalUsageBadge: React.FC<{
  status: PortalUsageStatus;
  skip?: boolean;
}> = () => {
  return null;
};

export const PortalUsageLockScreen: React.FC<{
  status: PortalUsageStatus;
  role: PortalActorRole;
  actorName: string;
  onLogout: () => void;
  lang?: Language;
}> = ({ status, actorName, onLogout, lang = 'bn' }) => {
  const isBn = lang === 'bn';
  const bn = (n: number) =>
    String(n).replace(/\d/g, (d) => ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'][Number(d)] ?? d);

  const reasonText =
    status.lockReason === 'BLOCKED'
      ? isBn
        ? status.blockReason || 'অ্যাডমিন আপনার পোর্টাল অ্যাক্সেস সাময়িকভাবে স্থগিত করেছেন।'
        : status.blockReason || 'Your portal access has been temporarily suspended by Admin.'
      : status.lockReason === 'VISITS_EXCEEDED'
      ? isBn
        ? `ক্লাউড কোটা সুরক্ষার জন্য আজ আপনার সর্বোচ্চ ${bn(status.maxVisits)} বার লগইন সীমা পূর্ণ হয়েছে।`
        : `Daily login limit (${status.maxVisits}) reached for today to preserve cloud quota.`
      : isBn
      ? `আজকের দৈনিক ব্যবহার সীমা (${bn(Math.round(status.maxSeconds / 60))} মিনিট) পূর্ণ হয়েছে।`
      : `Daily usage limit (${Math.round(status.maxSeconds / 60)} min) reached for today.`;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-bengali">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl shadow-xl p-6 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-2xl font-bold">
          !
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">
          {isBn ? 'আজকের লগইন সীমা পূর্ণ হয়েছে' : 'Daily Access Limit Reached'}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          <span className="font-bold text-slate-800">{actorName}</span> — {reasonText}
        </p>
        <p className="text-xs text-slate-500">
          {isBn
            ? 'আগামীকাল স্বয়ংক্রিয়ভাবে সীমা রিসেট হবে অথবা জরুরি প্রয়োজনে সমিতি অফিসের সাথে যোগাযোগ করুন।'
            : 'Access resets automatically tomorrow, or contact the Somiti office for assistance.'}
        </p>
        <button
          type="button"
          onClick={onLogout}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer transition-colors"
        >
          {isBn ? 'লগইন স্ক্রিনে ফিরে যান' : 'Return to Login'}
        </button>
      </div>
    </div>
  );
};
