import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ShieldCheck,
  Users,
  Briefcase,
  Search,
  RefreshCw,
  Save,
  RotateCcw,
  PlusCircle,
  Ban,
  CheckCircle2,
  Sliders,
  AlertTriangle,
} from 'lucide-react';
import { Language } from '../../types/dashboard';
import {
  portalUsageService,
  PortalActorRole,
  PortalRoleQuotaConfig,
  PortalUsagePolicy,
  PortalUsageRecord,
  PORTAL_USAGE_UPDATED_EVENT,
  formatSecondsToMinSecBn,
} from '../../services/portalUsageService';
import { cloudSyncService } from '../../services/cloudSyncService';
import { getCloudEntitySnapshot } from '../../utils/memberIdbStorage';

interface PortalUsageSettingsTabProps {
  lang: Language;
}

interface ActorListItem {
  id: string;
  displayId: string;
  name: string;
  mobile: string;
  status: string;
}

function toBnDigits(val: number | string): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/\d/g, (d) => bn[Number(d)] ?? d);
}

function sanitizeKeyId(raw: string, prefix: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 64) || prefix;
}

export const PortalUsageSettingsTab: React.FC<PortalUsageSettingsTabProps> = ({ lang }) => {
  const isBn = lang === 'bn';

  const [policy, setPolicy] = useState<PortalUsagePolicy>(() => portalUsageService.getPolicy());
  const [memberDraft, setMemberDraft] = useState<PortalRoleQuotaConfig>(() => ({
    ...portalUsageService.getPolicy().memberDefault,
  }));
  const [partnerDraft, setPartnerDraft] = useState<PortalRoleQuotaConfig>(() => ({
    ...portalUsageService.getPolicy().partnerDefault,
  }));
  const [remoteUsageMap, setRemoteUsageMap] = useState<Record<string, PortalUsageRecord>>({});
  const [fetchingUsage, setFetchingUsage] = useState(false);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [roleTab, setRoleTab] = useState<PortalActorRole>('MEMBER');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'CUSTOM' | 'EXCEEDED'>('ALL');
  const [rowDrafts, setRowDrafts] = useState<
    Record<string, { minutes: string; visits: string; syncs: string }>
  >({});

  const [membersList, setMembersList] = useState<ActorListItem[]>(() =>
    getCloudEntitySnapshot('members', 'bbl_somiti_members_v1').map((m: any) => ({
      id: String(m.id || ''),
      displayId: String(m.userId || m.id || ''),
      name: String(m.fullNameBn || m.fullNameEn || m.id || 'সদস্য'),
      mobile: String(m.mobileNumber || ''),
      status: String(m.status || 'ACTIVE'),
    }))
  );

  const [partnersList, setPartnersList] = useState<ActorListItem[]>(() =>
    getCloudEntitySnapshot('partners', 'bbl_partners_v3').map((p: any) => ({
      id: String(p.id || ''),
      displayId: String(p.loginUserId || p.partnerCode || p.id || ''),
      name: String(p.fullNameBn || p.name || p.id || 'পার্টনার'),
      mobile: String(p.mobileNumber || ''),
      status: String(p.status || 'ACTIVE'),
    }))
  );

  const refreshLocalActorsAndPolicy = () => {
    const latest = portalUsageService.getPolicy();
    setPolicy(latest);
    setMemberDraft({ ...latest.memberDefault });
    setPartnerDraft({ ...latest.partnerDefault });

    setMembersList(
      getCloudEntitySnapshot('members', 'bbl_somiti_members_v1').map((m: any) => ({
        id: String(m.id || ''),
        displayId: String(m.userId || m.id || ''),
        name: String(m.fullNameBn || m.fullNameEn || m.id || 'সদস্য'),
        mobile: String(m.mobileNumber || ''),
        status: String(m.status || 'ACTIVE'),
      }))
    );
    setPartnersList(
      getCloudEntitySnapshot('partners', 'bbl_partners_v3').map((p: any) => ({
        id: String(p.id || ''),
        displayId: String(p.loginUserId || p.partnerCode || p.id || ''),
        name: String(p.fullNameBn || p.name || p.id || 'পার্টনার'),
        mobile: String(p.mobileNumber || ''),
        status: String(p.status || 'ACTIVE'),
      }))
    );
  };

  const handleFetchCloudUsage = async () => {
    setFetchingUsage(true);
    try {
      const records = await cloudSyncService.fetchAllPortalUsageRecordsForAdmin();
      const nextMap: Record<string, PortalUsageRecord> = {};
      for (const r of records) {
        nextMap[`${r.role}:${r.actorId}`] = r;
      }
      setRemoteUsageMap(nextMap);
      setPolicy(portalUsageService.getPolicy());
    } finally {
      setFetchingUsage(false);
    }
  };

  useEffect(() => {
    const onSync = () => refreshLocalActorsAndPolicy();
    window.addEventListener('bbl_cloud_sync_updated', onSync);
    window.addEventListener(PORTAL_USAGE_UPDATED_EVENT, onSync);
    void handleFetchCloudUsage();
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', onSync);
      window.removeEventListener(PORTAL_USAGE_UPDATED_EVENT, onSync);
    };
  }, []);

  const showNotice = (type: 'success' | 'error', msg: string) => {
    setFeedback({ type, msg });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  };

  const handleSaveGlobalDefaults = async () => {
    setSavingGlobal(true);
    try {
      const next = portalUsageService.savePolicy(
        {
          ...policy,
          memberDefault: memberDraft,
          partnerDefault: partnerDraft,
        },
        'সমিতি কর্তৃপক্ষ'
      );
      setPolicy(next);
      await cloudSyncService.flushDirtyDomainsNow();
      showNotice(
        'success',
        isBn
          ? 'সদস্য ও পার্টনারদের দৈনিক ব্যবহার লিমিট সংরক্ষিত ও ক্লাউডে সিঙ্ক করা হয়েছে।'
          : 'Daily portal usage limits saved and synced.'
      );
    } catch {
      showNotice('error', isBn ? 'লিমিট সংরক্ষণ ব্যর্থ হয়েছে।' : 'Failed to save limits.');
    } finally {
      setSavingGlobal(false);
    }
  };

  const resolveUsageForActor = (role: PortalActorRole, actorId: string): PortalUsageRecord => {
    const safeId = sanitizeKeyId(actorId, role === 'PARTNER' ? 'PTR' : 'M');
    const remote =
      remoteUsageMap[`${role}:${actorId}`] || remoteUsageMap[`${role}:${safeId}`];
    if (remote) {
      portalUsageService.mergeRemoteUsageRecord({ ...remote, actorId });
    }
    return portalUsageService.getUsageRecord(role, actorId);
  };

  const activeItems = roleTab === 'MEMBER' ? membersList : partnersList;
  const overridesMap = roleTab === 'MEMBER' ? policy.memberOverrides : policy.partnerOverrides;
  const roleDefaults = roleTab === 'MEMBER' ? policy.memberDefault : policy.partnerDefault;

  const filteredActors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (!item.id) return false;
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.displayId.toLowerCase().includes(q) ||
        item.mobile.toLowerCase().includes(q);
      if (!matchesQuery) return false;

      const effective = portalUsageService.getEffectiveQuota(roleTab, item.id);
      const st = portalUsageService.evaluateUsage(roleTab, item.id);

      if (filterMode === 'CUSTOM') return effective.hasCustomOverride;
      if (filterMode === 'EXCEEDED') return st.isLocked || st.syncLimitReached;
      return true;
    });
  }, [activeItems, searchQuery, filterMode, roleTab, policy, remoteUsageMap]);

  const getRowDraft = (role: PortalActorRole, actorId: string) => {
    const key = `${role}:${actorId}`;
    if (rowDrafts[key]) return rowDrafts[key];
    const ov = overridesMap[actorId];
    return {
      minutes: ov?.dailyMaxMinutes !== undefined && ov?.dailyMaxMinutes !== null ? String(ov.dailyMaxMinutes) : '',
      visits: ov?.dailyMaxVisits !== undefined && ov?.dailyMaxVisits !== null ? String(ov.dailyMaxVisits) : '',
      syncs: ov?.dailyMaxSyncs !== undefined && ov?.dailyMaxSyncs !== null ? String(ov.dailyMaxSyncs) : '',
    };
  };

  const updateRowDraft = (
    role: PortalActorRole,
    actorId: string,
    field: 'minutes' | 'visits' | 'syncs',
    val: string
  ) => {
    const current = getRowDraft(role, actorId);
    setRowDrafts((prev) => ({
      ...prev,
      [`${role}:${actorId}`]: {
        ...current,
        [field]: val,
      },
    }));
  };

  const handleSaveUserOverride = async (role: PortalActorRole, item: ActorListItem) => {
    const draft = getRowDraft(role, item.id);
    const parseOpt = (raw: string): number | null => {
      const t = raw.trim();
      if (t === '') return null;
      const num = Number(t);
      if (!Number.isFinite(num) || num < 0) return 0;
      return Math.round(num);
    };

    const nextPolicy = portalUsageService.setUserOverride(
      role,
      item.id,
      {
        dailyMaxMinutes: parseOpt(draft.minutes),
        dailyMaxVisits: parseOpt(draft.visits),
        dailyMaxSyncs: parseOpt(draft.syncs),
      },
      'সমিতি কর্তৃপক্ষ'
    );
    setPolicy(nextPolicy);
    await cloudSyncService.flushDirtyDomainsNow();
    showNotice(
      'success',
      isBn
        ? `${item.name}-এর ব্যক্তিগত ব্যবহার লিমিট আপডেট ও সিঙ্ক হয়েছে।`
        : `Updated custom usage limit for ${item.name}.`
    );
  };

  const handleGrantBonus = async (role: PortalActorRole, item: ActorListItem) => {
    const nextPolicy = portalUsageService.grantTodayBonus(
      role,
      item.id,
      { minutes: 15, visits: 3, syncs: 3 },
      'সমিতি কর্তৃপক্ষ'
    );
    setPolicy(nextPolicy);
    await cloudSyncService.flushDirtyDomainsNow();
    showNotice(
      'success',
      isBn
        ? `${item.name}-কে আজকের জন্য +১৫ মিনিট, +৩ প্রবেশ ও +৩ সিঙ্ক বোনাস দেওয়া হয়েছে।`
        : `Granted today's bonus to ${item.name}.`
    );
  };

  const handleResetToday = async (role: PortalActorRole, item: ActorListItem) => {
    const nextPolicy = portalUsageService.resetTodayUsageForUser(role, item.id, 'সমিতি কর্তৃপক্ষ');
    setPolicy(nextPolicy);
    setRemoteUsageMap((prev) => {
      const next = { ...prev };
      delete next[`${role}:${item.id}`];
      delete next[`${role}:${sanitizeKeyId(item.id, role === 'PARTNER' ? 'PTR' : 'M')}`];
      return next;
    });
    await cloudSyncService.flushDirtyDomainsNow();
    showNotice(
      'success',
      isBn
        ? `${item.name}-এর আজকের ব্যবহারের হিসাব রিসেট করা হয়েছে।`
        : `Reset today's usage for ${item.name}.`
    );
  };

  const handleToggleBlock = async (role: PortalActorRole, item: ActorListItem, currentlyBlocked: boolean) => {
    const nextPolicy = portalUsageService.setUserOverride(
      role,
      item.id,
      {
        blocked: !currentlyBlocked,
        blockReason: !currentlyBlocked
          ? 'সমিতি অফিস কর্তৃপক্ষ কর্তৃক সাময়িকভাবে পোর্টাল ব্যবহার স্থগিত করা হয়েছে।'
          : '',
      },
      'সমিতি কর্তৃপক্ষ'
    );
    setPolicy(nextPolicy);
    await cloudSyncService.flushDirtyDomainsNow();
    showNotice(
      'success',
      !currentlyBlocked
        ? `${item.name}-এর পোর্টাল অ্যাক্সেস সাময়িকভাবে স্থগিত করা হয়েছে।`
        : `${item.name}-এর পোর্টাল অ্যাক্সেস পুনরায় চালু করা হয়েছে।`
    );
  };

  const handleClearOverride = async (role: PortalActorRole, item: ActorListItem) => {
    const nextPolicy = portalUsageService.setUserOverride(role, item.id, null, 'সমিতি কর্তৃপক্ষ');
    setPolicy(nextPolicy);
    setRowDrafts((prev) => {
      const next = { ...prev };
      delete next[`${role}:${item.id}`];
      return next;
    });
    await cloudSyncService.flushDirtyDomainsNow();
    showNotice(
      'success',
      isBn ? `${item.name}-কে ডিফল্ট নিয়মে ফিরিয়ে আনা হয়েছে।` : `Restored ${item.name} to default limits.`
    );
  };

  const renderRoleDefaultCard = (
    title: string,
    subtitle: string,
    icon: React.ReactNode,
    draft: PortalRoleQuotaConfig,
    setDraft: React.Dispatch<React.SetStateAction<PortalRoleQuotaConfig>>,
    accent: 'emerald' | 'indigo'
  ) => {
    const headerBg = accent === 'emerald' ? 'bg-emerald-50 border-emerald-200' : 'bg-indigo-50 border-indigo-200';
    const badgeColor =
      accent === 'emerald'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : 'bg-indigo-100 text-indigo-800 border-indigo-200';

    return (
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden font-bengali">
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${headerBg}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center shadow-xs">
              {icon}
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-slate-900">{title}</h4>
              <p className="text-[11px] text-slate-600">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDraft((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
              draft.enabled
                ? badgeColor
                : 'bg-slate-100 text-slate-600 border-slate-300'
            }`}
          >
            {draft.enabled ? 'লিমিট চালু' : 'লিমিট বন্ধ (সীমাহীন)'}
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                দৈনিক সর্বোচ্চ সময় (মিনিট)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={draft.dailyMaxMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    dailyMaxMinutes: Math.max(0, Math.min(1440, Number(e.target.value) || 0)),
                  }))
                }
                disabled={!draft.enabled}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {[0, 10, 20, 30, 60].map((minVal) => (
                  <button
                    key={minVal}
                    type="button"
                    disabled={!draft.enabled}
                    onClick={() => setDraft((p) => ({ ...p, dailyMaxMinutes: minVal }))}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-50 ${
                      draft.dailyMaxMinutes === minVal
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {minVal === 0 ? 'সীমাহীন (০)' : `${toBnDigits(minVal)} মিঃ`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                দৈনিক সর্বোচ্চ পোর্টাল প্রবেশ (বার)
              </label>
              <input
                type="number"
                min={0}
                max={500}
                value={draft.dailyMaxVisits}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    dailyMaxVisits: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                  }))
                }
                disabled={!draft.enabled}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {[0, 3, 5, 10, 15].map((vVal) => (
                  <button
                    key={vVal}
                    type="button"
                    disabled={!draft.enabled}
                    onClick={() => setDraft((p) => ({ ...p, dailyMaxVisits: vVal }))}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-50 ${
                      draft.dailyMaxVisits === vVal
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {vVal === 0 ? 'সীমাহীন' : `${toBnDigits(vVal)} বার`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                দৈনিক ক্লাউড রিড/সিঙ্ক সীমা (বার)
              </label>
              <input
                type="number"
                min={0}
                max={500}
                value={draft.dailyMaxSyncs}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    dailyMaxSyncs: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                  }))
                }
                disabled={!draft.enabled}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                সীমা পূর্ণ হলে ওই দিন ডিভাইসে সংরক্ষিত ক্যাশ থেকেই হিসাব দেখাবে (অতিরিক্ত ক্লাউড রিড হবে না)।
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                রিলোড কুলডাউন (মিনিট)
              </label>
              <input
                type="number"
                min={0}
                max={720}
                value={draft.syncCooldownMinutes}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    syncCooldownMinutes: Math.max(0, Math.min(720, Number(e.target.value) || 0)),
                  }))
                }
                disabled={!draft.enabled}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                এই সময়ের মধ্যে বারবার পেজ রিলোড করলেও নতুন Firestore রিড খরচ হবে না।
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
            <label className="text-xs font-bold text-slate-700">
              ট্যাব নিষ্ক্রিয় থাকলে লিসেনার বিরতি (সেকেন্ড):
            </label>
            <input
              type="number"
              min={0}
              max={3600}
              value={draft.idleListenerPauseSeconds}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  idleListenerPauseSeconds: Math.max(0, Math.min(3600, Number(e.target.value) || 0)),
                }))
              }
              disabled={!draft.enabled}
              className="w-28 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-right text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 font-bengali">
      {/* Top Banner */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
            <Clock className="w-5 h-5 text-emerald-400" />
            <span>সদস্য ও পার্টনারদের দৈনিক ব্যবহার ও ক্লাউড রিড সীমা</span>
          </h3>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            অতিরিক্ত পেজ রিলোড বা দীর্ঘসময় পোর্টাল খুলে রেখে হাজার হাজার ডাটাবেস রিড নষ্ট হওয়া ঠেকাতে সদস্য ও পার্টনারদের দৈনিক সময় ও ব্যবহার সংখ্যা এখান থেকে নিয়ন্ত্রণ করুন। পরিচালনা পর্ষদ প্যানেল সর্বদা সীমাহীন।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            <span>পরিচালনা পর্ষদ: সর্বদা আনলিমিটেড</span>
          </div>
          <button
            type="button"
            onClick={handleSaveGlobalDefaults}
            disabled={savingGlobal}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-2 shadow-md cursor-pointer transition-all disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingGlobal ? 'সংরক্ষণ হচ্ছে...' : 'ডিফল্ট নিয়ম সেভ ও সিঙ্ক করুন'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Global Role Default Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {renderRoleDefaultCard(
          'সদস্য পোর্টাল ডিফল্ট সীমা (Members)',
          'প্রতিটি সদস্যের দৈনিক সর্বোচ্চ সময়, প্রবেশ ও রিলোড সুরক্ষা',
          <Users className="w-5 h-5 text-emerald-600" />,
          memberDraft,
          setMemberDraft,
          'emerald'
        )}
        {renderRoleDefaultCard(
          'পার্টনার পোর্টাল ডিফল্ট সীমা (Partners)',
          'প্রতিটি পার্টনারের দৈনিক সর্বোচ্চ সময়, প্রবেশ ও রিলোড সুরক্ষা',
          <Briefcase className="w-5 h-5 text-indigo-600" />,
          partnerDraft,
          setPartnerDraft,
          'indigo'
        )}
      </div>

      {/* Individual User Quota Overrides & Live Usage Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-50/70">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-600" />
              <span>ব্যক্তিগত সদস্য / পার্টনার কোটা নিয়ন্ত্রণ ও আজকের ব্যবহার</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              কোনো সদস্য বা পার্টনারের লিমিট কমাতে-বাড়াতে, আজকের জন্য বোনাস সময় দিতে বা রিসেট করতে নিচের তালিকা ব্যবহার করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={handleFetchCloudUsage}
            disabled={fetchingUsage}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-2 cursor-pointer self-start lg:self-auto disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${fetchingUsage ? 'animate-spin' : ''}`} />
            <span>{fetchingUsage ? 'লোড হচ্ছে...' : 'ক্লাউড থেকে আজকের ব্যবহার রিফ্রেশ'}</span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRoleTab('MEMBER')}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-all flex items-center gap-1.5 ${
                roleTab === 'MEMBER'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>সদস্য ({toBnDigits(membersList.length)})</span>
            </button>
            <button
              type="button"
              onClick={() => setRoleTab('PARTNER')}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-all flex items-center gap-1.5 ${
                roleTab === 'PARTNER'
                  ? 'bg-indigo-700 text-white border-indigo-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>পার্টনার ({toBnDigits(partnersList.length)})</span>
            </button>

            <div className="h-5 w-px bg-slate-200 mx-1 hidden sm:block" />

            {(['ALL', 'CUSTOM', 'EXCEEDED'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterMode(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  filterMode === f
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f === 'ALL' ? 'সবাই' : f === 'CUSTOM' ? 'কাস্টম / ব্লকড' : 'সীমা শেষ'}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="নাম, আইডি বা মোবাইল দিয়ে খুঁজুন..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Rows */}
        <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
          {filteredActors.length === 0 ? (
            <div className="p-10 text-center text-xs font-bold text-slate-400">
              এই ফিল্টারে কোনো {roleTab === 'MEMBER' ? 'সদস্য' : 'পার্টনার'} পাওয়া যায়নি।
            </div>
          ) : (
            filteredActors.map((item) => {
              const rec = resolveUsageForActor(roleTab, item.id);
              const status = portalUsageService.evaluateUsage(roleTab, item.id, rec.uid);
              const draft = getRowDraft(roleTab, item.id);

              return (
                <div
                  key={item.id}
                  className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  {/* Identity & Today's Live Stats */}
                  <div className="min-w-[260px] space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">{item.name}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                        {item.displayId}
                      </span>
                      {status.blocked ? (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-100 border border-rose-200 text-[11px] font-extrabold text-rose-700">
                          ব্লকড / স্থগিত
                        </span>
                      ) : status.isLocked ? (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-200 text-[11px] font-extrabold text-amber-800">
                          আজকের সীমা পূর্ণ
                        </span>
                      ) : status.effective.dailyMaxMinutes === 0 && status.effective.dailyMaxVisits === 0 ? (
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-700">
                          সীমাহীন
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                          স্বাভাবিক
                        </span>
                      )}
                      {status.effective.bonusMinutesToday > 0 && (
                        <span className="px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200 text-[10px] font-bold text-sky-700">
                          +{toBnDigits(status.effective.bonusMinutesToday)} মিঃ বোনাস
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        আজ সময়:{' '}
                        <strong className="text-slate-900">
                          {formatSecondsToMinSecBn(status.usedSeconds)}
                        </strong>{' '}
                        /{' '}
                        {status.effective.dailyMaxMinutes > 0
                          ? `${toBnDigits(status.effective.dailyMaxMinutes)} মিঃ`
                          : 'সীমাহীন'}
                      </span>
                      <span>
                        প্রবেশ:{' '}
                        <strong className="text-slate-900">{toBnDigits(status.visitsUsed)}</strong> /{' '}
                        {status.maxVisits > 0 ? `${toBnDigits(status.maxVisits)} বার` : 'সীমাহীন'}
                      </span>
                      <span>
                        ক্লাউড সিঙ্ক:{' '}
                        <strong className="text-slate-900">{toBnDigits(status.syncsUsed)}</strong> /{' '}
                        {status.maxSyncs > 0 ? `${toBnDigits(status.maxSyncs)} বার` : 'সীমাহীন'}
                      </span>
                    </div>
                  </div>

                  {/* Custom Inputs & Quick Actions */}
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-24">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        মিনিট (০=অসীম)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        placeholder={`ডিফল্ট ${roleDefaults.dailyMaxMinutes}`}
                        value={draft.minutes}
                        onChange={(e) => updateRowDraft(roleTab, item.id, 'minutes', e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="w-20">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        প্রবেশ বার
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        placeholder={`ডিফল্ট ${roleDefaults.dailyMaxVisits}`}
                        value={draft.visits}
                        onChange={(e) => updateRowDraft(roleTab, item.id, 'visits', e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="w-20">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        সিঙ্ক বার
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        placeholder={`ডিফল্ট ${roleDefaults.dailyMaxSyncs}`}
                        value={draft.syncs}
                        onChange={(e) => updateRowDraft(roleTab, item.id, 'syncs', e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSaveUserOverride(roleTab, item)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>সেভ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleGrantBonus(roleTab, item)}
                      title="আজকের জন্য +১৫ মিনিট, +৩ প্রবেশ এবং +৩ সিঙ্ক বোনাস দিন"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>+১৫ মিঃ বোনাস</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleResetToday(roleTab, item)}
                      title="আজকের সময় ও ভিজিট কাউন্ট ০-তে রিসেট করুন"
                      className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>রিসেট</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleBlock(roleTab, item, status.blocked)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        status.blocked
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{status.blocked ? 'আনব্লক' : 'ব্লক'}</span>
                    </button>

                    {status.effective.hasCustomOverride && (
                      <button
                        type="button"
                        onClick={() => handleClearOverride(roleTab, item)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        ডিফল্ট
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
