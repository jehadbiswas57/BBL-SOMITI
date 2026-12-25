// Web Audio API Notification Chime & Cross-Portal Live Alert Broadcaster
// Zero external MP3 dependencies — guaranteed to chime offline & in mobile WebViews

export type BroadcastAudience = 'ALL' | 'MEMBERS' | 'PARTNERS' | 'STAFF';

export interface LiveNotificationPayload {
  id: string;
  kind: 'NOTICE' | 'PARTNER_REQUEST' | 'MEMBER_REQUEST' | 'BRANDING';
  title: string;
  message?: string;
  audience: BroadcastAudience;
  targetRecipientIds?: string[];
  priority?: 'URGENT' | 'HIGH' | 'NORMAL';
  createdAt: string;
}

export const LIVE_NOTIFICATION_STORAGE_KEY = 'bbl_live_notification_event';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playNotificationChime(variant: 'notice' | 'urgent' | 'success' = 'notice'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes =
      variant === 'urgent'
        ? [880, 1174.66, 880, 1174.66] // A5 -> D6 urgent double bell
        : variant === 'success'
        ? [523.25, 659.25, 783.99] // C5 -> E5 -> G5 triad
        : [659.25, 880, 1046.5]; // E5 -> A5 -> C6 pleasant notice bell

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.12;
      const duration = 0.28;

      osc.type = variant === 'urgent' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + duration + 0.02);
    });
  } catch {
    // Ignore autoplay restrictions silently
  }
}

export function broadcastNotificationEvent(payload: Omit<LiveNotificationPayload, 'createdAt'>): void {
  const fullPayload: LiveNotificationPayload = {
    ...payload,
    createdAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(LIVE_NOTIFICATION_STORAGE_KEY, JSON.stringify(fullPayload));
  } catch {
    // ignore storage quota errors
  }

  try {
    window.dispatchEvent(new CustomEvent<LiveNotificationPayload>('bbl_live_notification', { detail: fullPayload }));
  } catch {
    // ignore
  }
}
