import React, { useEffect, useState } from 'react';
import { Bell, X, Volume2, AlertTriangle } from 'lucide-react';
import { Language } from '../../types';
import {
  BroadcastAudience,
  LIVE_NOTIFICATION_STORAGE_KEY,
  LiveNotificationPayload,
  playNotificationChime,
} from '../../utils/notificationSound';

interface LiveNoticeToastProps {
  audienceFilter: BroadcastAudience[];
  recipientIds?: string[];
  onActionClick?: () => void;
  onNoticeReceived?: (payload: LiveNotificationPayload) => void;
  lang?: Language;
}

export const LiveNoticeToast: React.FC<LiveNoticeToastProps> = ({
  audienceFilter,
  recipientIds,
  onActionClick,
  onNoticeReceived,
  lang = 'bn',
}) => {
  const isBn = lang === 'bn';
  const [activeAlert, setActiveAlert] = useState<LiveNotificationPayload | null>(null);

  useEffect(() => {
    const handleEvent = (payload: LiveNotificationPayload) => {
      if (!payload || !payload.id) return;
      if (payload.kind === 'BRANDING') return;
      if (!audienceFilter.includes(payload.audience) && payload.audience !== 'ALL') return;

      const targetedIds = Array.isArray(payload.targetRecipientIds)
        ? payload.targetRecipientIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean)
        : [];
      if (targetedIds.length > 0 && !audienceFilter.includes('STAFF')) {
        const myIds = (recipientIds || []).map((id) => String(id || '').trim().toLowerCase()).filter(Boolean);
        if (myIds.length === 0 || !targetedIds.some((t) => myIds.includes(t))) {
          return;
        }
      }

      setActiveAlert(payload);
      playNotificationChime(payload.priority === 'URGENT' ? 'urgent' : 'notice');
      onNoticeReceived?.(payload);
    };

    const onCustomEvent = (e: Event) => {
      const custom = e as CustomEvent<LiveNotificationPayload>;
      if (custom.detail) {
        handleEvent(custom.detail);
      }
    };

    const onStorageEvent = (e: StorageEvent) => {
      if (e.key === LIVE_NOTIFICATION_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as LiveNotificationPayload;
          handleEvent(parsed);
        } catch {
          // ignore invalid JSON
        }
      }
    };

    window.addEventListener('bbl_live_notification', onCustomEvent);
    window.addEventListener('storage', onStorageEvent);
    return () => {
      window.removeEventListener('bbl_live_notification', onCustomEvent);
      window.removeEventListener('storage', onStorageEvent);
    };
  }, [audienceFilter, recipientIds, onNoticeReceived]);

  if (!activeAlert) return null;

  const isUrgent = activeAlert.priority === 'URGENT';

  return (
    <div className={`fixed top-4 right-4 z-[90] max-w-sm w-[calc(100vw-2rem)] animate-fadeIn print:hidden ${isBn ? 'font-bengali' : ''}`}>
      <div
        className={`rounded-2xl shadow-2xl border p-4 flex items-start gap-3 backdrop-blur-md ${
          isUrgent
            ? 'bg-rose-950/95 text-white border-rose-500/60'
            : 'bg-slate-900/95 text-white border-emerald-500/50'
        }`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 animate-bounce ${
            isUrgent ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
          }`}
        >
          {isUrgent ? <AlertTriangle className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono uppercase tracking-wider font-bold text-emerald-300 flex items-center gap-1">
              <Volume2 className="w-3 h-3" />
              <span>{isBn ? 'নতুন নোটিশ / আপডেট' : 'New Notice / Update'}</span>
            </span>
            <button
              type="button"
              onClick={() => setActiveAlert(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label={isBn ? 'বন্ধ করুন' : 'Close notification'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <h4 className="text-xs sm:text-sm font-extrabold text-white mt-0.5 line-clamp-2">
            {activeAlert.title}
          </h4>
          {activeAlert.message && (
            <p className="text-xs text-slate-300 mt-1 line-clamp-2 leading-relaxed">
              {activeAlert.message}
            </p>
          )}
          <div className="mt-2.5 flex items-center gap-2">
            {onActionClick && (
              <button
                type="button"
                onClick={() => {
                  onActionClick();
                  setActiveAlert(null);
                }}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {isBn ? 'বিস্তারিত দেখুন' : 'View Details'}
              </button>
            )}
            <button
              type="button"
              onClick={() => playNotificationChime(isUrgent ? 'urgent' : 'notice')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold cursor-pointer flex items-center gap-1"
            >
              <Volume2 className="w-3 h-3" />
              <span>{isBn ? 'শুনুন' : 'Listen'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
