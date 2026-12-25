import React, { useState, useEffect, useCallback } from 'react';
import {
  Cloud,
  CloudOff,
  RefreshCw,
  UploadCloud,
  DownloadCloud,
  CheckCircle2,
  AlertTriangle,
  X,
  LogOut,
  ShieldCheck,
  Loader2,
  Users,
  Briefcase,
  Receipt,
  Building2,
  UserPlus,
  Trash2,
  Clock,
} from 'lucide-react';
import {
  cloudSyncService,
  CloudSyncState,
  CoAdminAccessRequest,
  CloudBalanceParityReport,
} from '../../services/cloudSyncService';
import { Language } from '../../types';
import { ModalPortal } from './ModalPortal';

interface CloudSyncButtonProps {
  lang?: Language;
  compact?: boolean;
  onDarkHeader?: boolean;
  hideWhenDisconnected?: boolean;
}

export const CloudSyncButton: React.FC<CloudSyncButtonProps> = ({
  lang = 'bn',
  compact = false,
  onDarkHeader = false,
  hideWhenDisconnected = false,
}) => {
  const isBn = lang === 'bn';
  const [syncState, setSyncState] = useState<CloudSyncState>(() => cloudSyncService.getState());
  const [openModal, setOpenModal] = useState(false);
  const [actionBusy, setActionBusy] = useState<'connect' | 'push' | 'pull' | 'request' | 'parity' | string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingRequests, setPendingRequests] = useState<CoAdminAccessRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [parityReport, setParityReport] = useState<CloudBalanceParityReport | null>(null);
  const isPreviewOrigin =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  useEffect(() => {
    return cloudSyncService.subscribe(setSyncState);
  }, []);

  const loadPendingRequests = useCallback(async () => {
    if (!cloudSyncService.getState().isBootstrappedOwner) {
      setPendingRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const list = await cloudSyncService.fetchPendingAdminRequests();
      setPendingRequests(list);
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  useEffect(() => {
    if (openModal && syncState.isBootstrappedOwner) {
      void loadPendingRequests();
    }
  }, [openModal, syncState.isBootstrappedOwner, loadPendingRequests]);

  const isConnected = syncState.status === 'CONNECTED';
  const isSyncing = syncState.status === 'SYNCING' || syncState.status === 'CONNECTING';
  const isQuotaErrorState =
    syncState.status === 'ERROR' &&
    /quota|কোটা|লিমিট|resource-exhausted/i.test(String(syncState.errorMessage || ''));
  const isDelayedErrorState = syncState.status === 'ERROR' && !isQuotaErrorState;
  const activeParityReport = parityReport || syncState.autoDriftAlert || null;
  const hasAutoDrift = Boolean(syncState.isCloudAdmin && syncState.autoDriftAlert);
  const portalMatch = syncState.userEmail
    ? cloudSyncService.detectPortalMatchForEmail(syncState.userEmail)
    : { role: 'NONE' as const };

  const handleConnect = async () => {
    setFeedback(null);
    setActionBusy('connect');
    const res = await cloudSyncService.connectGoogleCloud();
    setActionBusy(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const handlePush = async () => {
    setFeedback(null);
    setActionBusy('push');
    const res = await cloudSyncService.pushAllLocalToCloud();
    setActionBusy(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const handlePull = async () => {
    setFeedback(null);
    setActionBusy('pull');
    const res = await cloudSyncService.pullCloudToLocal();
    setActionBusy(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success && parityReport) {
      void handleVerifyParity();
    }
  };

  const handleVerifyParity = async () => {
    setFeedback(null);
    setActionBusy('parity');
    const res = await cloudSyncService.verifyCloudBalanceParity();
    setActionBusy(null);
    if (res.success && res.report) {
      setParityReport(res.report);
    } else {
      setFeedback({ type: 'error', text: res.message || (isBn ? 'হিসাব যাচাই ব্যর্থ হয়েছে।' : 'Parity check failed.') });
    }
  };

  const handleRequestCoAdmin = async () => {
    setFeedback(null);
    setActionBusy('request');
    const res = await cloudSyncService.submitCoAdminRequest();
    setActionBusy(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const handleApproveCoAdmin = async (req: CoAdminAccessRequest) => {
    setFeedback(null);
    setActionBusy(`approve_${req.uid}`);
    const res = await cloudSyncService.approveCoAdminRequest(req);
    setActionBusy(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
    await loadPendingRequests();
  };

  const handleRejectCoAdmin = async (req: CoAdminAccessRequest) => {
    setFeedback(null);
    setActionBusy(`reject_${req.uid}`);
    const res = await cloudSyncService.rejectCoAdminRequest(req);
    setActionBusy(null);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
    await loadPendingRequests();
  };

  const handleRemoveCoAdmin = async (email: string) => {
    setFeedback(null);
    setActionBusy(`remove_${email}`);
    await cloudSyncService.removeCoAdminEmail(email);
    setActionBusy(null);
    setFeedback({
      type: 'success',
      text: isBn
        ? `${email} কে সহ-পরিচালক তালিকা থেকে সরানো হয়েছে।`
        : `${email} removed from Co-Manager list.`,
    });
  };

  const handleDisconnect = async () => {
    setFeedback(null);
    await cloudSyncService.disconnectGoogleCloud();
  };

  const buttonClasses = hasAutoDrift && isConnected
    ? onDarkHeader
      ? 'bg-amber-500/25 hover:bg-amber-500/35 text-amber-200 border-amber-400/50'
      : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
    : isConnected
    ? onDarkHeader
      ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
    : syncState.status === 'ERROR' || syncState.status === 'UNAUTHORIZED'
    ? onDarkHeader
      ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40'
      : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
    : onDarkHeader
    ? 'bg-slate-900/90 hover:bg-slate-800 text-sky-300 border-slate-700/80'
    : 'bg-white/95 hover:bg-white text-sky-800 border-sky-200 shadow-xs';

  if (hideWhenDisconnected && !isConnected && !isSyncing && !openModal) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFeedback(null);
          setOpenModal(true);
        }}
        className={`flex items-center gap-1.5 rounded-xl border font-bold transition-all cursor-pointer font-bengali ${
          compact ? 'min-h-[36px] px-2 py-1.5 sm:px-2.5 text-[11px] sm:text-xs' : 'px-3 py-1.5 text-xs'
        } ${buttonClasses}`}
        title={isBn ? 'Firebase ক্লাউড সিঙ্ক ও মাল্টি-ডিভাইস সংযোগ' : 'Firebase Cloud Sync'}
      >
        {isSyncing ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : syncState.status === 'ERROR' || syncState.status === 'UNAUTHORIZED' || hasAutoDrift ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        ) : isConnected ? (
          <Cloud className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={compact ? 'hidden md:inline whitespace-nowrap' : ''}>
          {isSyncing
            ? isBn
              ? 'সিঙ্ক হচ্ছে...'
              : 'Syncing...'
            : isQuotaErrorState
            ? isBn
              ? 'কোটা বিরতি'
              : 'Quota Paused'
            : isDelayedErrorState
            ? isBn
              ? 'সংযোগ বিলম্বিত'
              : 'Sync Delayed'
            : syncState.status === 'UNAUTHORIZED'
            ? isBn
              ? 'অনুমতি নেই'
              : 'Unauthorized'
            : hasAutoDrift
            ? isBn
              ? 'হিসাবে পার্থক্য'
              : 'Drift Alert'
            : isConnected && syncState.isCloudAdmin && (syncState.pendingUploadCount || 0) > 0
            ? isBn
              ? 'আপলোড বাকি'
              : 'Pending'
            : isConnected
            ? isBn
              ? 'ক্লাউড লাইভ'
              : 'Cloud Live'
            : isBn
            ? 'ক্লাউড সিঙ্ক'
            : 'Cloud Sync'}
        </span>
        {syncState.isCloudAdmin && (syncState.pendingUploadCount || 0) > 0 && (
          <span
            className="ml-0.5 px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-black leading-none"
            title={
              isBn
                ? `${syncState.pendingUploadCount}টি পরিবর্তন ক্লাউডে আপলোডের অপেক্ষায়`
                : `${syncState.pendingUploadCount} pending cloud uploads`
            }
          >
            {syncState.pendingUploadCount}
          </span>
        )}
      </button>

      {openModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/65 backdrop-blur-xs font-bengali overflow-y-auto">
          <div className="w-full max-w-md rounded-3xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden my-6">
            {/* Modal Header */}
            <div className="p-5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                  <Cloud className="w-5 h-5 text-emerald-200" />
                </div>
                <div>
                  <h3 className="text-base font-bold leading-tight">
                    {isBn ? 'লাইভ ক্লাউড ডাটাবেস সিঙ্ক (Firebase)' : 'Live Cloud Database Sync'}
                  </h3>
                  <p className="text-xs text-emerald-100/90 mt-0.5">
                    {isBn
                      ? 'সব ফোন ও কম্পিউটারে রিয়েল-টাইম ডাটা শেয়ার করুন'
                      : 'Real-time multi-device cooperative ledger sync'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="p-1.5 rounded-full hover:bg-white/15 text-emerald-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
              {/* Connection Status Card */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">
                    {isBn ? 'সংযোগের অবস্থা' : 'Connection Status'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      isConnected
                        ? 'bg-emerald-100 text-emerald-800'
                        : isSyncing
                        ? 'bg-sky-100 text-sky-800'
                        : isQuotaErrorState
                        ? 'bg-amber-100 text-amber-900'
                        : isDelayedErrorState
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isConnected
                          ? 'bg-emerald-600 animate-pulse'
                          : isSyncing
                          ? 'bg-sky-600 animate-ping'
                          : isQuotaErrorState || isDelayedErrorState
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-slate-500'
                      }`}
                    />
                    {isConnected
                      ? isBn
                        ? 'লাইভ সংযুক্ত'
                        : 'Live Connected'
                      : isSyncing
                      ? isBn
                        ? 'সিঙ্ক চলছে...'
                        : 'Syncing...'
                      : isQuotaErrorState
                      ? isBn
                        ? 'কোটা বিরতি (অপেক্ষমাণ)'
                        : 'Quota Paused (Queued)'
                      : isDelayedErrorState && syncState.userEmail
                      ? isBn
                        ? 'সংযোগ বিলম্বিত (পুনঃচেষ্টা চলছে)'
                        : 'Sync Delayed (Retrying)'
                      : isBn
                      ? 'সংযুক্ত নয় (লোকাল মোড)'
                      : 'Local Only'}
                  </span>
                </div>

                {syncState.userEmail ? (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {syncState.displayName || syncState.userEmail}
                      </p>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        {syncState.userEmail}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-lg text-xs font-bold flex items-center gap-1 ${
                        syncState.isCloudAdmin
                          ? 'bg-emerald-700 text-white'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {syncState.isCloudAdmin
                        ? isBn
                          ? syncState.isBootstrappedOwner
                            ? 'মূল মালিক (পরিচালক)'
                            : 'সহ-পরিচালক'
                          : 'Authority Sync'
                        : portalMatch.role === 'MEMBER'
                        ? isBn
                          ? 'সদস্য পোর্টাল'
                          : 'Member Portal'
                        : portalMatch.role === 'PARTNER'
                        ? isBn
                          ? 'পার্টনার পোর্টাল'
                          : 'Partner Portal'
                        : isBn
                        ? 'সীমিত অ্যাক্সেস'
                        : 'Scoped Access'}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isBn
                      ? 'অন্যান্য ফোন বা ডিভাইসে একই হিসাব দেখতে আপনার অনুমোদিত Google অ্যাকাউন্ট দিয়ে যুক্ত হোন।'
                      : 'Sign in with your authorized Google account to enable real-time multi-device cloud sync.'}
                  </p>
                )}

                {syncState.lastSyncedAt && (
                  <p className="text-xs text-emerald-700 font-medium pt-1">
                    {isBn ? `সর্বশেষ সিঙ্ক: ${syncState.lastSyncedAt}` : `Last synced: ${syncState.lastSyncedAt}`}
                  </p>
                )}
              </div>

              {/* Preview Origin Separation Hint */}
              {isPreviewOrigin && (
                <div className="p-3 rounded-xl text-xs flex items-start gap-2 border bg-sky-50 border-sky-200 text-sky-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-sky-600" />
                  <span>
                    {isBn
                      ? 'আপনি প্রিভিউ লিংকে আছেন। প্রিভিউ ও মূল ওয়েবসাইটের অফলাইন স্টোরেজ আলাদা থাকে — কেবল ক্লাউডে আপলোড হওয়া ডাটাই উভয় জায়গায় একই দেখায়।'
                      : 'You are on the preview URL. Preview and live site keep separate local caches; only cloud-synced data appears identically on both.'}
                  </span>
                </div>
              )}

              {/* Pending Cloud Uploads Notice (Admin Only) */}
              {syncState.isCloudAdmin && (syncState.pendingUploadCount || 0) > 0 && (
                <div className="p-3 rounded-xl text-xs flex items-start gap-2 border bg-amber-50 border-amber-200 text-amber-900">
                  <UploadCloud className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    {isBn
                      ? `ক্লাউডে পাঠানোর অপেক্ষায় ${syncState.pendingUploadCount}টি অংশ রয়েছে। ইন্টারনেট চালু থাকলে স্বয়ংক্রিয়ভাবে আপলোড হবে, অথবা নিচের "ক্লাউডে পাঠান" বাটনে চাপুন।`
                      : `${syncState.pendingUploadCount} domain(s) waiting to upload to Firestore. Click "Push to Cloud" below to upload immediately.`}
                  </span>
                </div>
              )}

              {/* Automatic or On-Demand Cloud Balance Parity Report (Admin Only) */}
              {syncState.isCloudAdmin && activeParityReport && (
                <div
                  className={`p-3.5 rounded-2xl text-xs border space-y-2 ${
                    activeParityReport.diffAmount === 0 &&
                    activeParityReport.onlyLocalSamples.length === 0 &&
                    activeParityReport.onlyCloudSamples.length === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold flex items-center gap-1.5">
                      {activeParityReport.diffAmount === 0 &&
                      activeParityReport.onlyLocalSamples.length === 0 &&
                      activeParityReport.onlyCloudSamples.length === 0 ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      {activeParityReport.diffAmount === 0 &&
                      activeParityReport.onlyLocalSamples.length === 0 &&
                      activeParityReport.onlyCloudSamples.length === 0
                        ? isBn
                          ? 'এই ডিভাইস ও ক্লাউড ১০০% মিলে গেছে'
                          : 'Local & Cloud Match 100%'
                        : isBn
                        ? `পার্থক্য পাওয়া গেছে: ৳ ${Math.abs(activeParityReport.diffAmount).toLocaleString()}`
                        : `Mismatch Detected: BDT ${Math.abs(activeParityReport.diffAmount).toLocaleString()}`}
                    </span>
                    <span className="text-[10px] opacity-75">{activeParityReport.checkedAt}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2 rounded-xl bg-white/80 border border-slate-200/70">
                      <p className="text-[10px] text-slate-500">
                        {isBn ? 'এই ডিভাইস (লোকাল)' : 'This Device (Local)'}
                      </p>
                      <p className="font-extrabold text-slate-900">
                        ৳ {activeParityReport.localDepositTotal.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {isBn ? `${activeParityReport.localDepositCount}টি ডিপোজিট` : `${activeParityReport.localDepositCount} deposits`}
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-white/80 border border-slate-200/70">
                      <p className="text-[10px] text-slate-500">
                        {isBn ? 'ক্লাউড (Firebase)' : 'Cloud (Firebase)'}
                      </p>
                      <p className="font-extrabold text-slate-900">
                        ৳ {activeParityReport.cloudDepositTotal.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {isBn ? `${activeParityReport.cloudDepositCount}টি ডিপোজিট` : `${activeParityReport.cloudDepositCount} deposits`}
                      </p>
                    </div>
                  </div>
                  {activeParityReport.onlyLocalSamples.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      <p className="font-bold text-amber-900">
                        {isBn ? 'শুধু এই ডিভাইসে আছে (ক্লাউডে নেই):' : 'Only on this device (not in cloud):'}
                      </p>
                      {activeParityReport.onlyLocalSamples.map((item, i) => (
                        <p key={`${item.receiptNo}_${i}`} className="text-[11px] text-amber-900/90">
                          • #{item.receiptNo} — {item.partnerName}: ৳ {item.amount.toLocaleString()} ({item.date})
                        </p>
                      ))}
                    </div>
                  )}
                  {activeParityReport.onlyCloudSamples.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      <p className="font-bold text-sky-900">
                        {isBn ? 'ক্লাউডে আছে (এই ডিভাইসে আসেনি):' : 'In cloud (missing locally):'}
                      </p>
                      {activeParityReport.onlyCloudSamples.map((item, i) => (
                        <p key={`${item.receiptNo}_${i}`} className="text-[11px] text-sky-900/90">
                          • #{item.receiptNo} — {item.partnerName}: ৳ {item.amount.toLocaleString()} ({item.date})
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Error / Feedback Banner */}
              {(feedback || syncState.errorMessage) && (() => {
                const rawMsg = String(feedback?.text || syncState.errorMessage || '').trim();
                const isQuotaRaw = /quota_exceeded_paused|resource-exhausted|quota limit exceeded|quota exceeded/i.test(rawMsg);
                const isJsonErr = rawMsg.startsWith('{') && rawMsg.includes('"operationType"');
                const displayMsg = isQuotaRaw
                  ? isBn
                    ? 'Firebase ফ্রি প্ল্যানের সাময়িক ক্লাউড লিমিট পূর্ণ হয়েছে — আপনার সব হিসাব ডিভাইসে ১০০% নিরাপদ আছে। লিমিট রিসেট হলে স্বয়ংক্রিয়ভাবে আবার সিঙ্ক হবে।'
                    : 'Firebase free-tier cloud quota reached — all data is safely saved on this device and will resume syncing after reset.'
                  : isJsonErr
                  ? isBn
                    ? 'একটি রেকর্ডের ক্লাউড অনুমতি বা ফরম্যাটে সমস্যা পাওয়া গেছে — আপনার সব হিসাব ডিভাইসে নিরাপদ আছে।'
                    : 'A record could not be synced due to cloud rules — all data remains safe on this device.'
                  : rawMsg;
                const isSuccess = feedback?.type === 'success';
                return (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                      isSuccess
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : isQuotaRaw
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {isSuccess ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isQuotaRaw ? 'text-amber-600' : 'text-rose-600'
                        }`}
                      />
                    )}
                    <span className="leading-relaxed">{displayMsg}</span>
                  </div>
                );
              })()}

              {/* Current Workspace Data Summary */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">{isBn ? 'সদস্য / ঋণ' : 'Members / Loans'}</p>
                    <p className="font-bold text-slate-900">
                      {syncState.syncedCounts.members} / {syncState.syncedCounts.loans}
                    </p>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">{isBn ? 'পার্টনার' : 'Partners'}</p>
                    <p className="font-bold text-slate-900">{syncState.syncedCounts.partners}</p>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-amber-600 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">{isBn ? 'লেনদেন' : 'Transactions'}</p>
                    <p className="font-bold text-slate-900">{syncState.syncedCounts.transactions}</p>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-purple-600 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">{isBn ? 'ব্যবসা প্রজেক্ট' : 'Businesses'}</p>
                    <p className="font-bold text-slate-900">{syncState.syncedCounts.businesses}</p>
                  </div>
                </div>
              </div>

              {/* Bootstrapped Owner: Co-Admin Request Approval & List */}
              {syncState.isBootstrappedOwner && (
                <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-emerald-700" />
                      {isBn ? 'সহ-পরিচালক অনুমোদন ও তালিকা' : 'Co-Manager Access Control'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadPendingRequests()}
                      disabled={loadingRequests}
                      className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingRequests ? 'animate-spin' : ''}`} />
                      <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
                    </button>
                  </div>

                  {pendingRequests.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-amber-800">
                        {isBn ? `অপেক্ষমাণ অনুরোধ (${pendingRequests.length})` : `Pending Requests (${pendingRequests.length})`}
                      </p>
                      {pendingRequests.map((req) => (
                        <div
                          key={req.uid}
                          className="p-2.5 rounded-xl bg-white border border-amber-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{req.displayName}</p>
                            <p className="text-xs font-mono text-slate-500 truncate">{req.email}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={actionBusy !== null}
                              onClick={() => void handleApproveCoAdmin(req)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              {actionBusy === `approve_${req.uid}` ? '...' : isBn ? 'অনুমোদন' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy !== null}
                              onClick={() => void handleRejectCoAdmin(req)}
                              className="px-2 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              {isBn ? 'বাতিল' : 'Reject'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {syncState.coAdminEmails && syncState.coAdminEmails.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-600">
                        {isBn ? 'অনুমোদিত সহ-পরিচালক ইমেইল:' : 'Approved Co-Managers:'}
                      </p>
                      {syncState.coAdminEmails.map((email) => (
                        <div
                          key={email}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-mono text-slate-700 truncate">{email}</span>
                          <button
                            type="button"
                            disabled={actionBusy !== null}
                            onClick={() => void handleRemoveCoAdmin(email)}
                            className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                            title={isBn ? 'সরিয়ে দিন' : 'Remove'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    pendingRequests.length === 0 && (
                      <p className="text-xs text-slate-500">
                        {isBn
                          ? 'এখনও কোনো সহ-পরিচালক অনুরোধ আসেনি। অন্য পরিচালক তাদের ফোনে Google দিয়ে যুক্ত হয়ে অনুরোধ পাঠালে এখানে দেখা যাবে।'
                          : 'No pending requests. Managers can request Co-Manager access from their device.'}
                      </p>
                    )
                  )}
                </div>
              )}

              {/* Signed-in Non-Admin User: Portal Match or Request Co-Admin */}
              {syncState.userEmail && !syncState.isCloudAdmin && (
                <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-2.5 text-xs">
                  {portalMatch.role === 'MEMBER' || portalMatch.role === 'PARTNER' ? (
                    <p className="text-emerald-800 font-bold">
                      {isBn
                        ? `আপনার ইমেইল "${portalMatch.label}" পোর্টালের সাথে যুক্ত আছে। লগইন পাতায় গিয়ে "Google দিয়ে ১-ক্লিক লগইন" চাপুন।`
                        : `Linked to ${portalMatch.label} portal. Use 1-Tap Google Login on the main login page.`}
                    </p>
                  ) : (
                    <p className="text-amber-900">
                      {isBn
                        ? 'আপনি যদি অফিস ম্যানেজার/পরিচালক হন, তাহলে মূল কর্তৃপক্ষের অনুমোদনের জন্য নিচের বাটনে চাপুন।'
                        : 'If you are an office manager/director, submit a Co-Manager Cloud Sync request below.'}
                    </p>
                  )}

                  {syncState.coAdminRequestStatus === 'PENDING' ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 font-bold text-xs">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{isBn ? 'সহ-পরিচালক অনুরোধ অনুমোদনের অপেক্ষায়...' : 'Request Pending Approval'}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleRequestCoAdmin()}
                      className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {actionBusy === 'request' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isBn ? 'সহ-পরিচালক ক্লাউড অ্যাক্সেসের অনুরোধ পাঠান' : 'Request Co-Manager Cloud Access'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Actions */}
              {!syncState.userEmail ? (
                <button
                  type="button"
                  disabled={actionBusy === 'connect'}
                  onClick={handleConnect}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
                >
                  {actionBusy === 'connect' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Cloud className="w-4 h-4" />
                  )}
                  <span>
                    {isBn ? 'Google অ্যাকাউন্ট দিয়ে ক্লাউড চালু করুন' : 'Connect Google Cloud Account'}
                  </span>
                </button>
              ) : (
                <div className="space-y-2.5">
                  {syncState.isCloudAdmin && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={actionBusy !== null}
                          onClick={handlePush}
                          className="min-h-[44px] py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {actionBusy === 'push' ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <UploadCloud className="w-4 h-4" />
                          )}
                          <span>{isBn ? 'ক্লাউডে পাঠান' : 'Push to Cloud'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={actionBusy !== null}
                          onClick={handlePull}
                          className="min-h-[44px] py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {actionBusy === 'pull' ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <DownloadCloud className="w-4 h-4" />
                          )}
                          <span>{isBn ? 'ক্লাউড থেকে আনুন' : 'Pull from Cloud'}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => void handleVerifyParity()}
                        className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {actionBusy === 'parity' ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-emerald-700" />
                        )}
                        <span>{isBn ? 'ক্লাউডের সাথে হিসাব মিলান ও যাচাই করুন' : 'Verify Local vs Cloud Totals'}</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{isBn ? 'Google ক্লাউড সংযোগ বিচ্ছিন্ন করুন' : 'Disconnect Google Cloud'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
};
