import { emitLocalStorageMutation } from '../utils/cloudSyncBus';

export type PortalActorRole = 'MEMBER' | 'PARTNER';

export interface PortalRoleQuotaConfig {
  enabled: boolean;
  dailyMaxMinutes: number; // 0 = unlimited
  dailyMaxVisits: number; // 0 = unlimited
  dailyMaxSyncs: number; // 0 = unlimited
  syncCooldownMinutes: number; // 0 = sync on every open/reload
  idleListenerPauseSeconds: number; // 0 = keep realtime listeners active
}

export interface PortalUserQuotaOverride {
  enabled?: boolean | null;
  dailyMaxMinutes?: number | null;
  dailyMaxVisits?: number | null;
  dailyMaxSyncs?: number | null;
  syncCooldownMinutes?: number | null;
  idleListenerPauseSeconds?: number | null;
  blocked?: boolean;
  blockReason?: string;
  bonusDateKey?: string;
  bonusMinutesToday?: number;
  bonusVisitsToday?: number;
  bonusSyncsToday?: number;
  resetDateKey?: string;
  resetAt?: string;
}

export interface PortalUsagePolicy {
  version: number;
  memberDefault: PortalRoleQuotaConfig;
  partnerDefault: PortalRoleQuotaConfig;
  memberOverrides: Record<string, PortalUserQuotaOverride>;
  partnerOverrides: Record<string, PortalUserQuotaOverride>;
  updatedAt: string;
  updatedBy: string;
}

export interface PortalUsageRecord {
  uid: string;
  role: PortalActorRole;
  actorId: string;
  dateKey: string;
  activeSeconds: number;
  visits: number;
  syncCount: number;
  lastSyncMs: number;
  lastResetStamp: string;
  updatedAt: string;
}

export interface EffectivePortalQuota {
  enabled: boolean;
  dailyMaxMinutes: number;
  dailyMaxVisits: number;
  dailyMaxSyncs: number;
  syncCooldownMinutes: number;
  idleListenerPauseSeconds: number;
  blocked: boolean;
  blockReason?: string;
  bonusMinutesToday: number;
  bonusVisitsToday: number;
  bonusSyncsToday: number;
  resetDateKey?: string;
  resetAt?: string;
  hasCustomOverride: boolean;
}

export type PortalLockReason = 'BLOCKED' | 'TIME_EXCEEDED' | 'VISITS_EXCEEDED' | null;

export interface PortalUsageStatus {
  isLocked: boolean;
  lockReason: PortalLockReason;
  syncLimitReached: boolean;
  usedSeconds: number;
  maxSeconds: number;
  remainingSeconds: number | null;
  visitsUsed: number;
  maxVisits: number;
  remainingVisits: number | null;
  syncsUsed: number;
  maxSyncs: number;
  remainingSyncs: number | null;
  syncCooldownMinutes: number;
  idleListenerPauseSeconds: number;
  blocked: boolean;
  blockReason?: string;
  dateKey: string;
  effective: EffectivePortalQuota;
}

export const PORTAL_USAGE_POLICY_STORAGE_KEY = 'bbl_portal_usage_policy_v1';
export const PORTAL_USAGE_LOG_STORAGE_KEY = 'bbl_portal_usage_log_v1';
export const PORTAL_USAGE_UPDATED_EVENT = 'bbl_portal_usage_updated';
const SESSION_VISIT_TOKEN_KEY = 'bbl_portal_visit_token_v1';

export const DEFAULT_MEMBER_QUOTA: PortalRoleQuotaConfig = {
  enabled: true,
  dailyMaxMinutes: 0,
  dailyMaxVisits: 5,
  dailyMaxSyncs: 3,
  syncCooldownMinutes: 15,
  idleListenerPauseSeconds: 60,
};

export const DEFAULT_PARTNER_QUOTA: PortalRoleQuotaConfig = {
  enabled: true,
  dailyMaxMinutes: 0,
  dailyMaxVisits: 8,
  dailyMaxSyncs: 8,
  syncCooldownMinutes: 5,
  idleListenerPauseSeconds: 90,
};

export const DEFAULT_PORTAL_USAGE_POLICY: PortalUsagePolicy = {
  version: 1,
  memberDefault: { ...DEFAULT_MEMBER_QUOTA },
  partnerDefault: { ...DEFAULT_PARTNER_QUOTA },
  memberOverrides: {},
  partnerOverrides: {},
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'System Default',
};

function clampNonNegInt(val: unknown, fallback = 0, max = 1440): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(0, Math.round(num)));
}

function sanitizeRoleConfig(raw: any, defaults: PortalRoleQuotaConfig): PortalRoleQuotaConfig {
  if (!raw || typeof raw !== 'object') return { ...defaults };
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    dailyMaxMinutes: clampNonNegInt(raw.dailyMaxMinutes, defaults.dailyMaxMinutes, 1440),
    dailyMaxVisits: clampNonNegInt(raw.dailyMaxVisits, defaults.dailyMaxVisits, 500),
    dailyMaxSyncs: clampNonNegInt(raw.dailyMaxSyncs, defaults.dailyMaxSyncs, 500),
    syncCooldownMinutes: clampNonNegInt(raw.syncCooldownMinutes, defaults.syncCooldownMinutes, 720),
    idleListenerPauseSeconds: clampNonNegInt(
      raw.idleListenerPauseSeconds,
      defaults.idleListenerPauseSeconds,
      3600
    ),
  };
}

function sanitizeOverride(raw: any): PortalUserQuotaOverride {
  if (!raw || typeof raw !== 'object') return {};
  const out: PortalUserQuotaOverride = {};
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  if (raw.dailyMaxMinutes !== null && raw.dailyMaxMinutes !== undefined && raw.dailyMaxMinutes !== '') {
    out.dailyMaxMinutes = clampNonNegInt(raw.dailyMaxMinutes, 0, 1440);
  }
  if (raw.dailyMaxVisits !== null && raw.dailyMaxVisits !== undefined && raw.dailyMaxVisits !== '') {
    out.dailyMaxVisits = clampNonNegInt(raw.dailyMaxVisits, 0, 500);
  }
  if (raw.dailyMaxSyncs !== null && raw.dailyMaxSyncs !== undefined && raw.dailyMaxSyncs !== '') {
    out.dailyMaxSyncs = clampNonNegInt(raw.dailyMaxSyncs, 0, 500);
  }
  if (raw.syncCooldownMinutes !== null && raw.syncCooldownMinutes !== undefined && raw.syncCooldownMinutes !== '') {
    out.syncCooldownMinutes = clampNonNegInt(raw.syncCooldownMinutes, 0, 720);
  }
  if (
    raw.idleListenerPauseSeconds !== null &&
    raw.idleListenerPauseSeconds !== undefined &&
    raw.idleListenerPauseSeconds !== ''
  ) {
    out.idleListenerPauseSeconds = clampNonNegInt(raw.idleListenerPauseSeconds, 0, 3600);
  }
  if (typeof raw.blocked === 'boolean') out.blocked = raw.blocked;
  if (typeof raw.blockReason === 'string' && raw.blockReason.trim()) {
    out.blockReason = raw.blockReason.trim().slice(0, 200);
  }
  if (typeof raw.bonusDateKey === 'string' && raw.bonusDateKey.trim()) {
    out.bonusDateKey = raw.bonusDateKey.trim().slice(0, 16);
  }
  if (raw.bonusMinutesToday !== undefined && raw.bonusMinutesToday !== null) {
    out.bonusMinutesToday = clampNonNegInt(raw.bonusMinutesToday, 0, 1440);
  }
  if (raw.bonusVisitsToday !== undefined && raw.bonusVisitsToday !== null) {
    out.bonusVisitsToday = clampNonNegInt(raw.bonusVisitsToday, 0, 500);
  }
  if (raw.bonusSyncsToday !== undefined && raw.bonusSyncsToday !== null) {
    out.bonusSyncsToday = clampNonNegInt(raw.bonusSyncsToday, 0, 500);
  }
  if (typeof raw.resetDateKey === 'string' && raw.resetDateKey.trim()) {
    out.resetDateKey = raw.resetDateKey.trim().slice(0, 16);
  }
  if (typeof raw.resetAt === 'string' && raw.resetAt.trim()) {
    out.resetAt = raw.resetAt.trim().slice(0, 40);
  }
  return out;
}

export function normalizePortalUsagePolicy(raw: any): PortalUsagePolicy {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_PORTAL_USAGE_POLICY,
      memberDefault: { ...DEFAULT_MEMBER_QUOTA },
      partnerDefault: { ...DEFAULT_PARTNER_QUOTA },
      memberOverrides: {},
      partnerOverrides: {},
    };
  }
  const memberOverrides: Record<string, PortalUserQuotaOverride> = {};
  if (raw.memberOverrides && typeof raw.memberOverrides === 'object') {
    for (const [k, v] of Object.entries(raw.memberOverrides)) {
      const cleanKey = String(k || '').trim();
      if (!cleanKey) continue;
      const cleanVal = sanitizeOverride(v);
      if (Object.keys(cleanVal).length > 0) {
        memberOverrides[cleanKey] = cleanVal;
      }
    }
  }
  const partnerOverrides: Record<string, PortalUserQuotaOverride> = {};
  if (raw.partnerOverrides && typeof raw.partnerOverrides === 'object') {
    for (const [k, v] of Object.entries(raw.partnerOverrides)) {
      const cleanKey = String(k || '').trim();
      if (!cleanKey) continue;
      const cleanVal = sanitizeOverride(v);
      if (Object.keys(cleanVal).length > 0) {
        partnerOverrides[cleanKey] = cleanVal;
      }
    }
  }
  return {
    version: 1,
    memberDefault: sanitizeRoleConfig(raw.memberDefault, DEFAULT_MEMBER_QUOTA),
    partnerDefault: sanitizeRoleConfig(raw.partnerDefault, DEFAULT_PARTNER_QUOTA),
    memberOverrides,
    partnerOverrides,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : 'সমিতি কর্তৃপক্ষ',
  };
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatSecondsToMinSecBn(totalSeconds: number, useBnDigits = true): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const raw =
    hrs > 0
      ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  if (!useBnDigits) return raw;
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return raw.replace(/\d/g, (d) => bnDigits[Number(d)] ?? d);
}

class PortalUsageService {
  private lastCloudCheckpointMs = new Map<string, number>();

  private emitUpdated() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PORTAL_USAGE_UPDATED_EVENT));
    }
  }

  public getPolicy(): PortalUsagePolicy {
    try {
      const raw = localStorage.getItem(PORTAL_USAGE_POLICY_STORAGE_KEY);
      if (!raw) return normalizePortalUsagePolicy(null);
      return normalizePortalUsagePolicy(JSON.parse(raw));
    } catch {
      return normalizePortalUsagePolicy(null);
    }
  }

  public savePolicy(policy: PortalUsagePolicy, updatedBy = 'সমিতি কর্তৃপক্ষ'): PortalUsagePolicy {
    const normalized = normalizePortalUsagePolicy({
      ...policy,
      updatedAt: new Date().toISOString(),
      updatedBy,
    });
    try {
      localStorage.setItem(PORTAL_USAGE_POLICY_STORAGE_KEY, JSON.stringify(normalized));
      emitLocalStorageMutation(PORTAL_USAGE_POLICY_STORAGE_KEY);
      this.emitUpdated();
    } catch (e) {
      console.warn('Failed to save portal usage policy:', e);
    }
    return normalized;
  }

  private getAllUsageMap(): Record<string, PortalUsageRecord> {
    try {
      const raw = localStorage.getItem(PORTAL_USAGE_LOG_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private saveAllUsageMap(map: Record<string, PortalUsageRecord>): void {
    try {
      localStorage.setItem(PORTAL_USAGE_LOG_STORAGE_KEY, JSON.stringify(map));
    } catch {}
  }

  private makeLogKey(role: PortalActorRole, actorId: string): string {
    return `${role}:${String(actorId || '').trim()}`;
  }

  public getEffectiveQuota(role: PortalActorRole, actorId: string): EffectivePortalQuota {
    const policy = this.getPolicy();
    const base = role === 'MEMBER' ? policy.memberDefault : policy.partnerDefault;
    const overridesMap = role === 'MEMBER' ? policy.memberOverrides : policy.partnerOverrides;
    const ov = overridesMap[String(actorId || '').trim()] || {};
    const todayKey = getTodayDateKey();

    const enabled = typeof ov.enabled === 'boolean' ? ov.enabled : base.enabled;
    const blocked = Boolean(ov.blocked);

    const hasBonusToday = ov.bonusDateKey === todayKey;
    const bonusMinutesToday = hasBonusToday ? clampNonNegInt(ov.bonusMinutesToday, 0, 1440) : 0;
    const bonusVisitsToday = hasBonusToday ? clampNonNegInt(ov.bonusVisitsToday, 0, 500) : 0;
    const bonusSyncsToday = hasBonusToday ? clampNonNegInt(ov.bonusSyncsToday, 0, 500) : 0;

    const rawMin =
      ov.dailyMaxMinutes !== null && ov.dailyMaxMinutes !== undefined
        ? ov.dailyMaxMinutes
        : base.dailyMaxMinutes;
    const rawVisits =
      ov.dailyMaxVisits !== null && ov.dailyMaxVisits !== undefined
        ? ov.dailyMaxVisits
        : base.dailyMaxVisits;
    const rawSyncs =
      ov.dailyMaxSyncs !== null && ov.dailyMaxSyncs !== undefined
        ? ov.dailyMaxSyncs
        : base.dailyMaxSyncs;
    const rawCooldown =
      ov.syncCooldownMinutes !== null && ov.syncCooldownMinutes !== undefined
        ? ov.syncCooldownMinutes
        : base.syncCooldownMinutes;
    const rawIdle =
      ov.idleListenerPauseSeconds !== null && ov.idleListenerPauseSeconds !== undefined
        ? ov.idleListenerPauseSeconds
        : base.idleListenerPauseSeconds;

    const dailyMaxMinutes = !enabled ? 0 : rawMin === 0 ? 0 : rawMin + bonusMinutesToday;
    const dailyMaxVisits = !enabled ? 0 : rawVisits === 0 ? 0 : rawVisits + bonusVisitsToday;
    const dailyMaxSyncs = !enabled ? 0 : rawSyncs === 0 ? 0 : rawSyncs + bonusSyncsToday;

    const hasCustomOverride =
      typeof ov.enabled === 'boolean' ||
      ov.dailyMaxMinutes !== undefined ||
      ov.dailyMaxVisits !== undefined ||
      ov.dailyMaxSyncs !== undefined ||
      ov.syncCooldownMinutes !== undefined ||
      blocked ||
      hasBonusToday ||
      ov.resetDateKey === todayKey;

    return {
      enabled,
      dailyMaxMinutes,
      dailyMaxVisits,
      dailyMaxSyncs,
      syncCooldownMinutes: rawCooldown,
      idleListenerPauseSeconds: rawIdle,
      blocked,
      blockReason: ov.blockReason,
      bonusMinutesToday,
      bonusVisitsToday,
      bonusSyncsToday,
      resetDateKey: ov.resetDateKey,
      resetAt: ov.resetAt,
      hasCustomOverride,
    };
  }

  public getUsageRecord(role: PortalActorRole, actorId: string, uid = ''): PortalUsageRecord {
    const cleanActorId = String(actorId || '').trim();
    const todayKey = getTodayDateKey();
    const key = this.makeLogKey(role, cleanActorId);
    const map = this.getAllUsageMap();
    const existing = map[key];
    const effective = this.getEffectiveQuota(role, cleanActorId);

    let rec: PortalUsageRecord;
    if (!existing || existing.dateKey !== todayKey) {
      rec = {
        uid: uid || existing?.uid || '',
        role,
        actorId: cleanActorId,
        dateKey: todayKey,
        activeSeconds: 0,
        visits: 0,
        syncCount: 0,
        lastSyncMs: 0,
        lastResetStamp: '',
        updatedAt: new Date().toISOString(),
      };
    } else {
      rec = {
        ...existing,
        uid: uid || existing.uid || '',
        actorId: cleanActorId,
      };
    }

    // Apply Admin daily reset once if requested for today
    if (
      effective.resetDateKey === todayKey &&
      effective.resetAt &&
      rec.lastResetStamp !== effective.resetAt
    ) {
      rec = {
        ...rec,
        activeSeconds: 0,
        visits: 0,
        syncCount: 0,
        lastSyncMs: 0,
        lastResetStamp: effective.resetAt,
        updatedAt: new Date().toISOString(),
      };
      map[key] = rec;
      this.saveAllUsageMap(map);
      this.clearTabVisitToken(role, cleanActorId);
    }

    return rec;
  }

  private saveUsageRecord(rec: PortalUsageRecord): void {
    const key = this.makeLogKey(rec.role, rec.actorId);
    const map = this.getAllUsageMap();
    map[key] = { ...rec, updatedAt: new Date().toISOString() };
    this.saveAllUsageMap(map);
  }

  public mergeRemoteUsageRecord(remote: Partial<PortalUsageRecord>): PortalUsageRecord | null {
    if (!remote?.role || !remote?.actorId) return null;
    const todayKey = getTodayDateKey();
    const local = this.getUsageRecord(remote.role, remote.actorId, remote.uid || '');
    if (remote.dateKey !== todayKey) {
      return local;
    }

    const effective = this.getEffectiveQuota(remote.role, remote.actorId);
    const activeResetStamp =
      effective.resetDateKey === todayKey && effective.resetAt ? effective.resetAt : '';

    if (activeResetStamp && remote.lastResetStamp !== activeResetStamp) {
      // Remote hasn't seen Admin's reset yet; keep local reset counters
      return local;
    }

    const merged: PortalUsageRecord = {
      uid: remote.uid || local.uid,
      role: remote.role,
      actorId: remote.actorId,
      dateKey: todayKey,
      activeSeconds: Math.max(local.activeSeconds || 0, Number(remote.activeSeconds) || 0),
      visits: Math.max(local.visits || 0, Number(remote.visits) || 0),
      syncCount: Math.max(local.syncCount || 0, Number(remote.syncCount) || 0),
      lastSyncMs: Math.max(local.lastSyncMs || 0, Number(remote.lastSyncMs) || 0),
      lastResetStamp: activeResetStamp || remote.lastResetStamp || local.lastResetStamp || '',
      updatedAt: new Date().toISOString(),
    };
    this.saveUsageRecord(merged);
    this.emitUpdated();
    return merged;
  }

  private getTabVisitToken(): string {
    try {
      return sessionStorage.getItem(SESSION_VISIT_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  }

  private setTabVisitToken(role: PortalActorRole, actorId: string): void {
    try {
      sessionStorage.setItem(SESSION_VISIT_TOKEN_KEY, `${getTodayDateKey()}:${role}:${actorId}`);
    } catch {}
  }

  private clearTabVisitToken(role: PortalActorRole, actorId: string): void {
    try {
      const cur = sessionStorage.getItem(SESSION_VISIT_TOKEN_KEY) || '';
      if (cur === `${getTodayDateKey()}:${role}:${actorId}`) {
        sessionStorage.removeItem(SESSION_VISIT_TOKEN_KEY);
      }
    } catch {}
  }

  public clearCurrentVisitSession(): void {
    try {
      sessionStorage.removeItem(SESSION_VISIT_TOKEN_KEY);
    } catch {}
  }

  public evaluateUsage(role: PortalActorRole, actorId: string, uid = ''): PortalUsageStatus {
    const rec = this.getUsageRecord(role, actorId, uid);
    const effective = this.getEffectiveQuota(role, actorId);
    const maxSeconds = effective.dailyMaxMinutes > 0 ? effective.dailyMaxMinutes * 60 : 0;
    const maxVisits = effective.dailyMaxVisits > 0 ? effective.dailyMaxVisits : 0;
    const maxSyncs = effective.dailyMaxSyncs > 0 ? effective.dailyMaxSyncs : 0;

    let lockReason: PortalLockReason = null;
    if (effective.blocked) {
      lockReason = 'BLOCKED';
    } else if (effective.enabled && maxSeconds > 0 && rec.activeSeconds >= maxSeconds) {
      lockReason = 'TIME_EXCEEDED';
    } else if (effective.enabled && maxVisits > 0 && rec.visits > maxVisits) {
      // Allow the active visit equal to maxVisits; lock on any attempt beyond maxVisits
      lockReason = 'VISITS_EXCEEDED';
    }

    const syncLimitReached = Boolean(effective.enabled && maxSyncs > 0 && rec.syncCount >= maxSyncs);

    return {
      isLocked: lockReason !== null,
      lockReason,
      syncLimitReached,
      usedSeconds: rec.activeSeconds,
      maxSeconds,
      remainingSeconds: maxSeconds > 0 ? Math.max(0, maxSeconds - rec.activeSeconds) : null,
      visitsUsed: rec.visits,
      maxVisits,
      remainingVisits: maxVisits > 0 ? Math.max(0, maxVisits - rec.visits) : null,
      syncsUsed: rec.syncCount,
      maxSyncs,
      remainingSyncs: maxSyncs > 0 ? Math.max(0, maxSyncs - rec.syncCount) : null,
      syncCooldownMinutes: effective.syncCooldownMinutes,
      idleListenerPauseSeconds: effective.idleListenerPauseSeconds,
      blocked: effective.blocked,
      blockReason: effective.blockReason,
      dateKey: rec.dateKey,
      effective,
    };
  }

  /**
   * Starts or resumes a portal session for today.
   * Counts a visit once per tab session (unless reset or user logs out and back in).
   */
  public beginPortalSession(role: PortalActorRole, actorId: string, uid = ''): PortalUsageStatus {
    const cleanActorId = String(actorId || '').trim();
    if (!cleanActorId) {
      return this.evaluateUsage(role, actorId, uid);
    }

    const rec = this.getUsageRecord(role, cleanActorId, uid);
    const effective = this.getEffectiveQuota(role, cleanActorId);
    const expectedToken = `${rec.dateKey}:${role}:${cleanActorId}`;
    const hasActiveTabToken = this.getTabVisitToken() === expectedToken;

    // Always allow already-open tab session unless visits exceeded, blocked, or time exhausted.
    if (!hasActiveTabToken) {
      const nextRec: PortalUsageRecord = {
        ...rec,
        visits: rec.visits + 1,
      };
      this.saveUsageRecord(nextRec);
      this.setTabVisitToken(role, cleanActorId);
      this.emitUpdated();
    }

    return this.evaluateUsage(role, cleanActorId, uid);
  }

  public addActiveUsageSeconds(
    role: PortalActorRole,
    actorId: string,
    deltaSeconds: number,
    uid = ''
  ): { status: PortalUsageStatus; shouldCheckpointCloud: boolean } {
    const cleanActorId = String(actorId || '').trim();
    const rec = this.getUsageRecord(role, cleanActorId, uid);
    const prevStatus = this.evaluateUsage(role, cleanActorId, uid);

    if (prevStatus.isLocked || deltaSeconds <= 0) {
      return { status: prevStatus, shouldCheckpointCloud: false };
    }

    const effective = prevStatus.effective;
    const maxSeconds = effective.dailyMaxMinutes > 0 ? effective.dailyMaxMinutes * 60 : 0;
    const nextSeconds =
      maxSeconds > 0
        ? Math.min(maxSeconds, rec.activeSeconds + Math.max(1, Math.round(deltaSeconds)))
        : rec.activeSeconds + Math.max(1, Math.round(deltaSeconds));

    const nextRec: PortalUsageRecord = {
      ...rec,
      activeSeconds: nextSeconds,
    };
    this.saveUsageRecord(nextRec);
    this.emitUpdated();

    const nextStatus = this.evaluateUsage(role, cleanActorId, uid);
    const key = this.makeLogKey(role, cleanActorId);
    const lastPush = this.lastCloudCheckpointMs.get(key) || 0;
    const nowMs = Date.now();
    // Write Firestore checkpoint at most once every 5 minutes of active use (saves write quota), or immediately when locked
    const shouldCheckpointCloud =
      Boolean(uid) &&
      ((!prevStatus.isLocked && nextStatus.isLocked) || nowMs - lastPush >= 300_000);

    if (shouldCheckpointCloud) {
      this.lastCloudCheckpointMs.set(key, nowMs);
    }

    return { status: nextStatus, shouldCheckpointCloud };
  }

  public markCloudCheckpointDone(role: PortalActorRole, actorId: string): void {
    this.lastCloudCheckpointMs.set(this.makeLogKey(role, actorId), Date.now());
  }

  public checkLoginAllowed(
    role: PortalActorRole,
    actorId: string,
    uid = ''
  ): { allowed: boolean; reason?: 'BLOCKED' | 'VISITS_EXCEEDED' | 'TIME_EXCEEDED'; message?: string; status: PortalUsageStatus } {
    const rec = this.getUsageRecord(role, actorId, uid);
    const effective = this.getEffectiveQuota(role, actorId);
    const status = this.evaluateUsage(role, actorId, uid);
    const bn = (n: number) =>
      String(n).replace(/\d/g, (d) => ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'][Number(d)] ?? d);

    if (effective.blocked) {
      return {
        allowed: false,
        reason: 'BLOCKED',
        status,
        message: effective.blockReason
          ? `আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত রয়েছে (${effective.blockReason})। অনুগ্রহ করে সমিতি অফিসের সাথে যোগাযোগ করুন।`
          : 'আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত রয়েছে। অনুগ্রহ করে সমিতি অফিসের সাথে যোগাযোগ করুন।',
      };
    }

    if (effective.enabled && effective.dailyMaxMinutes > 0 && rec.activeSeconds >= effective.dailyMaxMinutes * 60) {
      return {
        allowed: false,
        reason: 'TIME_EXCEEDED',
        status,
        message: `আজকের দৈনিক ব্যবহার সীমা (${bn(effective.dailyMaxMinutes)} মিনিট) পূর্ণ হয়েছে। আগামীকাল পুনরায় লগইন করতে পারবেন অথবা জরুরি প্রয়োজনে সমিতি অফিসে যোগাযোগ করুন।`,
      };
    }

    const expectedToken = `${rec.dateKey}:${role}:${String(actorId || '').trim()}`;
    const hasActiveTabToken = this.getTabVisitToken() === expectedToken;
    if (!hasActiveTabToken && effective.enabled && effective.dailyMaxVisits > 0 && rec.visits >= effective.dailyMaxVisits) {
      return {
        allowed: false,
        reason: 'VISITS_EXCEEDED',
        status,
        message: `ক্লাউড কোটা সুরক্ষার জন্য আজ আপনার সর্বোচ্চ ${bn(effective.dailyMaxVisits)} বার লগইন সীমা পূর্ণ হয়েছে। আগামীকাল আবার লগইন করতে পারবেন অথবা জরুরি প্রয়োজনে অ্যাডমিনের সাথে যোগাযোগ করুন।`,
      };
    }

    return { allowed: true, status };
  }

  public canPerformCloudSync(
    role: PortalActorRole,
    actorId: string,
    opts?: { force?: boolean; hasLocalCache?: boolean; uid?: string }
  ): { allowed: boolean; reason?: 'QUOTA_LOCKED' | 'COOLDOWN_USE_CACHE' | 'SYNC_LIMIT_REACHED'; remainingCooldownSec?: number } {
    const status = this.evaluateUsage(role, actorId, opts?.uid || '');
    if (status.isLocked) {
      return { allowed: false, reason: 'QUOTA_LOCKED' };
    }
    if (opts?.force) {
      return { allowed: true };
    }
    if (opts?.hasLocalCache && status.syncLimitReached) {
      return { allowed: false, reason: 'SYNC_LIMIT_REACHED' };
    }
    if (opts?.hasLocalCache && status.syncCooldownMinutes > 0) {
      const rec = this.getUsageRecord(role, actorId, opts?.uid || '');
      const elapsedMs = Date.now() - (rec.lastSyncMs || 0);
      const cooldownMs = status.syncCooldownMinutes * 60_000;
      if (rec.lastSyncMs > 0 && elapsedMs < cooldownMs) {
        return {
          allowed: false,
          reason: 'COOLDOWN_USE_CACHE',
          remainingCooldownSec: Math.ceil((cooldownMs - elapsedMs) / 1000),
        };
      }
    }
    return { allowed: true };
  }

  public recordCloudSyncCompleted(role: PortalActorRole, actorId: string, uid = ''): PortalUsageStatus {
    const cleanActorId = String(actorId || '').trim();
    if (!cleanActorId) return this.evaluateUsage(role, actorId, uid);
    const rec = this.getUsageRecord(role, cleanActorId, uid);
    const nextRec: PortalUsageRecord = {
      ...rec,
      syncCount: rec.syncCount + 1,
      lastSyncMs: Date.now(),
    };
    this.saveUsageRecord(nextRec);
    this.emitUpdated();
    return this.evaluateUsage(role, cleanActorId, uid);
  }

  /**
   * Admin helper: set or update custom override for an individual member or partner.
   */
  public setUserOverride(
    role: PortalActorRole,
    actorId: string,
    patch: PortalUserQuotaOverride | null,
    updatedBy = 'সমিতি কর্তৃপক্ষ'
  ): PortalUsagePolicy {
    const cleanId = String(actorId || '').trim();
    const policy = this.getPolicy();
    const targetMap = role === 'MEMBER' ? { ...policy.memberOverrides } : { ...policy.partnerOverrides };
    if (patch === null) {
      delete targetMap[cleanId];
    } else {
      const prev = targetMap[cleanId] || {};
      const merged = sanitizeOverride({ ...prev, ...patch });
      // Allow explicit null fields in `patch` to clear specific overrides
      if (patch.dailyMaxMinutes === null) delete merged.dailyMaxMinutes;
      if (patch.dailyMaxVisits === null) delete merged.dailyMaxVisits;
      if (patch.dailyMaxSyncs === null) delete merged.dailyMaxSyncs;
      if (patch.syncCooldownMinutes === null) delete merged.syncCooldownMinutes;
      if (patch.idleListenerPauseSeconds === null) delete merged.idleListenerPauseSeconds;
      if (patch.enabled === null) delete merged.enabled;
      if (Object.keys(merged).length === 0) {
        delete targetMap[cleanId];
      } else {
        targetMap[cleanId] = merged;
      }
    }
    return this.savePolicy(
      {
        ...policy,
        memberOverrides: role === 'MEMBER' ? targetMap : policy.memberOverrides,
        partnerOverrides: role === 'PARTNER' ? targetMap : policy.partnerOverrides,
      },
      updatedBy
    );
  }

  /**
   * Admin helper: grant bonus minutes/visits/syncs for today only.
   */
  public grantTodayBonus(
    role: PortalActorRole,
    actorId: string,
    bonus: { minutes?: number; visits?: number; syncs?: number },
    updatedBy = 'সমিতি কর্তৃপক্ষ'
  ): PortalUsagePolicy {
    const cleanId = String(actorId || '').trim();
    const policy = this.getPolicy();
    const todayKey = getTodayDateKey();
    const map = role === 'MEMBER' ? policy.memberOverrides : policy.partnerOverrides;
    const prev = map[cleanId] || {};
    const sameDay = prev.bonusDateKey === todayKey;

    return this.setUserOverride(
      role,
      cleanId,
      {
        bonusDateKey: todayKey,
        bonusMinutesToday: (sameDay ? prev.bonusMinutesToday || 0 : 0) + (bonus.minutes || 0),
        bonusVisitsToday: (sameDay ? prev.bonusVisitsToday || 0 : 0) + (bonus.visits || 0),
        bonusSyncsToday: (sameDay ? prev.bonusSyncsToday || 0 : 0) + (bonus.syncs || 0),
        blocked: false,
      },
      updatedBy
    );
  }

  /**
   * Admin helper: reset today's timer, visit count, and sync count for a specific Member or Partner.
   */
  public resetTodayUsageForUser(
    role: PortalActorRole,
    actorId: string,
    updatedBy = 'সমিতি কর্তৃপক্ষ'
  ): PortalUsagePolicy {
    const cleanId = String(actorId || '').trim();
    const todayKey = getTodayDateKey();
    const resetAt = new Date().toISOString();

    // Clear local record immediately as well if present
    const key = this.makeLogKey(role, cleanId);
    const map = this.getAllUsageMap();
    if (map[key]) {
      map[key] = {
        ...map[key],
        dateKey: todayKey,
        activeSeconds: 0,
        visits: 0,
        syncCount: 0,
        lastSyncMs: 0,
        lastResetStamp: resetAt,
        updatedAt: resetAt,
      };
      this.saveAllUsageMap(map);
    }

    return this.setUserOverride(
      role,
      cleanId,
      {
        resetDateKey: todayKey,
        resetAt,
        blocked: false,
      },
      updatedBy
    );
  }
}

export const portalUsageService = new PortalUsageService();
