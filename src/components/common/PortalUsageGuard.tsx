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
      if (dirtySecondsRef.current >= 15) {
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
}> = () => {
  return null;
};
