import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Language, ActiveModal } from './types';
import {
  BrandingSettings,
  FinancialFormulaConfig,
  FinancialState,
  TransactionRecord,
  ApprovalRequest,
  DataMode,
} from './types/dashboard';
import {
  DEFAULT_BRANDING,
  DEFAULT_FORMULA_CONFIG,
  getActiveBranding,
  normalizeLoginSubtitle,
  sanitizeSomitiName,
} from './data/defaultSettings';
import {
  EMPTY_FINANCIAL_STATE,
  AUDITED_FINANCIAL_STATE,
  INITIAL_TRANSACTIONS,
  INITIAL_APPROVALS,
} from './data/mockFinancialData';

import { LoginCard } from './components/LoginCard';
import { LandingBannerView } from './components/LandingBannerView';
import { Footer } from './components/Footer';
import { ForgotPasswordModal } from './components/ForgotPasswordModal';
import { RegisterModal } from './components/RegisterModal';
import { AboutModal } from './components/AboutModal';
import { RulesModal } from './components/RulesModal';
import { LoanCalculatorModal } from './components/LoanCalculatorModal';
import { ContactModal } from './components/ContactModal';
import { MemberApplicationPage } from './components/public/MemberApplicationPage';
import { LoanCalculatorPage } from './components/public/LoanCalculatorPage';
import { ContactSupportPage } from './components/public/ContactSupportPage';
import { PublicPortalConfig } from './types/publicPortal';
import {
  fetchPublicPortalConfig,
  getCachedPublicPortalConfig,
} from './services/publicPortalService';

import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { MemberDashboardLayout } from './components/member/MemberDashboardLayout';
import { PartnerPortalDashboard } from './components/partner/PartnerPortalDashboard';
import { memberService, hashPassword } from './services/memberService';
import { partnerService } from './services/partnerService';
import { partnerApplicationService } from './services/partnerApplicationService';
import { userService } from './services/userService';
import { CertificateVerificationModal } from './components/common/CertificateVerificationModal';
import { PWAInstallButton } from './components/common/PWAInstallButton';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { cloudSyncService } from './services/cloudSyncService';
import { portalUsageService } from './services/portalUsageService';
import { emitCloudSyncApplied, emitLocalStorageMutation, isApplyingRemoteSync } from './utils/cloudSyncBus';
import { buildLiveFinancialState } from './utils/somitiFundHelper';
import { runSilentAlamin10kPurge } from './utils/alaminPurgeHelper';
import { runSilentSajal12860Purge } from './utils/sajal12860PurgeHelper';
import { runSilentJehadAlaminFullPurge } from './utils/jehadAlaminPurgeHelper';
import { runPartnerDedupeAndRemap } from './utils/partnerDedupeHelper';
import { runSilentLedgerDedupeAndHeal } from './utils/ledgerDedupeHelper';
import { runPartnerDepositRecoveryAndHeal } from './utils/partnerDataRecovery';
import { runSilentMohsinaLoanFix } from './utils/mohsinaLoanFixHelper';
import {
  ensureAdminCredentialsMigrated,
  verifyAdminCredentials,
  checkLoginThrottle,
  recordFailedLogin,
  clearLoginThrottle,
  createSignedSession,
  verifyActiveSession,
  touchSessionActivity,
  clearAllSessions,
  hasTabPortalSession,
  PORTAL_WARNING_BEFORE_MS,
} from './utils/security';

export default function App() {
  // Navigation View State: 'DASHBOARD' | 'LOGIN' | 'MEMBER_PORTAL' | 'PARTNER_PORTAL'
  const [currentView, setCurrentView] = useState<'DASHBOARD' | 'LOGIN' | 'MEMBER_PORTAL' | 'PARTNER_PORTAL'>('LOGIN');
  const [showIntroScreen, setShowIntroScreen] = useState<boolean>(false);
  const [publicPage, setPublicPage] = useState<'login' | 'application' | 'calculator' | 'contact'>('login');
  const [publicConfig, setPublicConfig] = useState<PublicPortalConfig>(() => getCachedPublicPortalConfig());
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('bbl_admin_logged_in') === 'true';
    } catch {
      return false;
    }
  });
  const [loggedMemberId, setLoggedMemberId] = useState<string | null>(() => hasTabPortalSession('MEMBER_PORTAL'));
  const [loggedPartnerId, setLoggedPartnerId] = useState<string | null>(() => hasTabPortalSession('PARTNER_PORTAL'));
  const [loggedStaffUserId, setLoggedStaffUserId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('bbl_logged_staff_userid');
    } catch {
      return null;
    }
  });

  // Shared Core State
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('bbl_preferred_lang');
      return saved === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });
  const [branding, setBranding] = useState<BrandingSettings>(DEFAULT_BRANDING);
  const [formulaConfig, setFormulaConfig] = useState<FinancialFormulaConfig>(DEFAULT_FORMULA_CONFIG);
  const [dataMode, setDataMode] = useState<DataMode>('empty');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [verifyCertNumber, setVerifyCertNumber] = useState<string | null>(null);

  // Sync public portal config (logo, tagline, social links, form rules, loan calculator config)
  useEffect(() => {
    let active = true;
    void fetchPublicPortalConfig().then((cfg) => {
      if (active) setPublicConfig(cfg);
    });
    const handleConfigUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<PublicPortalConfig>).detail;
      if (detail) {
        setPublicConfig(detail);
      } else {
        setPublicConfig(getCachedPublicPortalConfig());
      }
    };
    window.addEventListener('bbl_public_config_updated', handleConfigUpdated);
    return () => {
      active = false;
      window.removeEventListener('bbl_public_config_updated', handleConfigUpdated);
    };
  }, []);

  // Financial Data State — Zero demo figures, load user calculation if saved
  const [financialState, setFinancialState] = useState<FinancialState>(() => {
    try {
      const saved = localStorage.getItem('bbl_user_financial_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return { ...EMPTY_FINANCIAL_STATE, ...parsed };
        }
      }
    } catch {}
    return EMPTY_FINANCIAL_STATE;
  });
  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => {
    try {
      const saved = localStorage.getItem('bbl_transactions_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_TRANSACTIONS;
  });
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(() => {
    try {
      const saved = localStorage.getItem('bbl_approvals_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_APPROVALS;
  });

  const [cloudSyncRevision, setCloudSyncRevision] = useState(0);
  const lastTransactionsJsonRef = useRef<string>(JSON.stringify(transactions));
  const lastApprovalsJsonRef = useRef<string>(JSON.stringify(approvals));
  const lastPersistedFinancialJsonRef = useRef<string>((() => {
    try {
      return localStorage.getItem('bbl_user_financial_state') || '';
    } catch {
      return '';
    }
  })());
  const isHydratingFromCloudRef = useRef<boolean>(false);
  const cloudHydrationTimerRef = useRef<number | null>(null);

  // Ensure cloud sync service initializes early on mount & listen for remote snapshot updates
  useEffect(() => {
    const unsub = cloudSyncService.subscribe(() => {});
    const handleCloudUpdate = (event: Event) => {
      const customEv = event as CustomEvent<{ keys?: string[] }>;
      const updatedKeys = customEv.detail?.keys || [];
      isHydratingFromCloudRef.current = true;
      if (cloudHydrationTimerRef.current !== null) {
        window.clearTimeout(cloudHydrationTimerRef.current);
        cloudHydrationTimerRef.current = null;
      }
      try {
        if (updatedKeys.length === 0 || updatedKeys.includes('bbl_transactions_v1')) {
          if (dataMode === 'empty') {
            const savedTrx = localStorage.getItem('bbl_transactions_v1');
            if (savedTrx) {
              const parsed = JSON.parse(savedTrx);
              if (Array.isArray(parsed)) {
                lastTransactionsJsonRef.current = savedTrx;
                setTransactions(parsed);
              }
            }
          }
        }
        if (updatedKeys.length === 0 || updatedKeys.includes('bbl_approvals_v1')) {
          const savedApp = localStorage.getItem('bbl_approvals_v1');
          if (savedApp) {
            const parsed = JSON.parse(savedApp);
            if (Array.isArray(parsed)) {
              lastApprovalsJsonRef.current = savedApp;
              setApprovals(parsed);
            }
          }
        }
        if (updatedKeys.length === 0 || updatedKeys.includes('bbl_branding_settings')) {
          const savedBranding = localStorage.getItem('bbl_branding_settings');
          if (savedBranding) {
            const parsed = JSON.parse(savedBranding);
            if (parsed && typeof parsed === 'object') {
              const merged = { ...DEFAULT_BRANDING, ...parsed };
              merged.loginGreetingSubtitle = normalizeLoginSubtitle(merged.loginGreetingSubtitle);
              if (!merged.logoUrl) {
                merged.logoUrl = DEFAULT_BRANDING.logoUrl;
              }
              if (merged.banglaName) {
                merged.banglaName = sanitizeSomitiName(merged.banglaName);
              }
              setBranding(merged);
            }
          }
        }
        if (updatedKeys.length === 0 || updatedKeys.includes('bbl_formula_config')) {
          const savedFormulas = localStorage.getItem('bbl_formula_config');
          if (savedFormulas) {
            const parsed = JSON.parse(savedFormulas);
            if (parsed && typeof parsed === 'object') {
              setFormulaConfig({ ...DEFAULT_FORMULA_CONFIG, ...parsed });
            }
          }
        }
        if (updatedKeys.length === 0 || updatedKeys.includes('bbl_user_financial_state')) {
          if (dataMode === 'empty') {
            const savedFin = localStorage.getItem('bbl_user_financial_state');
            if (savedFin) {
              lastPersistedFinancialJsonRef.current = savedFin;
              const parsed = JSON.parse(savedFin);
              if (parsed && typeof parsed === 'object') {
                setFinancialState({ ...EMPTY_FINANCIAL_STATE, ...parsed });
              }
            }
          }
        }
      } catch {
        // ignore parse errors
      } finally {
        try {
          if (dataMode === 'empty') {
            const rawFin = localStorage.getItem('bbl_user_financial_state');
            const rawTrx = localStorage.getItem('bbl_transactions_v1');
            const parsedFin = rawFin ? JSON.parse(rawFin) : EMPTY_FINANCIAL_STATE;
            const parsedTrx = rawTrx ? JSON.parse(rawTrx) : [];
            const liveFin = buildLiveFinancialState(
              { ...EMPTY_FINANCIAL_STATE, ...(parsedFin && typeof parsedFin === 'object' ? parsedFin : {}) },
              Array.isArray(parsedTrx) ? parsedTrx : []
            );
            lastPersistedFinancialJsonRef.current = JSON.stringify(liveFin);
          }
        } catch {}
        setCloudSyncRevision((rev) => rev + 1);
        cloudHydrationTimerRef.current = window.setTimeout(() => {
          isHydratingFromCloudRef.current = false;
          cloudHydrationTimerRef.current = null;
        }, 300);
      }
    };

    const handleLocalTransactionSync = () => {
      try {
        const savedTrx = localStorage.getItem('bbl_transactions_v1');
        if (savedTrx) {
          const parsed = JSON.parse(savedTrx);
          if (Array.isArray(parsed)) {
            lastTransactionsJsonRef.current = savedTrx;
            setTransactions(parsed);
          }
        }
        const savedApp = localStorage.getItem('bbl_approvals_v1');
        if (savedApp) {
          const parsedApp = JSON.parse(savedApp);
          if (Array.isArray(parsedApp)) {
            lastApprovalsJsonRef.current = savedApp;
            setApprovals(parsedApp);
          }
        }
      } catch {}
    };

    const handleRecomputeLiveFinancialState = () => {
      try {
        handleLocalTransactionSync();
        if (dataMode === 'empty') {
          const rawFin = localStorage.getItem('bbl_user_financial_state');
          const rawTrx = localStorage.getItem('bbl_transactions_v1');
          const parsedFin = rawFin ? JSON.parse(rawFin) : EMPTY_FINANCIAL_STATE;
          const parsedTrx = rawTrx ? JSON.parse(rawTrx) : [];
          const liveFin = buildLiveFinancialState(
            { ...EMPTY_FINANCIAL_STATE, ...(parsedFin && typeof parsedFin === 'object' ? parsedFin : {}) },
            Array.isArray(parsedTrx) ? parsedTrx : []
          );
          const serialized = JSON.stringify(liveFin);
          setFinancialState(liveFin);
          const isAdminActive =
            localStorage.getItem('bbl_admin_logged_in') === 'true' || cloudSyncService.getState().isCloudAdmin;
          const hasCloudAdminHint = Boolean(localStorage.getItem('bbl_cloud_admin_uid_hint_v1'));
          const syncStatusNow = cloudSyncService.getState().status;
          const canMutateCloudSettings =
            !isHydratingFromCloudRef.current &&
            !isApplyingRemoteSync() &&
            syncStatusNow === 'CONNECTED' &&
            (!hasCloudAdminHint || cloudSyncService.getState().isCloudAdmin);
          if (isAdminActive && serialized !== lastPersistedFinancialJsonRef.current) {
            lastPersistedFinancialJsonRef.current = serialized;
            localStorage.setItem('bbl_user_financial_state', serialized);
            if (canMutateCloudSettings) {
              emitLocalStorageMutation('bbl_user_financial_state');
            }
          }
        }
      } catch {}
      setCloudSyncRevision((rev) => rev + 1);
    };

    const handleStorageMutated = (event: Event) => {
      const key = (event as CustomEvent<{ key?: string }>).detail?.key;
      if (
        key &&
        key !== 'bbl_partner_monthly_contributions' &&
        key !== 'bbl_partner_share_snapshots_v1' &&
        key !== 'bbl_user_financial_state'
      ) {
        setCloudSyncRevision((rev) => rev + 1);
      }
    };

    const handleRevisionBump = () => {
      setCloudSyncRevision((rev) => rev + 1);
    };

    window.addEventListener('bbl_cloud_sync_updated', handleCloudUpdate);
    window.addEventListener('bbl_transactions_updated', handleLocalTransactionSync);
    window.addEventListener('bbl_recompute_live_financial_state', handleRecomputeLiveFinancialState);
    window.addEventListener('bbl_local_storage_mutated', handleStorageMutated);
    window.addEventListener('bbl_partners_updated', handleRevisionBump);
    window.addEventListener('bbl_receipts_updated', handleRevisionBump);
    return () => {
      unsub();
      if (cloudHydrationTimerRef.current !== null) {
        window.clearTimeout(cloudHydrationTimerRef.current);
        cloudHydrationTimerRef.current = null;
      }
      window.removeEventListener('bbl_cloud_sync_updated', handleCloudUpdate);
      window.removeEventListener('bbl_transactions_updated', handleLocalTransactionSync);
      window.removeEventListener('bbl_recompute_live_financial_state', handleRecomputeLiveFinancialState);
      window.removeEventListener('bbl_local_storage_mutated', handleStorageMutated);
      window.removeEventListener('bbl_partners_updated', handleRevisionBump);
      window.removeEventListener('bbl_receipts_updated', handleRevisionBump);
    };
  }, [dataMode]);

  // Persist transactions and approvals to localStorage whenever in normal workspace mode
  useEffect(() => {
    if (dataMode === 'empty') {
      try {
        const serialized = JSON.stringify(transactions);
        localStorage.setItem('bbl_transactions_v1', serialized);
        if (!isHydratingFromCloudRef.current && serialized !== lastTransactionsJsonRef.current) {
          lastTransactionsJsonRef.current = serialized;
          emitLocalStorageMutation('bbl_transactions_v1');
        } else {
          lastTransactionsJsonRef.current = serialized;
        }
      } catch {}
    }
  }, [transactions, dataMode]);

  useEffect(() => {
    try {
      const serialized = JSON.stringify(approvals);
      localStorage.setItem('bbl_approvals_v1', serialized);
      if (!isHydratingFromCloudRef.current && serialized !== lastApprovalsJsonRef.current) {
        lastApprovalsJsonRef.current = serialized;
        emitLocalStorageMutation('bbl_approvals_v1');
      } else {
        lastApprovalsJsonRef.current = serialized;
      }
    } catch {}
  }, [approvals]);

  // Sync data mode
  useEffect(() => {
    if (dataMode === 'empty') {
      try {
        const saved = localStorage.getItem('bbl_user_financial_state');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') {
            setFinancialState({ ...EMPTY_FINANCIAL_STATE, ...parsed });
          } else {
            setFinancialState(EMPTY_FINANCIAL_STATE);
          }
        } else {
          setFinancialState(EMPTY_FINANCIAL_STATE);
        }
      } catch {
        setFinancialState(EMPTY_FINANCIAL_STATE);
      }

      try {
        const savedTrx = localStorage.getItem('bbl_transactions_v1');
        if (savedTrx) {
          const parsedTrx = JSON.parse(savedTrx);
          if (Array.isArray(parsedTrx)) {
            setTransactions(parsedTrx);
            return;
          }
        }
      } catch {}
      setTransactions([]);
    } else {
      setFinancialState(AUDITED_FINANCIAL_STATE);
      setTransactions(INITIAL_TRANSACTIONS);
    }
  }, [dataMode]);

  // Load preferences from localStorage on mount with isolated try/catch per key
  useEffect(() => {
    try {
      const activeViewOnMount = localStorage.getItem('bbl_active_view');
      const isAdminMount = localStorage.getItem('bbl_admin_logged_in') === 'true';
      const hasCloudAdminHint = Boolean(localStorage.getItem('bbl_cloud_admin_uid_hint_v1'));
      const allowStartupRepair =
        isAdminMount &&
        !hasCloudAdminHint &&
        activeViewOnMount !== 'MEMBER_PORTAL' &&
        activeViewOnMount !== 'PARTNER_PORTAL';
      try {
        localStorage.removeItem('bbl_purge_alamin_10k_v1');
        localStorage.removeItem('bbl_purge_jehad_alamin_full_v1');
        localStorage.removeItem('bbl_purge_jehad_alamin_full_v1_ts');
        localStorage.removeItem('bbl_purge_sajal_12860_v1');
        localStorage.removeItem('bbl_partner_ledger_wipe_2026_v1');
        localStorage.removeItem('bbl_partner_ledger_wipe_2026_ts_v1');
        localStorage.removeItem('bbl_reset_sajal_hafijul_2026_v1');
        localStorage.removeItem('bbl_reset_sajal_hafijul_2026_v1_ts');
      } catch {}
      // SAFETY LOCK: Never run silent auto-purge, auto-wipe, or auto-dedupe on app startup.
      // Financial mutations only happen through explicit Admin actions.
      const emptyRepair = { changed: false, changedKeys: [] as string[], affectedDomains: [] as string[] };
      const purgeRes = emptyRepair;
      const sajalPurgeRes = emptyRepair;
      const jehadAlaminPurgeRes = emptyRepair;
      const partnerDedupeRes = emptyRepair;
      const dedupeRes = emptyRepair;
      const recoveryRes = emptyRepair;
      const mohsinaFixRes = emptyRepair;
      if (
        purgeRes.changed ||
        sajalPurgeRes.changed ||
        jehadAlaminPurgeRes.changed ||
        partnerDedupeRes.changed ||
        dedupeRes.changed ||
        recoveryRes.changed ||
        mohsinaFixRes.changed
      ) {
        const rawTrx = localStorage.getItem('bbl_transactions_v1');
        const nextTrx = rawTrx ? JSON.parse(rawTrx) : [];
        if (Array.isArray(nextTrx)) {
          lastTransactionsJsonRef.current = JSON.stringify(nextTrx);
          setTransactions(nextTrx);
        }
        const rawApp = localStorage.getItem('bbl_approvals_v1');
        const nextApp = rawApp ? JSON.parse(rawApp) : [];
        if (Array.isArray(nextApp)) {
          lastApprovalsJsonRef.current = JSON.stringify(nextApp);
          setApprovals(nextApp);
        }
        const rawFin = localStorage.getItem('bbl_user_financial_state');
        const baseFin = rawFin ? JSON.parse(rawFin) : EMPTY_FINANCIAL_STATE;
        const recomputedFin = buildLiveFinancialState(
          { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
          Array.isArray(nextTrx) ? nextTrx : []
        );
        const finStr = JSON.stringify(recomputedFin);
        lastPersistedFinancialJsonRef.current = finStr;
        localStorage.setItem('bbl_user_financial_state', finStr);
        setFinancialState(recomputedFin);
        emitCloudSyncApplied([
          ...purgeRes.changedKeys,
          ...sajalPurgeRes.changedKeys,
          ...jehadAlaminPurgeRes.changedKeys,
          ...partnerDedupeRes.changedKeys,
          ...dedupeRes.changedKeys,
          ...recoveryRes.changedKeys,
          ...mohsinaFixRes.changedKeys,
          'bbl_user_financial_state',
        ]);
      }
    } catch {}

    try {
      const savedLang = localStorage.getItem('bbl_preferred_lang') as Language | null;
      if (savedLang === 'bn' || savedLang === 'en') {
        setLang(savedLang);
      }
    } catch {}

    try {
      const savedBranding = localStorage.getItem('bbl_branding_settings');
      if (savedBranding) {
        const parsed = JSON.parse(savedBranding);
        if (parsed && typeof parsed === 'object') {
          const merged = { ...DEFAULT_BRANDING, ...parsed };
          merged.loginGreetingSubtitle = normalizeLoginSubtitle(merged.loginGreetingSubtitle);
          if (!merged.logoUrl) {
            merged.logoUrl = DEFAULT_BRANDING.logoUrl;
          }
          if (merged.banglaName) {
            merged.banglaName = sanitizeSomitiName(merged.banglaName);
          }
          setBranding(merged);
        }
      }
    } catch {}

    try {
      const savedFormulas = localStorage.getItem('bbl_formula_config');
      if (savedFormulas) {
        const parsed = JSON.parse(savedFormulas);
        if (parsed && typeof parsed === 'object') {
          setFormulaConfig({ ...DEFAULT_FORMULA_CONFIG, ...parsed });
        }
      }
    } catch {}

    // Migrate legacy plaintext admin password & validate signed session integrity
    ensureAdminCredentialsMigrated().then(async () => {
      const check = await verifyActiveSession();
      if (!check.valid || !check.session) {
        setIsAdminLoggedIn(false);
        setLoggedStaffUserId(null);
        setLoggedMemberId(null);
        setLoggedPartnerId(null);
        setCurrentView('LOGIN');
      } else {
        if (check.session.view === 'DASHBOARD') {
          setIsAdminLoggedIn(true);
          setLoggedStaffUserId(check.session.staffUserId || null);
          setCurrentView('DASHBOARD');
        } else if (check.session.view === 'MEMBER_PORTAL') {
          setLoggedMemberId(check.session.actorId);
          setCurrentView('MEMBER_PORTAL');
        } else if (check.session.view === 'PARTNER_PORTAL') {
          setLoggedPartnerId(check.session.actorId);
          setCurrentView('PARTNER_PORTAL');
        }
      }
    });

    try {
      // Check if external QR code scan or URL query contains verify_cert
      const params = new URLSearchParams(window.location.search);
      const verifyParam = params.get('verify_cert');
      if (verifyParam) {
        setVerifyCertNumber(verifyParam);
      }
    } catch {
      setCurrentView('LOGIN');
    }
  }, []);

  const handleToggleLang = () => {
    const nextLang: Language = lang === 'bn' ? 'en' : 'bn';
    setLang(nextLang);
    try {
      localStorage.setItem('bbl_preferred_lang', nextLang);
    } catch {
      // ignore
    }
  };

  const handleSaveBranding = (updated: BrandingSettings) => {
    setBranding(updated);
    try {
      localStorage.setItem('bbl_branding_settings', JSON.stringify(updated));
      emitLocalStorageMutation('bbl_branding_settings');
    } catch {
      // ignore
    }
    memberService.syncAllMembersFeeSettings(updated);
  };

  const handleSaveFormulaConfig = (updated: FinancialFormulaConfig) => {
    setFormulaConfig(updated);
    try {
      localStorage.setItem('bbl_formula_config', JSON.stringify(updated));
      emitLocalStorageMutation('bbl_formula_config');
    } catch {
      // ignore
    }
  };

  const handleSwitchView = (view: 'DASHBOARD' | 'LOGIN' | 'MEMBER_PORTAL' | 'PARTNER_PORTAL') => {
    setCurrentView(view);
    try {
      localStorage.setItem('bbl_active_view', view);
    } catch {
      // ignore
    }
  };

  const handleToggleDataMode = () => {
    setDataMode((prev) => (prev === 'empty' ? 'audited' : 'empty'));
  };

  const [loginError, setLoginError] = useState<string | null>(null);
  const [googleLoginBusy, setGoogleLoginBusy] = useState<boolean>(false);
  const [sessionWarningSec, setSessionWarningSec] = useState<number | null>(null);
  const [offlineCacheNotice, setOfflineCacheNotice] = useState<string | null>(null);

  // Banking-style inactivity & background auto-logout:
  // - Admin/Staff: 30-min persistent session (safe when switching apps to copy info)
  // - Members/Partners: tab-lifetime session + 3-min idle/background auto-logout with 30s warning
  useEffect(() => {
    if (currentView === 'LOGIN') {
      setSessionWarningSec(null);
      return;
    }

    const isPortalView = currentView === 'MEMBER_PORTAL' || currentView === 'PARTNER_PORTAL';
    let lastTouch = 0;
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastTouch > 5000) {
        lastTouch = now;
        touchSessionActivity();
      }
      setSessionWarningSec(null);
    };

    const forceLogout = (reason?: 'EXPIRED' | 'IDLE' | 'TAMPERED' | 'NONE') => {
      setSessionWarningSec(null);
      setOfflineCacheNotice(null);
      portalUsageService.clearCurrentVisitSession();
      clearAllSessions();
      if (!cloudSyncService.getState().isCloudAdmin) {
        void cloudSyncService.disconnectGoogleCloud();
      }
      setIsAdminLoggedIn(false);
      setLoggedStaffUserId(null);
      setLoggedMemberId(null);
      setLoggedPartnerId(null);
      setShowIntroScreen(false);
      setCurrentView('LOGIN');
      setLoginError(
        reason === 'IDLE'
          ? isPortalView
            ? 'নিরাপত্তার স্বার্থে কিছু সময় নিষ্ক্রিয় বা অ্যাপের বাইরে থাকায় আপনার অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে লগআউট হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।'
            : 'নিরাপত্তার স্বার্থে দীর্ঘ সময় নিষ্ক্রিয় থাকায় আপনার সেশন স্বয়ংক্রিয়ভাবে লগআউট হয়েছে। পুনরায় লগইন করুন।'
          : 'সেশনের মেয়াদ শেষ হয়েছে বা তথ্য পরিবর্তিত হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।'
      );
    };

    const checkSessionNow = async () => {
      const check = await verifyActiveSession();
      if (!check.valid) {
        forceLogout(check.reason);
        return;
      }
      if (
        isPortalView &&
        typeof check.remainingIdleMs === 'number' &&
        check.remainingIdleMs <= PORTAL_WARNING_BEFORE_MS
      ) {
        setSessionWarningSec(Math.max(1, Math.ceil(check.remainingIdleMs / 1000)));
      } else {
        setSessionWarningSec(null);
      }
    };

    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkSessionNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    const intervalMs = isPortalView ? 1000 : 30000;
    const interval = window.setInterval(() => {
      void checkSessionNow();
    }, intervalMs);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleActivity));
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.clearInterval(interval);
    };
  }, [currentView]);

  const handleLoginAttempt = async ({ userId, password }: { userId: string; password?: string; rememberMe: boolean }) => {
    setLoginError(null);
    const cleanId = userId
      .replace(/[০-৯]/g, (ch) => String('০১২৩৪৫৬৭৮৯'.indexOf(ch)))
      .trim();
    const cleanPass = password || '';

    // 0. Brute-force rate-limit check
    const throttle = checkLoginThrottle(cleanId);
    if (!throttle.allowed) {
      setLoginError(
        lang === 'bn'
          ? `একাধিক ভুল পাসওয়ার্ডের কারণে নিরাপত্তার স্বার্থে লগইন সাময়িকভাবে লক করা হয়েছে। অনুগ্রহ করে ${throttle.remainingSeconds} সেকেন্ড পর চেষ্টা করুন।`
          : `Too many failed attempts. Please wait ${throttle.remainingSeconds} seconds before retrying.`
      );
      return;
    }

    // 1. Super Admin Salted SHA-256 Authentication (No hardcoded backdoor bypass)
    const isSuperAdminValid = await verifyAdminCredentials(cleanId, cleanPass);
    if (isSuperAdminValid) {
      clearLoginThrottle(cleanId);
      setIsAdminLoggedIn(true);
      setLoggedStaffUserId(null);
      setLoggedMemberId(null);
      setLoggedPartnerId(null);
      await createSignedSession('DASHBOARD', cleanId, null);
      setCurrentView('DASHBOARD');
      return;
    }

    // 1B. Manager / General Admin / Staff RBAC Authentication
    if (cleanPass) {
      const staffAuth = await userService.verifyStaffLogin(cleanId, cleanPass);
      if (staffAuth.success && staffAuth.user) {
        clearLoginThrottle(cleanId);
        setIsAdminLoggedIn(true);
        setLoggedStaffUserId(staffAuth.user.id);
        setLoggedMemberId(null);
        setLoggedPartnerId(null);
        await createSignedSession('DASHBOARD', staffAuth.user.id, staffAuth.user.id);
        setCurrentView('DASHBOARD');
        return;
      }

      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      const isCloudAdminActive = cloudSyncService.getState().isCloudAdmin;

      // 2. Cloud-first Cross-Device Portal Login (prevents stale cached passwords/balances on mobile/PWA)
      let cloudCred: Awaited<ReturnType<typeof cloudSyncService.loginPortalWithCredentials>> | null = null;
      if (isOnline && !isCloudAdminActive) {
        cloudCred = await cloudSyncService.loginPortalWithCredentials(cleanId, cleanPass);
        if (cloudCred.success && cloudCred.role === 'MEMBER' && cloudCred.targetId) {
          clearLoginThrottle(cleanId);
          setIsAdminLoggedIn(false);
          setLoggedStaffUserId(null);
          setLoggedPartnerId(null);
          setLoggedMemberId(cloudCred.targetId);
          await createSignedSession('MEMBER_PORTAL', cloudCred.targetId, null);
          setCurrentView('MEMBER_PORTAL');
          return;
        }
        if (cloudCred.success && cloudCred.role === 'PARTNER' && cloudCred.targetId) {
          clearLoginThrottle(cleanId);
          setIsAdminLoggedIn(false);
          setLoggedStaffUserId(null);
          setLoggedMemberId(null);
          setLoggedPartnerId(cloudCred.targetId);
          await createSignedSession('PARTNER_PORTAL', cloudCred.targetId, null);
          setCurrentView('PARTNER_PORTAL');
          return;
        }
        if (
          cloudCred.authDisabled ||
          (!cloudCred.notFound && !cloudCred.wrongCredentials && !cloudCred.networkError && cloudCred.message)
        ) {
          setLoginError(cloudCred.message || 'লগইন সম্পন্ন করা যায়নি।');
          return;
        }
      }

      // 3. Local Member / Partner Authentication (when testing as Cloud Admin, offline, quota paused, or legacy unsynced local account)
      if (!cloudCred?.wrongCredentials) {
        const memberAuth = await memberService.verifyMemberLogin(cleanId, cleanPass);
        if (memberAuth.success && memberAuth.member) {
          const gate = portalUsageService.checkLoginAllowed('MEMBER', memberAuth.member.id, memberAuth.member.portalUid || '');
          if (!gate.allowed) {
            setLoginError(gate.message || 'আজকের লগইন সীমা পূর্ণ হয়েছে।');
            return;
          }
          clearLoginThrottle(cleanId);
          setIsAdminLoggedIn(false);
          setLoggedStaffUserId(null);
          setLoggedPartnerId(null);
          setLoggedMemberId(memberAuth.member.id);
          await createSignedSession('MEMBER_PORTAL', memberAuth.member.id, null);
          if (cloudCred?.networkError || !isOnline) {
            setOfflineCacheNotice(
              lang === 'bn'
                ? 'ক্লাউড সংযোগ/কোটা সীমার কারণে এই ডিভাইসে সর্বশেষ সংরক্ষিত তথ্য দেখানো হচ্ছে।'
                : 'Showing your last synced account info while cloud quota or network is unavailable.'
            );
          } else {
            setOfflineCacheNotice(null);
          }
          if (isCloudAdminActive || !isOnline || cloudCred?.notFound) {
            await cloudSyncService.ensurePortalPasswordSession('MEMBER', memberAuth.member, cleanPass);
          }
          setCurrentView('MEMBER_PORTAL');
          return;
        }

        const partnerAuth = await partnerService.verifyPartnerLogin(cleanId, cleanPass);
        if (partnerAuth.success && partnerAuth.partner) {
          const gate = portalUsageService.checkLoginAllowed('PARTNER', partnerAuth.partner.id, partnerAuth.partner.portalUid || '');
          if (!gate.allowed) {
            setLoginError(gate.message || 'আজকের লগইন সীমা পূর্ণ হয়েছে।');
            return;
          }
          clearLoginThrottle(cleanId);
          setIsAdminLoggedIn(false);
          setLoggedStaffUserId(null);
          setLoggedMemberId(null);
          setLoggedPartnerId(partnerAuth.partner.id);
          await createSignedSession('PARTNER_PORTAL', partnerAuth.partner.id, null);
          if (cloudCred?.networkError || !isOnline) {
            setOfflineCacheNotice(
              lang === 'bn'
                ? 'ক্লাউড সংযোগ/কোটা সীমার কারণে এই ডিভাইসে সর্বশেষ সংরক্ষিত তথ্য দেখানো হচ্ছে।'
                : 'Showing your last synced account info while cloud quota or network is unavailable.'
            );
          } else {
            setOfflineCacheNotice(null);
          }
          if (isCloudAdminActive || !isOnline || cloudCred?.notFound) {
            await cloudSyncService.ensurePortalPasswordSession('PARTNER', partnerAuth.partner, cleanPass);
          }
          setCurrentView('PARTNER_PORTAL');
          return;
        }
      }

      if (cloudCred?.networkError && cloudCred.message) {
        setLoginError(cloudCred.message);
        return;
      }

      // 5. Check if user created a Partner Application that is still awaiting Super Admin approval
      const cleanIdLower = cleanId.toLowerCase();
      const normalizeMobileTail = (val?: string) => {
        const digits = String(val || '').replace(/[^\d]/g, '');
        return digits.length >= 10 ? digits.slice(-10) : digits;
      };
      const cleanMobileTail = normalizeMobileTail(cleanId);
      const pendingApp = partnerApplicationService.getAllApplications().find((app) => {
        if (app.partnerId) return false;
        if (['APPROVED', 'ACTIVE', 'REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(app.status)) return false;
        const matchUser = (app.preferredLoginUserId || '').trim().toLowerCase() === cleanIdLower;
        const matchAppId = app.id.trim().toLowerCase() === cleanIdLower;
        const matchMobile = cleanMobileTail.length >= 10 && normalizeMobileTail(app.primaryMobile) === cleanMobileTail;
        return matchUser || matchAppId || matchMobile;
      });
      if (pendingApp) {
        let passOk = true;
        if (pendingApp.preferredPasswordHash) {
          passOk = (await hashPassword(cleanPass)) === pendingApp.preferredPasswordHash;
        }
        if (passOk) {
          setLoginError(
            lang === 'bn'
              ? `আপনার পার্টনার আবেদন (${pendingApp.id}) বর্তমানে "${pendingApp.status}" অবস্থায় রয়েছে এবং এখনো সমিতি কর্তৃপক্ষ কর্তৃক অনুমোদিত হয়নি। অফিস প্যানেলের "ভর্তি ও আবেদন" অথবা "পার্টনার ডিরেক্টরি" থেকে অনুমোদন সম্পন্ন হলে লগইন সচল হবে।`
              : `Your partner application (${pendingApp.id}) is currently "${pendingApp.status}" and awaiting authority approval before login is activated.`
          );
          return;
        }
      }
    }

    const failInfo = recordFailedLogin(cleanId);
    if (failInfo.locked) {
      setLoginError(
        lang === 'bn'
          ? `৫ বার ভুল প্রচেষ্টার কারণে এই আইডি ${failInfo.remainingSeconds} সেকেন্ডের জন্য লক করা হয়েছে।`
          : `Account locked for ${failInfo.remainingSeconds}s due to 5 failed attempts.`
      );
    } else {
      setLoginError(
        lang === 'bn'
          ? `ইউজার আইডি বা পাসওয়ার্ড সঠিক নয়, অথবা অ্যাকাউন্টটি এখনো অনলাইনে সক্রিয় করা হয়নি। (সতর্কতা: আর ${failInfo.remainingAttempts} বার ভুল করলে ৩ মিনিটের জন্য লক হবে)`
          : `Invalid credentials or account not yet synced online (${failInfo.remainingAttempts} attempts remaining before lockout).`
      );
    }
  };

  const handleGooglePortalLogin = async () => {
    setLoginError(null);
    setGoogleLoginBusy(true);
    try {
      const connectRes = await cloudSyncService.connectGoogleCloud();
      if (!connectRes.success) {
        setLoginError(connectRes.message);
        return;
      }

      const settled = await cloudSyncService.waitForSyncReady(15000);
      if (!settled.userEmail) {
        setLoginError(
          lang === 'bn'
            ? 'Google অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
            : 'Google account could not be verified. Please try again.'
        );
        return;
      }

      const match = cloudSyncService.detectPortalMatchForEmail(settled.userEmail);
      const cleanEmail = settled.userEmail.trim().toLowerCase();

      if (match.role === 'ADMIN') {
        const matchedStaff = settled.isBootstrappedOwner
          ? null
          : userService
              .getAllUsers()
              .find((u) => String(u.email || '').trim().toLowerCase() === cleanEmail && u.status === 'ACTIVE') || null;
        setIsAdminLoggedIn(true);
        setLoggedStaffUserId(matchedStaff?.id || null);
        setLoggedMemberId(null);
        setLoggedPartnerId(null);
        await createSignedSession('DASHBOARD', cleanEmail, matchedStaff?.id || null);
        setCurrentView('DASHBOARD');
        return;
      }

      if (match.role === 'MEMBER' && match.memberId) {
        const gate = portalUsageService.checkLoginAllowed('MEMBER', match.memberId);
        if (!gate.allowed) {
          await cloudSyncService.disconnectGoogleCloud();
          setLoginError(gate.message || 'আজকের লগইন সীমা পূর্ণ হয়েছে।');
          return;
        }
        setIsAdminLoggedIn(false);
        setLoggedStaffUserId(null);
        setLoggedPartnerId(null);
        setLoggedMemberId(match.memberId);
        setOfflineCacheNotice(null);
        await createSignedSession('MEMBER_PORTAL', match.memberId, null);
        setCurrentView('MEMBER_PORTAL');
        return;
      }

      if (match.role === 'PARTNER' && match.partnerId) {
        const gate = portalUsageService.checkLoginAllowed('PARTNER', match.partnerId);
        if (!gate.allowed) {
          await cloudSyncService.disconnectGoogleCloud();
          setLoginError(gate.message || 'আজকের লগইন সীমা পূর্ণ হয়েছে।');
          return;
        }
        setIsAdminLoggedIn(false);
        setLoggedStaffUserId(null);
        setLoggedMemberId(null);
        setLoggedPartnerId(match.partnerId);
        setOfflineCacheNotice(null);
        await createSignedSession('PARTNER_PORTAL', match.partnerId, null);
        setCurrentView('PARTNER_PORTAL');
        return;
      }

      setLoginError(
        lang === 'bn'
          ? `"${settled.userEmail}" ইমেইলটি কোনো পোর্টাল অ্যাকাউন্টের সাথে যুক্ত নয়। আপনার ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন অথবা সমিতির অফিসে যোগাযোগ করুন।`
          : `"${settled.userEmail}" is not linked to any portal account. Please log in with your User ID & Password or contact the office.`
      );
    } catch (err: any) {
      setLoginError(err?.message || (lang === 'bn' ? 'Google লগইনে সমস্যা হয়েছে।' : 'Google login failed.'));
    } finally {
      setGoogleLoginBusy(false);
    }
  };

  // Approval Workflow Handlers
  const handleApproveRequest = (id: string) => {
    const approvedItem = approvals.find((a) => a.id === id);
    if (!approvedItem || approvedItem.status === 'APPROVED') return;

    setApprovals((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: 'APPROVED' as const } : item))
    );

    if (approvedItem.amount) {
      const reqType = String(approvedItem.type || '');
      let referenceType: TransactionRecord['referenceType'] = 'LOAN';
      let debitAccount = '1001-Cash in Hand';
      let creditAccount = '1201-Principal Receivable';

      if (reqType === 'APPROVED_EXPENSE' || reqType === 'EXPENSE_REQUEST') {
        referenceType = 'EXPENSE';
        debitAccount = '5001-Operating Expenses';
        creditAccount = '1001-Cash in Hand';
      } else if (reqType === 'MEMBER_SAVINGS_DEPOSIT') {
        referenceType = 'SAVINGS';
        debitAccount = '1001-Cash in Hand';
        creditAccount = '2001-Member Savings Liability';
      } else if (reqType === 'MEMBER_SAVINGS_WITHDRAWAL' || reqType === 'SAVINGS_WITHDRAWAL') {
        referenceType = 'SAVINGS';
        debitAccount = '2001-Member Savings Liability';
        creditAccount = '1001-Cash in Hand';
      } else if (reqType === 'ADMISSION_FEE_COLLECTION') {
        referenceType = 'ADMISSION';
        debitAccount = '1001-Cash in Hand';
        creditAccount = '4001-Admission Fee Income';
      } else if (reqType === 'INSURANCE_COLLECTION') {
        referenceType = 'INSURANCE';
        debitAccount = '1001-Cash in Hand';
        creditAccount = '2101-Insurance Fund Reserve';
      } else if (reqType === 'PARTNER_DEPOSIT') {
        referenceType = 'PARTNER';
        debitAccount = '1001-Cash in Hand';
        creditAccount = '3001-Partner Capital Equity';
      } else if (reqType === 'BUSINESS_INVESTMENT' || reqType === 'BUSINESS_FUNDING') {
        referenceType = 'BUSINESS';
        debitAccount = '1401-Business Capital Invested';
        creditAccount = '1001-Cash in Hand';
      } else if (reqType === 'LOAN_DISBURSEMENT_REQ' || reqType === 'LOAN_REQUEST') {
        referenceType = 'LOAN';
        debitAccount = '1201-Principal Receivable';
        creditAccount = '1001-Cash in Hand';
      }

      const methodMatch = approvedItem.details.match(/\[পদ্ধতি:\s*(CASH|BANK|BKASH|NAGAD|ROCKET)\]/i);
      const parsedMethod = (methodMatch?.[1]?.toUpperCase() || 'CASH') as TransactionRecord['paymentMethod'];
      const isSavingsTrx =
        reqType === 'MEMBER_SAVINGS_DEPOSIT' ||
        reqType === 'MEMBER_SAVINGS_WITHDRAWAL' ||
        reqType === 'SAVINGS_WITHDRAWAL';

      if (
        (reqType === 'MEMBER_SAVINGS_WITHDRAWAL' || reqType === 'SAVINGS_WITHDRAWAL') &&
        approvedItem.applicantId
      ) {
        const wRes = memberService.recordSavingsWithdrawal({
          memberId: approvedItem.applicantId,
          amount: approvedItem.amount,
          paymentMethod: parsedMethod,
          reason: approvedItem.details,
          actor: 'সমিতি কর্তৃপক্ষ',
        });
        if (wRes.success && wRes.transaction) {
          setTransactions((prev) => [wRes.transaction!, ...prev]);
          return;
        }
      }

      // Post to transactions journal
      const newTrx: TransactionRecord = {
        id: `TRX-${Math.floor(Math.random() * 899999 + 100000)}`,
        date: new Date().toISOString().split('T')[0],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        referenceType,
        referenceId: approvedItem.applicantId,
        referenceName: approvedItem.applicantName,
        transactionType: approvedItem.details,
        amount: approvedItem.amount,
        paymentMethod: parsedMethod,
        debitAccount,
        creditAccount,
        approvalStatus: 'POSTED',
        approvedBy: 'সমিতি কর্তৃপক্ষ',
        postedBy: 'সিস্টেম অটো-পোস্টিং',
        receiptNumber: isSavingsTrx ? undefined : `RCP-${Math.floor(Math.random() * 899999 + 100000)}`,
        auditTrail: `Approved and posted by Managing Authority for ticket ${id}`,
      };
      setTransactions((prev) => [newTrx, ...prev]);
    }
  };

  const handleRejectRequest = (id: string) => {
    setApprovals((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: 'REJECTED' as const } : item))
    );
  };

  const handleRevisionRequest = (id: string) => {
    setApprovals((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: 'REVISION_NEEDED' as const } : item))
    );
  };

  const handleSubmitTransactionRequest = (data: {
    type: string;
    targetId: string;
    amount: number;
    paymentMethod: string;
    reference: string;
    notes: string;
  }) => {
    const newApproval: ApprovalRequest = {
      id: `APP-00${Math.floor(Math.random() * 899 + 100)}`,
      type: data.type as any,
      applicantName: data.reference || 'সদস্য / পার্টনার লেনদেন',
      applicantId: data.targetId,
      amount: data.amount,
      requestDate: new Date().toISOString().split('T')[0],
      status: 'PENDING',
      details: `${data.type} (${data.notes || 'কুইক এন্ট্রি শর্টকাট'}) [পদ্ধতি: ${data.paymentMethod}]`,
      submittedBy: 'অফিস সহকারী (কুইক এন্ট্রি)',
    };
    setApprovals((prev) => [newApproval, ...prev]);
  };

  const effectiveFinancialState = useMemo(() => {
    void cloudSyncRevision;
    if (dataMode !== 'empty') return financialState;
    return buildLiveFinancialState(financialState, transactions);
  }, [dataMode, financialState, transactions, cloudSyncRevision]);

  // Automatically persist live calculated society balances for Admin so all Partner & Co-Admin accounts update live
  useEffect(() => {
    if (dataMode !== 'empty') return;
    const syncStatus = cloudSyncService.getState().status;
    if (syncStatus === 'CONNECTING' || syncStatus === 'SYNCING') return;
    if (!isAdminLoggedIn && !cloudSyncService.getState().isCloudAdmin) return;
    if (isHydratingFromCloudRef.current || isApplyingRemoteSync()) return;
    try {
      const hasCloudAdminHint = Boolean(localStorage.getItem('bbl_cloud_admin_uid_hint_v1'));
      if (hasCloudAdminHint && syncStatus !== 'CONNECTED') return;
      const serialized = JSON.stringify(effectiveFinancialState);
      if (serialized === lastPersistedFinancialJsonRef.current) return;
      // Avoid rewriting financial_state to Firestore when only object key order or unchanged numbers differ
      if (lastPersistedFinancialJsonRef.current) {
        try {
          const prevObj = JSON.parse(lastPersistedFinancialJsonRef.current);
          const keys = Array.from(new Set([...Object.keys(prevObj || {}), ...Object.keys(effectiveFinancialState || {})]));
          const allEqual = keys.every((k) => prevObj?.[k] === (effectiveFinancialState as any)?.[k]);
          if (allEqual) {
            lastPersistedFinancialJsonRef.current = serialized;
            return;
          }
        } catch {}
      }
      lastPersistedFinancialJsonRef.current = serialized;
      localStorage.setItem('bbl_user_financial_state', serialized);
      emitLocalStorageMutation('bbl_user_financial_state');
    } catch {}
  }, [effectiveFinancialState, dataMode, isAdminLoggedIn]);

  const effectiveView =
    currentView === 'DASHBOARD' && isAdminLoggedIn
      ? 'DASHBOARD'
      : currentView === 'MEMBER_PORTAL' && loggedMemberId
      ? 'MEMBER_PORTAL'
      : currentView === 'PARTNER_PORTAL' && loggedPartnerId
      ? 'PARTNER_PORTAL'
      : 'LOGIN';

  return (
    <div className="relative min-h-screen">
      {/* VIEW 1: ADMIN / MANAGER DASHBOARD (Authenticated Admin or Staff Only) */}
      {effectiveView === 'DASHBOARD' && (
        <DashboardLayout
          lang={lang}
          onToggleLang={handleToggleLang}
          branding={branding}
          formulaConfig={formulaConfig}
          onSaveBranding={handleSaveBranding}
          onSaveFormulaConfig={handleSaveFormulaConfig}
          financialState={effectiveFinancialState}
          onUpdateFinancialState={(updated) => {
            setFinancialState(updated);
            try {
              const serialized = JSON.stringify(updated);
              lastPersistedFinancialJsonRef.current = serialized;
              localStorage.setItem('bbl_user_financial_state', serialized);
              emitLocalStorageMutation('bbl_user_financial_state');
            } catch {}
          }}
          transactions={transactions}
          approvals={approvals}
          dataMode={dataMode}
          onToggleDataMode={handleToggleDataMode}
          staffUser={loggedStaffUserId ? userService.getUserById(loggedStaffUserId) || null : null}
          onLogout={() => {
            setIsAdminLoggedIn(false);
            setLoggedStaffUserId(null);
            clearAllSessions();
            setShowIntroScreen(false);
            handleSwitchView('LOGIN');
          }}
          onAddTransaction={(trx) =>
            setTransactions((prev) => (prev.some((t) => t.id === trx.id) ? prev : [trx, ...prev]))
          }
          onApproveRequest={handleApproveRequest}
          onRejectRequest={handleRejectRequest}
          onRevisionRequest={handleRevisionRequest}
          onSubmitTransactionRequest={handleSubmitTransactionRequest}
        />
      )}

      {/* VIEW 2: MEMBER SELF-SERVICE PORTAL (Authenticated Member Only) */}
      {effectiveView === 'MEMBER_PORTAL' && loggedMemberId && (
        <MemberDashboardLayout
          memberId={loggedMemberId}
          lang={lang}
          onLogout={() => {
            portalUsageService.clearCurrentVisitSession();
            setLoggedMemberId(null);
            clearAllSessions();
            if (!cloudSyncService.getState().isCloudAdmin) {
              void cloudSyncService.disconnectGoogleCloud();
            }
            setShowIntroScreen(false);
            handleSwitchView('LOGIN');
          }}
          somitiNameBn={branding.banglaName}
          somitiNameEn={branding.englishName}
          logoUrl={branding.logoUrl}
        />
      )}

      {/* VIEW 3: PARTNER & INVESTOR SELF-SERVICE PORTAL (Authenticated Partner Only) */}
      {effectiveView === 'PARTNER_PORTAL' && loggedPartnerId && (() => {
        const resolvedPartner = partnerService.getPartnerById(loggedPartnerId);

        return (
          <PartnerPortalDashboard
            partnerId={resolvedPartner?.id || loggedPartnerId}
            lang={lang}
            onLogout={() => {
              portalUsageService.clearCurrentVisitSession();
              setLoggedPartnerId(null);
              clearAllSessions();
              if (!cloudSyncService.getState().isCloudAdmin) {
                void cloudSyncService.disconnectGoogleCloud();
              }
              setShowIntroScreen(false);
              handleSwitchView('LOGIN');
            }}
            somitiNameBn={branding.banglaName}
            somitiNameEn={branding.englishName}
            logoUrl={branding.logoUrl}
          />
        );
      })()}

      {/* VIEW 3: REDESIGNED MOBILE-FIRST LOGIN & SEPARATE PUBLIC PAGES */}
      {effectiveView === 'LOGIN' && showIntroScreen && (
        <LandingBannerView
          branding={branding}
          lang={lang}
          onEnterLogin={() => {
            setShowIntroScreen(false);
            setPublicPage('login');
          }}
          onOpenRegister={() => {
            setShowIntroScreen(false);
            setPublicPage('application');
          }}
          onToggleLang={handleToggleLang}
        />
      )}

      {effectiveView === 'LOGIN' && !showIntroScreen && publicPage === 'login' && (
        <LoginCard
          lang={lang}
          branding={branding}
          publicConfig={publicConfig}
          externalError={loginError}
          onClearError={() => setLoginError(null)}
          onToggleLang={handleToggleLang}
          onOpenForgotPassword={() => setActiveModal('forgot_password')}
          onOpenRegister={() => setPublicPage('application')}
          onOpenCalculator={() => setPublicPage('calculator')}
          onOpenContact={() => setPublicPage('contact')}
          onLoginAttempt={handleLoginAttempt}
          onGoogleLogin={handleGooglePortalLogin}
          googleLoading={googleLoginBusy}
        />
      )}

      {effectiveView === 'LOGIN' && !showIntroScreen && publicPage === 'application' && (
        <MemberApplicationPage
          lang={lang}
          config={publicConfig}
          fallbackLogoUrl={publicConfig.updatedBy ? '' : branding.logoUrl}
          onToggleLang={handleToggleLang}
          onBack={() => setPublicPage('login')}
        />
      )}

      {effectiveView === 'LOGIN' && !showIntroScreen && publicPage === 'calculator' && (
        <LoanCalculatorPage
          lang={lang}
          config={publicConfig}
          fallbackLogoUrl={publicConfig.updatedBy ? '' : branding.logoUrl}
          onToggleLang={handleToggleLang}
          onBack={() => setPublicPage('login')}
        />
      )}

      {effectiveView === 'LOGIN' && !showIntroScreen && publicPage === 'contact' && (
        <ContactSupportPage
          lang={lang}
          config={publicConfig}
          fallbackLogoUrl={publicConfig.updatedBy ? '' : branding.logoUrl}
          onToggleLang={handleToggleLang}
          onBack={() => setPublicPage('login')}
        />
      )}

          {/* Interactive Modals */}
          {activeModal === 'forgot_password' && (
            <ForgotPasswordModal
              lang={lang}
              branding={branding}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'register' && (
            <RegisterModal
              lang={lang}
              branding={branding}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'calculator' && (
            <LoanCalculatorModal
              lang={lang}
              allowedInstallments={branding.allowedLoanInstallments}
              defaultMethod={branding.defaultLoanCalculationMethod}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'about' && (
            <AboutModal
              lang={lang}
              branding={branding}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'rules' && (
            <RulesModal
              lang={lang}
              branding={branding}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'contact' && (
            <ContactModal
              lang={lang}
              branding={branding}
              onClose={() => setActiveModal(null)}
            />
          )}

          {/* Online Certificate Verification Modal from QR Scan */}
          {verifyCertNumber && (
            <CertificateVerificationModal
              initialCertNumber={verifyCertNumber}
              lang={lang}
              onClose={() => setVerifyCertNumber(null)}
            />
          )}

          {/* Banking-style Cached / Quota-Pause Notice for Members & Partners */}
          {offlineCacheNotice && (effectiveView === 'MEMBER_PORTAL' || effectiveView === 'PARTNER_PORTAL') && (
            <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[110] w-[94%] max-w-lg rounded-2xl bg-amber-50 border border-amber-300 shadow-lg px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-bengali text-amber-900">
              <span>{offlineCacheNotice}</span>
              <button
                type="button"
                onClick={() => setOfflineCacheNotice(null)}
                className="px-2 py-0.5 rounded-lg bg-amber-200/70 hover:bg-amber-200 text-amber-900 font-bold cursor-pointer shrink-0"
              >
                {lang === 'bn' ? 'ঠিক আছে' : 'OK'}
              </button>
            </div>
          )}

          {/* Banking-style Auto-Logout Countdown Warning Banner (Members & Partners only) */}
          {sessionWarningSec !== null && (effectiveView === 'MEMBER_PORTAL' || effectiveView === 'PARTNER_PORTAL') && (
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] w-[94%] max-w-md rounded-2xl bg-slate-900 text-white border border-amber-400/50 shadow-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-bengali">
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-amber-300">
                  {lang === 'bn' ? 'নিরাপত্তা সতর্কবার্তা' : 'Security Notice'}
                </p>
                <p className="text-slate-100">
                  {lang === 'bn'
                    ? `নিষ্ক্রিয় থাকায় ${String(sessionWarningSec).replace(/\d/g, (d) => ['০','১','২','৩','৪','৫','৬','৭','৮','৯'][Number(d)] ?? d)} সেকেন্ড পর আপনার অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে লগআউট হবে।`
                    : `Auto-logout in ${sessionWarningSec}s due to inactivity.`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    touchSessionActivity();
                    setSessionWarningSec(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'চালু রাখুন' : 'Stay Logged In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSessionWarningSec(null);
                    setOfflineCacheNotice(null);
                    portalUsageService.clearCurrentVisitSession();
                    clearAllSessions();
                    if (!cloudSyncService.getState().isCloudAdmin) {
                      void cloudSyncService.disconnectGoogleCloud();
                    }
                    setLoggedMemberId(null);
                    setLoggedPartnerId(null);
                    setShowIntroScreen(false);
                    handleSwitchView('LOGIN');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'লগআউট' : 'Logout'}
                </button>
              </div>
            </div>
          )}

          {/* Offline Connectivity Toast Indicator */}
          <OfflineIndicator lang={lang} />
        </div>
  );
}
