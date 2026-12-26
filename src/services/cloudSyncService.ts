import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  buildDeterministicPortalEmail,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  provisionPortalFirebaseAccount,
  signInWithPortalPassword,
} from '../firebase';
import {
  emitCloudSyncApplied,
  isApplyingRemoteSync,
  runWithRemoteSyncLock,
} from '../utils/cloudSyncBus';
import { sha256Hex } from '../utils/security';
import { broadcastNotificationEvent } from '../utils/notificationSound';
import {
  ALAMIN_10K_PURGE_LOCAL_FLAG,
} from '../utils/alaminPurgeHelper';
import {
  SAJAL_12860_PURGE_LOCAL_FLAG,
  isSajal12860MistakenItem,
} from '../utils/sajal12860PurgeHelper';
import {
  JEHAD_ALAMIN_PURGE_LOCAL_FLAG,
  JEHAD_ALAMIN_PURGE_TS_KEY,
} from '../utils/jehadAlaminPurgeHelper';
import {
  SAJAL_HAFIJUL_RESET_LOCAL_FLAG,
  SAJAL_HAFIJUL_RESET_TS_KEY,
  collectSajalHafijulPartnerIdSet,
  isSajalHafijulFinancialRecord,
  isTargetSajalOrHafijulPartner,
  runSilentSajalHafijulFullReset,
} from '../utils/sajalHafijulResetHelper';
import {
  STORAGE_RECEIPT_SERIAL_GUARD,
  collectActivePartnerReceiptNumbersFromLocal,
  isMemberReceiptNumberRetired,
  isPartnerReceiptNumberRetired,
  normalizeReceiptAscii,
  retireMemberReceiptNumber,
  unretirePartnerReceiptNumbers,
  readReceiptSerialGuard,
  rebuildPartnerSerialGuardFromActive,
  writeReceiptSerialGuard,
  mergeReceiptSerialGuards,
} from '../utils/receiptDeletionRegistry';
import {
  isPseudoOrInternalReceiptNumber,
} from '../utils/ledgerDedupeHelper';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';
import {
  applyRemoteMembersPreservingImagesAndIdb,
  applyRemoteLoansAndIdb,
  applyRemoteReceiptsAndIdb,
  clearCachedIdbMembers,
  getCloudEntitySnapshot,
  getDeletedDocTombstones,
  clearDocDeletedTombstones,
  idbClearAllMemberData,
  markDocDeletedTombstones,
  IDB_IMAGE_PLACEHOLDER,
} from '../utils/memberIdbStorage';
import {
  applyRemotePartnersPreservingImagesAndIdb,
  hydrateMissingPartnerLedgersFromIdb,
  idbClearAllPartners,
  persistLedgerJsonLocalAndIdb,
} from '../utils/partnerIdbStorage';
import { runPartnerDepositRecoveryAndHeal } from '../utils/partnerDataRecovery';
import {
  PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG,
  PARTNER_FULL_LEDGER_WIPE_TS_KEY,
  PARTNER_WIPED_RECORD_KINDS,
  isPartnerFinancialApprovalDoc,
  isPartnerReceiptDoc,
} from '../utils/partnerFullWipeHelper';
import {
  portalUsageService,
  PORTAL_USAGE_POLICY_STORAGE_KEY,
  PORTAL_USAGE_UPDATED_EVENT,
  normalizePortalUsagePolicy,
  PortalActorRole,
  PortalUsageRecord,
} from './portalUsageService';

import {
  isExplicitAdminDeleteAuthorized,
  isProtectedLedgerCollection,
  notifyBlockedAutoDelete,
  recordExplicitAdminDeleteAudit,
  runWithExplicitAdminDeleteAuth,
} from '../utils/ledgerProtectionGuard';

const LAST_PARTNER_EMAILS_SIG_KEY = 'bbl_last_synced_partner_emails_sig_v1';

const PROTECTED_NO_AUTO_DELETE_COLLECTIONS = new Set([
  'members',
  'loans',
  'partners',
  'partner_records',
  'member_receipts',
  'member_requests',
  'transactions',
  'approvals',
  'partner_documents',
  'member_documents',
]);

export type CloudSyncStatus = 'DISCONNECTED' | 'CONNECTING' | 'SYNCING' | 'CONNECTED' | 'UNAUTHORIZED' | 'ERROR';

export interface CloudSyncState {
  status: CloudSyncStatus;
  userUid: string | null;
  userEmail: string | null;
  displayName: string | null;
  photoURL: string | null;
  isCloudAdmin: boolean;
  isBootstrappedOwner: boolean;
  coAdminRequestStatus?: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  coAdminEmails?: string[];
  pendingUploadCount?: number;
  autoDriftAlert?: CloudBalanceParityReport | null;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  syncedCounts: {
    members: number;
    loans: number;
    partners: number;
    transactions: number;
    businesses: number;
    notices: number;
  };
}

export interface CoAdminAccessRequest {
  uid: string;
  email: string;
  displayName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  note: string;
}

export interface CloudBalanceParityReport {
  checkedAt: string;
  isPreviewOrigin: boolean;
  localDepositCount: number;
  localDepositTotal: number;
  cloudDepositCount: number;
  cloudDepositTotal: number;
  diffAmount: number;
  pendingDomainCount: number;
  onlyLocalSamples: Array<{ receiptNo: string; partnerName: string; amount: number; date: string }>;
  onlyCloudSamples: Array<{ receiptNo: string; partnerName: string; amount: number; date: string }>;
}

const CO_ADMIN_EMAILS_KEY = 'bbl_cloud_co_admin_emails_v1';
const DIRTY_DOMAINS_KEY = 'bbl_cloud_dirty_domains_v1';
const DIRTY_SETTING_IDS_KEY = 'bbl_cloud_dirty_setting_ids_v1';
const CLOUD_ADMIN_HYDRATED_KEY = 'bbl_cloud_admin_hydrated_v1';
const CLOUD_ADMIN_HYDRATED_UID_KEY = 'bbl_cloud_admin_hydrated_uid_v1';
const CLOUD_ADMIN_UID_HINT_KEY = 'bbl_cloud_admin_uid_hint_v1';
const QUOTA_PAUSE_UNTIL_KEY = 'bbl_cloud_quota_pause_until_v1';
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const DAILY_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const QUOTA_MAX_COOLDOWN_MS = 60 * 60 * 1000;

const BOOTSTRAPPED_ADMIN_EMAIL = 'jehadbiswas57@gmail.com';
const MAX_STRING_BYTES = 160_000;
const MAX_FIRESTORE_DOC_BYTES = 680_000;

const BENGALI_TO_ASCII_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function toAsciiDigits(val: unknown): string {
  return String(val ?? '').replace(/[০-৯]/g, (ch) => BENGALI_TO_ASCII_DIGITS[ch] ?? ch);
}

function sanitizeDocId(rawId: string, fallbackPrefix = 'DOC'): string {
  const cleaned = toAsciiDigits(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampString(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  return String(val).slice(0, maxLen);
}

function toSafeNumber(val: unknown, allowNegative = false): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return allowNegative ? num : Math.max(0, num);
}

function extractFirestoreTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof val === 'object') {
    const obj = val as any;
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        return Number.isFinite(ms) ? ms : 0;
      } catch {}
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const nanos = typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds) ? obj.nanoseconds : 0;
      return obj.seconds * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return 0;
}

/**
 * Recursively strips `undefined` and truncates huge base64 data URLs (>160 KB)
 * so every Firestore write stays well within the 1 MB document limit.
 */
function sanitizePayloadForFirestore(input: unknown, depth = 0): any {
  if (depth > 12) return null;
  if (input === undefined) return null;
  if (input === null || typeof input === 'boolean' || typeof input === 'number') {
    return typeof input === 'number' && !Number.isFinite(input) ? 0 : input;
  }
  if (typeof input === 'string') {
    if (input === IDB_IMAGE_PLACEHOLDER) {
      return '';
    }
    if (input.startsWith('data:') && input.length > MAX_STRING_BYTES) {
      return '';
    }
    return input.length > 200_000 ? input.slice(0, 200_000) : input;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 500).map((item) => sanitizePayloadForFirestore(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      if (v === undefined || k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      out[k] = sanitizePayloadForFirestore(v, depth + 1);
    }
    return out;
  }
  return String(input);
}

/**
 * Ensures the entire serialized Firestore document stays strictly below Firestore's 1 MiB limit
 * by stripping the largest `data:` URI image fields inside `payload` / `extraData` when needed.
 * Local IndexedDB copies remain untouched.
 */
function estimateUtf8Bytes(str: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
  } catch {}
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

function enforceDocSizeBudget(docData: Record<string, any>, maxApproxBytes = MAX_FIRESTORE_DOC_BYTES): Record<string, any> {
  try {
    let serializedLen = estimateUtf8Bytes(JSON.stringify(docData));
    if (serializedLen <= maxApproxBytes) return docData;

    const cloned = JSON.parse(JSON.stringify(docData)) as Record<string, any>;
    const candidates: Array<{ parent: any; key: string | number; len: number; priority: number }> = [];

    const collectDataStrings = (node: any, depth = 0) => {
      if (!node || typeof node !== 'object' || depth > 10) return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const v = node[i];
          if (typeof v === 'string' && v.startsWith('data:') && v.length > 1024) {
            candidates.push({ parent: node, key: i, len: v.length, priority: 1 });
          } else if (v && typeof v === 'object') {
            collectDataStrings(v, depth + 1);
          }
        }
        return;
      }
      for (const [k, v] of Object.entries(node)) {
        if (typeof v === 'string' && v.startsWith('data:') && v.length > 1024) {
          // Keep profile avatar (`photoUrl`) last so avatar survives longest
          const priority = k === 'photoUrl' ? 2 : 0;
          candidates.push({ parent: node, key: k, len: v.length, priority });
        } else if (v && typeof v === 'object') {
          collectDataStrings(v, depth + 1);
        }
      }
    };

    collectDataStrings(cloned.payload ?? cloned.extraData ?? cloned);
    candidates.sort((a, b) => a.priority - b.priority || b.len - a.len);

    for (const c of candidates) {
      if (serializedLen <= maxApproxBytes) break;
      const byteCost = typeof c.parent[c.key] === 'string' ? estimateUtf8Bytes(c.parent[c.key]) : c.len;
      c.parent[c.key] = '';
      serializedLen -= byteCost;
    }

    return cloned;
  } catch {
    return docData;
  }
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`Local cache write skipped for ${key}:`, e);
  }
}

// Partner record sub-collection localStorage key <-> Firestore recordKind mapping
const PARTNER_RECORD_KEY_MAP: Array<{ key: string; kind: string }> = [
  { key: 'bbl_partner_investments_v1', kind: 'INVESTMENT' },
  { key: 'bbl_partner_withdrawals_v1', kind: 'WITHDRAWAL' },
  { key: 'bbl_partner_distributions_v1', kind: 'DISTRIBUTION' },
  { key: 'bbl_partner_payments_v3', kind: 'PARTNER_REQUEST' },
  { key: 'bbl_partner_profit_allocations_v1', kind: 'PROFIT_ALLOCATION' },
  { key: 'bbl_partner_profit_payments_v1', kind: 'PROFIT_PAYMENT' },
  { key: 'bbl_partner_profile_requests_v1', kind: 'PROFILE_REQUEST' },
  { key: 'bbl_partner_support_tickets_v1', kind: 'SUPPORT_TICKET' },
  { key: 'bbl_partner_society_notices_v1', kind: 'SOCIETY_NOTICE' },
  { key: 'bbl_partner_applications_v1', kind: 'APPLICATION' },
  { key: 'bbl_partner_certificates_v2', kind: 'CERTIFICATE' },
  { key: 'bbl_partner_cert_audit_v2', kind: 'CERT_AUDIT' },
  { key: 'bbl_partner_lifecycle_requests_v1', kind: 'LIFECYCLE_REQUEST' },
  { key: 'bbl_partner_monthly_contributions', kind: 'MONTHLY_CONTRIBUTION' },
  { key: 'bbl_partner_share_snapshots_v1', kind: 'SHARE_SNAPSHOT' },
];

const PARTNER_SHARED_SETTING_IDS = new Set([
  'partner_financial_settings',
  'formula_config',
  'partner_custom_designations',
  'partner_fin_custom_designations',
  'partner_cert_global_settings',
  'partner_receipts_ledger',
  'partner_agreement_template',
  'financial_state',
  'business_ledger',
  'somiti_manual_profit',
  'portal_usage_policy',
  'receipt_serial_guard',
  'system_migrations',
]);

// Fast-changing financial settings that need live onSnapshot for Partners; static configs load via one-time getDoc
const PARTNER_LIVE_SETTING_IDS = new Set([
  'partner_financial_settings',
  'partner_receipts_ledger',
  'financial_state',
  'somiti_manual_profit',
]);

const PARTNER_SHARED_RECORD_KINDS = new Set([
  'INVESTMENT',
  'WITHDRAWAL',
  'DISTRIBUTION',
  'PROFIT_ALLOCATION',
  'PROFIT_PAYMENT',
  'MONTHLY_CONTRIBUTION',
  'SHARE_SNAPSHOT',
  'APPLICATION',
]);

function sameStringArrayUnordered(a: unknown, b: string[]): boolean {
  if (!Array.isArray(a)) return false;
  const setA = new Set(a.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  const setB = new Set(b.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  if (setA.size !== setB.size) return false;
  for (const item of setB) {
    if (!setA.has(item)) return false;
  }
  return true;
}

function stableStringify(input: unknown): string {
  if (input === null || input === undefined) return 'null';
  if (typeof input !== 'object') return JSON.stringify(input);
  if (Array.isArray(input)) {
    return `[${input.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

const SETTINGS_DOC_MAP: Array<{
  docId: string;
  category:
    | 'BRANDING'
    | 'FORMULA'
    | 'FINANCIAL_STATE'
    | 'PARTNER_SETTINGS'
    | 'ROLES'
    | 'USERS'
    | 'AUDITS'
    | 'CO_ADMINS'
    | 'CONSTITUTION'
    | 'PORTAL_POLICY'
    | 'COUNTERS';
  storageKey: string;
  isArray?: boolean;
}> = [
  { docId: 'branding', category: 'BRANDING', storageKey: 'bbl_branding_settings' },
  { docId: 'formula_config', category: 'FORMULA', storageKey: 'bbl_formula_config' },
  { docId: 'financial_state', category: 'FINANCIAL_STATE', storageKey: 'bbl_user_financial_state' },
  { docId: 'somiti_manual_profit', category: 'FINANCIAL_STATE', storageKey: 'bbl_somiti_manual_profit_v1', isArray: true },
  { docId: 'partner_financial_settings', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_financial_settings' },
  { docId: 'partner_financial_history', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_financial_settings_history', isArray: true },
  { docId: 'partner_agreement_template', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_agreement_template_v1' },
  { docId: 'partner_custom_designations', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_custom_designations_v1', isArray: true },
  { docId: 'partner_fin_custom_designations', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_custom_designations', isArray: true },
  { docId: 'partner_cert_global_settings', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_cert_global_settings_v1' },
  { docId: 'partner_receipts_ledger', category: 'PARTNER_SETTINGS', storageKey: 'bbl_partner_receipts_v1', isArray: true },
  { docId: 'system_roles', category: 'ROLES', storageKey: 'bbl_system_roles_v2', isArray: true },
  { docId: 'system_users', category: 'USERS', storageKey: 'bbl_system_users_v2', isArray: true },
  { docId: 'member_audits', category: 'AUDITS', storageKey: 'bbl_somiti_member_audits_v1', isArray: true },
  { docId: 'co_admins', category: 'CO_ADMINS', storageKey: CO_ADMIN_EMAILS_KEY, isArray: true },
  { docId: 'somiti_constitution', category: 'CONSTITUTION', storageKey: 'bbl_somiti_constitution_v1' },
  { docId: 'portal_usage_policy', category: 'PORTAL_POLICY', storageKey: PORTAL_USAGE_POLICY_STORAGE_KEY },
  { docId: 'receipt_serial_guard', category: 'COUNTERS', storageKey: STORAGE_RECEIPT_SERIAL_GUARD },
];

const BUSINESS_SUB_KEYS = [
  { field: 'staff', storageKey: 'bbl_biz_staff_v2' },
  { field: 'customers', storageKey: 'bbl_biz_customers_v2' },
  { field: 'suppliers', storageKey: 'bbl_biz_suppliers_v2' },
  { field: 'products', storageKey: 'bbl_biz_products_v2' },
  { field: 'sales', storageKey: 'bbl_biz_sales_v2' },
  { field: 'purchases', storageKey: 'bbl_biz_purchases_v2' },
  { field: 'payments', storageKey: 'bbl_biz_payments_v2' },
  { field: 'financials', storageKey: 'bbl_biz_financials_v2' },
  { field: 'audit', storageKey: 'bbl_biz_audit_v2' },
];

const MUTATION_TO_DOMAIN_MAP: Record<string, string> = {
  bbl_somiti_members_v1: 'members',
  bbl_somiti_loans_v1: 'loans',
  bbl_somiti_receipts_v1: 'member_receipts',
  bbl_somiti_payment_requests_v1: 'member_requests',
  bbl_somiti_profile_requests_v1: 'member_requests',
  bbl_somiti_loan_requests_v1: 'member_requests',
  bbl_somiti_admission_requests_v1: 'member_requests',
  bbl_partners_v3: 'partners',
  bbl_biz_enterprises_v2: 'businesses',
  bbl_transactions_v1: 'transactions',
  bbl_approvals_v1: 'approvals',
  bbl_notices_v1: 'notices',
  bbl_partner_receipts_v1: 'somiti_settings',
  [STORAGE_RECEIPT_SERIAL_GUARD]: 'somiti_settings',
};

class CloudSyncService {
  private currentUser: User | null = null;
  private isCloudAdmin = false;
  private isPortalPasswordSession = false;
  private isHydrated = false;
  private hasUserInteracted = false;
  private unsubscribers: Unsubscribe[] = [];
  private unsubPortalPolicy: Unsubscribe | null = null;
  private listeners = new Set<(state: CloudSyncState) => void>();
  private knownDocIds = new Map<string, Set<string>>();
  private lastPushedDocHashes = new Map<string, string>();
  private lastPortalDirSignatures = new Map<string, string>();
  private lastSyncedPartnerEmailsSig: string | null = (() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_PARTNER_EMAILS_SIG_KEY) : null;
    } catch {
      return null;
    }
  })();
  private scopedAdminEmails: string[] = [];
  private pendingDomains = new Set<string>();
  private queuedPushDomains = new Map<string, number>();
  private activePushDomains = new Set<string>();
  private memoryDirtyDomains = new Set<string>(readLocalJson<string[]>(DIRTY_DOMAINS_KEY, []));
  private memoryDirtySettingIds = new Set<string>(readLocalJson<string[]>(DIRTY_SETTING_IDS_KEY, []));
  private domainMutationVersion = new Map<string, number>();
  private settingMutationVersion = new Map<string, number>();
  private failedDomains = new Map<string, string>();
  private flushTimer: number | null = null;
  private adminPushQueue: Promise<void> = Promise.resolve();
  private scopedPushQueue: Promise<any> = Promise.resolve();
  private backfillTargets: Map<string, string[]> = new Map();
  private portalUidBackfillTargets: Map<string, Map<string, string>> = new Map();
  private quotaPauseUntil = 0;
  private activeScopedSyncMap = new Map<string, Promise<void>>();
  private lastAuthSyncErrorByUid = new Map<string, string>();
  private pendingPortalActorHint: { role: PortalActorRole; actorId: string } | null = null;
  private scopedListenerContext: {
    scopeValue: string;
    isPasswordSession: boolean;
    isPartnerUser: boolean;
    role: PortalActorRole;
    actorId: string;
  } | null = null;
  private hiddenListenerPauseTimer: number | null = null;
  private scopedVisibilityCleanup: (() => void) | null = null;
  private streamRecoveryPromise: Promise<void> | null = null;
  private lastStreamRecoveryAt = 0;
  private authSyncGeneration = 0;
  private adminInitialSyncPromise: Promise<void> | null = null;
  private adminInitialSyncUid: string | null = null;
  private transientRetryTimer: number | null = null;
  private quotaRecoveryTimer: number | null = null;
  private pendingRetryHeartbeat: number | null = null;
  private preserveLocalCacheForPortalEmail: string | null = null;
  private migrationScanAttemptedThisSession = false;
  private cachedSystemMigrationsPayload: Record<string, any> | null = null;
  private cachedSystemMigrationsLoaded = false;
  private lastPortalUsageHash = '';
  private syncingWatchdogTimer: number | null = null;
  private transientRetryCount = 0;
  private lastAutoFlushAt = 0;
  private sessionFailedDocHashes = new Map<string, string>();

  private state: CloudSyncState = {
    status: 'DISCONNECTED',
    userUid: null,
    userEmail: null,
    displayName: null,
    photoURL: null,
    isCloudAdmin: false,
    isBootstrappedOwner: false,
    coAdminRequestStatus: 'NONE',
    coAdminEmails: [],
    pendingUploadCount: 0,
    autoDriftAlert: null,
    lastSyncedAt: null,
    errorMessage: null,
    syncedCounts: {
      members: 0,
      loans: 0,
      partners: 0,
      transactions: 0,
      businesses: 0,
      notices: 0,
    },
  };

  constructor() {
    try {
      const savedPause = Number(localStorage.getItem(QUOTA_PAUSE_UNTIL_KEY) || 0);
      if (Number.isFinite(savedPause) && savedPause > Date.now()) {
        // Clear stale legacy multi-hour pauses on fresh load so users recover immediately
        if (savedPause - Date.now() > QUOTA_MAX_COOLDOWN_MS) {
          localStorage.removeItem(QUOTA_PAUSE_UNTIL_KEY);
        } else {
          this.quotaPauseUntil = savedPause;
          this.scheduleQuotaRecoveryFlush();
        }
      }
    } catch {}
    this.initAuthListener();
    this.initLocalMutationListener();
    this.initInteractionAndFlushListeners();
    this.refreshCountsFromLocal();
  }

  private getDirtyDomains(): Set<string> {
    const combined = new Set<string>(this.memoryDirtyDomains);
    for (const d of readLocalJson<string[]>(DIRTY_DOMAINS_KEY, [])) {
      if (d) combined.add(d);
    }
    return combined;
  }

  private markDomainDirty(domain: string) {
    if (!domain) return;
    this.domainMutationVersion.set(domain, (this.domainMutationVersion.get(domain) || 0) + 1);
    const prevPending = this.state.pendingUploadCount || 0;
    if (!this.memoryDirtyDomains.has(domain)) {
      this.memoryDirtyDomains.add(domain);
    }
    const next = this.getDirtyDomains();
    writeLocalJson(DIRTY_DOMAINS_KEY, Array.from(next));
    this.refreshCountsFromLocal();
    if ((this.state.pendingUploadCount || 0) !== prevPending) {
      const snapshot = { ...this.state };
      this.listeners.forEach((cb) => cb(snapshot));
    }
  }

  private clearDomainDirty(domain: string, expectedVersion?: number) {
    if (!domain) return;
    if (expectedVersion !== undefined) {
      const currentVersion = this.domainMutationVersion.get(domain) || 0;
      if (currentVersion !== expectedVersion || this.pendingDomains.has(domain)) {
        return;
      }
    }
    const prevPending = this.state.pendingUploadCount || 0;
    const deletedMem = this.memoryDirtyDomains.delete(domain);
    const next = this.getDirtyDomains();
    const deletedDisk = next.delete(domain);
    this.failedDomains.delete(domain);
    if (deletedMem || deletedDisk) {
      writeLocalJson(DIRTY_DOMAINS_KEY, Array.from(next));
      this.refreshCountsFromLocal();
      if ((this.state.pendingUploadCount || 0) !== prevPending) {
        const snapshot = { ...this.state };
        this.listeners.forEach((cb) => cb(snapshot));
      }
    }
  }

  private getDirtySettingIds(): Set<string> {
    const combined = new Set<string>(this.memoryDirtySettingIds);
    for (const id of readLocalJson<string[]>(DIRTY_SETTING_IDS_KEY, [])) {
      if (id) combined.add(id);
    }
    return combined;
  }

  private markSettingIdDirty(docId: string) {
    if (!docId) return;
    this.settingMutationVersion.set(docId, (this.settingMutationVersion.get(docId) || 0) + 1);
    this.memoryDirtySettingIds.add(docId);
    const next = this.getDirtySettingIds();
    writeLocalJson(DIRTY_SETTING_IDS_KEY, Array.from(next));
  }

  private clearSettingIdDirty(docId: string, expectedVersion?: number) {
    if (!docId) return;
    if (expectedVersion !== undefined) {
      const currentVersion = this.settingMutationVersion.get(docId) || 0;
      if (currentVersion !== expectedVersion) {
        return;
      }
    }
    const deletedMem = this.memoryDirtySettingIds.delete(docId);
    const next = this.getDirtySettingIds();
    const deletedDisk = next.delete(docId);
    if (deletedMem || deletedDisk) {
      writeLocalJson(DIRTY_SETTING_IDS_KEY, Array.from(next));
    }
  }

  private hasUnsyncedLocalChanges(colName: string): boolean {
    const dirtyDomains = this.getDirtyDomains();
    if (
      this.pendingDomains.has(colName) ||
      dirtyDomains.has(colName) ||
      this.failedDomains.has(colName) ||
      this.activePushDomains.has(colName) ||
      (this.queuedPushDomains.get(colName) || 0) > 0
    ) {
      return true;
    }
    if (colName === 'somiti_settings') {
      return (
        this.pendingDomains.has('somiti_settings_biz') ||
        dirtyDomains.has('somiti_settings_biz') ||
        this.failedDomains.has('somiti_settings_biz') ||
        this.activePushDomains.has('somiti_settings_biz') ||
        (this.queuedPushDomains.get('somiti_settings_biz') || 0) > 0 ||
        this.getDirtySettingIds().size > 0
      );
    }
    return false;
  }

  private wasAdminPreviouslyHydrated(uid?: string): boolean {
    try {
      const savedUid = localStorage.getItem(CLOUD_ADMIN_HYDRATED_UID_KEY) || '';
      if (uid && savedUid) {
        return savedUid === uid;
      }
      if (uid && localStorage.getItem(CLOUD_ADMIN_UID_HINT_KEY) && localStorage.getItem(CLOUD_ADMIN_UID_HINT_KEY) !== uid) {
        return false;
      }
      return localStorage.getItem(CLOUD_ADMIN_HYDRATED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private canRecordAdminDirtyMutation(): boolean {
    if (this.isPortalPasswordSession) return false;
    if (this.isCloudAdmin) return true;
    if (typeof localStorage === 'undefined') return false;
    try {
      const isAdminLoggedIn = localStorage.getItem('bbl_admin_logged_in') === 'true';
      const activeView = localStorage.getItem('bbl_active_view');
      const isPortalView = activeView === 'MEMBER_PORTAL' || activeView === 'PARTNER_PORTAL';
      if (!isAdminLoggedIn || isPortalView) return false;
      // Preserve admin edits even if auth verification is still in flight or quota-paused
      const userEmail = String(this.currentUser?.email || '').toLowerCase();
      if (userEmail.endsWith('@portal.bblsomiti.app')) return false;
      return true;
    } catch {
      return false;
    }
  }

  private scheduleQuotaRecoveryFlush() {
    if (typeof window === 'undefined' || this.quotaPauseUntil <= 0) return;
    if (this.quotaRecoveryTimer !== null) {
      window.clearTimeout(this.quotaRecoveryTimer);
      this.quotaRecoveryTimer = null;
    }
    const remaining = this.quotaPauseUntil - Date.now();
    const delay = Math.min(2_147_483_000, Math.max(5000, remaining + 1500));
    this.quotaRecoveryTimer = window.setTimeout(() => {
      this.quotaRecoveryTimer = null;
      if (Date.now() < this.quotaPauseUntil) {
        this.scheduleQuotaRecoveryFlush();
        return;
      }
      void this.recoverAfterQuotaOrDelay();
    }, delay);
  }

  private async recoverAfterQuotaOrDelay(): Promise<void> {
    await this.clearQuotaCooldown();
    this.transientRetryCount = 0;
    const user = this.currentUser;
    if (!user || !this.isCloudAdmin) return;
    if (!this.isHydrated) {
      try {
        await this.performInitialSyncAndSubscribe(user);
      } catch {}
      return;
    }
    if (this.pendingDomains.size > 0 || this.getDirtyDomains().size > 0) {
      await this.flushDirtyDomainsNow();
    }
  }

  private hasOnlyRetryableFailedDomains(): boolean {
    if (this.failedDomains.size === 0) return true;
    for (const msg of this.failedDomains.values()) {
      const m = String(msg || '').toLowerCase();
      if (
        m.includes('permission') ||
        m.includes('অনুমতি') ||
        m.includes('যাচাইকরণ') ||
        m.includes('ফরম্যাট')
      ) {
        return false;
      }
    }
    return true;
  }

  private ensurePendingRetryHeartbeat() {
    if (typeof window === 'undefined' || this.pendingRetryHeartbeat !== null) return;
    // Lightweight watchdog only runs while there is pending work or an active quota cooldown (zero idle Firestore ops)
    this.pendingRetryHeartbeat = window.setInterval(() => {
      const hasPending = this.pendingDomains.size > 0 || this.getDirtyDomains().size > 0;
      const hasPause = this.quotaPauseUntil > 0;
      if (!hasPending && !hasPause) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (!this.currentUser || !this.isCloudAdmin) return;
      if (this.activePushDomains.size > 0 || this.state.status === 'SYNCING') return;
      const now = Date.now();
      if (this.quotaPauseUntil > 0) {
        if (now >= this.quotaPauseUntil) {
          this.lastAutoFlushAt = now;
          void this.recoverAfterQuotaOrDelay();
        }
        return;
      }
      if (hasPending && this.hasOnlyRetryableFailedDomains() && now - this.lastAutoFlushAt >= 45_000) {
        this.lastAutoFlushAt = now;
        void this.recoverAfterQuotaOrDelay();
      }
    }, 45_000);
  }

  private initInteractionAndFlushListeners() {
    if (typeof window === 'undefined') return;
    const markInteracted = () => {
      this.hasUserInteracted = true;
    };
    window.addEventListener('pointerdown', markInteracted, { capture: true, passive: true });
    window.addEventListener('keydown', markInteracted, { capture: true, passive: true });
    this.ensurePendingRetryHeartbeat();

    const flushPendingIfReady = () => {
      if (this.pendingDomains.size === 0 && this.getDirtyDomains().size === 0 && this.quotaPauseUntil <= 0) return;
      if (this.activePushDomains.size > 0) return;
      const now = Date.now();
      if (now - this.lastAutoFlushAt < 20_000) return;
      if (this.quotaPauseUntil > 0) {
        if (now >= this.quotaPauseUntil) {
          this.lastAutoFlushAt = now;
          void this.recoverAfterQuotaOrDelay();
        }
        return;
      }
      if (
        this.currentUser &&
        this.isCloudAdmin &&
        !this.isWriteQuotaPaused() &&
        this.hasOnlyRetryableFailedDomains()
      ) {
        this.lastAutoFlushAt = now;
        void this.recoverAfterQuotaOrDelay();
      }
    };

    window.addEventListener('online', flushPendingIfReady);
    window.addEventListener('focus', flushPendingIfReady);
    window.addEventListener('pagehide', flushPendingIfReady);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' || document.visibilityState === 'visible') {
          flushPendingIfReady();
        }
      });
    }
  }

  public async flushDirtyDomainsNow(): Promise<void> {
    if (this.flushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    for (const p of this.pendingDomains) {
      this.markDomainDirty(p);
    }
    if (this.isWriteQuotaPaused()) {
      this.scheduleQuotaRecoveryFlush();
      return;
    }
    const domains = new Set<string>([...this.pendingDomains, ...this.getDirtyDomains()]);
    this.pendingDomains.clear();
    if (domains.size === 0 || !this.currentUser || !this.isCloudAdmin) return;
    await this.enqueuePushSpecificDomains(Array.from(domains));
  }

  /**
   * Immediately records tombstones for deleted documents, deletes them from Firestore if online/admin,
   * and pushes the updated dirty domains so zero trace remains in Cloud Firestore.
   */
  public async deleteCloudDocsAndSyncDomains(
    tombstonesByCol: Record<string, string[]>,
    domainsToPush: string[]
  ): Promise<void> {
    const cleanEntries: Array<[string, string[]]> = [];
    for (const [colName, ids] of Object.entries(tombstonesByCol || {})) {
      const uniqueIds = Array.from(new Set((ids || []).map((x) => String(x || '').trim()).filter(Boolean)));
      if (uniqueIds.length > 0) {
        if (this.currentUser && this.isCloudAdmin) {
          recordExplicitAdminDeleteAudit({
            actor: this.currentUser.email || this.currentUser.uid,
            reason: 'Explicit Admin delete/reversal sync',
            collection: colName,
            docCount: uniqueIds.length,
          });
        }
        markDocDeletedTombstones(colName, uniqueIds);
        cleanEntries.push([colName, uniqueIds]);
      }
    }

    const uniqueDomains = Array.from(new Set((domainsToPush || []).filter(Boolean)));
    for (const domain of uniqueDomains) {
      this.markDomainDirty(domain);
    }
    if (uniqueDomains.includes('somiti_settings')) {
      this.markSettingIdDirty('receipt_serial_guard');
      this.markSettingIdDirty('partner_receipts_ledger');
      this.markSettingIdDirty('financial_state');
      this.markSettingIdDirty('member_audits');
    }

    if (!this.currentUser || !this.isCloudAdmin || this.isWriteQuotaPaused()) {
      return;
    }

    for (const [colName, ids] of cleanEntries) {
      if (this.isWriteQuotaPaused()) break;
      const succeededIds: string[] = [];
      await Promise.allSettled(
        ids.map(async (id) => {
          if (this.isWriteQuotaPaused()) return;
          try {
            await deleteDoc(doc(db, colName, id));
            this.lastPushedDocHashes.delete(`${colName}/${id}`);
            const known = this.knownDocIds.get(colName);
            if (known) known.delete(id);
            succeededIds.push(id);
          } catch (delErr: any) {
            if (this.isQuotaExceededError(delErr)) {
              this.triggerQuotaCooldown(delErr);
            } else if (this.isTransientStreamError(delErr)) {
              await this.recoverFirestoreStream();
              if (!this.isWriteQuotaPaused()) {
                try {
                  await deleteDoc(doc(db, colName, id));
                  this.lastPushedDocHashes.delete(`${colName}/${id}`);
                  const known = this.knownDocIds.get(colName);
                  if (known) known.delete(id);
                  succeededIds.push(id);
                } catch {}
              }
            }
          }
        })
      );
      if (succeededIds.length > 0) {
        clearDocDeletedTombstones(colName, succeededIds);
      }
    }

    if (uniqueDomains.length > 0 && !this.isWriteQuotaPaused()) {
      if (this.flushTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(this.flushTimer);
        this.flushTimer = null;
      }
      uniqueDomains.forEach((d) => this.pendingDomains.delete(d));
      await this.enqueuePushSpecificDomains(uniqueDomains);
    }
  }

  /**
   * Performs a live, authoritative server-side scan and permanent purge of ALL financial,
   * deposit, approval, transaction, and receipt records belonging to Sajal (P08) and Hafijul (P01).
   * Keeps partner login profiles, IDs, codes, photos, and documents untouched, and unretires
   * all freed receipt numbers so they can be immediately reused for fresh entries.
   * Local and cloud V2 flags are ONLY locked when live Firestore scan and deletes succeed.
   */
  public async executeSajalHafijulFullServerReset(options?: {
    persistMigrationFlag?: boolean;
  }): Promise<{
    success: boolean;
    deletedDocs: number;
    freedReceiptNumbers: string[];
    failedDeletes: number;
    resetAtMs: number;
    message: string;
  }> {
    const resetTs = Date.now();
    const isBn =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem('bbl_language') !== 'en'
        : true;

    if (!this.currentUser || !this.isCloudAdmin) {
      return {
        success: false,
        deletedDocs: 0,
        freedReceiptNumbers: [],
        failedDeletes: 0,
        resetAtMs: resetTs,
        message: isBn
          ? 'সার্ভার থেকে মুছতে অনুগ্রহ করে অ্যাডমিন অ্যাকাউন্ট দিয়ে অনলাইনে লগইন করুন।'
          : 'Please sign in online as Admin to permanently remove records from the server.',
      };
    }

    if (this.isWriteQuotaPaused()) {
      return {
        success: false,
        deletedDocs: 0,
        freedReceiptNumbers: [],
        failedDeletes: 0,
        resetAtMs: resetTs,
        message: isBn
          ? 'ক্লাউড সার্ভারের কোটা সাময়িকভাবে সীমিত আছে। কিছুক্ষণ পর আবার চেষ্টা করুন — কোনো রিসেট ফ্ল্যাগ লক করা হয়নি।'
          : 'Cloud server write quota is temporarily paused. Please try again later — no reset flag was locked.',
      };
    }

    const PRESERVED_KINDS = new Set([
      'APPLICATION',
      'CERTIFICATE',
      'CERT_AUDIT',
      'PROFILE_REQUEST',
      'SUPPORT_TICKET',
      'SOCIETY_NOTICE',
    ]);

    const targetsByCol: Record<string, Set<string>> = {
      partner_records: new Set<string>(),
      transactions: new Set<string>(),
      approvals: new Set<string>(),
      member_receipts: new Set<string>(),
    };
    const freedReceiptNos = new Set<string>();
    const collectRcp = (raw: unknown) => {
      const clean = normalizeReceiptAscii(raw);
      if (clean) freedReceiptNos.add(clean);
    };
    const collectReceiptsFromRecord = (raw: any) => {
      if (!raw || typeof raw !== 'object') return;
      const p = raw.payload && typeof raw.payload === 'object' ? raw.payload : {};
      const e = raw.extraData && typeof raw.extraData === 'object' ? raw.extraData : {};
      collectRcp(raw.generatedReceiptNumber);
      collectRcp(raw.receiptNumber);
      collectRcp(raw.receiptNo);
      collectRcp(p.generatedReceiptNumber);
      collectRcp(p.receiptNumber);
      collectRcp(p.receiptNo);
      collectRcp(e.generatedReceiptNumber);
      collectRcp(e.receiptNumber);
      collectRcp(e.receiptNo);
    };

    const shIds = collectSajalHafijulPartnerIdSet();
    let scanSucceeded = false;

    try {
      const [partnersSnap, partnerRecordsSnap, trxsSnap, approvalsSnap, memberReceiptsSnap] =
        await Promise.all([
          this.withOpTimeout(getDocs(collection(db, 'partners')), 20_000, 'sh_reset_partners'),
          this.withOpTimeout(getDocs(collection(db, 'partner_records')), 25_000, 'sh_reset_partner_records'),
          this.withOpTimeout(getDocs(collection(db, 'transactions')), 25_000, 'sh_reset_transactions'),
          this.withOpTimeout(getDocs(collection(db, 'approvals')), 20_000, 'sh_reset_approvals'),
          this.withOpTimeout(getDocs(collection(db, 'member_receipts')), 25_000, 'sh_reset_member_receipts'),
        ]);

      // Merge remote Sajal/Hafijul partner IDs & codes into target set
      partnersSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        if (isTargetSajalOrHafijulPartner({ ...data, id: data.id || docSnap.id })) {
          const candidates = [docSnap.id, data.id, data.partnerCode, data.partnerId];
          candidates.forEach((c) => {
            const s = String(c || '').trim();
            if (s) shIds.add(s);
          });
        }
      });

      const isDocBeforeReset = (data: any) => {
        const createdMs = extractFirestoreTimestampMs(data?.createdAt);
        return createdMs <= 0 || createdMs <= resetTs + 2000;
      };

      partnerRecordsSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const kind = String(data.recordKind || '').trim().toUpperCase();
        if (PRESERVED_KINDS.has(kind)) return;
        if (kind && !PARTNER_WIPED_RECORD_KINDS.has(kind)) return;
        if (!isDocBeforeReset(data)) return;
        if (isSajalHafijulFinancialRecord(data, shIds, resetTs)) {
          targetsByCol.partner_records.add(docSnap.id);
          collectReceiptsFromRecord(data);
        }
      });

      trxsSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        if (data.referenceType !== 'PARTNER') return;
        if (!isDocBeforeReset(data)) return;
        if (isSajalHafijulFinancialRecord(data, shIds, resetTs)) {
          targetsByCol.transactions.add(docSnap.id);
          collectReceiptsFromRecord(data);
        }
      });

      approvalsSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        if (!isPartnerFinancialApprovalDoc(data)) return;
        if (!isDocBeforeReset(data)) return;
        if (isSajalHafijulFinancialRecord(data, shIds, resetTs)) {
          targetsByCol.approvals.add(docSnap.id);
          collectReceiptsFromRecord(data);
        }
      });

      memberReceiptsSnap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        if (!isPartnerReceiptDoc(data)) return;
        if (!isDocBeforeReset(data)) return;
        if (isSajalHafijulFinancialRecord(data, shIds, resetTs)) {
          targetsByCol.member_receipts.add(docSnap.id);
          collectReceiptsFromRecord(data);
        }
      });

      scanSucceeded = true;
    } catch (scanErr: any) {
      if (this.isQuotaExceededError(scanErr)) {
        this.triggerQuotaCooldown(scanErr);
      }
      return {
        success: false,
        deletedDocs: 0,
        freedReceiptNumbers: [],
        failedDeletes: 0,
        resetAtMs: resetTs,
        message: isBn
          ? 'ক্লাউড সার্ভার থেকে রেকর্ড যাচাই করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন — কোনো ফ্ল্যাগ লক করা হয়নি।'
          : `Could not scan cloud records: ${scanErr?.message || 'network error'}. No reset flag was locked.`,
      };
    }

    // Run local/IDB reset using the merged remote+local IDs (explicit manual button action only)
    const localRes = runSilentSajalHafijulFullReset({
      ignoreLocalFlag: true,
      cutoffMs: resetTs,
      skipMarkFlag: true,
      extraTargetIds: shIds,
      manualResetMode: true,
    });

    localRes.deletedPartnerRecordDocIds.forEach((id) => {
      if (id) targetsByCol.partner_records.add(id);
    });
    localRes.deletedTransactionDocIds.forEach((id) => {
      if (id) targetsByCol.transactions.add(id);
    });
    localRes.deletedApprovalDocIds.forEach((id) => {
      if (id) targetsByCol.approvals.add(id);
    });
    localRes.deletedMemberReceiptDocIds.forEach((id) => {
      if (id) targetsByCol.member_receipts.add(id);
    });
    localRes.freedReceiptNumbers.forEach((r) => collectRcp(r));

    // Record tombstones before deleting to block any concurrent snapshot resurrection
    for (const [colName, idSet] of Object.entries(targetsByCol)) {
      if (idSet.size > 0) {
        markDocDeletedTombstones(colName, Array.from(idSet));
      }
    }

    // Delete matched Firestore documents in chunks of 10 (explicit Admin-confirmed reset only)
    let deletedDocs = 0;
    let failedDeletes = 0;
    const CHUNK_SIZE = 10;
    const adminActor = this.currentUser.email || this.currentUser.uid;

    await runWithExplicitAdminDeleteAuth(
      'Manual Sajal & Hafijul Full Server Reset',
      adminActor,
      async () => {
        for (const [colName, idSet] of Object.entries(targetsByCol)) {
          const ids = Array.from(idSet).filter(Boolean);
          if (ids.length > 0) {
            recordExplicitAdminDeleteAudit({
              actor: adminActor,
              reason: 'Manual Sajal & Hafijul Full Server Reset',
              collection: colName,
              docCount: ids.length,
            });
          }
          for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
            if (this.isWriteQuotaPaused()) {
              failedDeletes += ids.length - i;
              break;
            }
            const chunk = ids.slice(i, i + CHUNK_SIZE);
            const succeededIds: string[] = [];
            await Promise.allSettled(
              chunk.map(async (id) => {
                if (this.isWriteQuotaPaused()) {
                  failedDeletes += 1;
                  return;
                }
                try {
                  await deleteDoc(doc(db, colName, id));
                  this.lastPushedDocHashes.delete(`${colName}/${id}`);
                  const known = this.knownDocIds.get(colName);
                  if (known) known.delete(id);
                  succeededIds.push(id);
                  deletedDocs += 1;
                } catch (delErr: any) {
                  if (this.isQuotaExceededError(delErr)) {
                    this.triggerQuotaCooldown(delErr);
                    failedDeletes += 1;
                    return;
                  }
                  if (this.isTransientStreamError(delErr)) {
                    await this.recoverFirestoreStream();
                    if (!this.isWriteQuotaPaused()) {
                      try {
                        await deleteDoc(doc(db, colName, id));
                        this.lastPushedDocHashes.delete(`${colName}/${id}`);
                        const known = this.knownDocIds.get(colName);
                        if (known) known.delete(id);
                        succeededIds.push(id);
                        deletedDocs += 1;
                        return;
                      } catch {}
                    }
                  }
                  failedDeletes += 1;
                }
              })
            );
            if (succeededIds.length > 0) {
              clearDocDeletedTombstones(colName, succeededIds);
            }
          }
        }
      }
    );

    // Unretire every freed receipt number so the same numbers can be re-entered immediately
    const freedList = Array.from(freedReceiptNos);
    if (freedList.length > 0) {
      unretirePartnerReceiptNumbers(freedList, { skipEmit: true });
    }

    // Reload in-memory singleton services BEFORE pushing so stale RAM receipts cannot push back!
    try {
      const [{ partnerService }, { partnerFinancialService }] = await Promise.all([
        import('./partnerService'),
        import('./partnerFinancialService'),
      ]);
      partnerService.reloadFromStorage();
      partnerFinancialService.reloadFromStorage();
      partnerFinancialService.reconcileAllPartnerWaterfalls(
        'সজল ও হাফিজুল রিসেট পরবর্তী শেয়ার সমন্বয়',
        false
      );
      partnerFinancialService.syncDriftedPartnerShares(false);
    } catch {}

    // Recompute live financial state from remaining transactions
    try {
      const remainingTrx = readLocalJson<any[]>('bbl_transactions_v1', []);
      const baseFin = readLocalJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const { buildLiveFinancialState } = await import('../utils/somitiFundHelper');
      const recomputedFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        remainingTrx
      );
      writeLocalJson('bbl_user_financial_state', recomputedFin);
    } catch {}

    // Force-dirty zeroed partner docs & ledger settings so Firestore snapshots match local clean state
    localRes.zeroedPartnerIds.forEach((pid) => {
      this.lastPushedDocHashes.delete(`partners/${sanitizeDocId(pid, 'PTR')}`);
    });
    shIds.forEach((pid) => {
      this.lastPushedDocHashes.delete(`partners/${sanitizeDocId(pid, 'PTR')}`);
    });
    this.lastPushedDocHashes.delete('somiti_settings/partner_receipts_ledger');
    this.lastPushedDocHashes.delete('somiti_settings/receipt_serial_guard');
    this.lastPushedDocHashes.delete('somiti_settings/financial_state');
    this.lastPushedDocHashes.delete('somiti_settings/system_migrations');
    this.markSettingIdDirty('partner_receipts_ledger');
    this.markSettingIdDirty('receipt_serial_guard');
    this.markSettingIdDirty('financial_state');

    emitCloudSyncApplied([
      ...localRes.changedKeys,
      'bbl_partners_v3',
      'bbl_partner_investments_v1',
      'bbl_partner_receipts_v1',
      'bbl_official_receipts_v1',
      'bbl_transactions_v1',
      'bbl_user_financial_state',
      STORAGE_RECEIPT_SERIAL_GUARD,
    ]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }

    const pushDomains = [
      'partners',
      'partner_records',
      'transactions',
      'approvals',
      'member_receipts',
      'somiti_settings',
    ];
    pushDomains.forEach((d) => {
      this.markDomainDirty(d);
      this.pendingDomains.delete(d);
    });
    if (this.flushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    if (!this.isWriteQuotaPaused()) {
      await this.enqueuePushSpecificDomains(pushDomains, true);
    }

    const allSucceeded = scanSucceeded && failedDeletes === 0 && !this.isWriteQuotaPaused();
    const resetIso = new Date(resetTs).toISOString();

    // NEVER leave persistent auto-wipe flags behind after a manual reset —
    // fresh entries made immediately afterward must remain 100% protected forever.
    if (allSucceeded) {
      try {
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_LOCAL_FLAG);
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_TS_KEY);
      } catch {}

      if (options?.persistMigrationFlag !== false && !this.isWriteQuotaPaused()) {
        try {
          const mergedMig = {
            ...(this.cachedSystemMigrationsPayload || {}),
            allLegacyAutoPurgesDisabled2026V1: true,
            sajalHafijulFullReset2026V1: false,
            sajalHafijulFullReset2026V2: true,
            sajalHafijulLastManualResetAt: resetIso,
          };
          await this.upsertDoc(
            'somiti_settings',
            'system_migrations',
            {
              id: 'system_migrations',
              category: 'AUDITS',
              ownerUid: this.currentUser.uid,
              authorizedEmails: this.getAllowedEmailsList(),
              payload: mergedMig,
              updatedBy: clampString(this.currentUser.email || this.currentUser.uid, 120),
            },
            ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
          );
          this.cachedSystemMigrationsPayload = mergedMig;
          this.cachedSystemMigrationsLoaded = true;
        } catch {}
      }
    }

    return {
      success: allSucceeded,
      deletedDocs,
      freedReceiptNumbers: freedList,
      failedDeletes,
      resetAtMs: resetTs,
      message: allSucceeded
        ? isBn
          ? `সফলভাবে সার্ভার থেকে সজল ও হাফিজুলের ${deletedDocs}টি ডকুমেন্ট মুছে ফেলা হয়েছে এবং ${freedList.length}টি রসিদ নম্বর মুক্ত করা হয়েছে। এখন একই বা নতুন রসিদ নম্বর দিয়ে নতুন এন্ট্রি করতে পারবেন।`
          : `Successfully removed ${deletedDocs} server documents and freed ${freedList.length} receipt numbers for Sajal & Hafijul. You can now enter fresh deposits using the same or new receipt numbers.`
        : isBn
        ? `${deletedDocs}টি ডকুমেন্ট মুছা গেছে, তবে ${failedDeletes}টি ডকুমেন্ট মুছা বাকি আছে (কোটা বা নেটওয়ার্ক সমস্যার কারণে)। কিছুক্ষণ পর আবার "এখনই রিসেট করুন" চাপুন।`
        : `Deleted ${deletedDocs} documents, but ${failedDeletes} could not be removed yet (quota or network issue). Please retry shortly.`,
    };
  }

  /**
   * Restores any missing verified deposits & receipts for Jihad Hossain (P03: ৳28,020)
   * and MD Alamine (P02: ৳20,010) and pushes the clean state to Cloud Firestore.
   * Also permanently clears retired auto-purge flags from localStorage & system_migrations.
   */
  public async restoreJihadAndAlaminToCloud(options?: {
    persistMigrationFlag?: boolean;
  }): Promise<{
    success: boolean;
    restoredDepositCount: number;
    restoredReceiptCount: number;
    jihadTotal: number;
    alaminTotal: number;
    message: string;
  }> {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(JEHAD_ALAMIN_PURGE_LOCAL_FLAG);
        localStorage.removeItem(JEHAD_ALAMIN_PURGE_TS_KEY);
        localStorage.removeItem(ALAMIN_10K_PURGE_LOCAL_FLAG);
      }
    } catch {}

    const { restoreJihadAndAlaminFromVerifiedRecords } = await import(
      '../utils/partnerSpreadsheetReconcile'
    );
    const res = restoreJihadAndAlaminFromVerifiedRecords(
      this.currentUser?.displayName || this.currentUser?.email || 'সমিতি কর্তৃপক্ষ'
    );

    if (!res.success) {
      return {
        success: false,
        restoredDepositCount: 0,
        restoredReceiptCount: 0,
        jihadTotal: res.jihadTotal,
        alaminTotal: res.alaminTotal,
        message: res.message,
      };
    }

    // Recompute live financial state from latest transactions
    try {
      const remainingTrx = readLocalJson<any[]>('bbl_transactions_v1', []);
      const baseFin = readLocalJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const { buildLiveFinancialState } = await import('../utils/somitiFundHelper');
      const recomputedFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        remainingTrx
      );
      writeLocalJson('bbl_user_financial_state', recomputedFin);
    } catch {}

    res.targetPartnerDocIds.forEach((pid) => {
      this.lastPushedDocHashes.delete(`partners/${sanitizeDocId(pid, 'PTR')}`);
    });
    this.lastPushedDocHashes.delete('somiti_settings/partner_receipts_ledger');
    this.lastPushedDocHashes.delete('somiti_settings/receipt_serial_guard');
    this.lastPushedDocHashes.delete('somiti_settings/financial_state');
    this.lastPushedDocHashes.delete('somiti_settings/system_migrations');
    this.markSettingIdDirty('partner_receipts_ledger');
    this.markSettingIdDirty('receipt_serial_guard');
    this.markSettingIdDirty('financial_state');

    emitCloudSyncApplied([
      'bbl_partners_v3',
      'bbl_partner_investments_v1',
      'bbl_partner_receipts_v1',
      'bbl_transactions_v1',
      'bbl_user_financial_state',
      STORAGE_RECEIPT_SERIAL_GUARD,
    ]);

    if (
      this.currentUser &&
      this.isCloudAdmin &&
      !this.isWriteQuotaPaused()
    ) {
      const pushDomains = ['partners', 'partner_records', 'transactions', 'somiti_settings'];
      if (res.restoredDepositCount > 0 || res.restoredReceiptCount > 0) {
        pushDomains.forEach((d) => {
          this.markDomainDirty(d);
          this.pendingDomains.delete(d);
        });
        await this.enqueuePushSpecificDomains(pushDomains, true);
      }

      if (options?.persistMigrationFlag !== false && !this.isWriteQuotaPaused()) {
        try {
          const mergedMig: Record<string, any> = {
            ...(this.cachedSystemMigrationsPayload || {}),
            jehadAlaminFullPurgeV1: false,
            alamin10kPurgedV1: false,
            jihadAlaminAutoPurgeDisabled2026V1: true,
            jihadAlaminRestored2026V1: true,
            jihadAlaminRestored2026At: new Date().toISOString(),
          };
          delete mergedMig.jehadAlaminFullPurgedAt;
          await this.upsertDoc(
            'somiti_settings',
            'system_migrations',
            {
              id: 'system_migrations',
              category: 'AUDITS',
              ownerUid: this.currentUser.uid,
              authorizedEmails: this.getAllowedEmailsList(),
              payload: mergedMig,
              updatedBy: clampString(this.currentUser.email || this.currentUser.uid, 120),
            },
            ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
          );
          this.cachedSystemMigrationsPayload = mergedMig;
          this.cachedSystemMigrationsLoaded = true;
        } catch {}
      }
    }

    return {
      success: true,
      restoredDepositCount: res.restoredDepositCount,
      restoredReceiptCount: res.restoredReceiptCount,
      jihadTotal: res.jihadTotal,
      alaminTotal: res.alaminTotal,
      message: res.message,
    };
  }

  /**
   * Strictly additive & idempotent recovery for Hafijul Rahmane (P01: ৳45,480 — 5 deposits)
   * and Sajal (P08: ৳14,640 — 3 deposits) from the verified spreadsheet.
   * Never deletes or duplicates any record and never touches P02–P07.
   */
  public async restoreSajalAndHafijulToCloud(options?: {
    persistMigrationFlag?: boolean;
  }): Promise<{
    success: boolean;
    restoredDepositCount: number;
    restoredReceiptCount: number;
    hafijulTotal: number;
    sajalTotal: number;
    message: string;
  }> {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_LOCAL_FLAG);
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_TS_KEY);
        localStorage.removeItem(SAJAL_12860_PURGE_LOCAL_FLAG);
      }
    } catch {}

    const { restoreSajalAndHafijulFromVerifiedRecords } = await import(
      '../utils/partnerSpreadsheetReconcile'
    );
    const res = restoreSajalAndHafijulFromVerifiedRecords(
      this.currentUser?.displayName || this.currentUser?.email || 'সমিতি কর্তৃপক্ষ'
    );

    if (!res.success) {
      return {
        success: false,
        restoredDepositCount: 0,
        restoredReceiptCount: 0,
        hafijulTotal: res.hafijulTotal,
        sajalTotal: res.sajalTotal,
        message: res.message,
      };
    }

    try {
      const remainingTrx = readLocalJson<any[]>('bbl_transactions_v1', []);
      const baseFin = readLocalJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const { buildLiveFinancialState } = await import('../utils/somitiFundHelper');
      const recomputedFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        remainingTrx
      );
      writeLocalJson('bbl_user_financial_state', recomputedFin);
    } catch {}

    res.targetPartnerDocIds.forEach((pid) => {
      this.lastPushedDocHashes.delete(`partners/${sanitizeDocId(pid, 'PTR')}`);
    });
    this.lastPushedDocHashes.delete('somiti_settings/partner_receipts_ledger');
    this.lastPushedDocHashes.delete('somiti_settings/receipt_serial_guard');
    this.lastPushedDocHashes.delete('somiti_settings/financial_state');
    this.lastPushedDocHashes.delete('somiti_settings/system_migrations');
    this.markSettingIdDirty('partner_receipts_ledger');
    this.markSettingIdDirty('receipt_serial_guard');
    this.markSettingIdDirty('financial_state');

    emitCloudSyncApplied([
      'bbl_partners_v3',
      'bbl_partner_investments_v1',
      'bbl_partner_receipts_v1',
      'bbl_transactions_v1',
      'bbl_user_financial_state',
      STORAGE_RECEIPT_SERIAL_GUARD,
    ]);

    if (
      this.currentUser &&
      this.isCloudAdmin &&
      !this.isWriteQuotaPaused()
    ) {
      const pushDomains = ['partners', 'partner_records', 'transactions', 'somiti_settings'];
      if (res.restoredDepositCount > 0 || res.restoredReceiptCount > 0) {
        pushDomains.forEach((d) => {
          this.markDomainDirty(d);
          this.pendingDomains.delete(d);
        });
        await this.enqueuePushSpecificDomains(pushDomains, true);
      }

      const totalsVerified = res.hafijulTotal >= 45480 && res.sajalTotal >= 14640;
      if (
        options?.persistMigrationFlag !== false &&
        totalsVerified &&
        !this.isWriteQuotaPaused()
      ) {
        try {
          const mergedMig: Record<string, any> = {
            ...(this.cachedSystemMigrationsPayload || {}),
            allLegacyAutoPurgesDisabled2026V1: true,
            hardLedgerProtectionLock2026V1: true,
            sajalHafijulFullReset2026V1: false,
            sajalHafijulRestored2026V1: true,
            sajalHafijulRestored2026V2: true,
            sajalHafijulRestored2026At: new Date().toISOString(),
          };
          await this.upsertDoc(
            'somiti_settings',
            'system_migrations',
            {
              id: 'system_migrations',
              category: 'AUDITS',
              ownerUid: this.currentUser.uid,
              authorizedEmails: this.getAllowedEmailsList(),
              payload: mergedMig,
              updatedBy: clampString(this.currentUser.email || this.currentUser.uid, 120),
            },
            ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
          );
          this.cachedSystemMigrationsPayload = mergedMig;
          this.cachedSystemMigrationsLoaded = true;
        } catch {}
      }
    }

    return {
      success: true,
      restoredDepositCount: res.restoredDepositCount,
      restoredReceiptCount: res.restoredReceiptCount,
      hafijulTotal: res.hafijulTotal,
      sajalTotal: res.sajalTotal,
      message: res.message,
    };
  }

  /**
   * Strictly additive, collision-proof integrity guard across ALL 8 partners (P01–P08).
   * Runs safely on Admin cloud sync so NO verified deposit (such as Hafijul's ৳28,000 opening
   * deposit or any other partner's row) can ever remain missing due to ID collisions or partial syncs.
   */
  public async verifyAndRestoreAllPartnerDepositsToCloud(options?: {
    persistMigrationFlag?: boolean;
  }): Promise<{
    success: boolean;
    restoredDepositCount: number;
    restoredReceiptCount: number;
    allExpectedTotalsMet: boolean;
    message: string;
  }> {
    const { verifyAndRestoreMissingVerifiedPartnerDeposits } = await import(
      '../utils/partnerSpreadsheetReconcile'
    );
    const res = verifyAndRestoreMissingVerifiedPartnerDeposits(
      this.currentUser?.displayName || this.currentUser?.email || 'সমিতি কর্তৃপক্ষ'
    );

    if (!res.success) {
      return {
        success: false,
        restoredDepositCount: 0,
        restoredReceiptCount: 0,
        allExpectedTotalsMet: false,
        message: res.message,
      };
    }

    if (res.restoredDepositCount > 0 || res.restoredReceiptCount > 0) {
      try {
        const remainingTrx = readLocalJson<any[]>('bbl_transactions_v1', []);
        const baseFin = readLocalJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
        const { buildLiveFinancialState } = await import('../utils/somitiFundHelper');
        const recomputedFin = buildLiveFinancialState(
          { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
          remainingTrx
        );
        writeLocalJson('bbl_user_financial_state', recomputedFin);
      } catch {}

      res.targetPartnerDocIds.forEach((pid) => {
        this.lastPushedDocHashes.delete(`partners/${sanitizeDocId(pid, 'PTR')}`);
      });
      this.lastPushedDocHashes.delete('somiti_settings/partner_receipts_ledger');
      this.lastPushedDocHashes.delete('somiti_settings/receipt_serial_guard');
      this.lastPushedDocHashes.delete('somiti_settings/financial_state');
      this.markSettingIdDirty('partner_receipts_ledger');
      this.markSettingIdDirty('receipt_serial_guard');
      this.markSettingIdDirty('financial_state');

      emitCloudSyncApplied([
        'bbl_partners_v3',
        'bbl_partner_investments_v1',
        'bbl_partner_receipts_v1',
        'bbl_transactions_v1',
        'bbl_user_financial_state',
        STORAGE_RECEIPT_SERIAL_GUARD,
      ]);

      if (this.currentUser && this.isCloudAdmin && !this.isWriteQuotaPaused()) {
        const pushDomains = ['partners', 'partner_records', 'transactions', 'somiti_settings'];
        pushDomains.forEach((d) => {
          this.markDomainDirty(d);
          this.pendingDomains.delete(d);
        });
        await this.enqueuePushSpecificDomains(pushDomains, true);
      }
    }

    if (
      options?.persistMigrationFlag !== false &&
      res.allExpectedTotalsMet &&
      this.currentUser &&
      this.isCloudAdmin &&
      !this.isWriteQuotaPaused()
    ) {
      try {
        const mergedMig: Record<string, any> = {
          ...(this.cachedSystemMigrationsPayload || {}),
          allLegacyAutoPurgesDisabled2026V1: true,
          hardLedgerProtectionLock2026V1: true,
          verifiedAllPartnersIntegrity2026V2: true,
          verifiedAllPartnersIntegrity2026At: new Date().toISOString(),
        };
        await this.upsertDoc(
          'somiti_settings',
          'system_migrations',
          {
            id: 'system_migrations',
            category: 'AUDITS',
            ownerUid: this.currentUser.uid,
            authorizedEmails: this.getAllowedEmailsList(),
            payload: mergedMig,
            updatedBy: clampString(this.currentUser.email || this.currentUser.uid, 120),
          },
          ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
        );
        this.cachedSystemMigrationsPayload = mergedMig;
        this.cachedSystemMigrationsLoaded = true;
      } catch {}
    }

    return {
      success: true,
      restoredDepositCount: res.restoredDepositCount,
      restoredReceiptCount: res.restoredReceiptCount,
      allExpectedTotalsMet: res.allExpectedTotalsMet,
      message: res.message,
    };
  }

  private refreshCountsFromLocal() {
    let pendingUploadCount = 0;
    try {
      const isAdminCtx =
        this.isCloudAdmin ||
        (!this.currentUser &&
          !this.isPortalPasswordSession &&
          typeof localStorage !== 'undefined' &&
          localStorage.getItem('bbl_admin_logged_in') === 'true' &&
          localStorage.getItem('bbl_active_view') !== 'MEMBER_PORTAL' &&
          localStorage.getItem('bbl_active_view') !== 'PARTNER_PORTAL');
      if (isAdminCtx) {
        pendingUploadCount = this.getDirtyDomains().size;
      }
    } catch {}
    this.state = {
      ...this.state,
      coAdminEmails: readLocalJson<string[]>(CO_ADMIN_EMAILS_KEY, []),
      pendingUploadCount,
      syncedCounts: {
        members: getCloudEntitySnapshot('members', 'bbl_somiti_members_v1').length,
        loans: getCloudEntitySnapshot('loans', 'bbl_somiti_loans_v1').length,
        partners: getCloudEntitySnapshot('partners', 'bbl_partners_v3').length,
        transactions: readLocalJson<any[]>('bbl_transactions_v1', []).length,
        businesses: readLocalJson<any[]>('bbl_biz_enterprises_v2', []).length,
        notices: readLocalJson<any[]>('bbl_notices_v1', []).length,
      },
    };
  }

  private withOpTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    if (typeof window === 'undefined' || ms <= 0) return promise;
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const timerId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        const timeoutErr: any = new Error(`Cloud Firestore request timed out (${label})`);
        timeoutErr.code = 'deadline-exceeded';
        reject(timeoutErr);
      }, ms);
      promise.then(
        (val) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timerId);
          resolve(val);
        },
        (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timerId);
          reject(err);
        }
      );
    });
  }

  private clearSyncingWatchdog() {
    if (this.syncingWatchdogTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.syncingWatchdogTimer);
      this.syncingWatchdogTimer = null;
    }
  }

  private armSyncingWatchdog() {
    if (typeof window === 'undefined') return;
    if (this.syncingWatchdogTimer !== null) return;
    this.syncingWatchdogTimer = window.setTimeout(() => {
      this.syncingWatchdogTimer = null;
      if (this.state.status !== 'SYNCING' && this.state.status !== 'CONNECTING') {
        return;
      }
      // Never leave the header button spinning indefinitely on slow/stalled Firestore channels.
      if (this.adminInitialSyncPromise) {
        this.adminInitialSyncPromise = null;
        this.adminInitialSyncUid = null;
      }
      if (this.currentUser) {
        const hasPending = this.isCloudAdmin && (this.getDirtyDomains().size > 0 || this.failedDomains.size > 0);
        if (hasPending) {
          this.state = {
            ...this.state,
            status: 'ERROR',
            errorMessage:
              'ক্লাউড সিঙ্কে স্বাভাবিকের চেয়ে বেশি সময় লাগছে। আপনার সব হিসাব ডিভাইসে নিরাপদ আছে — ইন্টারনেট যাচাই করে আবার "ক্লাউডে পাঠান" বাটনে চাপুন।',
          };
        } else {
          this.isHydrated = true;
          this.state = {
            ...this.state,
            status: 'ERROR',
            errorMessage:
              'ক্লাউড সার্ভার থেকে সাড়া পেতে দেরি হচ্ছে। ডিভাইসের সংরক্ষিত হিসাব অক্ষত আছে — কিছুক্ষণ পর পুনরায় চেষ্টা করুন।',
          };
        }
      } else {
        this.state = {
          ...this.state,
          status: 'DISCONNECTED',
          errorMessage: 'ক্লাউড সংযোগের সময় শেষ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
        };
      }
      this.refreshCountsFromLocal();
      const snapshot = { ...this.state };
      this.listeners.forEach((cb) => cb(snapshot));
    }, 38_000);
  }

  private emitState(patch?: Partial<CloudSyncState>) {
    if (patch) {
      this.state = { ...this.state, ...patch };
    }
    if (!this.state.isCloudAdmin && this.state.errorMessage) {
      const msgLower = this.state.errorMessage.toLowerCase();
      if (
        msgLower.includes('quota') ||
        msgLower.includes('কোটা') ||
        msgLower.includes('লিমিট') ||
        msgLower.includes('resource-exhausted')
      ) {
        this.state = {
          ...this.state,
          status: this.currentUser ? 'CONNECTED' : 'DISCONNECTED',
          errorMessage: null,
        };
      }
    }
    if (this.state.status === 'SYNCING' || this.state.status === 'CONNECTING') {
      this.armSyncingWatchdog();
    } else {
      this.clearSyncingWatchdog();
    }
    this.refreshCountsFromLocal();
    const snapshot = { ...this.state };
    this.listeners.forEach((cb) => cb(snapshot));
  }

  public getState(): CloudSyncState {
    return { ...this.state };
  }

  public hasFailedDomain(domain: string): boolean {
    return this.failedDomains.has(domain);
  }

  public subscribe(listener: (state: CloudSyncState) => void): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private initLocalMutationListener() {
    if (typeof window === 'undefined') return;
    window.addEventListener('bbl_local_storage_mutated', (ev: Event) => {
      const detail = (ev as CustomEvent<{ key: string }>).detail;
      if (!detail?.key || isApplyingRemoteSync()) return;

      const domain = this.mapStorageKeyToDomain(detail.key);
      if (domain && this.canRecordAdminDirtyMutation()) {
        this.markDomainDirty(domain);
        const settingCfg = SETTINGS_DOC_MAP.find((m) => m.storageKey === detail.key);
        if (settingCfg) {
          this.markSettingIdDirty(settingCfg.docId);
        }
      }

      if (!this.currentUser || !this.isHydrated) return;

      if (this.isCloudAdmin) {
        if (!domain) return;
        this.scheduleDomainPush(domain);
        return;
      }

      // Scoped Member/Partner users can push newly submitted PENDING/OPEN requests to Firestore
      if (
        detail.key === 'bbl_somiti_payment_requests_v1' ||
        detail.key === 'bbl_somiti_profile_requests_v1' ||
        detail.key === 'bbl_somiti_loan_requests_v1' ||
        detail.key === 'bbl_somiti_admission_requests_v1'
      ) {
        const u = this.currentUser;
        this.scopedPushQueue = this.scopedPushQueue
          .then(() => this.pushScopedMemberRequests(u))
          .catch(() => undefined);
      } else if (
        detail.key === 'bbl_partner_payments_v3' ||
        detail.key === 'bbl_partner_profile_requests_v1' ||
        detail.key === 'bbl_partner_support_tickets_v1' ||
        detail.key === 'bbl_partner_withdrawals_v1' ||
        detail.key === 'bbl_partner_applications_v1'
      ) {
        const u = this.currentUser;
        this.scopedPushQueue = this.scopedPushQueue
          .then(() => this.pushScopedPartnerRequests(u))
          .catch(() => undefined);
      }
    });
  }

  private mapStorageKeyToDomain(storageKey: string): string | null {
    if (MUTATION_TO_DOMAIN_MAP[storageKey]) {
      return MUTATION_TO_DOMAIN_MAP[storageKey];
    }
    if (PARTNER_RECORD_KEY_MAP.some((m) => m.key === storageKey)) {
      return 'partner_records';
    }
    if (SETTINGS_DOC_MAP.some((m) => m.storageKey === storageKey)) {
      return 'somiti_settings';
    }
    if (BUSINESS_SUB_KEYS.some((m) => m.storageKey === storageKey)) {
      return 'somiti_settings_biz';
    }
    return null;
  }

  private scheduleDomainPush(domain: string) {
    this.markDomainDirty(domain);
    this.pendingDomains.add(domain);
    if (this.isWriteQuotaPaused()) {
      this.scheduleQuotaRecoveryFlush();
      return;
    }
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
    }
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      if (this.isWriteQuotaPaused()) {
        this.scheduleQuotaRecoveryFlush();
        return;
      }
      const toPush = Array.from(this.pendingDomains);
      this.pendingDomains.clear();
      void this.enqueuePushSpecificDomains(toPush);
    }, 1500);
  }

  private enqueuePushSpecificDomains(domains: string[], forceAllSettings = false): Promise<void> {
    const unique = Array.from(new Set(domains));
    for (const d of unique) {
      this.queuedPushDomains.set(d, (this.queuedPushDomains.get(d) || 0) + 1);
    }
    const run = this.adminPushQueue
      .then(() => this.pushSpecificDomains(unique, forceAllSettings))
      .finally(() => {
        for (const d of unique) {
          const prev = this.queuedPushDomains.get(d) || 0;
          if (prev <= 1) {
            this.queuedPushDomains.delete(d);
          } else {
            this.queuedPushDomains.set(d, prev - 1);
          }
        }
      });
    this.adminPushQueue = run.catch(() => undefined);
    return run;
  }

  private initAuthListener() {
    onAuthStateChanged(auth, async (user) => {
      const runGen = ++this.authSyncGeneration;
      this.teardownSnapshotListeners();
      this.currentUser = user;
      this.isHydrated = false;
      this.isCloudAdmin = false;
      this.isPortalPasswordSession = false;
      this.failedDomains.clear();
      this.lastPortalUsageHash = '';
      this.cachedSystemMigrationsPayload = null;
      this.cachedSystemMigrationsLoaded = false;

      if (!user) {
        this.emitState({
          status: 'DISCONNECTED',
          userUid: null,
          userEmail: null,
          displayName: null,
          photoURL: null,
          isCloudAdmin: false,
          isBootstrappedOwner: false,
          autoDriftAlert: null,
          errorMessage: null,
        });
        return;
      }

      const isPasswordProvider =
        user.providerData.some((p) => p.providerId === 'password') ||
        (user.email || '').toLowerCase().endsWith('@portal.bblsomiti.app');

      if (!user.emailVerified && !isPasswordProvider) {
        this.emitState({
          status: 'UNAUTHORIZED',
          userUid: user.uid,
          userEmail: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          isCloudAdmin: false,
          isBootstrappedOwner: false,
          errorMessage: 'Google অ্যাকাউন্টের ইমেইল যাচাইকৃত (Verified) নয়।',
        });
        return;
      }

      const isBootstrappedOwner =
        !isPasswordProvider &&
        user.emailVerified &&
        (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      this.isPortalPasswordSession = isPasswordProvider;
      this.lastAuthSyncErrorByUid.delete(user.uid);

      this.emitState({
        status: 'SYNCING',
        userUid: user.uid,
        userEmail: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        isBootstrappedOwner,
        errorMessage: null,
      });

      try {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          setLogLevel('silent');
        }
        if (isPasswordProvider) {
          try {
            localStorage.removeItem(CLOUD_ADMIN_UID_HINT_KEY);
          } catch {}
          this.isCloudAdmin = false;
          this.emitState({ isCloudAdmin: false });
          await this.performScopedReadSync(user, true);
          return;
        }

        let adminVerified = isBootstrappedOwner;
        if (!adminVerified) {
          const adminDocRef = doc(db, 'admins', user.uid);
          const adminSnap = await this.withOpTimeout(getDoc(adminDocRef), 10_000, 'admins_check');
          if (runGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
            return;
          }
          adminVerified = adminSnap.exists();
        }

        try {
          if (adminVerified) {
            localStorage.setItem(CLOUD_ADMIN_UID_HINT_KEY, user.uid);
          } else {
            localStorage.removeItem(CLOUD_ADMIN_UID_HINT_KEY);
          }
        } catch {}

        if (runGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
          return;
        }

        this.isCloudAdmin = adminVerified;
        this.emitState({ isCloudAdmin: adminVerified });

        if (adminVerified) {
          await this.performInitialSyncAndSubscribe(user);
        } else {
          await this.performScopedReadSync(user, false);
        }
      } catch (err: any) {
        if (runGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
          return;
        }
        if (this.isQuotaExceededError(err)) {
          if (this.isCloudAdmin || isBootstrappedOwner) {
            this.lastAuthSyncErrorByUid.set(
              user.uid,
              'Firebase ফ্রি প্ল্যানের দৈনিক ক্লাউড লিমিট পূর্ণ হয়েছে।'
            );
            this.triggerQuotaCooldown(err);
          } else {
            this.triggerQuotaCooldown(err);
            this.isHydrated = true;
            this.emitState({
              status: 'CONNECTED',
              errorMessage: null,
            });
          }
          return;
        }
        const offlineLike =
          this.isOfflineSyncError(err) || String(err?.code || '').toLowerCase() === 'deadline-exceeded';
        if (offlineLike) {
          if (typeof window !== 'undefined') {
            window.addEventListener(
              'online',
              () => {
                if (this.currentUser?.uid === user.uid && this.state.status === 'ERROR') {
                  void this.retryAuthSync(user, isPasswordProvider, isBootstrappedOwner);
                }
              },
              { once: true }
            );
          }
        } else {
          console.error('Cloud auth initialization error:', err);
        }
        const formatted = this.formatCloudErrorMessage(err, 'ক্লাউড ডাটাবেস সংযোগে সমস্যা হয়েছে।');
        this.lastAuthSyncErrorByUid.set(user.uid, formatted);
        this.emitState({
          status: 'ERROR',
          errorMessage: formatted,
        });
      }
    });
  }

  private isOfflineSyncError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    const code = String(err?.code || '').toLowerCase();
    return (
      code === 'unavailable' ||
      msg.includes('client is offline') ||
      msg.includes('could not reach cloud firestore') ||
      msg.includes('network') ||
      msg.includes('unavailable')
    );
  }

  private isTransientStreamError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    const code = String(err?.code || '').toLowerCase();
    if (
      code === 'permission-denied' ||
      msg.includes('missing or insufficient permissions') ||
      msg.includes('permission-denied')
    ) {
      return false;
    }
    return (
      msg.includes('invalid stream token') ||
      msg.includes('stream token') ||
      msg.includes('write stream') ||
      msg.includes('watch stream') ||
      msg.includes('target id already exists') ||
      msg.includes('internal assertion failed') ||
      msg.includes('unexpected state') ||
      code === 'aborted' ||
      code === 'deadline-exceeded' ||
      this.isOfflineSyncError(err)
    );
  }

  private async recoverFirestoreStream(): Promise<void> {
    if (this.isWriteQuotaPaused()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (this.streamRecoveryPromise) {
      return this.streamRecoveryPromise;
    }
    const now = Date.now();
    if (now - this.lastStreamRecoveryAt < 2000) {
      return;
    }
    this.lastStreamRecoveryAt = now;
    // Never toggle disableNetwork/enableNetwork mid-session while WriteStream/Watch listeners are active,
    // as Firestore SDK 13.x throws INTERNAL ASSERTION FAILED (da08) and Target ID already exists.
    // Let Firestore's built-in transport reconnect naturally after a brief backoff.
    this.streamRecoveryPromise = (async () => {
      try {
        await new Promise((resolve) => setTimeout(resolve, 450));
      } finally {
        this.streamRecoveryPromise = null;
      }
    })();
    return this.streamRecoveryPromise;
  }

  private isQuotaExceededError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    const code = String(err?.code || '').toLowerCase();
    return (
      code === 'resource-exhausted' ||
      msg.includes('resource-exhausted') ||
      msg.includes('quota_exceeded_paused') ||
      msg.includes('quota_exceeded') ||
      msg.includes('quota limit exceeded') ||
      msg.includes('quota exceeded') ||
      msg.includes('free daily write units') ||
      msg.includes('free daily read units')
    );
  }

  private isWriteQuotaPaused(): boolean {
    if (this.quotaPauseUntil <= 0) return false;
    if (Date.now() >= this.quotaPauseUntil) {
      this.clearQuotaCooldown();
      return false;
    }
    return true;
  }

  private async clearQuotaCooldown(): Promise<void> {
    this.quotaPauseUntil = 0;
    this.sessionFailedDocHashes.clear();
    this.failedDomains.clear();
    try {
      localStorage.removeItem(QUOTA_PAUSE_UNTIL_KEY);
    } catch {}
    try {
      setLogLevel('silent');
    } catch {}
  }

  private computeNextQuotaPauseUntil(err?: any): number {
    const msg = String(err?.message || err || '').toLowerCase();
    const isDaily =
      msg.includes('free daily') ||
      msg.includes('daily write') ||
      msg.includes('daily read');
    const duration = isDaily ? DAILY_QUOTA_COOLDOWN_MS : QUOTA_COOLDOWN_MS;
    return Date.now() + Math.min(QUOTA_MAX_COOLDOWN_MS, duration);
  }

  private triggerQuotaCooldown(err?: any): void {
    const firstTrigger = !this.isWriteQuotaPaused();
    const isSyntheticPause = String(err?.message || '').includes('QUOTA_EXCEEDED_PAUSED');
    this.quotaPauseUntil = this.computeNextQuotaPauseUntil(err);
    try {
      localStorage.setItem(QUOTA_PAUSE_UNTIL_KEY, String(this.quotaPauseUntil));
    } catch {}
    if (this.flushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.transientRetryTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.transientRetryTimer);
      this.transientRetryTimer = null;
    }
    for (const p of this.pendingDomains) {
      this.markDomainDirty(p);
    }
    this.pendingDomains.clear();
    this.scheduleQuotaRecoveryFlush();
    // Keep Firestore network enabled so reads, live sync updates, and manual Retry/Pull never lock out.
    if (firstTrigger && this.isCloudAdmin && !isSyntheticPause) {
      console.warn('Firestore write rate/quota limit reached; pausing background writes temporarily:', err?.message || err);
    }
    if (this.isCloudAdmin) {
      this.emitState({
        status: 'ERROR',
        errorMessage: this.formatCloudErrorMessage(
          { code: 'resource-exhausted', message: err?.message || 'Quota limit exceeded' },
          'Firebase ফ্রি প্ল্যানের সাময়িক ক্লাউড লিমিট পূর্ণ হয়েছে।'
        ),
      });
    } else {
      if (this.currentUser) {
        this.isHydrated = true;
      }
      this.emitState({
        status: this.currentUser ? 'CONNECTED' : 'DISCONNECTED',
        errorMessage: null,
      });
    }
  }

  private formatCloudErrorMessage(err: any, fallbackBn: string): string {
    const codeLower = String(err?.code || '').toLowerCase();
    const msgLower = String(err?.message || err || '').toLowerCase();
    if (this.isQuotaExceededError(err)) {
      if (!this.isCloudAdmin) {
        return 'ক্লাউড সংযোগ সাময়িকভাবে বিলম্বিত হচ্ছে — ডিভাইসের সংরক্ষিত তথ্য দেখানো হচ্ছে।';
      }
      return 'Firebase ফ্রি প্ল্যানের দৈনিক ক্লাউড লিমিট (Quota) পূর্ণ হয়েছে। আপনার সব হিসাব নিরাপদে ডিভাইসে সেভ হচ্ছে — আগামীকাল কোটা রিসেট হলে স্বয়ংক্রিয়ভাবে আবার ক্লাউডে সিঙ্ক হবে।';
    }
    if (codeLower === 'deadline-exceeded' || msgLower.includes('timed out') || msgLower.includes('deadline-exceeded')) {
      return 'ক্লাউড সার্ভার থেকে সাড়া পেতে স্বাভাবিকের চেয়ে একটু বেশি সময় লাগছে। আপনার সব হিসাব ডিভাইসে নিরাপদ আছে — সংযোগ স্বাভাবিক হলে স্বয়ংক্রিয়ভাবে আবার সিঙ্ক হবে।';
    }
    if (this.isOfflineSyncError(err)) {
      return 'ইন্টারনেট সংযোগের কারণে ক্লাউড ডাটাবেসে পৌঁছানো যায়নি — লোকাল ডাটা সচল আছে, নেট পেলেই স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।';
    }
    if (this.isTransientStreamError(err)) {
      return 'ক্লাউড সংযোগ সাময়িকভাবে রিসেট হচ্ছে — লোকাল ডাটা নিরাপদ আছে, স্বয়ংক্রিয়ভাবে আবার সিঙ্ক হবে।';
    }
    const raw = String(err?.message || '').trim();
    if (!raw) return fallbackBn;
    if (raw.startsWith('{') && raw.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(raw);
        if (this.isQuotaExceededError({ message: parsed?.error })) {
          if (!this.isCloudAdmin) {
            return 'ক্লাউড সংযোগ সাময়িকভাবে বিলম্বিত হচ্ছে — ডিভাইসের সংরক্ষিত তথ্য দেখানো হচ্ছে।';
          }
          return 'Firebase ফ্রি প্ল্যানের দৈনিক ক্লাউড লিমিট (Quota) পূর্ণ হয়েছে। আপনার সব হিসাব নিরাপদে ডিভাইসে সেভ হচ্ছে — আগামীকাল কোটা রিসেট হলে স্বয়ংক্রিয়ভাবে আবার ক্লাউডে সিঙ্ক হবে।';
        }
        if (this.isOfflineSyncError({ message: parsed?.error })) {
          return 'ইন্টারনেট সংযোগের কারণে ক্লাউড ডাটাবেসে পৌঁছানো যায়নি — লোকাল ডাটা সচল আছে, নেট পেলেই স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।';
        }
        if (this.isTransientStreamError({ message: parsed?.error })) {
          return 'ক্লাউড সংযোগ সাময়িকভাবে রিসেট হচ্ছে — লোকাল ডাটা নিরাপদ আছে, স্বয়ংক্রিয়ভাবে আবার সিঙ্ক হবে।';
        }
        return 'কিছু তথ্য ক্লাউড অনুমতি বা যাচাইকরণের কারণে আপলোড হয়নি — আপনার ডিভাইসের হিসাব নিরাপদ আছে।';
      } catch {
        return fallbackBn;
      }
    }
    return raw;
  }

  private async retryAuthSync(user: User, isPasswordProvider: boolean, isBootstrappedOwner: boolean) {
    if (!this.currentUser || this.currentUser.uid !== user.uid) return;
    const runGen = ++this.authSyncGeneration;
    this.teardownSnapshotListeners();
    try {
      this.emitState({ status: 'SYNCING', errorMessage: null });
      if (isPasswordProvider) {
        this.isCloudAdmin = false;
        this.emitState({ isCloudAdmin: false });
        await this.performScopedReadSync(user, true);
        return;
      }
      let adminVerified = isBootstrappedOwner;
      if (!adminVerified) {
        const adminSnap = await this.withOpTimeout(getDoc(doc(db, 'admins', user.uid)), 10_000, 'admins_retry');
        if (runGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
          return;
        }
        adminVerified = adminSnap.exists();
      }
      try {
        if (adminVerified) {
          localStorage.setItem(CLOUD_ADMIN_UID_HINT_KEY, user.uid);
        } else {
          localStorage.removeItem(CLOUD_ADMIN_UID_HINT_KEY);
        }
      } catch {}
      if (runGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
        return;
      }
      this.isCloudAdmin = adminVerified;
      this.emitState({ isCloudAdmin: adminVerified });
      if (adminVerified) {
        await this.performInitialSyncAndSubscribe(user);
      } else {
        await this.performScopedReadSync(user, false);
      }
    } catch (err: any) {
      if (runGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
        return;
      }
      this.emitState({
        status: 'ERROR',
        errorMessage: this.formatCloudErrorMessage(err, 'ক্লাউড ডাটাবেস সংযোগে সমস্যা হয়েছে।'),
      });
    }
  }

  public async connectGoogleCloud(): Promise<{ success: boolean; message: string }> {
    await this.clearQuotaCooldown();
    const prevStatus = this.state.status;
    const prevUid = this.currentUser?.uid || null;
    try {
      this.emitState({ status: 'CONNECTING', errorMessage: null });
      const result = await signInWithPopup(auth, googleProvider);
      if (!result.user.emailVerified) {
        this.emitState({
          status: 'UNAUTHORIZED',
          errorMessage: 'আপনার Google অ্যাকাউন্টের ইমেইল যাচাইকৃত নয়।',
        });
        return {
          success: false,
          message: 'আপনার Google অ্যাকাউন্টের ইমেইল যাচাইকৃত নয়।',
        };
      }
      if (prevUid === result.user.uid && this.isHydrated) {
        this.emitState({
          status: prevStatus === 'UNAUTHORIZED' ? 'UNAUTHORIZED' : 'CONNECTED',
          userUid: result.user.uid,
          userEmail: result.user.email,
          displayName: result.user.displayName,
          photoURL: result.user.photoURL,
        });
      }
      return {
        success: true,
        message: `সফলভাবে ${result.user.email} দিয়ে ক্লাউড সংযুক্ত হয়েছে!`,
      };
    } catch (err: any) {
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'Google সাইন-ইন উইন্ডোটি বন্ধ করা হয়েছে।'
          : err?.message || 'Google সাইন-ইন সম্পন্ন করা যায়নি।';
      this.emitState({
        status: prevUid ? (this.isHydrated ? 'CONNECTED' : 'DISCONNECTED') : 'DISCONNECTED',
        errorMessage: msg,
      });
      return { success: false, message: msg };
    }
  }

  public async waitForSyncReady(timeoutMs = 15000): Promise<CloudSyncState> {
    const cur = this.getState();
    const isTerminalForCurrentUser =
      cur.status === 'CONNECTED' ||
      cur.status === 'ERROR' ||
      cur.status === 'UNAUTHORIZED' ||
      (!this.currentUser && cur.status === 'DISCONNECTED');
    if (isTerminalForCurrentUser && (!this.currentUser || this.isHydrated || cur.status === 'ERROR' || cur.status === 'UNAUTHORIZED')) {
      return cur;
    }
    return new Promise((resolve) => {
      let unsub: (() => void) | null = null;
      const timer = window.setTimeout(() => {
        if (unsub) unsub();
        resolve(this.getState());
      }, timeoutMs);

      unsub = this.subscribe((next) => {
        const done =
          next.status === 'CONNECTED' ||
          next.status === 'ERROR' ||
          next.status === 'UNAUTHORIZED' ||
          (!this.currentUser && next.status === 'DISCONNECTED');
        if (done && (!this.currentUser || this.isHydrated || next.status === 'ERROR' || next.status === 'UNAUTHORIZED')) {
          window.clearTimeout(timer);
          if (unsub) unsub();
          resolve(next);
        }
      });
    });
  }

  public async waitForUidHydrated(targetUid: string, timeoutMs = 20000): Promise<CloudSyncState> {
    const inFlight = this.activeScopedSyncMap.get(targetUid);
    if (inFlight) {
      await Promise.race([
        inFlight.catch(() => undefined),
        new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
      ]);
    }

    const isReady = (st: CloudSyncState) =>
      st.userUid === targetUid &&
      ((this.isHydrated && st.status !== 'CONNECTING' && st.status !== 'SYNCING') ||
        st.status === 'CONNECTED' ||
        st.status === 'ERROR' ||
        st.status === 'UNAUTHORIZED');

    const cur = this.getState();
    if (isReady(cur)) {
      return cur;
    }

    return new Promise((resolve) => {
      let unsub: (() => void) | null = null;
      const timer = window.setTimeout(() => {
        if (unsub) unsub();
        resolve(this.getState());
      }, timeoutMs);

      unsub = this.subscribe((next) => {
        if (isReady(next)) {
          window.clearTimeout(timer);
          if (unsub) unsub();
          resolve(next);
        }
      });
    });
  }

  public async disconnectGoogleCloud(): Promise<void> {
    this.authSyncGeneration++;
    this.teardownSnapshotListeners();
    this.isHydrated = false;
    this.isCloudAdmin = false;
    this.isPortalPasswordSession = false;
    try {
      localStorage.removeItem(CLOUD_ADMIN_UID_HINT_KEY);
    } catch {}
    await signOut(auth);
  }

  private teardownNonPolicySnapshotListeners(keepVisibilityListener = true) {
    this.unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    this.unsubscribers = [];
    if (this.hiddenListenerPauseTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.hiddenListenerPauseTimer);
      this.hiddenListenerPauseTimer = null;
    }
    if (!keepVisibilityListener && this.scopedVisibilityCleanup) {
      try {
        this.scopedVisibilityCleanup();
      } catch {}
      this.scopedVisibilityCleanup = null;
    }
  }

  private teardownSnapshotListeners() {
    this.teardownNonPolicySnapshotListeners(false);
    if (this.unsubPortalPolicy) {
      try {
        this.unsubPortalPolicy();
      } catch {}
      this.unsubPortalPolicy = null;
    }
  }

  /**
   * Attaches ONE onSnapshot listener whose first emission hydrates initial state
   * and resolves the returned Promise, while subsequent emissions deliver live updates.
   * Eliminates double reads (getDocs + onSnapshot) on startup/sync.
   */
  private subscribeOnceAndContinue(
    queryOrRef: any,
    colLabel: string,
    onFirst: (snap: any) => Promise<void> | void,
    onUpdate: (snap: any) => void,
    options?: {
      registerTarget?: 'unsubscribers' | 'policy';
      onSubsequentError?: (err: any) => void;
      swallowFirstError?: boolean;
      opType?: OperationType;
      initialTimeoutMs?: number;
    }
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let firstSettled = false;
      let initialDone = false;
      let detachedEarly = false;
      let unsub: Unsubscribe | null = null;
      let timeoutId: number | null = null;
      const registerTarget = options?.registerTarget || 'unsubscribers';
      const initialTimeoutMs = options?.initialTimeoutMs ?? 7_000;

      const clearInitialTimer = () => {
        if (timeoutId !== null && typeof window !== 'undefined') {
          window.clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      const detach = () => {
        detachedEarly = true;
        clearInitialTimer();
        if (unsub) {
          const activeUnsub = unsub;
          unsub = null;
          try {
            activeUnsub();
          } catch {}
          if (registerTarget === 'policy') {
            if (this.unsubPortalPolicy === activeUnsub) {
              this.unsubPortalPolicy = null;
            }
          } else {
            this.unsubscribers = this.unsubscribers.filter((fn) => fn !== activeUnsub);
          }
        }
      };

      if (initialTimeoutMs > 0 && typeof window !== 'undefined') {
        timeoutId = window.setTimeout(() => {
          timeoutId = null;
          if (firstSettled) return;
          firstSettled = true;
          initialDone = true;
          if (options?.swallowFirstError) {
            resolve();
            return;
          }
          detach();
          const timeoutErr: any = new Error(`Cloud Firestore initial snapshot timed out for ${colLabel}`);
          timeoutErr.code = 'deadline-exceeded';
          reject(timeoutErr);
        }, initialTimeoutMs);
      }

      unsub = onSnapshot(
        queryOrRef,
        (snap: any) => {
          if (!firstSettled) {
            firstSettled = true;
            clearInitialTimer();
            Promise.resolve(onFirst(snap))
              .then(() => {
                initialDone = true;
                resolve();
              })
              .catch((err) => {
                initialDone = true;
                detach();
                reject(err);
              });
            return;
          }
          if (!initialDone) return;
          onUpdate(snap);
        },
        (err: any) => {
          if (!firstSettled) {
            firstSettled = true;
            initialDone = true;
            clearInitialTimer();
            detach();
            if (options?.swallowFirstError) {
              resolve();
              return;
            }
            if (this.isQuotaExceededError(err)) {
              this.triggerQuotaCooldown(err);
              reject(err);
              return;
            }
            if (this.isTransientStreamError(err)) {
              reject(err);
              return;
            }
            try {
              handleFirestoreError(err, options?.opType || OperationType.LIST, colLabel);
            } catch (wrapped) {
              reject(wrapped);
            }
            return;
          }
          if (options?.onSubsequentError) {
            options.onSubsequentError(err);
          } else if (this.isQuotaExceededError(err)) {
            this.triggerQuotaCooldown(err);
          }
        }
      );

      if (!detachedEarly && unsub) {
        if (registerTarget === 'policy') {
          if (this.unsubPortalPolicy) {
            try {
              this.unsubPortalPolicy();
            } catch {}
          }
          this.unsubPortalPolicy = unsub;
        } else {
          this.unsubscribers.push(unsub);
        }
      }
    });
  }

  private getAllowedEmailsList(extraEmails: string[] = []): string[] {
    const coAdmins = readLocalJson<string[]>(CO_ADMIN_EMAILS_KEY, []);
    const out: string[] = [
      BOOTSTRAPPED_ADMIN_EMAIL,
      ...coAdmins.filter((e) => typeof e === 'string' && e.includes('@')).map((e) => e.trim()),
      ...this.scopedAdminEmails.filter((e) => typeof e === 'string' && e.includes('@')).map((e) => e.trim()),
      ...extraEmails.filter((e) => typeof e === 'string' && e.includes('@')).map((e) => e.trim()),
    ];
    if (this.currentUser?.email) {
      out.push(this.currentUser.email);
    }
    return Array.from(
      new Set(
        out
          .map((e) => clampString(e.trim().toLowerCase(), 200))
          .filter((e) => e.length >= 3 && e.includes('@'))
      )
    ).slice(0, 10);
  }

  private getMemberEmailMap(): Map<string, string> {
    const map = new Map<string, string>();
    const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
    for (const m of members) {
      const email = String(m?.linkedGoogleEmail || '').trim().toLowerCase();
      if (m?.id && email.includes('@')) {
        map.set(sanitizeDocId(m.id, 'M'), email);
      }
    }
    return map;
  }

  private getMemberPortalUidMap(): Map<string, string> {
    const map = new Map<string, string>();
    const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
    for (const m of members) {
      const pUid = String(m?.portalUid || '').trim();
      if (m?.id && pUid) {
        map.set(sanitizeDocId(m.id, 'M'), pUid);
      }
    }
    return map;
  }

  private getPartnerEmailMap(): Map<string, string> {
    const map = new Map<string, string>();
    const partners = readLocalJson<any[]>('bbl_partners_v3', []);
    for (const p of partners) {
      const email = String(p?.linkedGoogleEmail || p?.email || '').trim().toLowerCase();
      if (p?.id && email.includes('@') && !email.endsWith('@somiti.org')) {
        map.set(sanitizeDocId(p.id, 'PTR'), email);
        map.set(String(p.id).trim(), email);
      }
    }
    return map;
  }

  private getAllPartnerEmailsList(): string[] {
    const partners = readLocalJson<any[]>('bbl_partners_v3', []);
    const out: string[] = [];
    for (const p of partners) {
      for (const candidate of [p?.linkedGoogleEmail, p?.email]) {
        const rawEmail = String(candidate || '').trim().toLowerCase();
        if (rawEmail.includes('@') && !rawEmail.endsWith('@somiti.org')) {
          out.push(clampString(rawEmail, 200));
        }
      }
    }
    return Array.from(new Set(out)).slice(0, 50);
  }

  private getPartnerPortalUidMap(): Map<string, string> {
    const map = new Map<string, string>();
    const partners = readLocalJson<any[]>('bbl_partners_v3', []);
    for (const p of partners) {
      const pUid = String(p?.portalUid || '').trim();
      if (p?.id && pUid) {
        map.set(sanitizeDocId(p.id, 'PTR'), pUid);
        map.set(String(p.id).trim(), pUid);
      }
    }
    return map;
  }

  public detectPortalMatchForEmail(rawEmail?: string | null): {
    role: 'ADMIN' | 'MEMBER' | 'PARTNER' | 'NONE';
    memberId?: string;
    partnerId?: string;
    label?: string;
  } {
    if (this.isPortalPasswordSession && this.currentUser) {
      const uid = this.currentUser.uid;
      const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
      const matchedMember = members.find((m) => String(m?.portalUid || '').trim() === uid);
      if (matchedMember) {
        return { role: 'MEMBER', memberId: matchedMember.id, label: matchedMember.fullNameBn || matchedMember.id };
      }
      const partners = readLocalJson<any[]>('bbl_partners_v3', []);
      const matchedPartner = partners.find((p) => String(p?.portalUid || '').trim() === uid);
      if (matchedPartner) {
        return { role: 'PARTNER', partnerId: matchedPartner.id, label: matchedPartner.partnerName || matchedPartner.id };
      }
    }

    const email = String(rawEmail || this.currentUser?.email || '').trim().toLowerCase();
    if (!email) return { role: 'NONE' };
    if (this.isCloudAdmin || email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      return { role: 'ADMIN', label: 'সমিতি কর্তৃপক্ষ / ব্যবস্থাপনা পর্ষদ' };
    }
    const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
    const matchedMember = members.find(
      (m) => String(m?.linkedGoogleEmail || '').trim().toLowerCase() === email
    );
    if (matchedMember) {
      return { role: 'MEMBER', memberId: matchedMember.id, label: matchedMember.fullNameBn || matchedMember.id };
    }
    const partners = readLocalJson<any[]>('bbl_partners_v3', []);
    const matchedPartner = partners.find(
      (p) =>
        String(p?.linkedGoogleEmail || '').trim().toLowerCase() === email ||
        String(p?.email || '').trim().toLowerCase() === email
    );
    if (matchedPartner) {
      return { role: 'PARTNER', partnerId: matchedPartner.id, label: matchedPartner.partnerName || matchedPartner.id };
    }
    return { role: 'NONE' };
  }

  public async computePortalLookupKey(rawIdentifier: string): Promise<string> {
    const clean = toAsciiDigits(rawIdentifier || '').trim().toLowerCase();
    if (!clean) return '';
    const digest = await sha256Hex(`bbl_portal_dir_v1::${clean}`);
    return `lk_${digest.slice(0, 48)}`;
  }

  private collectLookupCandidates(values: Array<string | undefined | null>): string[] {
    const out = new Set<string>();
    for (const v of values) {
      const clean = toAsciiDigits(v || '').trim().toLowerCase();
      if (!clean) continue;
      out.add(clean);
      const compact = clean.replace(/[\s\-()]/g, '');
      if (compact && compact !== clean) {
        out.add(compact);
      }
      if (/^\+?\d{10,15}$/.test(compact)) {
        if (compact.startsWith('+8801') && compact.length === 14) {
          out.add(`0${compact.slice(4)}`);
          out.add(compact.slice(1));
        } else if (compact.startsWith('8801') && compact.length === 13) {
          out.add(`0${compact.slice(3)}`);
          out.add(`+${compact}`);
        } else if (compact.startsWith('01') && compact.length === 11) {
          out.add(`88${compact}`);
          out.add(`+88${compact}`);
        } else if (compact.startsWith('1') && compact.length === 10) {
          out.add(`0${compact}`);
          out.add(`880${compact}`);
          out.add(`+880${compact}`);
        }
      }
    }
    return Array.from(out);
  }

  private buildPartnerLookupInputList(p: any, authEmail?: string): Array<string | undefined | null> {
    const emailCand = p?.email && !String(p.email).toLowerCase().endsWith('@somiti.org') ? p.email : '';
    const prevIds = Array.isArray(p?.previousIds)
      ? p.previousIds.map((log: any) => log?.oldId).filter(Boolean)
      : [];
    return [
      p?.id,
      p?.partnerCode,
      p?.loginUserId,
      p?.mobileNumber,
      p?.linkedGoogleEmail,
      emailCand,
      authEmail,
      ...prevIds,
    ];
  }

  private knownDirectoryKeys = new Set<string>();

  private async syncPortalDirectoryEntries(
    role: 'MEMBER' | 'PARTNER',
    targetId: string,
    portalUid: string,
    authEmail: string,
    candidates: Array<string | undefined | null>,
    user: User
  ): Promise<boolean> {
    if (this.isWriteQuotaPaused()) return false;
    const cleanTargetId = sanitizeDocId(targetId, role === 'PARTNER' ? 'PTR' : 'M');
    const cleanAuthEmail = clampString(authEmail.trim().toLowerCase(), 200);
    const cleanPortalUid = clampString(portalUid.trim(), 128);
    if (!cleanPortalUid || !cleanAuthEmail) return false;

    const candidateList = this.collectLookupCandidates(candidates);
    if (candidateList.length === 0) return false;
    const sigKey = `${role}:${cleanTargetId}`;
    const sigVal = `${cleanPortalUid}|${cleanAuthEmail}|${candidateList.slice().sort().join(',')}`;

    let succeededCount = 0;
    let hadError = false;

    const results = await Promise.allSettled(
      candidateList.map(async (candidate) => {
        if (this.isWriteQuotaPaused()) return false;
        const lookupKey = await this.computePortalLookupKey(candidate);
        if (!lookupKey) return false;

        const updatePayload = {
          authEmail: cleanAuthEmail,
          role,
          targetId: cleanTargetId,
          portalUid: cleanPortalUid,
          updatedAt: serverTimestamp(),
        };

        if (this.knownDirectoryKeys.has(lookupKey)) {
          try {
            await updateDoc(doc(db, 'portal_directory', lookupKey), updatePayload);
            succeededCount++;
            return true;
          } catch (err: any) {
            if (this.isQuotaExceededError(err)) {
              this.triggerQuotaCooldown(err);
              throw err;
            }
            // Fall through to setDoc if document was deleted
          }
        }

        try {
          await setDoc(doc(db, 'portal_directory', lookupKey), {
            lookupKey,
            ...updatePayload,
            ownerUid: user.uid,
            createdAt: serverTimestamp(),
          });
          this.knownDirectoryKeys.add(lookupKey);
          succeededCount++;
          return true;
        } catch (err: any) {
          if (this.isQuotaExceededError(err)) {
            this.triggerQuotaCooldown(err);
            throw err;
          }
          try {
            await updateDoc(doc(db, 'portal_directory', lookupKey), updatePayload);
            this.knownDirectoryKeys.add(lookupKey);
            succeededCount++;
            return true;
          } catch (updateErr: any) {
            if (this.isQuotaExceededError(updateErr)) {
              this.triggerQuotaCooldown(updateErr);
              throw updateErr;
            }
            hadError = true;
            console.warn(`Portal directory sync skipped for ${lookupKey}:`, err, updateErr);
            return false;
          }
        }
      })
    );

    const hitQuota = results.some((r) => r.status === 'rejected' && this.isQuotaExceededError(r.reason));
    const allOk = succeededCount > 0 && !hadError && !hitQuota && !this.isWriteQuotaPaused();
    if (allOk) {
      this.lastPortalDirSignatures.set(sigKey, sigVal);
    } else {
      this.lastPortalDirSignatures.delete(sigKey);
    }
    return allOk;
  }

  public async provisionMemberPortalCredentials(
    member: {
      id: string;
      userId?: string;
      mobileNumber?: string;
      linkedGoogleEmail?: string;
      portalUid?: string;
      portalAuthEmail?: string;
    },
    rawPassword: string
  ): Promise<{
    portalUid?: string;
    portalAuthEmail: string;
    authDisabled?: boolean;
    cloudSynced: boolean;
    syncIssue?: 'NOT_CLOUD_ADMIN' | 'QUOTA_PAUSED' | 'AUTH_DISABLED' | 'NETWORK_OR_PERMISSION' | 'TIMEOUT';
  }> {
    let portalAuthEmail =
      (member.portalAuthEmail || '').trim().toLowerCase() ||
      buildDeterministicPortalEmail('MEMBER', member.id);

    if (!this.isCloudAdmin || !this.currentUser) {
      return {
        portalUid: undefined,
        portalAuthEmail,
        cloudSynced: false,
        syncIssue: 'NOT_CLOUD_ADMIN',
      };
    }

    if (this.isWriteQuotaPaused()) {
      return {
        portalUid: undefined,
        portalAuthEmail,
        cloudSynced: false,
        syncIssue: 'QUOTA_PAUSED',
      };
    }

    let prov = await provisionPortalFirebaseAccount(portalAuthEmail, rawPassword);
    if (!prov.uid && prov.wrongCredentials) {
      portalAuthEmail = buildDeterministicPortalEmail('MEMBER', `${member.id}_${Date.now().toString(36)}`);
      prov = await provisionPortalFirebaseAccount(portalAuthEmail, rawPassword);
    }

    const portalUid = prov.uid;
    if (prov.authDisabled) {
      return {
        portalUid: undefined,
        portalAuthEmail: (member.portalAuthEmail || '').trim().toLowerCase() || portalAuthEmail,
        authDisabled: true,
        cloudSynced: false,
        syncIssue: 'AUTH_DISABLED',
      };
    }

    if (!portalUid) {
      return {
        portalUid: undefined,
        portalAuthEmail: (member.portalAuthEmail || '').trim().toLowerCase() || portalAuthEmail,
        authDisabled: prov.authDisabled,
        cloudSynced: false,
        syncIssue: prov.error === 'auth/timeout' ? 'TIMEOUT' : 'NETWORK_OR_PERMISSION',
      };
    }

    const cleanId = sanitizeDocId(member.id, 'M');
    this.lastPortalDirSignatures.delete(`MEMBER:${cleanId}`);
    try {
      const savedSigs = readLocalJson<Record<string, string>>('bbl_portal_dir_sigs_v1', {});
      if (savedSigs && typeof savedSigs === 'object' && `MEMBER:${cleanId}` in savedSigs) {
        delete savedSigs[`MEMBER:${cleanId}`];
        writeLocalJson('bbl_portal_dir_sigs_v1', savedSigs);
      }
    } catch {}

    const enriched = { ...member, portalUid, portalAuthEmail };
    let timedOut = false;
    this.activePushDomains.add('members');
    const syncTask = Promise.all([
      this.syncPortalDirectoryEntries(
        'MEMBER',
        member.id,
        portalUid,
        portalAuthEmail,
        [member.id, member.userId, member.mobileNumber, member.linkedGoogleEmail, portalAuthEmail],
        this.currentUser
      ),
      this.upsertDoc(
        'members',
        cleanId,
        this.memberToDoc(enriched, this.currentUser),
        this.getAllowedUpdateKeys('members')
      ).then(() => true),
    ])
      .then(([dirOk, docOk]) => Boolean(dirOk && docOk))
      .catch(() => false);

    let timerId: ReturnType<typeof setTimeout> | null = null;
    const fastTimeout = new Promise<boolean>((resolve) => {
      timerId = setTimeout(() => {
        timedOut = true;
        resolve(false);
      }, 20000);
    });
    const syncOk = await Promise.race([syncTask, fastTimeout]).finally(() => {
      if (timerId !== null) clearTimeout(timerId);
      this.activePushDomains.delete('members');
    });

    if (syncOk) {
      return { portalUid, portalAuthEmail, authDisabled: prov.authDisabled, cloudSynced: true };
    }

    return {
      portalUid: undefined,
      portalAuthEmail: (member.portalAuthEmail || '').trim().toLowerCase() || portalAuthEmail,
      authDisabled: prov.authDisabled,
      cloudSynced: false,
      syncIssue: this.isWriteQuotaPaused() ? 'QUOTA_PAUSED' : timedOut ? 'TIMEOUT' : 'NETWORK_OR_PERMISSION',
    };
  }

  public async syncMemberDependentPortalUids(memberId?: string, portalUid?: string): Promise<void> {
    if (!this.isCloudAdmin || !this.currentUser || this.isWriteQuotaPaused()) return;
    if (memberId && portalUid) {
      const cleanUid = clampString(portalUid.trim(), 128);
      const cleanMemberId = String(memberId).trim();
      const targetUpdates: Array<{ colName: string; docId: string }> = [];

      const loans = getCloudEntitySnapshot('loans', 'bbl_somiti_loans_v1').filter(
        (l) => String(l?.memberId || '').trim() === cleanMemberId
      );
      for (const l of loans) {
        if (l?.id) targetUpdates.push({ colName: 'loans', docId: sanitizeDocId(l.id, 'LN') });
      }

      const receipts = getCloudEntitySnapshot('member_receipts', 'bbl_somiti_receipts_v1').filter(
        (r) => String(r?.memberId || '').trim() === cleanMemberId
      );
      for (const r of receipts) {
        const key = r?.receiptNumber || r?.id;
        if (key) targetUpdates.push({ colName: 'member_receipts', docId: sanitizeDocId(key, 'RCP') });
      }

      const reqSources = [
        { list: readLocalJson<any[]>('bbl_somiti_payment_requests_v1', []), prefix: 'PAY' },
        { list: readLocalJson<any[]>('bbl_somiti_profile_requests_v1', []), prefix: 'PROF' },
        { list: readLocalJson<any[]>('bbl_somiti_loan_requests_v1', []), prefix: 'LOAN' },
        { list: readLocalJson<any[]>('bbl_somiti_admission_requests_v1', []), prefix: 'ADM' },
      ];
      for (const src of reqSources) {
        for (const r of src.list) {
          const reqMid = String(r?.memberId || r?.applicantMemberId || '').trim();
          if (reqMid === cleanMemberId && r?.id) {
            targetUpdates.push({
              colName: 'member_requests',
              docId: sanitizeDocId(`${src.prefix}_${r.id}`, src.prefix),
            });
          }
        }
      }

      const CHUNK_SIZE = 10;
      for (let i = 0; i < targetUpdates.length; i += CHUNK_SIZE) {
        if (this.isWriteQuotaPaused()) break;
        const chunk = targetUpdates.slice(i, i + CHUNK_SIZE);
        await Promise.allSettled(
          chunk.map(async ({ colName, docId }) => {
            this.lastPushedDocHashes.delete(`${colName}/${docId}`);
            try {
              await updateDoc(doc(db, colName, docId), {
                portalUid: cleanUid,
                updatedAt: serverTimestamp(),
              });
            } catch (err: any) {
              if (this.isQuotaExceededError(err)) {
                this.triggerQuotaCooldown(err);
              }
            }
          })
        );
      }
    }
    await this.enqueuePushSpecificDomains(['members', 'loans', 'member_receipts', 'member_requests']);
  }

  public async syncPartnerDependentPortalUids(): Promise<void> {
    if (!this.isCloudAdmin || !this.currentUser || this.isWriteQuotaPaused()) return;
    await this.enqueuePushSpecificDomains(['partners', 'partner_records']);
  }

  public async lookupMemberPortalDirectoryByHints(
    memberId: string,
    hints: Array<string | undefined | null>
  ): Promise<{ portalUid: string; portalAuthEmail: string } | null> {
    const expectedTargetId = sanitizeDocId(memberId, 'M');
    const candidates = this.collectLookupCandidates([memberId, ...hints]);
    const results = await Promise.allSettled(
      candidates.map(async (cand) => {
        const lookupKey = await this.computePortalLookupKey(cand);
        if (!lookupKey) return null;
        const snap = await getDoc(doc(db, 'portal_directory', lookupKey));
        if (!snap.exists()) return null;
        const data = snap.data() as any;
        if (
          data?.role === 'MEMBER' &&
          data?.portalUid &&
          data?.authEmail &&
          (!data?.targetId || data.targetId === expectedTargetId)
        ) {
          return {
            portalUid: String(data.portalUid).trim(),
            portalAuthEmail: String(data.authEmail).trim().toLowerCase(),
          };
        }
        return null;
      })
    );
    for (const res of results) {
      if (res.status === 'fulfilled' && res.value) {
        return res.value;
      }
    }
    return null;
  }

  public async scanCloudForRecoverableMembers(
    existingIds: Set<string>,
    minMaxScan = 60
  ): Promise<{
    cloudConnected: boolean;
    cloudMembers: any[];
    cloudLoans: any[];
    cloudReceipts: any[];
    cloudTransactions: any[];
    cloudAudits: any[];
    portalDirectoryHits: Array<{
      memberId: string;
      portalUid: string;
      portalAuthEmail: string;
      userIdHint?: string;
    }>;
  }> {
    const cloudConnected = Boolean(this.isCloudAdmin && this.currentUser);
    let cloudMembers: any[] = [];
    let cloudLoans: any[] = [];
    let cloudReceipts: any[] = [];
    let cloudTransactions: any[] = [];
    let cloudAudits: any[] = [];

    if (cloudConnected) {
      const [mSnap, lSnap, rSnap, tSnap, aSnap] = await Promise.allSettled([
        getDocs(collection(db, 'members')),
        getDocs(collection(db, 'loans')),
        getDocs(collection(db, 'member_receipts')),
        getDocs(collection(db, 'transactions')),
        getDoc(doc(db, 'somiti_settings', 'member_audits')),
      ]);

      if (mSnap.status === 'fulfilled') {
        cloudMembers = mSnap.value.docs.map((d) => this.docToMember(d.data()));
      }
      if (lSnap.status === 'fulfilled') {
        cloudLoans = lSnap.value.docs.map((d) => {
          const data = d.data();
          return {
            ...(data.extraData || {}),
            id: data.extraData?.id || data.id,
            memberId: data.extraData?.memberId || data.memberId,
            installments: data.installments || data.extraData?.installments || [],
          };
        });
      }
      if (rSnap.status === 'fulfilled') {
        cloudReceipts = rSnap.value.docs.map((d) => {
          const data = d.data();
          return {
            ...(data.extraData || {}),
            id: data.extraData?.id || data.id,
            memberId: data.extraData?.memberId || data.memberId,
            memberName: data.extraData?.memberName || data.memberNameBn,
            receiptNumber: data.extraData?.receiptNumber || data.receiptNumber,
            amount: data.extraData?.amount ?? data.amount,
            paymentDate: data.extraData?.paymentDate || data.date,
          };
        });
      }
      if (tSnap.status === 'fulfilled') {
        cloudTransactions = tSnap.value.docs.map((d) => this.docToTransaction(d.data()));
      }
      if (aSnap.status === 'fulfilled' && aSnap.value.exists()) {
        const items = aSnap.value.data()?.payload?.items;
        if (Array.isArray(items)) cloudAudits = items;
      }
    }

    let highestNum = 0;
    const considerNum = (raw?: string) => {
      const m = /^BBL-(\d+)$/i.exec(String(raw || '').trim());
      if (m) highestNum = Math.max(highestNum, parseInt(m[1], 10));
    };
    existingIds.forEach(considerNum);
    cloudMembers.forEach((m) => considerNum(m?.id));
    cloudLoans.forEach((l) => considerNum(l?.memberId));
    cloudReceipts.forEach((r) => considerNum(r?.memberId));

    const maxScan = Math.min(120, Math.max(minMaxScan, highestNum + 30));
    const bblCandidates: string[] = [];
    for (let i = 1; i <= maxScan; i++) {
      const id = `BBL-${String(i).padStart(3, '0')}`;
      if (!existingIds.has(id)) {
        bblCandidates.push(id);
      }
    }

    const hitsByMemberId = new Map<
      string,
      { memberId: string; portalUid: string; portalAuthEmail: string; userIdHint?: string }
    >();

    // Scan BBL-001..BBL-NNN in portal_directory (works even before or with admin sync)
    for (let i = 0; i < bblCandidates.length; i += 20) {
      const chunk = bblCandidates.slice(i, i + 20);
      await Promise.allSettled(
        chunk.map(async (memberId) => {
          const lookupKey = await this.computePortalLookupKey(memberId);
          if (!lookupKey) return;
          const snap = await getDoc(doc(db, 'portal_directory', lookupKey));
          if (!snap.exists()) return;
          const data = snap.data() as any;
          if (data?.role === 'MEMBER' && data?.portalUid && data?.authEmail) {
            const targetId = String(data.targetId || memberId).trim().toUpperCase();
            if (!existingIds.has(targetId) && !hitsByMemberId.has(targetId)) {
              hitsByMemberId.set(targetId, {
                memberId: targetId,
                portalUid: String(data.portalUid).trim(),
                portalAuthEmail: String(data.authEmail).trim().toLowerCase(),
              });
            }
          }
        })
      );
    }

    // Also scan common auto-suggested userId patterns (mem_001..mem_050) for missing IDs
    const memCandidates: Array<{ userId: string; memberId: string }> = [];
    for (let i = 1; i <= Math.min(50, maxScan); i++) {
      const memberId = `BBL-${String(i).padStart(3, '0')}`;
      if (!existingIds.has(memberId) && !hitsByMemberId.has(memberId)) {
        memCandidates.push({ userId: `mem_${String(i).padStart(3, '0')}`, memberId });
      }
    }
    for (let i = 0; i < memCandidates.length; i += 20) {
      const chunk = memCandidates.slice(i, i + 20);
      await Promise.allSettled(
        chunk.map(async ({ userId, memberId }) => {
          const lookupKey = await this.computePortalLookupKey(userId);
          if (!lookupKey) return;
          const snap = await getDoc(doc(db, 'portal_directory', lookupKey));
          if (!snap.exists()) return;
          const data = snap.data() as any;
          if (data?.role === 'MEMBER' && data?.portalUid && data?.authEmail) {
            const targetId = String(data.targetId || memberId).trim().toUpperCase();
            if (!existingIds.has(targetId) && !hitsByMemberId.has(targetId)) {
              hitsByMemberId.set(targetId, {
                memberId: targetId,
                portalUid: String(data.portalUid).trim(),
                portalAuthEmail: String(data.authEmail).trim().toLowerCase(),
                userIdHint: userId,
              });
            }
          }
        })
      );
    }

    return {
      cloudConnected,
      cloudMembers,
      cloudLoans,
      cloudReceipts,
      cloudTransactions,
      cloudAudits,
      portalDirectoryHits: Array.from(hitsByMemberId.values()).sort((a, b) =>
        a.memberId.localeCompare(b.memberId)
      ),
    };
  }

  public async removeStalePortalLookupKeys(
    staleIdentifiers: Array<string | undefined | null>,
    activeCandidates: Array<string | undefined | null>
  ): Promise<void> {
    if (!this.isCloudAdmin || !this.currentUser || this.isWriteQuotaPaused()) return;
    const activeSet = new Set(this.collectLookupCandidates(activeCandidates));
    const staleList = this.collectLookupCandidates(staleIdentifiers).filter((c) => !activeSet.has(c));
    if (staleList.length === 0) return;

    await Promise.allSettled(
      staleList.map(async (stale) => {
        if (this.isWriteQuotaPaused()) return;
        const lookupKey = await this.computePortalLookupKey(stale);
        if (!lookupKey) return;
        try {
          await deleteDoc(doc(db, 'portal_directory', lookupKey));
          this.knownDirectoryKeys.delete(lookupKey);
        } catch (err: any) {
          if (this.isQuotaExceededError(err)) {
            this.triggerQuotaCooldown(err);
          }
        }
      })
    );
  }

  public async syncMemberUserIdChange(
    member: {
      id: string;
      userId?: string;
      mobileNumber?: string;
      linkedGoogleEmail?: string;
      portalUid?: string;
      portalAuthEmail?: string;
      [k: string]: any;
    },
    oldUserId?: string
  ): Promise<boolean> {
    if (!this.isCloudAdmin || !this.currentUser || this.isWriteQuotaPaused()) {
      return false;
    }

    const portalUid = String(member.portalUid || '').trim();
    const portalAuthEmail =
      String(member.portalAuthEmail || '').trim().toLowerCase() ||
      buildDeterministicPortalEmail('MEMBER', member.id);
    const activeCandidates = [
      member.id,
      member.userId,
      member.mobileNumber,
      member.linkedGoogleEmail,
      portalAuthEmail,
    ];

    const tasks: Promise<any>[] = [
      this.upsertDoc(
        'members',
        sanitizeDocId(member.id, 'M'),
        this.memberToDoc(member, this.currentUser),
        this.getAllowedUpdateKeys('members')
      ),
    ];

    if (portalUid) {
      this.lastPortalDirSignatures.delete(`MEMBER:${sanitizeDocId(member.id, 'M')}`);
      tasks.push(
        this.syncPortalDirectoryEntries(
          'MEMBER',
          member.id,
          portalUid,
          portalAuthEmail,
          activeCandidates,
          this.currentUser
        )
      );
      if (oldUserId && oldUserId.trim()) {
        tasks.push(this.removeStalePortalLookupKeys([oldUserId], activeCandidates).then(() => true));
      }
    }

    let timerId: ReturnType<typeof setTimeout> | null = null;
    const fastTimeout = new Promise<boolean>((resolve) => {
      timerId = setTimeout(() => resolve(false), 12000);
    });
    const syncTask = Promise.allSettled(tasks).then((results) => {
      if (!portalUid) return false;
      const memberOk = results[0]?.status === 'fulfilled';
      const dirOk = results[1]?.status === 'fulfilled' && results[1]?.value === true;
      return Boolean(memberOk && dirOk);
    });

    return Promise.race([syncTask, fastTimeout]).finally(() => {
      if (timerId !== null) clearTimeout(timerId);
    });
  }

  public async pushPartnerSelfDocuments(partner: {
    id: string;
    [k: string]: any;
  }): Promise<{ synced: boolean; reason?: string }> {
    const user = this.currentUser;
    if (!user || !partner?.id) {
      return { synced: false, reason: 'NO_CLOUD_SESSION' };
    }
    if (this.isWriteQuotaPaused()) {
      return { synced: false, reason: 'QUOTA_PAUSED' };
    }
    const cleanId = sanitizeDocId(partner.id, 'PTR');
    try {
      if (this.isCloudAdmin) {
        const docPayload = enforceDocSizeBudget(this.partnerToDoc(partner, user));
        await this.upsertDoc(
          'partners',
          cleanId,
          docPayload,
          this.getAllowedUpdateKeys('partners')
        );
        this.lastPushedDocHashes.set(`partners/${cleanId}`, stableStringify(docPayload));
        return { synced: true };
      }

      const rawExtra = sanitizePayloadForFirestore(partner);
      const bounded = enforceDocSizeBudget({ extraData: rawExtra });
      const ref = doc(db, 'partners', cleanId);
      await updateDoc(ref, {
        extraData: bounded.extraData,
        updatedAt: serverTimestamp(),
      });
      return { synced: true };
    } catch (err: any) {
      if (this.isQuotaExceededError(err)) {
        this.triggerQuotaCooldown(err);
        return { synced: false, reason: 'QUOTA_EXCEEDED' };
      }
      console.warn(`Partner document self-sync fallback local-only for ${cleanId}:`, err);
      return { synced: false, reason: err?.code || 'PERMISSION_OR_NETWORK' };
    }
  }

  public async syncPartnerUserIdChange(
    partner: {
      id: string;
      partnerCode?: string;
      loginUserId?: string;
      mobileNumber?: string;
      email?: string;
      linkedGoogleEmail?: string;
      portalUid?: string;
      portalAuthEmail?: string;
      [k: string]: any;
    },
    oldLoginUserId?: string
  ): Promise<boolean> {
    if (!this.isCloudAdmin || !this.currentUser || this.isWriteQuotaPaused()) {
      return false;
    }

    const portalUid = String(partner.portalUid || '').trim();
    const portalAuthEmail =
      String(partner.portalAuthEmail || '').trim().toLowerCase() ||
      buildDeterministicPortalEmail('PARTNER', partner.id);
    const activeCandidates = this.buildPartnerLookupInputList(partner, portalAuthEmail);

    const tasks: Promise<any>[] = [
      this.upsertDoc(
        'partners',
        sanitizeDocId(partner.id, 'PTR'),
        this.partnerToDoc(partner, this.currentUser),
        this.getAllowedUpdateKeys('partners')
      ),
    ];

    if (
      oldLoginUserId &&
      oldLoginUserId.trim() &&
      oldLoginUserId.trim().toUpperCase() !== String(partner.id || '').trim().toUpperCase() &&
      Array.isArray(partner.previousIds) &&
      partner.previousIds.some(
        (prev: any) =>
          String(typeof prev === 'string' ? prev : prev?.oldId || '')
            .trim()
            .toUpperCase() === oldLoginUserId.trim().toUpperCase()
      )
    ) {
      const oldDocId = sanitizeDocId(oldLoginUserId.trim(), 'PTR');
      tasks.push(
        deleteDoc(doc(db, 'partners', oldDocId))
          .then(() => {
            this.lastPushedDocHashes.delete(`partners/${oldDocId}`);
            this.knownDocIds.get('partners')?.delete(oldDocId);
            clearDocDeletedTombstones('partners', [oldLoginUserId.trim(), oldDocId]);
          })
          .catch(() => {})
      );
    }

    if (portalUid) {
      this.lastPortalDirSignatures.delete(`PARTNER:${sanitizeDocId(partner.id, 'PTR')}`);
      tasks.push(
        this.syncPortalDirectoryEntries(
          'PARTNER',
          partner.id,
          portalUid,
          portalAuthEmail,
          activeCandidates,
          this.currentUser
        )
      );
      if (oldLoginUserId && oldLoginUserId.trim()) {
        tasks.push(this.removeStalePortalLookupKeys([oldLoginUserId], activeCandidates).then(() => true));
      }
    }

    let timerId: ReturnType<typeof setTimeout> | null = null;
    const fastTimeout = new Promise<boolean>((resolve) => {
      timerId = setTimeout(() => resolve(false), 12000);
    });
    const syncTask = Promise.allSettled(tasks).then((results) => {
      if (!portalUid) return false;
      const partnerOk = results[0]?.status === 'fulfilled';
      const dirOk = results[1]?.status === 'fulfilled' && results[1]?.value === true;
      return Boolean(partnerOk && dirOk);
    });

    return Promise.race([syncTask, fastTimeout]).finally(() => {
      if (timerId !== null) clearTimeout(timerId);
    });
  }

  public async provisionPartnerPortalCredentials(
    partner: {
      id: string;
      partnerCode?: string;
      loginUserId?: string;
      mobileNumber?: string;
      email?: string;
      linkedGoogleEmail?: string;
      portalUid?: string;
      portalAuthEmail?: string;
    },
    rawPassword: string
  ): Promise<{
    portalUid?: string;
    portalAuthEmail: string;
    authDisabled?: boolean;
    cloudSynced: boolean;
    syncIssue?: 'NOT_CLOUD_ADMIN' | 'QUOTA_PAUSED' | 'AUTH_DISABLED' | 'NETWORK_OR_PERMISSION' | 'TIMEOUT';
  }> {
    let portalAuthEmail =
      (partner.portalAuthEmail || '').trim().toLowerCase() ||
      buildDeterministicPortalEmail('PARTNER', partner.id);

    if (!this.isCloudAdmin || !this.currentUser) {
      return {
        portalUid: undefined,
        portalAuthEmail,
        cloudSynced: false,
        syncIssue: 'NOT_CLOUD_ADMIN',
      };
    }

    if (this.isWriteQuotaPaused()) {
      return {
        portalUid: undefined,
        portalAuthEmail,
        cloudSynced: false,
        syncIssue: 'QUOTA_PAUSED',
      };
    }

    let prov = await provisionPortalFirebaseAccount(portalAuthEmail, rawPassword);
    if (!prov.uid && prov.wrongCredentials) {
      portalAuthEmail = buildDeterministicPortalEmail('PARTNER', `${partner.id}_${Date.now().toString(36)}`);
      prov = await provisionPortalFirebaseAccount(portalAuthEmail, rawPassword);
    }

    const portalUid = prov.uid;
    if (prov.authDisabled) {
      return {
        portalUid: undefined,
        portalAuthEmail: (partner.portalAuthEmail || '').trim().toLowerCase() || portalAuthEmail,
        authDisabled: true,
        cloudSynced: false,
        syncIssue: 'AUTH_DISABLED',
      };
    }

    if (!portalUid) {
      return {
        portalUid: undefined,
        portalAuthEmail: (partner.portalAuthEmail || '').trim().toLowerCase() || portalAuthEmail,
        authDisabled: prov.authDisabled,
        cloudSynced: false,
        syncIssue: prov.error === 'auth/timeout' ? 'TIMEOUT' : 'NETWORK_OR_PERMISSION',
      };
    }

    const cleanId = sanitizeDocId(partner.id, 'PTR');
    this.lastPortalDirSignatures.delete(`PARTNER:${cleanId}`);
    try {
      const savedSigs = readLocalJson<Record<string, string>>('bbl_portal_dir_sigs_v1', {});
      if (savedSigs && typeof savedSigs === 'object' && `PARTNER:${cleanId}` in savedSigs) {
        delete savedSigs[`PARTNER:${cleanId}`];
        writeLocalJson('bbl_portal_dir_sigs_v1', savedSigs);
      }
    } catch {}

    const enriched = { ...partner, portalUid, portalAuthEmail };
    let timedOut = false;
    this.activePushDomains.add('partners');
    const syncTask = Promise.all([
      this.syncPortalDirectoryEntries(
        'PARTNER',
        partner.id,
        portalUid,
        portalAuthEmail,
        this.buildPartnerLookupInputList(partner, portalAuthEmail),
        this.currentUser
      ),
      this.upsertDoc(
        'partners',
        cleanId,
        this.partnerToDoc(enriched, this.currentUser),
        this.getAllowedUpdateKeys('partners')
      ).then(() => true),
    ])
      .then(([dirOk, docOk]) => Boolean(dirOk && docOk))
      .catch(() => false);

    let timerId: ReturnType<typeof setTimeout> | null = null;
    const fastTimeout = new Promise<boolean>((resolve) => {
      timerId = setTimeout(() => {
        timedOut = true;
        resolve(false);
      }, 20000);
    });
    const syncOk = await Promise.race([syncTask, fastTimeout]).finally(() => {
      if (timerId !== null) clearTimeout(timerId);
      this.activePushDomains.delete('partners');
    });

    if (syncOk) {
      return { portalUid, portalAuthEmail, authDisabled: prov.authDisabled, cloudSynced: true };
    }

    return {
      portalUid: undefined,
      portalAuthEmail: (partner.portalAuthEmail || '').trim().toLowerCase() || portalAuthEmail,
      authDisabled: prov.authDisabled,
      cloudSynced: false,
      syncIssue: this.isWriteQuotaPaused() ? 'QUOTA_PAUSED' : timedOut ? 'TIMEOUT' : 'NETWORK_OR_PERMISSION',
    };
  }

  public async ensurePortalPasswordSession(
    role: 'MEMBER' | 'PARTNER',
    record: { id?: string; portalAuthEmail?: string },
    rawPassword: string
  ): Promise<void> {
    if (!rawPassword || !record?.id) return;
    const authEmail =
      (record.portalAuthEmail || '').trim().toLowerCase() ||
      buildDeterministicPortalEmail(role, record.id);
    const currentEmail = (this.currentUser?.email || '').trim().toLowerCase();
    // If Admin is testing locally with their verified Google session, keep it;
    // otherwise sign in (or switch) to the requested portal account.
    if (this.currentUser && (this.isCloudAdmin || currentEmail === authEmail)) {
      if (!this.isCloudAdmin && !this.isHydrated && this.state.status !== 'ERROR') {
        await this.performScopedReadSync(this.currentUser, true).catch(() => {});
      }
      return;
    }
    try {
      this.preserveLocalCacheForPortalEmail = authEmail;
      const signRes = await signInWithPortalPassword(authEmail, rawPassword);
      if (signRes.uid) {
        await this.waitForUidHydrated(signRes.uid, 12000);
      }
    } catch {
      this.preserveLocalCacheForPortalEmail = null;
      // Non-blocking background cloud link attempt
    }
  }

  public async loginPortalWithCredentials(
    identifier: string,
    rawPassword: string
  ): Promise<{
    success: boolean;
    role?: 'MEMBER' | 'PARTNER';
    targetId?: string;
    authDisabled?: boolean;
    wrongCredentials?: boolean;
    notFound?: boolean;
    networkError?: boolean;
    message?: string;
  }> {
    const cleanId = toAsciiDigits(identifier || '').trim().toLowerCase();
    if (!cleanId || !rawPassword) {
      return { success: false, notFound: true };
    }

    try {
      if (this.quotaPauseUntil > 0 && Date.now() >= this.quotaPauseUntil) {
        await this.clearQuotaCooldown();
      }
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        setLogLevel('silent');
      }

      const compactPhone = cleanId.replace(/[\s\-()]/g, '');
      const lookupCandidates = this.collectLookupCandidates([cleanId, compactPhone]);
      const lookupResults = await Promise.allSettled(
        lookupCandidates.map(async (candidate) => {
          const lookupKey = await this.computePortalLookupKey(candidate);
          if (!lookupKey) return null;
          return getDoc(doc(db, 'portal_directory', lookupKey));
        })
      );

      let dirSnap: any = null;
      let sawNetworkError = false;
      for (const res of lookupResults) {
        if (res.status === 'fulfilled') {
          if (res.value && res.value.exists()) {
            dirSnap = res.value;
            break;
          }
        } else {
          if (this.isOfflineSyncError(res.reason) || this.isQuotaExceededError(res.reason)) {
            sawNetworkError = true;
          } else if (!dirSnap) {
            throw res.reason;
          }
        }
      }

      if (!dirSnap && sawNetworkError) {
        return {
          success: false,
          networkError: true,
          message: 'ইন্টারনেট বা সার্ভার সংযোগের কারণে যাচাই করা যাচ্ছে না। একটু পর পুনরায় চেষ্টা করুন।',
        };
      }
      if (!dirSnap || !dirSnap.exists()) {
        return { success: false, notFound: true };
      }

      const dirData = dirSnap.data() as {
        authEmail: string;
        role: 'MEMBER' | 'PARTNER';
        targetId: string;
        portalUid: string;
      };

      // Enforce Admin-configured daily login limit / block BEFORE burning Auth + collection hydration reads
      const loginGate = portalUsageService.checkLoginAllowed(dirData.role, dirData.targetId, dirData.portalUid);
      if (!loginGate.allowed) {
        return {
          success: false,
          notFound: false,
          message: loginGate.message || 'আজকের লগইন সীমা পূর্ণ হয়েছে।',
        };
      }

      this.pendingPortalActorHint = { role: dirData.role, actorId: dirData.targetId };

      const signRes = await signInWithPortalPassword(dirData.authEmail, rawPassword);
      if (signRes.authDisabled) {
        this.pendingPortalActorHint = null;
        return {
          success: false,
          authDisabled: true,
          message: 'লগইন সার্ভিসটি সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে অফিসের সাথে যোগাযোগ করুন।',
        };
      }
      if (signRes.networkError || signRes.rateLimited || signRes.userDisabled) {
        this.pendingPortalActorHint = null;
        return {
          success: false,
          networkError: signRes.networkError,
          message: signRes.message || 'লগইন সম্পন্ন করা যায়নি।',
        };
      }
      if (signRes.wrongCredentials || !signRes.uid) {
        this.pendingPortalActorHint = null;
        return {
          success: false,
          wrongCredentials: true,
          message: 'ইউজার আইডি অথবা পাসওয়ার্ড সঠিক নয়।',
        };
      }

      await this.waitForUidHydrated(signRes.uid, 20000);
      if (this.currentUser?.uid === signRes.uid && !this.isHydrated && this.state.status !== 'ERROR') {
        await this.performScopedReadSync(this.currentUser, true);
      }

      const findMatchedMember = () => {
        const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
        return (
          members.find((m) => m.id === dirData.targetId || sanitizeDocId(m.id, 'M') === dirData.targetId) ||
          members.find((m) => m.portalUid === signRes.uid)
        );
      };

      const findMatchedPartner = () => {
        const partners = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
        return (
          partners.find((p) => p.id === dirData.targetId || sanitizeDocId(p.id, 'PTR') === dirData.targetId) ||
          partners.find((p) => p.portalUid === signRes.uid)
        );
      };

      if (dirData.role === 'MEMBER') {
        let matched = findMatchedMember();
        if (!matched && this.currentUser?.uid === signRes.uid) {
          await this.performScopedReadSync(this.currentUser, true);
          matched = findMatchedMember();
        }
        if (!matched && dirData.targetId && this.currentUser?.uid === signRes.uid) {
          try {
            const directSnap = await getDoc(doc(db, 'members', dirData.targetId));
            if (directSnap.exists()) {
              const memberObj = this.docToMember(directSnap.data());
              runWithRemoteSyncLock(() => {
                applyRemoteMembersPreservingImagesAndIdb('bbl_somiti_members_v1', [memberObj]);
              });
              emitCloudSyncApplied(['bbl_somiti_members_v1']);
              matched = memberObj;
            }
          } catch {
            // keep error check below
          }
        }
        if (!matched) {
          const authSyncErr = this.lastAuthSyncErrorByUid.get(signRes.uid);
          const sanitizedAuthErr =
            authSyncErr && /quota|কোটা|লিমিট|resource-exhausted/i.test(authSyncErr)
              ? 'সার্ভার সংযোগ সাময়িকভাবে বিলম্বিত হচ্ছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
              : authSyncErr;
          await this.disconnectGoogleCloud();
          return {
            success: false,
            notFound: false,
            networkError: Boolean(sanitizedAuthErr && this.state.status === 'ERROR'),
            message:
              sanitizedAuthErr ||
              'ক্লাউডে আপনার সদস্য অ্যাকাউন্টের প্রোফাইল সম্পূর্ণ সিঙ্ক করা নেই। অনুগ্রহ করে সমিতি অফিসের সাথে যোগাযোগ করে লগইন পুনরায় সিঙ্ক করুন।',
          };
        }
        if (matched.loginStatus === 'LOCKED' || matched.loginStatus === 'INACTIVE' || matched.status === 'SUSPENDED') {
          await this.disconnectGoogleCloud();
          return {
            success: false,
            message: 'আপনার সদস্য অ্যাকাউন্টটি বর্তমানে স্থগিত বা নিষ্ক্রিয় অবস্থায় আছে।',
          };
        }
        return {
          success: true,
          role: 'MEMBER',
          targetId: matched.id || dirData.targetId,
        };
      }

      let matchedPartner = findMatchedPartner();
      if (!matchedPartner && this.currentUser?.uid === signRes.uid) {
        await this.performScopedReadSync(this.currentUser, true);
        matchedPartner = findMatchedPartner();
      }
      if (!matchedPartner && dirData.targetId && this.currentUser?.uid === signRes.uid) {
        try {
          const directPartnerSnap = await getDoc(doc(db, 'partners', dirData.targetId));
          if (directPartnerSnap.exists()) {
            const partnerObj = this.docToPartner(directPartnerSnap.data());
            runWithRemoteSyncLock(() => {
              applyRemotePartnersPreservingImagesAndIdb('bbl_partners_v3', [partnerObj], { preserveMissingLocal: false });
            });
            emitCloudSyncApplied(['bbl_partners_v3']);
            matchedPartner = partnerObj;
          }
        } catch {
          // keep error check below
        }
      }
      if (!matchedPartner) {
        const authSyncErr = this.lastAuthSyncErrorByUid.get(signRes.uid);
        const sanitizedAuthErr =
          authSyncErr && /quota|কোটা|লিমিট|resource-exhausted/i.test(authSyncErr)
            ? 'সার্ভার সংযোগ সাময়িকভাবে বিলম্বিত হচ্ছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
            : authSyncErr;
        await this.disconnectGoogleCloud();
        return {
          success: false,
          notFound: false,
          networkError: Boolean(sanitizedAuthErr && this.state.status === 'ERROR'),
          message:
            sanitizedAuthErr ||
            'ক্লাউডে আপনার পার্টনার অ্যাকাউন্টের প্রোফাইল সম্পূর্ণ সিঙ্ক করা নেই। অনুগ্রহ করে সমিতি অফিসের সাথে যোগাযোগ করে লগইন পুনরায় সিঙ্ক করুন।',
        };
      }
      if (matchedPartner.status === 'SUSPENDED' || matchedPartner.status === 'INACTIVE') {
        await this.disconnectGoogleCloud();
        return {
          success: false,
          message: 'আপনার পার্টনার অ্যাকাউন্টটি বর্তমানে স্থগিত বা নিষ্ক্রিয় রয়েছে। সমিতি অফিসের সাথে যোগাযোগ করুন।',
        };
      }
      return {
        success: true,
        role: 'PARTNER',
        targetId: matchedPartner.id || dirData.targetId,
      };
    } catch (err: any) {
      this.pendingPortalActorHint = null;
      if (this.isQuotaExceededError(err)) {
        return {
          success: false,
          networkError: true,
          message: 'সার্ভার সংযোগ সাময়িকভাবে বিলম্বিত হচ্ছে। একটু পর আবার চেষ্টা করুন।',
        };
      }
      console.warn('Cross-device portal login error:', err);
      const isOffline = this.isOfflineSyncError(err);
      return {
        success: false,
        notFound: !isOffline,
        networkError: isOffline,
        message: isOffline
          ? 'ইন্টারনেট সংযোগের কারণে সার্ভারে যাচাই করা যাচ্ছে না। নেট সংযোগ চালু রেখে পুনরায় চেষ্টা করুন।'
          : err?.message,
      };
    }
  }

  public async submitCoAdminRequest(note = 'ব্যবস্থাপনা পর্ষদ ক্লাউড সিঙ্ক অনুমোদনের অনুরোধ'): Promise<{ success: boolean; message: string }> {
    const user = this.currentUser;
    if (!user || !user.emailVerified || !user.email) {
      return { success: false, message: 'প্রথমে যাচাইকৃত Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।' };
    }
    try {
      const reqRef = doc(db, 'admin_requests', user.uid);
      await setDoc(reqRef, {
        uid: user.uid,
        email: clampString(user.email, 200),
        displayName: clampString(user.displayName || user.email, 120),
        status: 'PENDING',
        note: clampString(note, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      this.emitState({ coAdminRequestStatus: 'PENDING' });
      return { success: true, message: 'মূল কর্তৃপক্ষের কাছে অনুমোদনের অনুরোধ পাঠানো হয়েছে!' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'অনুরোধ পাঠানো যায়নি।' };
    }
  }

  public async fetchPendingAdminRequests(): Promise<CoAdminAccessRequest[]> {
    if (!this.state.isBootstrappedOwner) return [];
    try {
      const snap = await getDocs(collection(db, 'admin_requests'));
      return snap.docs
        .map((d) => d.data() as CoAdminAccessRequest)
        .filter((r) => r.status === 'PENDING');
    } catch {
      return [];
    }
  }

  public async approveCoAdminRequest(req: CoAdminAccessRequest): Promise<{ success: boolean; message: string }> {
    const user = this.currentUser;
    if (!user || !this.state.isBootstrappedOwner) {
      return { success: false, message: 'শুধুমাত্র মূল কর্তৃপক্ষ অনুমোদন দিতে পারবেন।' };
    }
    try {
      await setDoc(doc(db, 'admins', req.uid), {
        uid: req.uid,
        email: clampString(req.email.toLowerCase(), 200),
        displayName: clampString(req.displayName || req.email, 120),
        role: 'ADMIN',
        addedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'admin_requests', req.uid), {
        status: 'APPROVED',
        note: 'সমিতি কর্তৃপক্ষ কর্তৃক অনুমোদিত',
        updatedAt: serverTimestamp(),
      });

      const currentCoAdmins = readLocalJson<string[]>(CO_ADMIN_EMAILS_KEY, []);
      const updatedCoAdmins = Array.from(new Set([...currentCoAdmins, req.email.toLowerCase()])).slice(0, 8);
      writeLocalJson(CO_ADMIN_EMAILS_KEY, updatedCoAdmins);
      this.emitState({ coAdminEmails: updatedCoAdmins });

      await this.pushAllLocalToCloud();
      return { success: true, message: `${req.email} এখন থেকে সহ-পরিচালক হিসেবে লাইভ ক্লাউড সিঙ্ক ব্যবহার করতে পারবেন!` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'অনুমোদন প্রক্রিয়ায় ত্রুটি হয়েছে।' };
    }
  }

  public async rejectCoAdminRequest(req: CoAdminAccessRequest): Promise<{ success: boolean; message: string }> {
    if (!this.state.isBootstrappedOwner) {
      return { success: false, message: 'অনুমতি নেই।' };
    }
    try {
      await updateDoc(doc(db, 'admin_requests', req.uid), {
        status: 'REJECTED',
        note: 'সমিতি কর্তৃপক্ষ কর্তৃক প্রত্যাখ্যাত',
        updatedAt: serverTimestamp(),
      });
      return { success: true, message: `${req.email}-এর অনুরোধ বাতিল করা হয়েছে।` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'বাতিল করা যায়নি।' };
    }
  }

  public async removeCoAdminEmail(emailToRemove: string): Promise<void> {
    if (!this.state.isBootstrappedOwner) return;
    const currentCoAdmins = readLocalJson<string[]>(CO_ADMIN_EMAILS_KEY, []);
    const next = currentCoAdmins.filter((e) => e.toLowerCase() !== emailToRemove.toLowerCase());
    writeLocalJson(CO_ADMIN_EMAILS_KEY, next);
    this.emitState({ coAdminEmails: next });
    this.markSettingIdDirty('co_admins');
    await this.enqueuePushSpecificDomains(['somiti_settings']);
  }

  private trackKnownIds(colName: string, ids: string[]) {
    this.knownDocIds.set(colName, new Set(ids));
  }

  /**
   * 1. Pull cloud data first. If a collection exists in cloud, hydrate localStorage.
   *    If cloud is empty for a collection and local has data, push local up.
   * 2. Attach live onSnapshot listeners for real-time cross-device updates.
   */
  private async performInitialSyncAndSubscribe(user: User): Promise<void> {
    if (this.adminInitialSyncPromise) {
      if (this.adminInitialSyncUid === user.uid) {
        return this.adminInitialSyncPromise;
      }
      await this.adminInitialSyncPromise.catch(() => undefined);
    }
    const syncGen = this.authSyncGeneration;
    this.adminInitialSyncUid = user.uid;
    const run = this.performInitialSyncAndSubscribeInternal(user, syncGen).finally(() => {
      if (this.adminInitialSyncPromise === run) {
        this.adminInitialSyncPromise = null;
        this.adminInitialSyncUid = null;
      }
    });
    this.adminInitialSyncPromise = run;
    return run;
  }

  private async performInitialSyncAndSubscribeInternal(user: User, syncGen: number) {
    this.teardownNonPolicySnapshotListeners(true);
    this.backfillTargets.clear();
    this.portalUidBackfillTargets.clear();

    if (this.getDirtyDomains().size > 0 || this.isWriteQuotaPaused()) {
      try {
        await hydrateMissingPartnerLedgersFromIdb();
      } catch {}
    }

    if (syncGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
      return;
    }

    // Run partners first quickly, then somiti_settings, keeping initial timeouts tight so UI hydrates fast
    await Promise.allSettled([
      this.syncCollectionInitial(
        'partners',
        user,
        (docs) => {
          const partners = docs.map((d) => this.docToPartner(d));
          const preserveLocalUnsyncedPartners =
            (this.getDirtyDomains().has('partners') || this.failedDomains.has('partners')) &&
            this.wasAdminPreviouslyHydrated(user.uid);
          applyRemotePartnersPreservingImagesAndIdb('bbl_partners_v3', partners, {
            preserveMissingLocal: preserveLocalUnsyncedPartners,
          });
          return ['bbl_partners_v3'];
        },
        () =>
          getCloudEntitySnapshot('partners', 'bbl_partners_v3').map((p) => ({
            docId: sanitizeDocId(p.id, 'PTR'),
            data: this.partnerToDoc(p, user),
          })),
        {
          enableLiveListener: true,
          initialTimeoutMs: 7_000,
          fallbackTimeoutMs: 8_000,
          applyLiveRemote: (docs) => {
            applyRemotePartnersPreservingImagesAndIdb(
              'bbl_partners_v3',
              docs.map((d) => this.docToPartner(d)),
              { preserveMissingLocal: false }
            );
            const nextSig = this.getAllPartnerEmailsList().slice().sort().join(',');
            this.lastSyncedPartnerEmailsSig = nextSig;
            try {
              localStorage.setItem(LAST_PARTNER_EMAILS_SIG_KEY, nextSig);
            } catch {}
            return ['bbl_partners_v3'];
          },
        }
      ),
      this.syncSettingsInitial(user),
    ]);

    if (syncGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
      return;
    }

    interface CoreCollectionSpec {
      name: string;
      apply: (docs: any[]) => string[];
      buildLocal: () => Array<{ docId: string; data: any }>;
      opts?: {
        enableLiveListener?: boolean;
        initialTimeoutMs?: number;
        fallbackTimeoutMs?: number;
        applyLiveRemote?: (docs: any[]) => string[];
      };
    }

    // Keep live onSnapshot ONLY for partners, somiti_settings, partner_records, and member_requests (4 streams max)
    // to prevent HTTP/1.1 connection starvation and drastically accelerate cloud loading.
    const coreCollectionSpecs: CoreCollectionSpec[] = [
      {
        name: 'members',
        apply: (docs) => {
          const members = docs.map((d) => this.docToMember(d));
          applyRemoteMembersPreservingImagesAndIdb('bbl_somiti_members_v1', members);
          return ['bbl_somiti_members_v1'];
        },
        buildLocal: () =>
          getCloudEntitySnapshot('members', 'bbl_somiti_members_v1').map((m) => ({
            docId: sanitizeDocId(m.id, 'M'),
            data: this.memberToDoc(m, user),
          })),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 10_000 },
      },
      {
        name: 'loans',
        apply: (docs) => {
          const loans = docs.map((d) => this.docToLoan(d));
          applyRemoteLoansAndIdb('bbl_somiti_loans_v1', loans);
          return ['bbl_somiti_loans_v1'];
        },
        buildLocal: () =>
          getCloudEntitySnapshot('loans', 'bbl_somiti_loans_v1').map((l) => ({
            docId: sanitizeDocId(l.id, 'LN'),
            data: this.loanToDoc(l, user),
          })),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 9_000 },
      },
      {
        name: 'member_receipts',
        apply: (docs) => {
          const receipts = this.mapAndDeduplicateMemberReceiptDocs(docs);
          applyRemoteReceiptsAndIdb('bbl_somiti_receipts_v1', receipts);
          return ['bbl_somiti_receipts_v1'];
        },
        buildLocal: () => this.buildMemberReceiptDocs(user),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 9_000 },
      },
      {
        name: 'member_requests',
        apply: (docs) => {
          const tombstones = getDeletedDocTombstones('member_requests');
          const validDocs = docs.filter((d) => !d?.id || !tombstones.has(String(d.id)));
          const payReqs = validDocs
            .filter((d) => d.requestKind === 'PAYMENT')
            .map((d) => d.payload)
            .filter((p) => !p?.generatedReceiptNumber || !isMemberReceiptNumberRetired(p.generatedReceiptNumber));
          const profReqs = validDocs.filter((d) => d.requestKind === 'PROFILE').map((d) => d.payload);
          const loanReqs = validDocs.filter((d) => d.requestKind === 'LOAN').map((d) => d.payload);
          const admReqs = validDocs.filter((d) => d.requestKind === 'ADMISSION').map((d) => d.payload);
          writeLocalJson('bbl_somiti_payment_requests_v1', payReqs);
          writeLocalJson('bbl_somiti_profile_requests_v1', profReqs);
          writeLocalJson('bbl_somiti_loan_requests_v1', loanReqs);
          writeLocalJson('bbl_somiti_admission_requests_v1', admReqs);
          return [
            'bbl_somiti_payment_requests_v1',
            'bbl_somiti_profile_requests_v1',
            'bbl_somiti_loan_requests_v1',
            'bbl_somiti_admission_requests_v1',
          ];
        },
        buildLocal: () => this.buildMemberRequestDocs(user),
        opts: { enableLiveListener: true, initialTimeoutMs: 7_000, fallbackTimeoutMs: 8_000 },
      },
      {
        name: 'partner_records',
        apply: (docs) => {
          const replaceAllFin =
            !this.getDirtyDomains().has('partner_records') && !this.failedDomains.has('partner_records');
          return this.applyPartnerRecordDocs(docs, true, replaceAllFin);
        },
        buildLocal: () => this.buildPartnerRecordDocs(user),
        opts: {
          enableLiveListener: true,
          initialTimeoutMs: 7_000,
          fallbackTimeoutMs: 10_000,
          applyLiveRemote: (docs) => this.applyPartnerRecordDocs(docs, true, true),
        },
      },
      {
        name: 'businesses',
        apply: (docs) => {
          const isLegacyDemoBiz = (b: any) =>
            !b?.id ||
            ['BUS-01', 'BUS-02', 'DEMO-BIZ-01', 'DEMO-01'].includes(String(b.id).toUpperCase()) ||
            /^BUS-\d+$/i.test(String(b.id)) ||
            /agro & dairy|বিসমিল্লাহ এগ্রো|\bdemo\b|\bsample\b|ডেমো|নমুনা/i.test(
              `${b.nameBn || ''} ${b.nameEn || ''}`
            );
          const rawBusinesses = docs.map((d) => d.payload).filter(Boolean);
          const businesses = rawBusinesses.filter((b) => !isLegacyDemoBiz(b));
          writeLocalJson('bbl_biz_enterprises_v2', businesses);
          return ['bbl_biz_enterprises_v2'];
        },
        buildLocal: () =>
          readLocalJson<any[]>('bbl_biz_enterprises_v2', []).map((b) => ({
            docId: sanitizeDocId(b.id, 'BIZ'),
            data: this.businessToDoc(b, user),
          })),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 8_000 },
      },
      {
        name: 'transactions',
        apply: (docs) => {
          const tombstones = getDeletedDocTombstones('transactions');
          const trx = docs
            .map((d) => this.docToTransaction(d))
            .filter((t) => {
              if (!t?.id) return false;
              if (tombstones.has(sanitizeDocId(t.id, 'TRX'))) return false;
              if (String(t.transactionType || '').includes('[বাতিল]')) return false;
              return true;
            });
          persistLedgerJsonLocalAndIdb('bbl_transactions_v1', trx, { skipEmit: true });
          return ['bbl_transactions_v1'];
        },
        buildLocal: () =>
          readLocalJson<any[]>('bbl_transactions_v1', []).map((t) => ({
            docId: sanitizeDocId(t.id, 'TRX'),
            data: this.transactionToDoc(t, user),
          })),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 9_000 },
      },
      {
        name: 'approvals',
        apply: (docs) => {
          const tombstones = getDeletedDocTombstones('approvals');
          const apps = docs
            .map((d) => this.docToApproval(d))
            .filter((a: any) => {
              if (!a?.id) return false;
              if (tombstones.has(sanitizeDocId(a.id, 'APP'))) return false;
              return true;
            });
          writeLocalJson('bbl_approvals_v1', apps);
          return ['bbl_approvals_v1'];
        },
        buildLocal: () =>
          readLocalJson<any[]>('bbl_approvals_v1', []).map((a) => ({
            docId: sanitizeDocId(a.id, 'APP'),
            data: this.approvalToDoc(a, user),
          })),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 8_000 },
      },
      {
        name: 'notices',
        apply: (docs) => {
          const notices = docs.map((d) => d.payload);
          writeLocalJson('bbl_notices_v1', notices);
          return ['bbl_notices_v1'];
        },
        buildLocal: () =>
          readLocalJson<any[]>('bbl_notices_v1', []).map((n) => ({
            docId: sanitizeDocId(n.id, 'NTC'),
            data: this.noticeToDoc(n, user),
          })),
        opts: { enableLiveListener: false, fallbackTimeoutMs: 8_000 },
      },
    ];

    // Fetch all remaining core collections in one parallel wave (only 2 live listeners here!)
    const coreResults = await Promise.allSettled(
      coreCollectionSpecs.map((spec) =>
        this.syncCollectionInitial(spec.name, user, spec.apply, spec.buildLocal, spec.opts)
      )
    );

    const coreFailures: Array<{ spec: CoreCollectionSpec; reason: any }> = [];
    coreResults.forEach((res, idx) => {
      if (res.status === 'rejected') {
        coreFailures.push({ spec: coreCollectionSpecs[idx], reason: res.reason });
      }
    });
    if (coreFailures.length > 0) {
      const quotaFailure = coreFailures.find((f) => this.isQuotaExceededError(f.reason));
      if (quotaFailure) {
        this.triggerQuotaCooldown(quotaFailure.reason);
      } else {
        const transientFailures: CoreCollectionSpec[] = [];
        for (const f of coreFailures) {
          this.failedDomains.set(
            f.spec.name,
            this.formatCloudErrorMessage(
              f.reason,
              'কিছু তথ্য ক্লাউড থেকে আনতে দেরি হচ্ছে — আপনার ডিভাইসের সংরক্ষিত হিসাব নিরাপদ আছে।'
            )
          );
          const errCode = String(f.reason?.code || '').toLowerCase();
          const errMsg = String(f.reason?.message || '').toLowerCase();
          const isPermissionDenied = errCode.includes('permission-denied') || errMsg.includes('missing or insufficient permissions');
          if (!isPermissionDenied) {
            transientFailures.push(f.spec);
          }
        }
        // Automatically retry transiently timed-out collections once in the background so sync recovers without manual intervention.
        if (transientFailures.length > 0 && typeof window !== 'undefined' && !this.isWriteQuotaPaused()) {
          const retryGen = syncGen;
          window.setTimeout(() => {
            if (
              retryGen !== this.authSyncGeneration ||
              this.currentUser?.uid !== user.uid ||
              this.isWriteQuotaPaused()
            ) {
              return;
            }
            void (async () => {
              let recoveredPartnerRecords = false;
              for (const spec of transientFailures) {
                if (
                  retryGen !== this.authSyncGeneration ||
                  this.currentUser?.uid !== user.uid ||
                  this.isWriteQuotaPaused() ||
                  !this.failedDomains.has(spec.name)
                ) {
                  continue;
                }
                try {
                  const snap = await this.withOpTimeout(
                    getDocs(collection(db, spec.name)),
                    16_000,
                    `${spec.name}_retry`
                  );
                  const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
                  if (docs.length > 0) {
                    let updatedKeys: string[] = [];
                    runWithRemoteSyncLock(() => {
                      updatedKeys = spec.apply(docs);
                    });
                    if (updatedKeys.length > 0) {
                      emitCloudSyncApplied(updatedKeys);
                    }
                  }
                  this.failedDomains.delete(spec.name);
                  if (spec.name === 'partner_records') {
                    recoveredPartnerRecords = true;
                  }
                } catch (retryErr: any) {
                  if (this.isQuotaExceededError(retryErr)) {
                    this.triggerQuotaCooldown(retryErr);
                    return;
                  }
                }
              }
              if (recoveredPartnerRecords && !this.failedDomains.has('partner_records')) {
                try {
                  const { partnerFinancialService } = await import('./partnerFinancialService');
                  const fixed = partnerFinancialService.reconcileAllPartnerWaterfalls(
                    'ক্লাউড পুনঃসংযোগ পরবর্তী সমন্বয়',
                    false
                  );
                  if (fixed > 0) {
                    emitCloudSyncApplied([
                      'bbl_partners_v3',
                      'bbl_partner_investments_v1',
                      'bbl_partner_monthly_contributions',
                    ]);
                  }
                } catch {}
              }
              if (retryGen === this.authSyncGeneration && this.currentUser?.uid === user.uid && this.failedDomains.size === 0) {
                this.emitState({
                  status: 'CONNECTED',
                  lastSyncedAt: new Date().toLocaleTimeString('bn-BD', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  }),
                  errorMessage: null,
                });
              }
            })();
          }, 7_000);
        }
      }
    }

    // Defer non-blocking legacy scope/directory backfills to background so UI hydrates immediately
    if (!this.isWriteQuotaPaused() && typeof window !== 'undefined') {
      const backfillGen = syncGen;
      window.setTimeout(() => {
        if (backfillGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid || this.isWriteQuotaPaused()) {
          return;
        }
        void (async () => {
          try {
            await this.flushPartnerScopeBackfill();
            await this.repairPortalDirectoryEntries(user);
            const currentPartnerEmailsSig = this.getAllPartnerEmailsList().slice().sort().join(',');
            if (this.lastSyncedPartnerEmailsSig === null) {
              // Fresh browser/device: baseline current signature instead of rewriting all 8 collections.
              // Individual docs missing a partner email are handled selectively by flushPartnerScopeBackfill().
              this.lastSyncedPartnerEmailsSig = currentPartnerEmailsSig;
              try {
                localStorage.setItem(LAST_PARTNER_EMAILS_SIG_KEY, currentPartnerEmailsSig);
              } catch {}
            } else if (currentPartnerEmailsSig !== this.lastSyncedPartnerEmailsSig) {
              const refreshed = await this.refreshAllPartnerScopeEmails();
              if (refreshed && !this.isWriteQuotaPaused()) {
                this.lastSyncedPartnerEmailsSig = currentPartnerEmailsSig;
                try {
                  localStorage.setItem(LAST_PARTNER_EMAILS_SIG_KEY, currentPartnerEmailsSig);
                } catch {}
              }
            }
          } catch {}
        })();
      }, 2000);
    }

    // One-time silent migrations across Firestore & local caches (Alamin 10k + Receipt Dedupe & Balance Heal + Partner Ledger Wipe)
    if (!this.migrationScanAttemptedThisSession) {
      this.migrationScanAttemptedThisSession = true;
      try {
      let existingMigPayload: Record<string, any> = {};
      if (this.cachedSystemMigrationsLoaded) {
        existingMigPayload = this.cachedSystemMigrationsPayload || {};
      } else {
        const migSnap = await this.withOpTimeout(
          getDoc(doc(db, 'somiti_settings', 'system_migrations')),
          8_000,
          'sys_mig_admin'
        );
        existingMigPayload = migSnap.exists() ? migSnap.data()?.payload || {} : {};
        this.cachedSystemMigrationsPayload = existingMigPayload;
        this.cachedSystemMigrationsLoaded = true;
      }
      // HARD LEDGER PROTECTION LOCK: All legacy auto-purge, auto-wipe, auto-dedupe, and auto-reset
      // migrations have been permanently removed from the codebase so NO partner or member transaction
      // can EVER be deleted automatically.
      const alreadyRestoredJihadAlamin2026 =
        existingMigPayload.jihadAlaminRestored2026V1 === true;
      const alreadyRestoredSajalHafijul2026 =
        existingMigPayload.sajalHafijulRestored2026V2 === true;
      const alreadyVerifiedAllPartners2026 =
        existingMigPayload.verifiedAllPartnersIntegrity2026V2 === true;
      const alreadyResetPartnerReceiptGuard2026 =
        existingMigPayload.partnerReceiptGuardReset2026_V2 === true ||
        localStorage.getItem('bbl_partner_receipt_guard_reset_2026_v2') === 'true';

      // Always clear every stale local auto-purge/wipe/reset flag so no device can ever drop valid records
      try {
        localStorage.removeItem(ALAMIN_10K_PURGE_LOCAL_FLAG);
        localStorage.removeItem(JEHAD_ALAMIN_PURGE_LOCAL_FLAG);
        localStorage.removeItem(JEHAD_ALAMIN_PURGE_TS_KEY);
        localStorage.removeItem(SAJAL_12860_PURGE_LOCAL_FLAG);
        localStorage.removeItem(PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG);
        localStorage.removeItem(PARTNER_FULL_LEDGER_WIPE_TS_KEY);
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_LOCAL_FLAG);
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_TS_KEY);
      } catch {}

      if (alreadyResetPartnerReceiptGuard2026) {
        try {
          const remoteGuardResetAt =
            typeof existingMigPayload.partnerReceiptGuardReset2026At === 'string' &&
            existingMigPayload.partnerReceiptGuardReset2026At
              ? existingMigPayload.partnerReceiptGuardReset2026At
              : undefined;
          const curGuard = readReceiptSerialGuard();
          const curResetMs = curGuard.partnerResetAt ? Date.parse(curGuard.partnerResetAt) || 0 : 0;
          const remResetMs = remoteGuardResetAt ? Date.parse(remoteGuardResetAt) || 0 : 0;
          const hadLocalResetFlag = localStorage.getItem('bbl_partner_receipt_guard_reset_2026_v2') === 'true';
          if (!hadLocalResetFlag || (remResetMs > 0 && curResetMs < remResetMs - 1000)) {
            runWithRemoteSyncLock(() => {
              rebuildPartnerSerialGuardFromActive(
                collectActivePartnerReceiptNumbersFromLocal(),
                remoteGuardResetAt || new Date().toISOString(),
                { skipEmit: true }
              );
              localStorage.setItem('bbl_partner_receipt_guard_reset_2026_v2', 'true');
              emitCloudSyncApplied([STORAGE_RECEIPT_SERIAL_GUARD]);
            });
          }
        } catch {}
      }

      if (
        (!alreadyRestoredJihadAlamin2026 ||
          !alreadyRestoredSajalHafijul2026 ||
          !alreadyVerifiedAllPartners2026 ||
          !alreadyResetPartnerReceiptGuard2026 ||
          existingMigPayload.hardLedgerProtectionLock2026V1 !== true) &&
        !this.isWriteQuotaPaused()
      ) {
        const allChangedKeys = new Set<string>();
        const allDomains = new Set<string>();
        const migrationPayloadUpdates: Record<string, any> = {
          ...existingMigPayload,
          allLegacyAutoPurgesDisabled2026V1: true,
          hardLedgerProtectionLock2026V1: true,
          jehadAlaminFullPurgeV1: false,
          alamin10kPurgedV1: false,
          sajalHafijulFullReset2026V1: false,
        };
        delete migrationPayloadUpdates.jehadAlaminFullPurgedAt;

        if (!alreadyRestoredJihadAlamin2026) {
          const restoreRes = await this.restoreJihadAndAlaminToCloud({
            persistMigrationFlag: false,
          });
          if (restoreRes.success && restoreRes.jihadTotal >= 28020 && restoreRes.alaminTotal >= 20010) {
            migrationPayloadUpdates.jihadAlaminAutoPurgeDisabled2026V1 = true;
            migrationPayloadUpdates.jihadAlaminRestored2026V1 = true;
            migrationPayloadUpdates.jihadAlaminRestored2026At = new Date().toISOString();
          }
        }

        if (!alreadyRestoredSajalHafijul2026) {
          const shRestoreRes = await this.restoreSajalAndHafijulToCloud({
            persistMigrationFlag: false,
          });
          if (
            shRestoreRes.success &&
            shRestoreRes.hafijulTotal >= 45480 &&
            shRestoreRes.sajalTotal >= 14640
          ) {
            migrationPayloadUpdates.sajalHafijulRestored2026V1 = true;
            migrationPayloadUpdates.sajalHafijulRestored2026V2 = true;
            migrationPayloadUpdates.sajalHafijulRestored2026At = new Date().toISOString();
          }
        }

        // Always run collision-proof additive verification across ALL 8 partners (P01–P08)
        // when the v2 integrity flag isn't confirmed — restores Hafijul's ৳28,000 or ANY missing row.
        const allIntegrityRes = await this.verifyAndRestoreAllPartnerDepositsToCloud({
          persistMigrationFlag: false,
        });
        if (allIntegrityRes.success && allIntegrityRes.allExpectedTotalsMet) {
          migrationPayloadUpdates.verifiedAllPartnersIntegrity2026V2 = true;
          migrationPayloadUpdates.verifiedAllPartnersIntegrity2026At = new Date().toISOString();
        }

        if (!alreadyResetPartnerReceiptGuard2026) {
          const resetNowIso = new Date().toISOString();
          const activeNumbers = collectActivePartnerReceiptNumbersFromLocal();
          rebuildPartnerSerialGuardFromActive(activeNumbers, resetNowIso, { skipEmit: true });
          try {
            localStorage.setItem('bbl_partner_receipt_guard_reset_2026_v2', 'true');
          } catch {}
          this.lastPushedDocHashes.delete('somiti_settings/receipt_serial_guard');
          this.lastPushedDocHashes.delete('somiti_settings/partner_receipts_ledger');
          this.lastPushedDocHashes.delete('somiti_settings/system_migrations');
          allChangedKeys.add(STORAGE_RECEIPT_SERIAL_GUARD);
          allDomains.add('somiti_settings');
          migrationPayloadUpdates.partnerReceiptGuardReset2026_V2 = true;
          migrationPayloadUpdates.partnerReceiptGuardReset2026At = resetNowIso;
        }

        if (allChangedKeys.size > 0 || allDomains.size > 0) {
          emitCloudSyncApplied(Array.from(allChangedKeys));
          await this.enqueuePushSpecificDomains(Array.from(allDomains), true);
        }

        if (!this.isWriteQuotaPaused()) {
          await this.upsertDoc(
            'somiti_settings',
            'system_migrations',
            {
              id: 'system_migrations',
              category: 'AUDITS',
              ownerUid: user.uid,
              authorizedEmails: this.getAllowedEmailsList(),
              payload: migrationPayloadUpdates,
              updatedBy: clampString(user.email || user.uid, 120),
            },
            ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
          );
          this.cachedSystemMigrationsPayload = { ...migrationPayloadUpdates };
          this.cachedSystemMigrationsLoaded = true;
        }
      }
      } catch (migErr) {
        if (this.isQuotaExceededError(migErr)) {
          this.triggerQuotaCooldown(migErr);
        }
      }
    }

    // Light consistency reconciliation after cloud hydration (NEVER resurrect deleted IDB rows or fabricate REC-* entries)
    const postHydrationDomainsToPush = new Set<string>();
    if (!this.failedDomains.has('partner_records')) {
      try {
        const recoveryRes = runPartnerDepositRecoveryAndHeal({
          skipIdbResurrection: !this.getDirtyDomains().has('partner_records'),
          allowSyntheticFallback: false,
        });
        if (recoveryRes.changed) {
          for (const d of recoveryRes.affectedDomains) {
            this.markDomainDirty(d);
            postHydrationDomainsToPush.add(d);
          }
          if (recoveryRes.changedKeys.includes('bbl_user_financial_state')) {
            this.markSettingIdDirty('financial_state');
            this.markDomainDirty('somiti_settings');
            postHydrationDomainsToPush.add('somiti_settings');
          }
          if (recoveryRes.changedKeys.includes('bbl_partner_receipts_v1')) {
            this.markSettingIdDirty('partner_receipts_ledger');
            this.markDomainDirty('somiti_settings');
            postHydrationDomainsToPush.add('somiti_settings');
          }
          emitCloudSyncApplied(recoveryRes.changedKeys);
        }
      } catch {}
    }

    // Reconcile member receipts, loan schedules, and savings/loan totals after cloud hydration
    try {
      const { memberService } = await import('./memberService');
      const memberHealRes = memberService.reconcileAfterCloudSync();
      if (memberHealRes.changedKeys.length > 0) {
        for (const d of memberHealRes.affectedDomains) {
          this.markDomainDirty(d);
          postHydrationDomainsToPush.add(d);
        }
        emitCloudSyncApplied(memberHealRes.changedKeys);
      }
    } catch {}

    // Reconcile partner waterfalls, auto-deduct due monthly contributions from Additional Balance, and sync drifted share %
    // Keep strictly local during boot hydration to prevent read/write feedback loops; real user edits push explicitly.
    if (!this.failedDomains.has('partner_records')) {
      try {
        const { partnerFinancialService } = await import('./partnerFinancialService');
        const orphanCleaned = partnerFinancialService.cleanupOrphanedRecords(false);
        const waterfallFixed = partnerFinancialService.reconcileAllPartnerWaterfalls(
          'ক্লাউড সিঙ্ক পরবর্তী জলপ্রপাত ও মাসিক চাঁদা সমন্বয়',
          false
        );
        const shareDrifted = partnerFinancialService.syncDriftedPartnerShares(false);
        if (orphanCleaned || waterfallFixed > 0 || shareDrifted) {
          emitCloudSyncApplied([
            'bbl_partners_v3',
            'bbl_partner_investments_v1',
            'bbl_partner_monthly_contributions',
            'bbl_partner_share_snapshots_v1',
            'bbl_partner_applications_v1',
          ]);
        }
      } catch {}
    }

    // Re-seed `partners` hashes AFTER `partner_records` hydrated so partnerToDoc reflects synced investments/withdrawals/monthly deductions
    if (!this.getDirtyDomains().has('partners')) {
      this.seedCollectionHashes(
        'partners',
        getCloudEntitySnapshot('partners', 'bbl_partners_v3').map((p) => ({
          docId: sanitizeDocId(p.id, 'PTR'),
          data: this.partnerToDoc(p, user),
        }))
      );
    }

    if (syncGen !== this.authSyncGeneration || this.currentUser?.uid !== user.uid) {
      return;
    }

    try {
      localStorage.setItem(CLOUD_ADMIN_HYDRATED_KEY, 'true');
      localStorage.setItem(CLOUD_ADMIN_HYDRATED_UID_KEY, user.uid);
    } catch {}
    this.isHydrated = true;

    const pendingPushDomains = Array.from(
      new Set<string>([
        ...postHydrationDomainsToPush,
        ...this.getDirtyDomains(),
        ...this.pendingDomains,
      ])
    );

    if (this.isWriteQuotaPaused()) {
      this.scheduleQuotaRecoveryFlush();
      this.emitState({
        status: 'ERROR',
        errorMessage: this.formatCloudErrorMessage(
          { code: 'resource-exhausted' },
          'Firebase ফ্রি প্ল্যানের দৈনিক ক্লাউড লিমিট পূর্ণ হয়েছে।'
        ),
      });
    } else if (this.failedDomains.size > 0) {
      const firstFailedMsg = Array.from(this.failedDomains.values())[0];
      this.emitState({
        status: 'ERROR',
        errorMessage:
          firstFailedMsg ||
          'কিছু পরিবর্তন এখনও ক্লাউডে আপলোড হয়নি — ইন্টারনেট যাচাই করে "ক্লাউডে পাঠান" বাটনে চাপুন।',
      });
    } else {
      this.emitState({
        status: 'CONNECTED',
        lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        errorMessage: null,
      });
      if (pendingPushDomains.length > 0) {
        // Flush pending local changes in the background so initial sync never stalls the UI spinner.
        const flushGen = syncGen;
        void Promise.resolve().then(() => {
          if (
            flushGen !== this.authSyncGeneration ||
            this.currentUser?.uid !== user.uid ||
            this.isWriteQuotaPaused()
          ) {
            return;
          }
          void this.enqueuePushSpecificDomains(pendingPushDomains);
        });
      }
    }
  }

  private async flushPartnerScopeBackfill() {
    if ((this.backfillTargets.size === 0 && this.portalUidBackfillTargets.size === 0) || this.isWriteQuotaPaused()) {
      return;
    }
    const partnerEmails = this.getAllPartnerEmailsList();
    const touchedCollections = new Set<string>([
      ...this.backfillTargets.keys(),
      ...this.portalUidBackfillTargets.keys(),
    ]);

    const CHUNK_SIZE = 10;
    for (const colName of touchedCollections) {
      const scopeIds = new Set(this.backfillTargets.get(colName) || []);
      const uidMap = new Map<string, string>(this.portalUidBackfillTargets.get(colName) || []);
      const allDocIds = Array.from(new Set<string>([...scopeIds, ...uidMap.keys()]));

      for (let i = 0; i < allDocIds.length; i += CHUNK_SIZE) {
        if (this.isWriteQuotaPaused()) break;
        const chunk = allDocIds.slice(i, i + CHUNK_SIZE);
        await Promise.allSettled(
          chunk.map(async (docId) => {
            if (this.isWriteQuotaPaused()) return;
            const patch: Record<string, any> = {
              updatedAt: serverTimestamp(),
            };
            const hadScope = scopeIds.has(docId);
            const targetUid = uidMap.get(docId);
            if (hadScope) {
              patch.partnerScope = 'PARTNER_VIEW';
              patch.partnerEmails = partnerEmails;
            }
            if (targetUid) {
              patch.portalUid = clampString(targetUid, 128);
            }
            try {
              await updateDoc(doc(db, colName, docId), patch);
              if (hadScope) scopeIds.delete(docId);
              if (targetUid) uidMap.delete(docId);
            } catch (err: any) {
              if (this.isQuotaExceededError(err)) {
                this.triggerQuotaCooldown(err);
                return;
              }
              const errCode = String(err?.code || '').toLowerCase();
              if (errCode === 'not-found' || errCode.includes('not-found')) {
                if (hadScope) scopeIds.delete(docId);
                if (targetUid) uidMap.delete(docId);
                return;
              }
              console.warn(`Cloud backfill skipped for ${colName}/${docId}:`, err);
            }
          })
        );
      }

      if (scopeIds.size > 0) {
        this.backfillTargets.set(colName, Array.from(scopeIds));
      } else {
        this.backfillTargets.delete(colName);
      }
      if (uidMap.size > 0) {
        this.portalUidBackfillTargets.set(colName, uidMap);
      } else {
        this.portalUidBackfillTargets.delete(colName);
      }
      if (this.isWriteQuotaPaused()) return;
    }
  }

  private async repairPortalDirectoryEntries(user: User) {
    if (this.isWriteQuotaPaused()) return;
    const SIG_STORAGE_KEY = 'bbl_portal_dir_sigs_v1';
    const savedSigs = readLocalJson<Record<string, string>>(SIG_STORAGE_KEY, {});
    const nextSigs: Record<string, string> =
      savedSigs && typeof savedSigs === 'object' ? { ...savedSigs } : {};
    let sigsChanged = false;

    const partners = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
    const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');

    const verifyProbeCandidates = async (
      probeVals: string[],
      expectedUid: string,
      expectedAuthEmail: string,
      expectedTargetId: string
    ): Promise<boolean> => {
      if (probeVals.length === 0) return false;
      const results = await Promise.allSettled(
        probeVals.map(async (pv) => {
          const lk = await this.computePortalLookupKey(pv);
          if (!lk) return false;
          const snap = await getDoc(doc(db, 'portal_directory', lk));
          if (!snap.exists()) return false;
          const data = snap.data() as any;
          return (
            data?.portalUid === expectedUid &&
            data?.authEmail === expectedAuthEmail &&
            data?.targetId === expectedTargetId
          );
        })
      );
      return results.every((r) => r.status === 'fulfilled' && r.value === true);
    };

    for (const p of partners) {
      if (this.isWriteQuotaPaused()) break;
      const pUid = String(p?.portalUid || '').trim();
      if (!p?.id || !pUid) continue;
      const cleanId = sanitizeDocId(p.id, 'PTR');
      const sigKey = `PARTNER:${cleanId}`;
      const authEmail =
        String(p.portalAuthEmail || '').trim().toLowerCase() || buildDeterministicPortalEmail('PARTNER', p.id);
      const rawInputs = this.buildPartnerLookupInputList(p, authEmail);
      const candidates = this.collectLookupCandidates(rawInputs);
      const sigVal = `${pUid}|${authEmail}|${candidates.slice().sort().join(',')}`;

      if (nextSigs[sigKey] === sigVal) {
        this.lastPortalDirSignatures.set(sigKey, sigVal);
        continue;
      }

      let needsWrite = true;
      try {
        const probeVals = this.collectLookupCandidates([p.loginUserId || p.id, p.id, p.mobileNumber]).slice(0, 3);
        needsWrite = !(await verifyProbeCandidates(probeVals, pUid, authEmail, cleanId));
      } catch {
        needsWrite = true;
      }

      if (needsWrite) {
        const ok = await this.syncPortalDirectoryEntries('PARTNER', p.id, pUid, authEmail, rawInputs, user);
        if (ok) {
          nextSigs[sigKey] = sigVal;
          sigsChanged = true;
        }
      } else {
        this.lastPortalDirSignatures.set(sigKey, sigVal);
        nextSigs[sigKey] = sigVal;
        sigsChanged = true;
      }
    }

    for (const m of members) {
      if (this.isWriteQuotaPaused()) break;
      const mUid = String(m?.portalUid || '').trim();
      if (!m?.id || !mUid) continue;
      const cleanId = sanitizeDocId(m.id, 'M');
      const sigKey = `MEMBER:${cleanId}`;
      const authEmail =
        String(m.portalAuthEmail || '').trim().toLowerCase() || buildDeterministicPortalEmail('MEMBER', m.id);
      const rawInputs = [m.id, m.userId, m.mobileNumber, m.linkedGoogleEmail, authEmail];
      const candidates = this.collectLookupCandidates(rawInputs);
      const sigVal = `${mUid}|${authEmail}|${candidates.slice().sort().join(',')}`;

      if (nextSigs[sigKey] === sigVal) {
        this.lastPortalDirSignatures.set(sigKey, sigVal);
        continue;
      }

      let needsWrite = true;
      try {
        const probeVals = this.collectLookupCandidates([m.userId || m.id, m.id, m.mobileNumber]).slice(0, 3);
        needsWrite = !(await verifyProbeCandidates(probeVals, mUid, authEmail, cleanId));
      } catch {
        needsWrite = true;
      }

      if (needsWrite) {
        const ok = await this.syncPortalDirectoryEntries('MEMBER', m.id, mUid, authEmail, rawInputs, user);
        if (ok) {
          nextSigs[sigKey] = sigVal;
          sigsChanged = true;
        }
      } else {
        this.lastPortalDirSignatures.set(sigKey, sigVal);
        nextSigs[sigKey] = sigVal;
        sigsChanged = true;
      }
    }

    if (sigsChanged) {
      writeLocalJson(SIG_STORAGE_KEY, nextSigs);
    }
  }

  private async refreshAllPartnerScopeEmails(): Promise<boolean> {
    if (this.isWriteQuotaPaused()) return false;
    const partnerEmails = this.getAllPartnerEmailsList();
    if (partnerEmails.length === 0) return true;
    const colsToRefresh = ['somiti_settings', 'partners', 'members', 'loans', 'member_receipts', 'partner_records', 'businesses', 'transactions'];
    const CHUNK_SIZE = 4;
    for (const colName of colsToRefresh) {
      if (this.isWriteQuotaPaused()) return false;
      const knownSet = this.knownDocIds.get(colName) || new Set<string>();
      const ids = Array.from(knownSet).filter((docId) => {
        if (colName === 'somiti_settings') {
          return PARTNER_SHARED_SETTING_IDS.has(docId);
        }
        if (colName === 'partner_records') {
          return Array.from(PARTNER_SHARED_RECORD_KINDS).some((k) => docId.startsWith(`${k}_`));
        }
        return true;
      });
      for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
        if (this.isWriteQuotaPaused()) return false;
        const chunk = ids.slice(i, i + CHUNK_SIZE);
        const results = await Promise.allSettled(
          chunk.map(async (docId) => {
            if (this.isWriteQuotaPaused()) return;
            await this.withOpTimeout(
              updateDoc(doc(db, colName, docId), {
                partnerScope: 'PARTNER_VIEW',
                partnerEmails,
                updatedAt: serverTimestamp(),
              }),
              20_000,
              `scope_${colName}`
            );
          })
        );
        for (const r of results) {
          if (r.status === 'rejected') {
            const err: any = r.reason;
            if (this.isQuotaExceededError(err)) {
              this.triggerQuotaCooldown(err);
              return false;
            }
            const code = String(err?.code || '').toLowerCase();
            if (code === 'permission-denied') {
              return false;
            }
          }
        }
      }
    }
    return !this.isWriteQuotaPaused();
  }

  private async clearPortalScopedCaches(skipKeys?: Set<string>): Promise<void> {
    this.knownDocIds.clear();
    this.lastPushedDocHashes.clear();
    this.memoryDirtyDomains.clear();
    this.memoryDirtySettingIds.clear();
    this.pendingDomains.clear();
    this.lastPortalDirSignatures.clear();
    clearCachedIdbMembers();

    if (typeof window !== 'undefined') {
      const keysToClear = [
        'bbl_somiti_members_v1',
        'bbl_somiti_loans_v1',
        'bbl_somiti_receipts_v1',
        'bbl_somiti_payment_requests_v1',
        'bbl_somiti_profile_requests_v1',
        'bbl_somiti_loan_requests_v1',
        'bbl_somiti_admission_requests_v1',
        'bbl_somiti_member_audits_v1',
        'bbl_partners_v3',
        'bbl_partner_investments_v1',
        'bbl_partner_withdrawals_v1',
        'bbl_partner_distributions_v1',
        'bbl_partner_payments_v3',
        'bbl_partner_profit_allocations_v1',
        'bbl_partner_profit_payments_v1',
        'bbl_partner_profile_requests_v1',
        'bbl_partner_support_tickets_v1',
        'bbl_partner_society_notices_v1',
        'bbl_partner_applications_v1',
        'bbl_partner_certificates_v2',
        'bbl_partner_cert_audit_v2',
        'bbl_partner_lifecycle_requests_v1',
        'bbl_partner_monthly_contributions',
        'bbl_partner_share_snapshots_v1',
        'bbl_partner_receipts_v1',
        'bbl_partner_financial_settings',
        'bbl_partner_financial_settings_history',
        'bbl_partner_agreement_template_v1',
        'bbl_partner_custom_designations_v1',
        'bbl_partner_custom_designations',
        'bbl_partner_cert_global_settings_v1',
        'bbl_transactions_v1',
        'bbl_user_financial_state',
        'bbl_formula_config',
        'bbl_somiti_manual_profit_v1',
        'bbl_approvals_v1',
        'bbl_notices_v1',
        'bbl_branding_settings',
        'bbl_somiti_constitution_v1',
        'bbl_biz_enterprises_v2',
        ...BUSINESS_SUB_KEYS.map((b) => b.storageKey),
        DIRTY_DOMAINS_KEY,
        DIRTY_SETTING_IDS_KEY,
        CLOUD_ADMIN_HYDRATED_KEY,
        'bbl_cloud_deleted_tombstones_v1',
        'bbl_portal_dir_sigs_v1',
      ];
      runWithRemoteSyncLock(() => {
        for (const k of keysToClear) {
          if (skipKeys?.has(k)) continue;
          try {
            localStorage.removeItem(k);
          } catch {}
        }
      });
    }

    await Promise.allSettled([idbClearAllMemberData(), idbClearAllPartners()]);
  }

  private emitPortalUsageUpdated() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PORTAL_USAGE_UPDATED_EVENT));
    }
  }

  private resolveActorHintFromLocal(
    user: User,
    isPartnerUser: boolean
  ): { role: PortalActorRole; actorId: string } | null {
    if (this.pendingPortalActorHint?.actorId) {
      return this.pendingPortalActorHint;
    }
    const email = (user.email || '').trim().toLowerCase();
    if (isPartnerUser) {
      const partners = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
      const matched =
        partners.find((p) => String(p?.portalUid || '').trim() === user.uid) ||
        partners.find((p) => {
          const linked = String(p?.linkedGoogleEmail || p?.email || '').trim().toLowerCase();
          return Boolean(email && linked === email);
        });
      if (matched?.id) return { role: 'PARTNER', actorId: String(matched.id) };
    }
    const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
    const matchedMember =
      members.find((m) => String(m?.portalUid || '').trim() === user.uid) ||
      members.find((m) => {
        const linked = String(m?.linkedGoogleEmail || '').trim().toLowerCase();
        return Boolean(email && linked === email);
      });
    if (matchedMember?.id) return { role: 'MEMBER', actorId: String(matchedMember.id) };

    const partners = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
    const matchedPartner =
      partners.find((p) => String(p?.portalUid || '').trim() === user.uid) ||
      partners.find((p) => {
        const linked = String(p?.linkedGoogleEmail || p?.email || '').trim().toLowerCase();
        return Boolean(email && linked === email);
      });
    if (matchedPartner?.id) return { role: 'PARTNER', actorId: String(matchedPartner.id) };
    return null;
  }

  private hasLocalPortalCacheForActor(
    user: User,
    actor: { role: PortalActorRole; actorId: string }
  ): boolean {
    if (actor.role === 'PARTNER') {
      const partners = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
      return partners.some(
        (p) =>
          p?.id === actor.actorId ||
          sanitizeDocId(p?.id, 'PTR') === sanitizeDocId(actor.actorId, 'PTR') ||
          String(p?.portalUid || '').trim() === user.uid
      );
    }
    const members = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
    return members.some(
      (m) =>
        m?.id === actor.actorId ||
        sanitizeDocId(m?.id, 'M') === sanitizeDocId(actor.actorId, 'M') ||
        String(m?.portalUid || '').trim() === user.uid
    );
  }

  private performScopedReadSync(user: User, isPasswordSession = false, forceSync = false): Promise<void> {
    const existing = this.activeScopedSyncMap.get(user.uid);
    if (existing) {
      return existing;
    }
    const run = this.performScopedReadSyncInternal(user, isPasswordSession, forceSync).finally(() => {
      this.activeScopedSyncMap.delete(user.uid);
    });
    this.activeScopedSyncMap.set(user.uid, run);
    return run;
  }

  private async performScopedReadSyncInternal(
    user: User,
    isPasswordSession = false,
    forceSync = false
  ) {
    const email = (user.email || '').trim().toLowerCase();
    const touchedKeys: string[] = [];
    this.scopedAdminEmails = [];

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      setLogLevel('silent');
    }

    const preserveFallback = Boolean(email && this.preserveLocalCacheForPortalEmail === email);
    if (preserveFallback) {
      this.preserveLocalCacheForPortalEmail = null;
    }

    let isPartnerUser =
      isPasswordSession && email.startsWith('ptr_') && email.endsWith('@portal.bblsomiti.app');
    let remoteUsageDoc: Record<string, any> | null = null;
    let remoteMigPayload: Record<string, any> | null = null;
    let isSamePortalUser = false;
    try {
      const lastPortalUid = localStorage.getItem('bbl_last_portal_uid_v1') || '';
      isSamePortalUser = Boolean(lastPortalUid && lastPortalUid === user.uid);
      localStorage.setItem('bbl_last_portal_uid_v1', user.uid);
    } catch {}

    // Batch 1: Public settings, migration flags, usage policy & usage record, admin request status (if Google), and Partner role check in parallel
    await Promise.allSettled([
      (async () => {
        if (isPasswordSession) return;
        const reqSnap = await this.withOpTimeout(getDoc(doc(db, 'admin_requests', user.uid)), 10_000, 'admin_req');
        if (reqSnap.exists()) {
          const statusVal = reqSnap.data()?.status;
          if (statusVal === 'PENDING' || statusVal === 'APPROVED' || statusVal === 'REJECTED') {
            this.emitState({ coAdminRequestStatus: statusVal });
          }
        }
      })(),
      (async () => {
        const brandingSnap = await this.withOpTimeout(getDoc(doc(db, 'somiti_settings', 'branding')), 10_000, 'branding');
        if (brandingSnap.exists() && brandingSnap.data()?.payload) {
          runWithRemoteSyncLock(() => {
            writeLocalJson('bbl_branding_settings', brandingSnap.data().payload);
            touchedKeys.push('bbl_branding_settings');
          });
        }
      })(),
      (async () => {
        try {
          const migSnap = await this.withOpTimeout(getDoc(doc(db, 'somiti_settings', 'system_migrations')), 10_000, 'sys_mig');
          const migPayload = migSnap.exists() ? migSnap.data()?.payload || {} : {};
          if (migPayload && typeof migPayload === 'object') {
            remoteMigPayload = migPayload;
          }
        } catch {}
      })(),
      (async () => {
        await this.ensurePortalPolicyListener(true);
      })(),
      (async () => {
        const usageSnap = await this.withOpTimeout(getDoc(doc(db, 'portal_usage', user.uid)), 10_000, 'portal_usage');
        if (usageSnap.exists()) {
          remoteUsageDoc = usageSnap.data();
          this.trackKnownIds('portal_usage', [user.uid]);
        }
      })(),
      (async () => {
        if (isPasswordSession || isPartnerUser) return;
        const partnerByEmails = await this.withOpTimeout(
          getDocs(query(collection(db, 'partners'), where('partnerEmails', 'array-contains', email))),
          10_000,
          'partner_role_emails'
        );
        if (!partnerByEmails.empty) {
          isPartnerUser = true;
          return;
        }
        const partnerByAuth = await this.withOpTimeout(
          getDocs(query(collection(db, 'partners'), where('authorizedEmails', 'array-contains', email))),
          10_000,
          'partner_role_auth'
        );
        if (!partnerByAuth.empty) {
          isPartnerUser = true;
        }
      })(),
    ]);

    // Apply migration flags & wipe stale pre-wipe local/IDB financial caches BEFORE attaching live listeners
    if (remoteMigPayload) {
      try {
        const mp = remoteMigPayload as Record<string, any>;
        // Always clear every legacy auto-purge/wipe/reset flag instead of re-arming them from remote snapshots
        localStorage.removeItem(ALAMIN_10K_PURGE_LOCAL_FLAG);
        localStorage.removeItem(JEHAD_ALAMIN_PURGE_LOCAL_FLAG);
        localStorage.removeItem(JEHAD_ALAMIN_PURGE_TS_KEY);
        localStorage.removeItem(SAJAL_12860_PURGE_LOCAL_FLAG);
        localStorage.removeItem(PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG);
        localStorage.removeItem(PARTNER_FULL_LEDGER_WIPE_TS_KEY);
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_LOCAL_FLAG);
        localStorage.removeItem(SAJAL_HAFIJUL_RESET_TS_KEY);
        if (mp.partnerReceiptGuardReset2026_V2 === true) {
          const remoteGuardResetAt =
            typeof mp.partnerReceiptGuardReset2026At === 'string' && mp.partnerReceiptGuardReset2026At
              ? mp.partnerReceiptGuardReset2026At
              : undefined;
          const curGuard = readReceiptSerialGuard();
          const curResetMs = curGuard.partnerResetAt ? Date.parse(curGuard.partnerResetAt) || 0 : 0;
          const remResetMs = remoteGuardResetAt ? Date.parse(remoteGuardResetAt) || 0 : 0;
          const hadGuardResetFlag = localStorage.getItem('bbl_partner_receipt_guard_reset_2026_v2') === 'true';
          if (!hadGuardResetFlag || (remResetMs > 0 && curResetMs < remResetMs - 1000)) {
            runWithRemoteSyncLock(() => {
              rebuildPartnerSerialGuardFromActive(
                collectActivePartnerReceiptNumbersFromLocal(),
                remoteGuardResetAt || new Date().toISOString(),
                { skipEmit: true }
              );
              localStorage.setItem('bbl_partner_receipt_guard_reset_2026_v2', 'true');
              touchedKeys.push(STORAGE_RECEIPT_SERIAL_GUARD);
            });
          }
        }
      } catch {}
    }

    // Track whether this device already holds cached data for this exact portal UID.
    // Only clear stale portal caches when switching users on a shared device.
    if (!isSamePortalUser && !preserveFallback) {
      await this.clearPortalScopedCaches(new Set(touchedKeys));
    }

    const preActorHint: { role: PortalActorRole; actorId: string } | null =
      this.pendingPortalActorHint ||
      (remoteUsageDoc &&
      ((remoteUsageDoc as any).role === 'MEMBER' || (remoteUsageDoc as any).role === 'PARTNER') &&
      (remoteUsageDoc as any).actorId
        ? {
            role: (remoteUsageDoc as any).role as PortalActorRole,
            actorId: String((remoteUsageDoc as any).actorId),
          }
        : null) ||
      this.resolveActorHintFromLocal(user, isPartnerUser);

    let remoteMergedEarly = false;
    let sessionAlreadyCounted = false;

    if (preActorHint) {
      if (preActorHint.role === 'PARTNER') {
        isPartnerUser = true;
      }
      if (remoteUsageDoc) {
        portalUsageService.mergeRemoteUsageRecord({
          ...(remoteUsageDoc as Partial<PortalUsageRecord>),
          uid: user.uid,
          role: preActorHint.role,
          actorId: preActorHint.actorId,
        });
        remoteMergedEarly = true;
      }
      portalUsageService.beginPortalSession(
        preActorHint.role,
        preActorHint.actorId,
        user.uid
      );
      sessionAlreadyCounted = true;

      this.scopedListenerContext = {
        scopeValue: isPasswordSession ? user.uid : email,
        isPasswordSession,
        isPartnerUser,
        role: preActorHint.role,
        actorId: preActorHint.actorId,
      };
    }

    // Ensure no stale collection listeners remain before single-pass subscribe+hydrate
    this.teardownNonPolicySnapshotListeners(false);

    // Batch 2: One-time static configs + retired receipt guard + migration flags + single-pass onSnapshot live resources
    const staticTasks: Array<Promise<void>> = [
      (async () => {
        try {
          const constitutionSnap = await this.withOpTimeout(
            getDoc(doc(db, 'somiti_settings', 'somiti_constitution')),
            8_000,
            'scoped_constitution'
          );
          if (constitutionSnap.exists() && constitutionSnap.data()?.payload) {
            runWithRemoteSyncLock(() => {
              writeLocalJson('bbl_somiti_constitution_v1', constitutionSnap.data().payload);
            });
          }
        } catch {}
      })(),
      (async () => {
        try {
          const guardSnap = await this.withOpTimeout(
            getDoc(doc(db, 'somiti_settings', 'receipt_serial_guard')),
            8_000,
            'scoped_receipt_guard'
          );
          if (guardSnap.exists() && guardSnap.data()?.payload) {
            runWithRemoteSyncLock(() => {
              const mergedGuard = mergeReceiptSerialGuards(
                readReceiptSerialGuard(),
                guardSnap.data().payload,
                collectActivePartnerReceiptNumbersFromLocal()
              );
              writeReceiptSerialGuard(mergedGuard, { skipEmit: true });
              touchedKeys.push(STORAGE_RECEIPT_SERIAL_GUARD);
            });
          }
        } catch {}
      })(),
    ];
    if (isPartnerUser) {
      // NOTE: `business_ledger` is fetched once via attachScopedLiveResources onSnapshot (no duplicate getDoc here)
      for (const cfg of SETTINGS_DOC_MAP) {
        if (!PARTNER_SHARED_SETTING_IDS.has(cfg.docId)) continue;
        if (PARTNER_LIVE_SETTING_IDS.has(cfg.docId)) continue;
        if (
          cfg.docId === 'portal_usage_policy' ||
          cfg.docId === 'business_ledger' ||
          cfg.docId === 'receipt_serial_guard' ||
          cfg.docId === 'system_migrations'
        ) {
          continue;
        }
        staticTasks.push(
          (async () => {
            try {
              const snap = await this.withOpTimeout(
                getDoc(doc(db, 'somiti_settings', cfg.docId)),
                8_000,
                `scoped_setting_${cfg.docId}`
              );
              if (snap.exists() && snap.data()?.payload) {
                runWithRemoteSyncLock(() => {
                  const val = cfg.isArray ? snap.data().payload.items ?? [] : snap.data().payload;
                  writeLocalJson(cfg.storageKey, val);
                  touchedKeys.push(cfg.storageKey);
                });
              }
            } catch {
              // ignore if static setting doc missing
            }
          })()
        );
      }
    }

    const scopedFailedCols = new Set<string>();
    await Promise.allSettled([
      ...staticTasks,
      this.attachScopedLiveResources(
        isPasswordSession ? user.uid : email,
        isPasswordSession,
        isPartnerUser,
        {
          user,
          email,
          isSamePortalUser,
          touchedKeys,
          waitForInitial: true,
          failedColsOut: scopedFailedCols,
        }
      ),
    ]);

    // Enforce retired receipt guard across cached/synced receipts and transactions after guard + collections finish
    try {
      runWithRemoteSyncLock(() => {
        const memRcp = readLocalJson<any[]>('bbl_somiti_receipts_v1', []);
        const cleanMemRcp = memRcp.filter((r) => {
          const rNo = String(r?.receiptNumber || '').trim();
          if (r?.postedStatus === 'REVERSED') return false;
          if (rNo && isMemberReceiptNumberRetired(rNo)) return false;
          return true;
        });
        if (cleanMemRcp.length !== memRcp.length) {
          applyRemoteReceiptsAndIdb('bbl_somiti_receipts_v1', cleanMemRcp);
          touchedKeys.push('bbl_somiti_receipts_v1');
        }

        if (isPartnerUser) {
          const ptrRcp = readLocalJson<any[]>('bbl_partner_receipts_v1', []);
          const cleanPtrRcp = ptrRcp.filter((r) => {
            const rNo = String(r?.receiptNumber || '').trim();
            if (r?.postedStatus === 'REVERSED') return false;
            if (rNo && isPartnerReceiptNumberRetired(rNo)) return false;
            return true;
          });
          if (cleanPtrRcp.length !== ptrRcp.length) {
            persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', cleanPtrRcp, { skipEmit: true });
            touchedKeys.push('bbl_partner_receipts_v1');
          }

          const localTrx = readLocalJson<any[]>('bbl_transactions_v1', []);
          const cleanTrx = localTrx.filter((t) => {
            const rNo = String(t?.receiptNumber || '').trim();
            if (String(t?.transactionType || '').includes('[বাতিল]')) return false;
            if (rNo) {
              if (t?.referenceType === 'PARTNER' && isPartnerReceiptNumberRetired(rNo)) return false;
              if (t?.referenceType === 'MEMBER' && isMemberReceiptNumberRetired(rNo)) return false;
            }
            return true;
          });
          if (cleanTrx.length !== localTrx.length) {
            persistLedgerJsonLocalAndIdb('bbl_transactions_v1', cleanTrx, { skipEmit: true });
            touchedKeys.push('bbl_transactions_v1');
          }
        }
      });
    } catch {}

    // SAFETY LOCK: Never run legacy auto-purge or auto-mutation scripts during portal hydration.

    if (touchedKeys.length > 0) {
      emitCloudSyncApplied(Array.from(new Set(touchedKeys)));
    }

    this.isHydrated = true;
    // Flush any local PENDING/OPEN requests queued before sign-in/hydration completed
    await this.flushPendingScopedRequests();

    const resolvedActor = preActorHint || this.resolveActorHintFromLocal(user, isPartnerUser);
    this.pendingPortalActorHint = null;

    if (resolvedActor) {
      if (!remoteMergedEarly && remoteUsageDoc) {
        portalUsageService.mergeRemoteUsageRecord({
          ...(remoteUsageDoc as Partial<PortalUsageRecord>),
          uid: user.uid,
          role: resolvedActor.role,
          actorId: resolvedActor.actorId,
        });
      }
      if (!sessionAlreadyCounted) {
        portalUsageService.beginPortalSession(resolvedActor.role, resolvedActor.actorId, user.uid);
      }
      portalUsageService.recordCloudSyncCompleted(
        resolvedActor.role,
        resolvedActor.actorId,
        user.uid
      );
      void this.syncPortalUsageCheckpoint(resolvedActor.role, resolvedActor.actorId);
      this.scopedListenerContext = {
        scopeValue: isPasswordSession ? user.uid : email,
        isPasswordSession,
        isPartnerUser,
        role: resolvedActor.role,
        actorId: resolvedActor.actorId,
      };
      this.setupScopedVisibilityListener(resolvedActor);
    }

    const criticalCols = isPartnerUser
      ? ['partners', 'partner_records', 'partner_records/shared', 'transactions', 'somiti_settings/financial_state']
      : ['members', 'loans'];
    const failedCritical = criticalCols.filter((c) => scopedFailedCols.has(c));
    if (failedCritical.length > 0 && !this.isWriteQuotaPaused()) {
      this.emitState({
        status: 'ERROR',
        lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        errorMessage:
          'সার্ভার থেকে সর্বশেষ হিসাব পুরোপুরি লোড হয়নি। ইন্টারনেট যাচাই করে পেজটি রিফ্রেশ বা পুনরায় সিঙ্ক করুন।',
      });
    } else {
      this.emitState({
        status: 'CONNECTED',
        lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        errorMessage: null,
      });
    }
  }

  private shouldApplyScopedCollectionDocs(
    colName: string,
    docs: any[],
    opts: {
      isPartnerUser: boolean;
      isPasswordSession: boolean;
      isSamePortalUser: boolean;
      portalUid: string;
      partialQueryFailed?: boolean;
    }
  ): boolean {
    if (docs.length > 0) return true;
    if (!opts.isPasswordSession && !opts.isPartnerUser) return false;
    if (opts.partialQueryFailed) return false;
    if (!opts.isSamePortalUser) return true;

    // A logged-in Partner ALWAYS has at least their own partner record; an empty `partners` response
    // means partnerScope hasn't been backfilled yet or transient lag — never wipe local partners.
    if (opts.isPartnerUser && colName === 'partners') {
      const cachedPartners = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
      if (cachedPartners.length > 0) return false;
    }

    // A logged-in Member ALWAYS has their own member profile; never wipe a cached matching member with [].
    if (!opts.isPartnerUser && colName === 'members') {
      const cachedMembers = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
      if (cachedMembers.some((m) => String(m?.portalUid || '').trim() === opts.portalUid)) {
        return false;
      }
    }

    return true;
  }

  private docToLoan(d: any) {
    const extraInst = Array.isArray(d?.extraData?.installments) ? d.extraData.installments : [];
    const docInst = Array.isArray(d?.installments) ? d.installments : [];
    return {
      ...(d.extraData || {}),
      id: d.extraData?.id || d.id,
      memberId: d.extraData?.memberId || d.memberId,
      installments: docInst.length > 0 ? docInst : extraInst,
    };
  }

  private applyScopedCollectionDocs(
    colName: string,
    docs: any[],
    options?: { preserveLocalOnPartial?: boolean; replaceAllFinancialKinds?: boolean }
  ): string[] {
    if (colName === 'members') {
      const mapped = docs.map((d) => this.docToMember(d));
      if (mapped.length === 0 && options?.preserveLocalOnPartial) return [];
      applyRemoteMembersPreservingImagesAndIdb('bbl_somiti_members_v1', mapped);
      return ['bbl_somiti_members_v1'];
    }
    if (colName === 'loans') {
      applyRemoteLoansAndIdb(
        'bbl_somiti_loans_v1',
        docs.map((d) => this.docToLoan(d))
      );
      return ['bbl_somiti_loans_v1'];
    }
    if (colName === 'member_receipts') {
      applyRemoteReceiptsAndIdb(
        'bbl_somiti_receipts_v1',
        this.mapAndDeduplicateMemberReceiptDocs(docs)
      );
      return ['bbl_somiti_receipts_v1'];
    }
    if (colName === 'member_requests') {
      const tombstones = getDeletedDocTombstones('member_requests');
      const validDocs = docs.filter((d) => !d?.id || !tombstones.has(String(d.id)));
      const remotePay = validDocs
        .filter((d) => d.requestKind === 'PAYMENT')
        .map((d) => d.payload)
        .filter((p) => !p?.generatedReceiptNumber || !isMemberReceiptNumberRetired(p.generatedReceiptNumber));
      const remoteProf = validDocs.filter((d) => d.requestKind === 'PROFILE').map((d) => d.payload);
      const remoteLoan = validDocs.filter((d) => d.requestKind === 'LOAN').map((d) => d.payload);
      const remoteAdm = validDocs.filter((d) => d.requestKind === 'ADMISSION').map((d) => d.payload);
      const remotePayIds = new Set(remotePay.map((p: any) => p?.id).filter(Boolean));
      const remoteProfIds = new Set(remoteProf.map((p: any) => p?.id).filter(Boolean));
      const remoteLoanIds = new Set(remoteLoan.map((p: any) => p?.id).filter(Boolean));
      const remoteAdmIds = new Set(remoteAdm.map((p: any) => p?.id).filter(Boolean));
      const localUnpushedPay = readLocalJson<any[]>('bbl_somiti_payment_requests_v1', []).filter(
        (p) => p?.status === 'PENDING' && p?.id && !remotePayIds.has(p.id) && !tombstones.has(sanitizeDocId(`PAY_${p.id}`, 'PAY'))
      );
      const localUnpushedProf = readLocalJson<any[]>('bbl_somiti_profile_requests_v1', []).filter(
        (p) => p?.status === 'PENDING' && p?.id && !remoteProfIds.has(p.id) && !tombstones.has(sanitizeDocId(`PRF_${p.id}`, 'PRF'))
      );
      const localUnpushedLoan = readLocalJson<any[]>('bbl_somiti_loan_requests_v1', []).filter(
        (p) => p?.status === 'PENDING' && p?.id && !remoteLoanIds.has(p.id) && !tombstones.has(sanitizeDocId(`LON_${p.id}`, 'LON'))
      );
      const localUnpushedAdm = readLocalJson<any[]>('bbl_somiti_admission_requests_v1', []).filter(
        (p) => p?.status === 'PENDING' && p?.id && !remoteAdmIds.has(p.id) && !tombstones.has(sanitizeDocId(`ADM_${p.id}`, 'ADM'))
      );
      writeLocalJson('bbl_somiti_payment_requests_v1', [...localUnpushedPay, ...remotePay]);
      writeLocalJson('bbl_somiti_profile_requests_v1', [...localUnpushedProf, ...remoteProf]);
      writeLocalJson('bbl_somiti_loan_requests_v1', [...localUnpushedLoan, ...remoteLoan]);
      writeLocalJson('bbl_somiti_admission_requests_v1', [...localUnpushedAdm, ...remoteAdm]);
      return [
        'bbl_somiti_payment_requests_v1',
        'bbl_somiti_profile_requests_v1',
        'bbl_somiti_loan_requests_v1',
        'bbl_somiti_admission_requests_v1',
      ];
    }
    if (colName === 'partners') {
      const mappedPartners = docs.map((d) => this.docToPartner(d));
      if (mappedPartners.length === 0 && options?.preserveLocalOnPartial) return [];
      applyRemotePartnersPreservingImagesAndIdb('bbl_partners_v3', mappedPartners, {
        preserveMissingLocal: Boolean(options?.preserveLocalOnPartial),
      });
      return ['bbl_partners_v3'];
    }
    if (colName === 'partner_records') {
      return this.applyPartnerRecordDocs(docs, true, Boolean(options?.replaceAllFinancialKinds));
    }
    if (colName === 'businesses') {
      const rawBusinesses = docs.map((d) => d.payload).filter(Boolean);
      const cleanBusinesses = rawBusinesses.filter(
        (b) =>
          b?.id &&
          !['BUS-01', 'BUS-02', 'DEMO-BIZ-01', 'DEMO-01'].includes(String(b.id).toUpperCase()) &&
          !/^BUS-\d+$/i.test(String(b.id)) &&
          !/agro & dairy|বিসমিল্লাহ এগ্রো|\bdemo\b|\bsample\b|ডেমো|নমুনা/i.test(
            `${b.nameBn || ''} ${b.nameEn || ''}`
          )
      );
      writeLocalJson('bbl_biz_enterprises_v2', cleanBusinesses);
      return ['bbl_biz_enterprises_v2'];
    }
    if (colName === 'transactions') {
      const tombstones = getDeletedDocTombstones('transactions');
      const mapped = docs
        .map((d) => this.docToTransaction(d))
        .filter((t) => {
          if (!t?.id) return false;
          if (tombstones.has(sanitizeDocId(t.id, 'TRX'))) return false;
          const rNo = String(t.receiptNumber || '').trim();
          if (rNo) {
            if (t.referenceType === 'PARTNER' && isPartnerReceiptNumberRetired(rNo)) return false;
            if (t.referenceType === 'MEMBER' && isMemberReceiptNumberRetired(rNo)) return false;
          }
          if (String(t.transactionType || '').includes('[বাতিল]')) return false;
          return true;
        });
      persistLedgerJsonLocalAndIdb('bbl_transactions_v1', mapped, { skipEmit: true });
      return ['bbl_transactions_v1'];
    }
    return [];
  }

  private runPostScopedListenerHealing(_colName: string, _isPartnerUser: boolean): string[] {
    // SAFETY LOCK: Never silently purge, reset, or drop partner or member records during live snapshots.
    return [];
  }

  private async ensurePortalPolicyListener(waitForFirst = false): Promise<void> {
    if (this.unsubPortalPolicy) {
      return;
    }
    const handlePolicySnap = (snap: any, isUpdate: boolean) => {
      if (!snap.exists() || !snap.data()?.payload) return;
      const normalized = normalizePortalUsagePolicy(snap.data().payload);
      runWithRemoteSyncLock(() => {
        writeLocalJson(PORTAL_USAGE_POLICY_STORAGE_KEY, normalized);
      });
      this.emitPortalUsageUpdated();

      if (isUpdate && this.scopedListenerContext?.role && this.scopedListenerContext?.actorId) {
        const { role, actorId } = this.scopedListenerContext;
        if (
          this.unsubscribers.length === 0 &&
          (typeof document === 'undefined' || document.visibilityState !== 'hidden')
        ) {
          this.resumeScopedListenersIfAllowed(role, actorId);
        }
      }
    };

    const promise = this.subscribeOnceAndContinue(
      doc(db, 'somiti_settings', 'portal_usage_policy'),
      'somiti_settings/portal_usage_policy',
      (snap) => {
        handlePolicySnap(snap, false);
      },
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        handlePolicySnap(snap, true);
      },
      {
        registerTarget: 'policy',
        swallowFirstError: true,
        opType: OperationType.GET,
        onSubsequentError: () => {
          // ignore if policy doc missing
        },
      }
    );
    if (waitForFirst) {
      await promise;
    }
  }

  private setupScopedVisibilityListener(actor?: { role: PortalActorRole; actorId: string }) {
    if (!actor || typeof document === 'undefined' || typeof window === 'undefined') return;
    if (this.scopedVisibilityCleanup) {
      try {
        this.scopedVisibilityCleanup();
      } catch {}
      this.scopedVisibilityCleanup = null;
    }
    const handleVisibility = () => {
      if (this.isCloudAdmin || !this.currentUser) return;
      if (document.visibilityState !== 'hidden') {
        if (this.hiddenListenerPauseTimer !== null) {
          window.clearTimeout(this.hiddenListenerPauseTimer);
          this.hiddenListenerPauseTimer = null;
        }
        if (this.unsubscribers.length === 0) {
          this.resumeScopedListenersIfAllowed(actor.role, actor.actorId);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    this.scopedVisibilityCleanup = () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }

  private async attachScopedLiveResources(
    scopeValue: string,
    isPasswordSession: boolean,
    isPartnerUser: boolean,
    opts?: {
      user?: User | null;
      email?: string;
      isSamePortalUser?: boolean;
      touchedKeys?: string[];
      waitForInitial?: boolean;
      failedColsOut?: Set<string>;
    }
  ): Promise<void> {
    const user = opts?.user || this.currentUser;
    const email = opts?.email ?? (user?.email || '').trim().toLowerCase();
    const portalUid = isPasswordSession ? scopeValue : user?.uid || '';
    const isSamePortalUser = opts?.isSamePortalUser ?? true;
    const touchedKeys = opts?.touchedKeys;
    const waitForInitial = Boolean(opts?.waitForInitial);
    const failedColsOut = opts?.failedColsOut;

    const partnerSharedCols = new Set(['members', 'loans', 'member_receipts', 'partners', 'businesses', 'transactions']);
    const scopedCols = isPartnerUser
      ? ['members', 'loans', 'member_receipts', 'member_requests', 'partners', 'partner_records', 'businesses', 'transactions']
      : isPasswordSession
      ? ['members', 'loans', 'member_receipts', 'member_requests']
      : ['members', 'loans', 'member_receipts', 'member_requests', 'partners', 'partner_records'];

    const tasks: Array<Promise<void>> = [];

    for (const colName of scopedCols) {
      if (isPartnerUser && colName === 'partner_records') {
        const sharedMap = new Map<string, any>();
        const ownMap = new Map<string, any>();
        let sharedHealthy = false;
        let ownHealthy = false;

        const applyMerged = (isInitialPhase: boolean) => {
          if (!sharedHealthy && !ownHealthy) return;
          const bothHealthy = sharedHealthy && ownHealthy;
          // Put ownMap first so authoritative Admin-published PARTNER_VIEW financial records in sharedMap always win
          const merged = new Map<string, any>([...ownMap.entries(), ...sharedMap.entries()]);
          const values = Array.from(merged.values());
          // All shared financial kinds (INVESTMENT, WITHDRAWAL, MONTHLY_CONTRIBUTION, etc.) come from qShared.
          // Replace local financial ledgers whenever qShared is healthy so stale local/IDB rows never distort balances.
          if (!isInitialPhase && !sharedHealthy && values.length === 0 && readLocalJson<any[]>('bbl_partner_investments_v1', []).length > 0) {
            return;
          }
          if (bothHealthy) {
            this.trackKnownIds('partner_records', Array.from(merged.keys()));
          }
          if (isInitialPhase) {
            const partialFinancialFailed = !sharedHealthy;
            if (
              this.shouldApplyScopedCollectionDocs('partner_records', values, {
                isPartnerUser,
                isPasswordSession,
                isSamePortalUser,
                portalUid,
                partialQueryFailed: partialFinancialFailed,
              })
            ) {
              let keys: string[] = [];
              runWithRemoteSyncLock(() => {
                keys = this.applyScopedCollectionDocs('partner_records', values, {
                  preserveLocalOnPartial: !bothHealthy,
                  replaceAllFinancialKinds: sharedHealthy,
                });
              });
              if (touchedKeys) touchedKeys.push(...keys);
              else if (keys.length > 0) emitCloudSyncApplied(Array.from(new Set(keys)));
            }
            return;
          }

          let keys: string[] = [];
          runWithRemoteSyncLock(() => {
            keys = this.applyScopedCollectionDocs('partner_records', values, {
              preserveLocalOnPartial: !bothHealthy,
              replaceAllFinancialKinds: sharedHealthy,
            });
            keys.push(...this.runPostScopedListenerHealing('partner_records', true));
          });
          if (keys.length > 0) emitCloudSyncApplied(Array.from(new Set(keys)));
          this.emitState({
            status: 'CONNECTED',
            errorMessage: null,
            lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          });
        };

        const qShared = isPasswordSession
          ? query(collection(db, colName), where('partnerScope', '==', 'PARTNER_VIEW'))
          : query(collection(db, colName), where('partnerEmails', 'array-contains', scopeValue));
        const qOwn = isPasswordSession
          ? query(collection(db, colName), where('portalUid', '==', scopeValue))
          : query(collection(db, colName), where('authorizedEmails', 'array-contains', scopeValue));

        let initialApplied = false;
        const pShared = this.subscribeOnceAndContinue(
          qShared,
          `${colName}/shared`,
          (snap) => {
            sharedHealthy = true;
            sharedMap.clear();
            snap.docs.forEach((d: any) => sharedMap.set(d.id, d.data()));
          },
          (snap) => {
            const wasUnhealthy = !sharedHealthy;
            sharedHealthy = true;
            sharedMap.clear();
            snap.docs.forEach((d: any) => sharedMap.set(d.id, d.data()));
            if (!initialApplied || !this.isHydrated || snap.metadata.hasPendingWrites) {
              return;
            }
            if (!wasUnhealthy && snap.docChanges().length === 0) {
              return;
            }
            applyMerged(false);
          },
          {
            swallowFirstError: true,
            initialTimeoutMs: 22_000,
            onSubsequentError: (err) => {
              sharedHealthy = false;
              if (this.isQuotaExceededError(err)) {
                this.triggerQuotaCooldown(err);
                return;
              }
              console.warn('Partner shared partner_records listener error:', err);
            },
          }
        );

        const pOwn = this.subscribeOnceAndContinue(
          qOwn,
          `${colName}/own`,
          (snap) => {
            ownHealthy = true;
            ownMap.clear();
            snap.docs.forEach((d: any) => ownMap.set(d.id, d.data()));
          },
          (snap) => {
            const wasUnhealthy = !ownHealthy;
            ownHealthy = true;
            ownMap.clear();
            snap.docs.forEach((d: any) => ownMap.set(d.id, d.data()));
            if (!initialApplied || !this.isHydrated || snap.metadata.hasPendingWrites) {
              return;
            }
            if (!wasUnhealthy && snap.docChanges().length === 0) {
              return;
            }
            if (!sharedHealthy) return;
            applyMerged(false);
          },
          {
            swallowFirstError: true,
            initialTimeoutMs: 22_000,
            onSubsequentError: (err) => {
              ownHealthy = false;
              if (this.isQuotaExceededError(err)) {
                this.triggerQuotaCooldown(err);
                return;
              }
              console.warn('Partner own partner_records listener error:', err);
            },
          }
        );

        tasks.push(
          Promise.allSettled([pShared, pOwn]).then(() => {
            initialApplied = true;
            if (!sharedHealthy) {
              failedColsOut?.add('partner_records/shared');
            }
            if (!sharedHealthy && !ownHealthy) {
              failedColsOut?.add('partner_records');
            }
            applyMerged(true);
          })
        );
        continue;
      }

      const oneTimeOnlyCols = isPartnerUser
        ? new Set(['members', 'loans', 'member_receipts', 'businesses', 'transactions'])
        : isPasswordSession
        ? new Set(['loans', 'member_receipts'])
        : new Set<string>();

      const usePartnerQuery = isPartnerUser && partnerSharedCols.has(colName);
      const q = usePartnerQuery
        ? isPasswordSession
          ? query(collection(db, colName), where('partnerScope', '==', 'PARTNER_VIEW'))
          : query(collection(db, colName), where('partnerEmails', 'array-contains', scopeValue))
        : isPasswordSession
        ? query(collection(db, colName), where('portalUid', '==', scopeValue))
        : query(collection(db, colName), where('authorizedEmails', 'array-contains', scopeValue));

      const applyColSnapshot = async (snap: any, isInitial: boolean) => {
        colInitiallyLoaded = true;
        let docIds = snap.docs.map((d: any) => d.id);
        let docs = snap.docs.map((d: any) => d.data());

        if (isInitial && isPartnerUser && !isPasswordSession && colName === 'partners' && docs.length === 0 && email) {
          try {
            const authPartnerSnap = await this.withOpTimeout(
              getDocs(query(collection(db, 'partners'), where('authorizedEmails', 'array-contains', email))),
              8_000,
              'scoped_partner_email_fallback'
            );
            if (!authPartnerSnap.empty) {
              docIds = authPartnerSnap.docs.map((d: any) => d.id);
              docs = authPartnerSnap.docs.map((d: any) => d.data());
            }
          } catch {}
        }

        if (isInitial && !isPartnerUser && colName === 'members' && docs.length === 0 && portalUid) {
          const cachedMembers = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
          const cachedSelf = cachedMembers.find((m) => String(m?.portalUid || '').trim() === portalUid);
          if (cachedSelf?.id) {
            try {
              const directSnap = await this.withOpTimeout(
                getDoc(doc(db, 'members', sanitizeDocId(cachedSelf.id, 'M'))),
                8_000,
                'scoped_member_direct'
              );
              if (directSnap.exists()) {
                docIds = [directSnap.id];
                docs = [directSnap.data()];
              }
            } catch {
              // keep guard below
            }
          }
        }

        this.trackKnownIds(colName, docIds);
        if (colName === 'partners' || colName === 'members') {
          const nextEmails = new Set(this.scopedAdminEmails);
          for (const d of docs) {
            if (Array.isArray(d?.authorizedEmails)) {
              for (const ae of d.authorizedEmails) {
                const cleanAe = String(ae || '').trim().toLowerCase();
                if (cleanAe.includes('@') && cleanAe !== email) {
                  nextEmails.add(cleanAe);
                }
              }
            }
          }
          this.scopedAdminEmails = Array.from(nextEmails);
        }

        if (
          this.shouldApplyScopedCollectionDocs(colName, docs, {
            isPartnerUser,
            isPasswordSession,
            isSamePortalUser: isInitial ? isSamePortalUser : true,
            portalUid,
          })
        ) {
          let keys: string[] = [];
          runWithRemoteSyncLock(() => {
            keys = this.applyScopedCollectionDocs(colName, docs, {
              preserveLocalOnPartial: false,
              replaceAllFinancialKinds: true,
            });
            if (!isInitial) {
              keys.push(...this.runPostScopedListenerHealing(colName, isPartnerUser));
            }
          });
          if (isInitial && touchedKeys) touchedKeys.push(...keys);
          else if (keys.length > 0) emitCloudSyncApplied(Array.from(new Set(keys)));
          if (!isInitial) {
            this.emitState({
              lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            });
          }
        }
      };

      let colInitiallyLoaded = false;

      // Quota Optimization: Read heavy reference collections once on login instead of keeping continuous
      // real-time listeners open. Financial accuracy stays 100% identical to Admin's Firestore totals.
      if (oneTimeOnlyCols.has(colName)) {
        tasks.push(
          this.withOpTimeout(getDocs(q), 18_000, `scoped_once_${colName}`)
            .then((snap) => applyColSnapshot(snap, true))
            .catch((err) => {
              if (this.isQuotaExceededError(err)) {
                this.triggerQuotaCooldown(err);
              }
              failedColsOut?.add(colName);
            })
        );
        continue;
      }

      tasks.push(
        this.subscribeOnceAndContinue(
          q,
          colName,
          async (snap) => {
            await applyColSnapshot(snap, true);
          },
          (snap) => {
            const wasUnloaded = !colInitiallyLoaded;
            colInitiallyLoaded = true;
            this.trackKnownIds(colName, snap.docs.map((d: any) => d.id));
            if (!this.isHydrated || snap.metadata.hasPendingWrites) {
              return;
            }
            if (!wasUnloaded && snap.docChanges().length === 0) {
              return;
            }
            void applyColSnapshot(snap, false);
          },
          {
            swallowFirstError: true,
            initialTimeoutMs: 22_000,
            onSubsequentError: (err) => {
              if (this.isQuotaExceededError(err)) {
                this.triggerQuotaCooldown(err);
                return;
              }
              console.warn(`Scoped listener error for ${colName}:`, err);
            },
          }
        ).then(() => {
          if (!colInitiallyLoaded) {
            failedColsOut?.add(colName);
          }
        })
      );
    }

    // Partner live updates only for fast-changing operational settings + business_ledger
    if (isPartnerUser) {
      for (const cfg of SETTINGS_DOC_MAP) {
        if (!PARTNER_LIVE_SETTING_IDS.has(cfg.docId)) continue;
        let settingLoaded = false;
        const applySettingSnap = (snap: any, isUpdate: boolean) => {
          if (!snap.exists() || !snap.data()?.payload) return;
          let extraKeys: string[] = [];
          runWithRemoteSyncLock(() => {
            const val = cfg.isArray ? snap.data().payload.items ?? [] : snap.data().payload;
            if (cfg.docId === 'partner_receipts_ledger' && Array.isArray(val)) {
              this.replacePartnerReceiptsFromRemote(val);
            } else {
              writeLocalJson(cfg.storageKey, val);
            }
            if (isUpdate) {
              extraKeys = this.runPostScopedListenerHealing(cfg.docId, true);
            }
          });
          if (!isUpdate && touchedKeys) {
            touchedKeys.push(cfg.storageKey);
          } else {
            emitCloudSyncApplied(Array.from(new Set([cfg.storageKey, ...extraKeys])));
            if (isUpdate) {
              this.emitState({
                lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              });
            }
          }
        };

        tasks.push(
          this.subscribeOnceAndContinue(
            doc(db, 'somiti_settings', cfg.docId),
            `somiti_settings/${cfg.docId}`,
            (snap) => {
              settingLoaded = true;
              applySettingSnap(snap, false);
            },
            (snap) => {
              settingLoaded = true;
              if (!this.isHydrated || snap.metadata.hasPendingWrites) return;
              applySettingSnap(snap, true);
            },
            {
              swallowFirstError: true,
              initialTimeoutMs: 22_000,
              opType: OperationType.GET,
              onSubsequentError: () => {
                // ignore if setting doc missing
              },
            }
          ).then(() => {
            if (!settingLoaded) {
              failedColsOut?.add(`somiti_settings/${cfg.docId}`);
            }
          })
        );
      }

      const applyBizLedgerSnap = (snap: any, isUpdate: boolean) => {
        if (!snap.exists() || !snap.data()?.payload) return;
        const updatedSubKeys: string[] = [];
        runWithRemoteSyncLock(() => {
          const payload = snap.data().payload;
          for (const sub of BUSINESS_SUB_KEYS) {
            if (Array.isArray(payload[sub.field])) {
              writeLocalJson(sub.storageKey, payload[sub.field]);
              updatedSubKeys.push(sub.storageKey);
            }
          }
        });
        if (updatedSubKeys.length > 0) {
          if (!isUpdate && touchedKeys) {
            touchedKeys.push(...updatedSubKeys);
          } else {
            emitCloudSyncApplied(updatedSubKeys);
            if (isUpdate) {
              this.emitState({
                lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              });
            }
          }
        }
      };

      tasks.push(
        this.subscribeOnceAndContinue(
          doc(db, 'somiti_settings', 'business_ledger'),
          'somiti_settings/business_ledger',
          (snap) => applyBizLedgerSnap(snap, false),
          (snap) => {
            if (!this.isHydrated || snap.metadata.hasPendingWrites) return;
            applyBizLedgerSnap(snap, true);
          },
          {
            swallowFirstError: true,
            opType: OperationType.GET,
            onSubsequentError: () => {
              // ignore if business_ledger missing
            },
          }
        )
      );
    }

    // Published notices real-time listener (single-pass initial + live)
    tasks.push(
      this.subscribeOnceAndContinue(
        query(collection(db, 'notices'), where('isPublished', '==', true)),
        'notices',
        (snap) => {
          const noticePayloads = snap.docs
            .map((d: any) => d.data()?.payload)
            .filter((p: any) => Boolean(p && p.id));
          noticePayloads.sort((a: any, b: any) => String(b.publishedDate || '').localeCompare(String(a.publishedDate || '')));
          runWithRemoteSyncLock(() => {
            writeLocalJson('bbl_notices_v1', noticePayloads);
          });
          if (touchedKeys) touchedKeys.push('bbl_notices_v1');
          else emitCloudSyncApplied(['bbl_notices_v1']);
        },
        (snap) => {
          if (!this.isHydrated || snap.docChanges().length === 0) return;
          const noticePayloads = snap.docs
            .map((d: any) => d.data()?.payload)
            .filter((p: any) => Boolean(p && p.id));
          noticePayloads.sort((a: any, b: any) => String(b.publishedDate || '').localeCompare(String(a.publishedDate || '')));
          runWithRemoteSyncLock(() => {
            writeLocalJson('bbl_notices_v1', noticePayloads);
          });
          emitCloudSyncApplied(['bbl_notices_v1']);

          for (const change of snap.docChanges()) {
            if (change.type === 'added' || change.type === 'modified') {
              const payload = change.doc.data()?.payload;
              if (payload && payload.status === 'PUBLISHED') {
                broadcastNotificationEvent({
                  id: `${payload.id}-${Date.now()}`,
                  kind: 'NOTICE',
                  title: payload.title || 'নতুন নোটিশ',
                  message: payload.content || '',
                  audience: payload.targetAudience || 'ALL',
                  targetRecipientIds: Array.isArray(payload.targetRecipientIds) ? payload.targetRecipientIds : undefined,
                  priority: payload.priority || 'NORMAL',
                });
              }
            }
          }
        },
        {
          swallowFirstError: true,
          onSubsequentError: (err) => console.warn('Scoped notices listener error:', err),
        }
      )
    );

    if (waitForInitial) {
      await Promise.allSettled(tasks);
    }
  }

  private attachScopedRealtimeListeners(
    scopeValue: string,
    isPasswordSession = false,
    isPartnerUser = false,
    actor?: { role: PortalActorRole; actorId: string }
  ) {
    void this.ensurePortalPolicyListener(false);
    this.setupScopedVisibilityListener(actor);
    void this.attachScopedLiveResources(scopeValue, isPasswordSession, isPartnerUser, {
      waitForInitial: false,
    });
  }

  public getPendingLocalSyncCount(): number {
    const knownMember = this.knownDocIds.get('member_requests') || new Set<string>();
    const knownPartner = this.knownDocIds.get('partner_records') || new Set<string>();
    let count = 0;

    const payReqs = readLocalJson<any[]>('bbl_somiti_payment_requests_v1', []);
    for (const r of payReqs) {
      if (r?.status === 'PENDING') {
        const docId = sanitizeDocId(`PAY_${r.id}`, 'PAY');
        if (!this.currentUser || !knownMember.has(docId)) count++;
      }
    }
    const profReqs = readLocalJson<any[]>('bbl_somiti_profile_requests_v1', []);
    for (const r of profReqs) {
      if (r?.status === 'PENDING') {
        const docId = sanitizeDocId(`PRF_${r.id}`, 'PRF');
        if (!this.currentUser || !knownMember.has(docId)) count++;
      }
    }
    const loanReqs = readLocalJson<any[]>('bbl_somiti_loan_requests_v1', []);
    for (const r of loanReqs) {
      if (r?.status === 'PENDING') {
        const docId = sanitizeDocId(`LON_${r.id}`, 'LON');
        if (!this.currentUser || !knownMember.has(docId)) count++;
      }
    }
    const admReqs = readLocalJson<any[]>('bbl_somiti_admission_requests_v1', []);
    for (const r of admReqs) {
      if (r?.status === 'PENDING') {
        const docId = sanitizeDocId(`ADM_${r.id}`, 'ADM');
        if (!this.currentUser || !knownMember.has(docId)) count++;
      }
    }

    const pendingKeys: Array<{ key: string; kind: string; statuses: string[] }> = [
      { key: 'bbl_partner_payments_v3', kind: 'PARTNER_REQUEST', statuses: ['PENDING', 'OPEN'] },
      { key: 'bbl_partner_profile_requests_v1', kind: 'PROFILE_REQUEST', statuses: ['PENDING', 'OPEN'] },
      { key: 'bbl_partner_support_tickets_v1', kind: 'SUPPORT_TICKET', statuses: ['PENDING', 'OPEN'] },
      { key: 'bbl_partner_withdrawals_v1', kind: 'WITHDRAWAL', statuses: ['PENDING', 'OPEN'] },
      { key: 'bbl_partner_applications_v1', kind: 'APPLICATION', statuses: ['PENDING', 'RESUBMITTED'] },
    ];
    for (const mapping of pendingKeys) {
      const items = readLocalJson<any[]>(mapping.key, []);
      if (!Array.isArray(items)) continue;
      items.forEach((item, idx) => {
        if (mapping.statuses.includes(item?.status)) {
          const rawId = item?.id || item?.certificateNumber || `${mapping.kind}_${idx}`;
          const docId = sanitizeDocId(`${mapping.kind}_${rawId}`, mapping.kind);
          if (!this.currentUser || !knownPartner.has(docId)) count++;
        }
      });
    }
    return count;
  }

  public async flushPendingScopedRequests(): Promise<{
    pushedCount: number;
    needsGoogleAuth: boolean;
    errors: string[];
  }> {
    const user = this.currentUser;
    if (!user || (!user.emailVerified && !this.isPortalPasswordSession)) {
      return { pushedCount: 0, needsGoogleAuth: true, errors: [] };
    }
    if (this.isCloudAdmin) {
      if (this.isWriteQuotaPaused()) {
        return {
          pushedCount: 0,
          needsGoogleAuth: false,
          errors: [this.formatCloudErrorMessage({ code: 'resource-exhausted' }, 'Quota exceeded')],
        };
      }
      try {
        await this.enqueuePushSpecificDomains(['member_requests', 'partner_records']);
        return { pushedCount: 1, needsGoogleAuth: false, errors: [] };
      } catch (err: any) {
        return {
          pushedCount: 0,
          needsGoogleAuth: false,
          errors: [this.formatCloudErrorMessage(err, 'ক্লাউড সিঙ্ক ব্যর্থ হয়েছে।')],
        };
      }
    }

    const run = this.scopedPushQueue.then(async () => {
      const memberRes = await this.pushScopedMemberRequests(user);
      const partnerRes = await this.pushScopedPartnerRequests(user);
      return {
        pushedCount: memberRes.pushedCount + partnerRes.pushedCount,
        errors: [...memberRes.errors, ...partnerRes.errors],
      };
    });
    this.scopedPushQueue = run.catch(() => undefined);
    const { pushedCount, errors } = await run;

    if (pushedCount > 0) {
      this.emitState({
        status: 'CONNECTED',
        lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        errorMessage: null,
      });
    }
    return { pushedCount, needsGoogleAuth: false, errors };
  }

  private async pushScopedMemberRequests(user: User): Promise<{ pushedCount: number; errors: string[] }> {
    if (this.isWriteQuotaPaused()) {
      return {
        pushedCount: 0,
        errors: [],
      };
    }
    const entries = this.buildMemberRequestDocs(user);
    const known = this.knownDocIds.get('member_requests') || new Set<string>();
    let pushedCount = 0;
    const errors: string[] = [];
    for (const entry of entries) {
      if (this.isWriteQuotaPaused()) break;
      if (!known.has(entry.docId) && entry.data.status === 'PENDING') {
        const writePayload = {
          ...entry.data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        try {
          await setDoc(doc(db, 'member_requests', entry.docId), writePayload);
          known.add(entry.docId);
          pushedCount++;
        } catch (err: any) {
          if (this.isQuotaExceededError(err)) {
            this.triggerQuotaCooldown(err);
            break;
          }
          if (this.isTransientStreamError(err)) {
            try {
              await this.recoverFirestoreStream();
              await setDoc(doc(db, 'member_requests', entry.docId), writePayload);
              known.add(entry.docId);
              pushedCount++;
              continue;
            } catch (retryErr: any) {
              if (this.isQuotaExceededError(retryErr)) {
                this.triggerQuotaCooldown(retryErr);
                break;
              }
            }
          }
          console.warn('Scoped member request sync queued locally:', err);
        }
      }
    }
    this.knownDocIds.set('member_requests', known);
    return { pushedCount, errors };
  }

  private async pushScopedPartnerRequests(user: User): Promise<{ pushedCount: number; errors: string[] }> {
    if (this.isWriteQuotaPaused()) {
      return {
        pushedCount: 0,
        errors: [],
      };
    }
    const entries = this.buildPartnerRecordDocs(user).filter(
      (e) =>
        ['PARTNER_REQUEST', 'PROFILE_REQUEST', 'SUPPORT_TICKET', 'WITHDRAWAL', 'APPLICATION'].includes(
          e.data.recordKind
        ) &&
        ['PENDING', 'OPEN', 'RESUBMITTED', 'SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'].includes(
          e.data.status
        )
    );
    const known = this.knownDocIds.get('partner_records') || new Set<string>();
    let pushedCount = 0;
    const errors: string[] = [];
    for (const entry of entries) {
      if (this.isWriteQuotaPaused()) break;
      if (!known.has(entry.docId)) {
        const writePayload = {
          ...entry.data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        try {
          await setDoc(doc(db, 'partner_records', entry.docId), writePayload);
          known.add(entry.docId);
          pushedCount++;
        } catch (err: any) {
          if (this.isQuotaExceededError(err)) {
            this.triggerQuotaCooldown(err);
            break;
          }
          if (this.isTransientStreamError(err)) {
            try {
              await this.recoverFirestoreStream();
              await setDoc(doc(db, 'partner_records', entry.docId), writePayload);
              known.add(entry.docId);
              pushedCount++;
              continue;
            } catch (retryErr: any) {
              if (this.isQuotaExceededError(retryErr)) {
                this.triggerQuotaCooldown(retryErr);
                break;
              }
              errors.push(retryErr?.message || retryErr?.code || 'Retry failed');
            }
          } else {
            errors.push(err?.message || err?.code || 'Request upload failed');
          }
          console.warn('Scoped partner request sync queued locally:', entry.docId, err);
        }
      }
    }
    this.knownDocIds.set('partner_records', known);
    return { pushedCount, errors };
  }

  private buildSettingDocPayload(
    cfg: (typeof SETTINGS_DOC_MAP)[number],
    localVal: any,
    user: User,
    partnerEmails: string[]
  ): Record<string, any> {
    const sanitizedPayload = sanitizePayloadForFirestore(localVal);
    const normalizedPayload = cfg.isArray
      ? { items: sanitizedPayload }
      : sanitizedPayload && typeof sanitizedPayload === 'object' && !Array.isArray(sanitizedPayload)
        ? sanitizedPayload
        : { value: sanitizedPayload };
    const docPayload: Record<string, any> = {
      id: cfg.docId,
      category: cfg.category,
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(),
      payload: normalizedPayload,
      updatedBy: clampString(user.email || user.uid, 120),
    };
    if (PARTNER_SHARED_SETTING_IDS.has(cfg.docId)) {
      docPayload.partnerScope = 'PARTNER_VIEW';
      docPayload.partnerEmails = partnerEmails;
    }
    return docPayload;
  }

  private computeSettingHash(docPayload: Record<string, any>): string {
    try {
      const safe = enforceDocSizeBudget({
        id: docPayload.id,
        category: docPayload.category,
        authorizedEmails: docPayload.authorizedEmails,
        partnerScope: docPayload.partnerScope || null,
        partnerEmails: docPayload.partnerEmails || null,
        payload: docPayload.payload,
      });
      return stableStringify(safe);
    } catch {
      return `${Date.now()}_${Math.random()}`;
    }
  }

  private computeCanonicalDocHash(docData: Record<string, any>): string {
    try {
      const { createdAt: _c, updatedAt: _u, ownerUid: _o, updatedBy: _b, ...rest } = docData || {};
      const normalized: Record<string, any> = { ...rest };
      if (Array.isArray(normalized.authorizedEmails)) {
        normalized.authorizedEmails = Array.from(
          new Set(normalized.authorizedEmails.map((e: any) => String(e || '').trim().toLowerCase()).filter(Boolean))
        ).sort();
      }
      if (Array.isArray(normalized.partnerEmails)) {
        normalized.partnerEmails = Array.from(
          new Set(normalized.partnerEmails.map((e: any) => String(e || '').trim().toLowerCase()).filter(Boolean))
        ).sort();
      }
      return stableStringify(enforceDocSizeBudget(normalized));
    } catch {
      return `${Date.now()}_${Math.random()}`;
    }
  }

  private async syncSettingsInitial(user: User) {
    const applySettingsLiveUpdate = (docs: any[]): string[] => {
      const keys: string[] = [];
      const partnerEmails = this.getAllPartnerEmailsList();
      for (const d of docs) {
        const cfg = SETTINGS_DOC_MAP.find((c) => c.docId === d.id);
        if (cfg && d.payload) {
          let val = cfg.isArray ? d.payload.items ?? [] : d.payload;
          if (cfg.docId === 'portal_usage_policy') {
            val = normalizePortalUsagePolicy(val);
          }
          if (cfg.docId === 'partner_receipts_ledger' && Array.isArray(val)) {
            val = this.getDirtySettingIds().has('partner_receipts_ledger')
              ? this.mergeAndPersistPartnerReceipts(val)
              : this.replacePartnerReceiptsFromRemote(val);
          } else if (cfg.docId === 'receipt_serial_guard') {
            val = mergeReceiptSerialGuards(
              readReceiptSerialGuard(),
              val,
              collectActivePartnerReceiptNumbersFromLocal()
            );
            writeReceiptSerialGuard(val, { skipEmit: true });
          } else {
            writeLocalJson(cfg.storageKey, val);
          }
          if (cfg.docId === 'portal_usage_policy') {
            this.emitPortalUsageUpdated();
          }
          keys.push(cfg.storageKey);
          const seededPayload = this.buildSettingDocPayload(cfg, val, user, partnerEmails);
          this.lastPushedDocHashes.set(`somiti_settings/${cfg.docId}`, this.computeSettingHash(seededPayload));
          if (cfg.docId === 'somiti_constitution') {
            void fetch('/api/constitution', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                d.payload?.cleared || !d.payload?.contentText ? { clear: true } : d.payload
              ),
            }).catch(() => undefined);
          }
        } else if (d.id === 'business_ledger' && d.payload) {
          for (const sub of BUSINESS_SUB_KEYS) {
            if (Array.isArray(d.payload[sub.field])) {
              writeLocalJson(sub.storageKey, d.payload[sub.field]);
              keys.push(sub.storageKey);
            }
          }
          const bizSeedPayload = this.buildBusinessLedgerPayload();
          this.lastPushedDocHashes.set(
            'somiti_settings/business_ledger',
            this.computeSettingHash({
              id: 'business_ledger',
              category: 'FINANCIAL_STATE',
              authorizedEmails: this.getAllowedEmailsList(),
              partnerScope: 'PARTNER_VIEW',
              partnerEmails,
              payload: bizSeedPayload.payload,
            })
          );
        } else if (d.id === 'system_migrations' && d.payload) {
          this.cachedSystemMigrationsPayload = d.payload;
          this.cachedSystemMigrationsLoaded = true;
        }
      }
      return keys;
    };

    const handleSettingsInitialSnap = async (snap: any) => {
      const snapDocs: Array<{ id: string; data: any }> = snap.docs.map((d: any) => ({
        id: String(d.id),
        data: d.data(),
      }));
      this.trackKnownIds('somiti_settings', snapDocs.map((d) => d.id));

      const byId = new Map<string, any>(snapDocs.map((d) => [d.id, d.data]));
      const migDoc = byId.get('system_migrations');
      this.cachedSystemMigrationsPayload = migDoc?.payload ? { ...migDoc.payload } : null;
      this.cachedSystemMigrationsLoaded = true;
      const updatedKeys: string[] = [];
      const dirtySettingIds = this.getDirtySettingIds();
      const isSettingsDomainDirty = this.getDirtyDomains().has('somiti_settings');
      const isBizLedgerDirty = this.getDirtyDomains().has('somiti_settings_biz');

      const partnerEmails = this.getAllPartnerEmailsList();
      for (const cfg of SETTINGS_DOC_MAP) {
        const cloudDoc = byId.get(cfg.docId);
        const isPartnerShared = PARTNER_SHARED_SETTING_IDS.has(cfg.docId);
        const localVal = readLocalJson<any>(cfg.storageKey, null);
        const hasNonEmptyLocal = localVal !== null && (!Array.isArray(localVal) || localVal.length > 0);
        const isDirtyThisSetting =
          dirtySettingIds.has(cfg.docId) || (isSettingsDomainDirty && dirtySettingIds.size === 0 && hasNonEmptyLocal);

        if (cloudDoc && cloudDoc.payload) {
          const cloudVal = cfg.isArray ? cloudDoc.payload.items ?? [] : cloudDoc.payload;
          const cloudSeedPayload = this.buildSettingDocPayload(cfg, cloudVal, user, partnerEmails);
          cloudSeedPayload.authorizedEmails = Array.isArray(cloudDoc.authorizedEmails)
            ? cloudDoc.authorizedEmails
            : cloudSeedPayload.authorizedEmails;
          if (isPartnerShared) {
            cloudSeedPayload.partnerEmails = Array.isArray(cloudDoc.partnerEmails)
              ? cloudDoc.partnerEmails
              : partnerEmails;
          }
          this.lastPushedDocHashes.set(`somiti_settings/${cfg.docId}`, this.computeSettingHash(cloudSeedPayload));
        }

        if (isDirtyThisSetting && localVal !== null) {
          const docPayload = this.buildSettingDocPayload(cfg, localVal, user, partnerEmails);
          const hash = this.computeSettingHash(docPayload);
          const cloudHash = this.lastPushedDocHashes.get(`somiti_settings/${cfg.docId}`);
          if (cloudDoc && cloudHash === hash) {
            this.clearSettingIdDirty(cfg.docId);
            continue;
          }
          // Defer actual write to background post-hydration flush so initial sync finishes immediately.
          this.markSettingIdDirty(cfg.docId);
          this.markDomainDirty('somiti_settings');
        } else if (cloudDoc && cloudDoc.payload) {
          let val = cfg.isArray ? cloudDoc.payload.items ?? [] : cloudDoc.payload;
          if (cfg.docId === 'portal_usage_policy') {
            val = normalizePortalUsagePolicy(val);
          }
          runWithRemoteSyncLock(() => {
            if (cfg.docId === 'partner_receipts_ledger' && Array.isArray(val)) {
              val = this.replacePartnerReceiptsFromRemote(val);
            } else if (cfg.docId === 'receipt_serial_guard') {
              val = mergeReceiptSerialGuards(
                readReceiptSerialGuard(),
                val,
                collectActivePartnerReceiptNumbersFromLocal()
              );
              writeReceiptSerialGuard(val, { skipEmit: true });
            } else {
              writeLocalJson(cfg.storageKey, val);
            }
          });
          if (cfg.docId === 'portal_usage_policy') {
            this.emitPortalUsageUpdated();
          }
          updatedKeys.push(cfg.storageKey);

          // Seed hash cache from pulled cloud state so unchanged settings are never rewritten
          const seededPayload = this.buildSettingDocPayload(cfg, val, user, partnerEmails);
          this.lastPushedDocHashes.set(`somiti_settings/${cfg.docId}`, this.computeSettingHash(seededPayload));

          if (cfg.docId === 'somiti_constitution') {
            void fetch('/api/constitution', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                cloudDoc.payload?.cleared || !cloudDoc.payload?.contentText
                  ? { clear: true }
                  : cloudDoc.payload
              ),
            }).catch(() => undefined);
          }
          if (
            isPartnerShared &&
            (cloudDoc.partnerScope !== 'PARTNER_VIEW' ||
              (partnerEmails.length > 0 && !sameStringArrayUnordered(cloudDoc.partnerEmails, partnerEmails)))
          ) {
            const prev = this.backfillTargets.get('somiti_settings') || [];
            prev.push(cfg.docId);
            this.backfillTargets.set('somiti_settings', prev);
          }
        } else if (hasNonEmptyLocal && !this.isWriteQuotaPaused()) {
          // Defer missing setting upload to background post-hydration flush.
          this.markSettingIdDirty(cfg.docId);
          this.markDomainDirty('somiti_settings');
        }
      }

      if (this.getDirtySettingIds().size === 0 && !this.isWriteQuotaPaused()) {
        this.clearDomainDirty('somiti_settings');
      }

      // Business sub-ledger doc
      const bizDoc = byId.get('business_ledger');
      if (isBizLedgerDirty && !this.isWriteQuotaPaused()) {
        // Keep dirty so background post-hydration flush uploads it without stalling initial sync.
        this.markDomainDirty('somiti_settings_biz');
      } else if (bizDoc && bizDoc.payload) {
        runWithRemoteSyncLock(() => {
          for (const sub of BUSINESS_SUB_KEYS) {
            if (Array.isArray(bizDoc.payload[sub.field])) {
              writeLocalJson(sub.storageKey, bizDoc.payload[sub.field]);
              updatedKeys.push(sub.storageKey);
            }
          }
        });
        const bizSeedPayload = this.buildBusinessLedgerPayload();
        this.lastPushedDocHashes.set(
          'somiti_settings/business_ledger',
          this.computeSettingHash({
            id: 'business_ledger',
            category: 'FINANCIAL_STATE',
            authorizedEmails: this.getAllowedEmailsList(),
            partnerScope: 'PARTNER_VIEW',
            partnerEmails,
            payload: bizSeedPayload.payload,
          })
        );
        if (
          bizDoc.partnerScope !== 'PARTNER_VIEW' ||
          (partnerEmails.length > 0 && !sameStringArrayUnordered(bizDoc.partnerEmails, partnerEmails))
        ) {
          const prev = this.backfillTargets.get('somiti_settings') || [];
          prev.push('business_ledger');
          this.backfillTargets.set('somiti_settings', prev);
        }
      } else if (!this.isWriteQuotaPaused() && this.buildBusinessLedgerPayload().hasAny) {
        this.markDomainDirty('somiti_settings_biz');
      }

      if (updatedKeys.length > 0) {
        emitCloudSyncApplied(updatedKeys);
      }
    };

    const handleSettingsLiveUpdate = (snapshot: any) => {
      this.trackKnownIds('somiti_settings', snapshot.docs.map((d: any) => d.id));
      if (!this.isHydrated || snapshot.metadata.hasPendingWrites || snapshot.docChanges().length === 0) {
        return;
      }
      if (this.hasUnsyncedLocalChanges('somiti_settings')) return;
      const changedDocs = snapshot
        .docChanges()
        .filter((c: any) => c.type !== 'removed')
        .map((c: any) => c.doc.data());
      if (changedDocs.length === 0) return;
      let keys: string[] = [];
      runWithRemoteSyncLock(() => {
        keys = applySettingsLiveUpdate(changedDocs);
      });
      if (keys.length > 0) {
        emitCloudSyncApplied(keys);
      }
      if (!this.isWriteQuotaPaused() && this.failedDomains.size === 0 && this.getDirtyDomains().size === 0 && this.pendingDomains.size === 0) {
        this.emitState({
          status: 'CONNECTED',
          lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
      }
    };

    try {
      await this.subscribeOnceAndContinue(
        collection(db, 'somiti_settings'),
        'somiti_settings',
        handleSettingsInitialSnap,
        handleSettingsLiveUpdate,
        {
          onSubsequentError: (error) => {
            this.handleAdminListenerError('somiti_settings', error);
          },
        }
      );
    } catch (err: any) {
      if (!this.isTransientStreamError(err) || this.isQuotaExceededError(err)) {
        throw err;
      }
      const errCode = String(err?.code || '').toLowerCase();
      // Skip a second 10s+ listener wait after deadline-exceeded — fall straight back to a single getDocs call.
      if (errCode !== 'deadline-exceeded') {
        await this.recoverFirestoreStream();
        try {
          await this.subscribeOnceAndContinue(
            collection(db, 'somiti_settings'),
            'somiti_settings',
            handleSettingsInitialSnap,
            handleSettingsLiveUpdate,
            {
              initialTimeoutMs: 8_000,
              onSubsequentError: (error) => {
                this.handleAdminListenerError('somiti_settings', error);
              },
            }
          );
          return;
        } catch (retryErr: any) {
          if (!this.isTransientStreamError(retryErr) || this.isQuotaExceededError(retryErr)) {
            throw retryErr;
          }
        }
      }
      const snap = await this.withOpTimeout(getDocs(collection(db, 'somiti_settings')), 8_000, 'somiti_settings_fallback');
      await handleSettingsInitialSnap(snap);
    }
  }

  private buildBusinessLedgerPayload(): { payload: Record<string, any>; hasAny: boolean } {
    const payload: Record<string, any> = {};
    let hasAny = false;
    for (const sub of BUSINESS_SUB_KEYS) {
      const arr = readLocalJson<any[]>(sub.storageKey, []);
      if (arr.length > 0) hasAny = true;
      payload[sub.field] = sanitizePayloadForFirestore(arr);
    }
    return { payload, hasAny };
  }

  private async pushBusinessLedgerSetting(user: User) {
    if (this.isWriteQuotaPaused()) return;
    const { payload, hasAny } = this.buildBusinessLedgerPayload();
    const cloudDocExists = this.knownDocIds.get('somiti_settings')?.has('business_ledger') ?? false;
    if (!hasAny && !cloudDocExists) return;

    const docData = {
      id: 'business_ledger',
      category: 'FINANCIAL_STATE',
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(),
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
      payload,
      updatedBy: clampString(user.email || user.uid, 120),
    };
    const hash = this.computeSettingHash(docData);
    if (cloudDocExists && this.lastPushedDocHashes.get('somiti_settings/business_ledger') === hash) {
      return;
    }
    await this.upsertDoc(
      'somiti_settings',
      'business_ledger',
      docData,
      ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
    );
    this.lastPushedDocHashes.set('somiti_settings/business_ledger', hash);
  }

  private handleAdminListenerError(colName: string, error: any) {
    if (this.isQuotaExceededError(error)) {
      this.triggerQuotaCooldown(error);
      return;
    }
    if (this.isTransientStreamError(error)) {
      void this.recoverFirestoreStream();
      if (!this.isHydrated || this.isOfflineSyncError(error)) {
        this.emitState({
          status: 'ERROR',
          errorMessage: this.formatCloudErrorMessage(error, 'ক্লাউড ডাটাবেস সংযোগ সাময়িকভাবে বিচ্ছিন্ন হয়েছে।'),
        });
      }
      return;
    }
    try {
      handleFirestoreError(error, OperationType.GET, colName);
    } catch (wrappedErr: any) {
      this.emitState({
        status: 'ERROR',
        errorMessage: this.formatCloudErrorMessage(wrappedErr, 'ক্লাউড ডাটাবেস অনুমতি বা সিঙ্ক ত্রুটি।'),
      });
    }
  }

  private async syncCollectionInitial(
    colName: string,
    _user: User,
    applyRemoteToLocal: (docs: any[]) => string[],
    buildLocalEntries: () => Array<{ docId: string; data: any }>,
    options?: {
      enableLiveListener?: boolean;
      applyLiveRemote?: (docs: any[]) => string[];
      initialTimeoutMs?: number;
      fallbackTimeoutMs?: number;
    }
  ) {
    const enableLive = options?.enableLiveListener ?? true;
    const applyLive = options?.applyLiveRemote || applyRemoteToLocal;
    const initialTimeoutMs = options?.initialTimeoutMs ?? 12_000;
    const fallbackTimeoutMs = options?.fallbackTimeoutMs ?? 12_000;

    const handleInitialDocs = async (snapDocs: Array<{ id: string; data: any }>) => {

    // Always seed canonical hashes from cloud docs upfront so dirty reloads only rewrite changed docs
    for (const item of snapDocs) {
      try {
        this.lastPushedDocHashes.set(`${colName}/${item.id}`, this.computeCanonicalDocHash(item.data || {}));
      } catch {}
    }

    const collectBackfills = (
      localEntriesForUid: Array<{ docId: string; data: any }>
    ) => {
      if (snapDocs.length === 0) return;

      if (['members', 'loans', 'member_receipts', 'partners', 'partner_records', 'businesses', 'transactions'].includes(colName)) {
        const partnerEmails = this.getAllPartnerEmailsList();
        const needsIds: string[] = [];
        for (const item of snapDocs) {
          if (colName === 'partner_records' && !PARTNER_SHARED_RECORD_KINDS.has(item.data?.recordKind)) {
            continue;
          }
          const scopeOk = item.data?.partnerScope === 'PARTNER_VIEW';
          const emailsOk =
            partnerEmails.length === 0 || sameStringArrayUnordered(item.data?.partnerEmails, partnerEmails);
          if (!scopeOk || !emailsOk) {
            needsIds.push(item.id);
          }
        }
        if (needsIds.length > 0) {
          const prev = this.backfillTargets.get(colName) || [];
          this.backfillTargets.set(colName, Array.from(new Set([...prev, ...needsIds])));
        }
      }

      if (['members', 'loans', 'member_receipts', 'member_requests', 'partners', 'partner_records'].includes(colName)) {
        const expectedUidByDocId = new Map<string, string>();
        for (const entry of localEntriesForUid) {
          const expectedUid = String(entry.data?.portalUid || '').trim();
          if (expectedUid) {
            expectedUidByDocId.set(entry.docId, expectedUid);
          }
        }
        const memberUidFallbackMap =
          colName === 'loans' || colName === 'member_receipts' || colName === 'member_requests'
            ? this.getMemberPortalUidMap()
            : null;
        const missingUidMap = new Map<string, string>(
          this.portalUidBackfillTargets.get(colName) || []
        );
        for (const item of snapDocs) {
          let expectedUid = expectedUidByDocId.get(item.id);
          if (
            !expectedUid &&
            memberUidFallbackMap &&
            item.data?.memberId &&
            !(colName === 'member_requests' && item.data?.submittedByPartnerId)
          ) {
            expectedUid = memberUidFallbackMap.get(sanitizeDocId(item.data.memberId, 'M'));
          }
          if (expectedUid && String(item.data?.portalUid || '').trim() !== expectedUid) {
            missingUidMap.set(item.id, expectedUid);
          }
        }
        if (missingUidMap.size > 0) {
          this.portalUidBackfillTargets.set(colName, missingUidMap);
        }
      }
    };

    const isDirty = this.getDirtyDomains().has(colName);
    const wasHydrated = this.wasAdminPreviouslyHydrated(_user.uid);

    if (isDirty) {
      const localEntries = buildLocalEntries();
      if (localEntries.length > 0 || (wasHydrated && getDeletedDocTombstones(colName).size > 0)) {
        if (this.isWriteQuotaPaused()) {
          this.scheduleQuotaRecoveryFlush();
          return;
        }
        if (wasHydrated || snapDocs.length === 0) {
          // Device was already hydrated prior to local changes (or cloud is empty): keep dirty for background upload.
          // For protected core collections, immediately merge non-tombstoned cloud docs so nothing gets hidden locally.
          if (PROTECTED_NO_AUTO_DELETE_COLLECTIONS.has(colName) && snapDocs.length > 0) {
            const localIds = new Set(localEntries.map((e) => e.docId));
            const deletedTombstones = getDeletedDocTombstones(colName);
            const missingCloudDocs = snapDocs.filter(
              (d) => !localIds.has(d.id) && !deletedTombstones.has(d.id)
            );
            if (missingCloudDocs.length > 0) {
              const mergedDocs = [
                ...localEntries.map((e) => e.data),
                ...missingCloudDocs.map((d) => d.data),
              ];
              let keys: string[] = [];
              runWithRemoteSyncLock(() => {
                keys = applyRemoteToLocal(mergedDocs);
              });
              if (keys.length > 0) emitCloudSyncApplied(keys);
            }
          }
          collectBackfills(buildLocalEntries());
          this.markDomainDirty(colName);
          return;
        } else {
          // Pre-login/fresh device had dirty local additions alongside populated cloud:
          // merge cloud + local immediately and let the background flush push local changes without stalling boot.
          const localById = new Map(localEntries.map((e) => [e.docId, e.data]));
          const deletedTombstones = getDeletedDocTombstones(colName);
          const mergedDocs = [
            ...snapDocs
              .filter((d) => !localById.has(d.id) && !deletedTombstones.has(d.id))
              .map((d) => d.data),
            ...localEntries.map((e) => e.data),
          ];
          let keys: string[] = [];
          runWithRemoteSyncLock(() => {
            keys = applyRemoteToLocal(mergedDocs);
          });
          if (keys.length > 0) emitCloudSyncApplied(keys);
          collectBackfills(buildLocalEntries());
          this.markDomainDirty(colName);
          return;
        }
      }
    }

    if (snapDocs.length > 0) {
      const docs = snapDocs.map((d) => d.data);
      let keys: string[] = [];
      runWithRemoteSyncLock(() => {
        keys = applyRemoteToLocal(docs);
      });
      if (keys.length > 0) {
        emitCloudSyncApplied(keys);
      }

      // Zero-extra-read automatic drift check using already-fetched partner_records docs
      if (colName === 'partner_records') {
        const driftReport = this.computePartnerDepositParityReport(snapDocs);
        const hasDrift =
          driftReport.diffAmount !== 0 ||
          driftReport.onlyLocalSamples.length > 0 ||
          driftReport.onlyCloudSamples.length > 0;
        this.emitState({ autoDriftAlert: hasDrift ? driftReport : null });
      }

      // Canonical hashes were already seeded from cloud snapDocs above (avoid duplicate full re-hash).
      collectBackfills(
        ['members', 'loans', 'member_receipts', 'member_requests', 'partners', 'partner_records'].includes(colName)
          ? buildLocalEntries()
          : []
      );
    } else {
      const localEntries = buildLocalEntries();
      if (localEntries.length > 0) {
        // Defer initial backfill upload to background flush after hydration completes.
        this.markDomainDirty(colName);
      } else {
        this.clearDomainDirty(colName);
        if (colName === 'partner_records') {
          this.emitState({ autoDriftAlert: null });
        }
      }
    }
    };

    if (!enableLive) {
      let snapDocs: Array<{ id: string; data: any }> = [];
      try {
        const snap = await this.withOpTimeout(getDocs(collection(db, colName)), fallbackTimeoutMs, `${colName}_getDocs`);
        snapDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
        this.trackKnownIds(colName, snapDocs.map((d) => d.id));
      } catch (err) {
        if (this.isQuotaExceededError(err)) {
          this.triggerQuotaCooldown(err);
          throw err;
        }
        if (this.isTransientStreamError(err)) {
          await this.recoverFirestoreStream();
          throw err;
        }
        handleFirestoreError(err, OperationType.LIST, colName);
      }
      await handleInitialDocs(snapDocs);
      return;
    }

    const handleLiveUpdate = (snapshot: any) => {
      const prevKnown = new Set(this.knownDocIds.get(colName) || []);
      const currentIds = snapshot.docs.map((d: any) => d.id);
      if (!snapshot.metadata.hasPendingWrites) {
        this.trackKnownIds(colName, currentIds);
      }
      if (!this.isHydrated || snapshot.metadata.hasPendingWrites || snapshot.docChanges().length === 0) {
        return;
      }

      const skipRemoteOverwrite = this.hasUnsyncedLocalChanges(colName);
      if (!skipRemoteOverwrite) {
        const docs = snapshot.docs.map((d: any) => d.data());
        let keys: string[] = [];
        runWithRemoteSyncLock(() => {
          keys = applyLive(docs);
        });
        if (keys.length > 0) {
          emitCloudSyncApplied(keys);
        }
        // Only re-hash changed docs instead of re-hashing the entire collection on every snapshot
        for (const change of snapshot.docChanges()) {
          if (change.type === 'removed') {
            this.lastPushedDocHashes.delete(`${colName}/${change.doc.id}`);
          } else {
            try {
              this.lastPushedDocHashes.set(
                `${colName}/${change.doc.id}`,
                this.computeCanonicalDocHash(change.doc.data() || {})
              );
            } catch {}
          }
        }
      } else if (colName === 'partner_records' || colName === 'member_requests') {
        // Even while local edits are queued, ALWAYS merge newly arrived remote incoming requests
        // so Admin never misses a deposit/withdrawal/loan/profile request from any portal user.
        const touched: string[] = [];
        runWithRemoteSyncLock(() => {
          if (colName === 'partner_records') {
            const kindKeyMap: Record<string, string> = {
              PARTNER_REQUEST: 'bbl_partner_payments_v3',
              PROFILE_REQUEST: 'bbl_partner_profile_requests_v1',
              SUPPORT_TICKET: 'bbl_partner_support_tickets_v1',
              WITHDRAWAL: 'bbl_partner_withdrawals_v1',
              APPLICATION: 'bbl_partner_applications_v1',
            };
            const byKeyAdditions = new Map<string, any[]>();
            for (const snapDoc of snapshot.docs) {
              if (prevKnown.has(snapDoc.id)) continue;
              const d = snapDoc.data();
              const targetKey = kindKeyMap[String(d?.recordKind || '')];
              if (!targetKey || !d?.payload) continue;
              if (!['PENDING', 'OPEN', 'RESUBMITTED', 'SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'].includes(d?.status)) continue;
              const list = byKeyAdditions.get(targetKey) || [];
              list.push(d.payload);
              byKeyAdditions.set(targetKey, list);
            }
            for (const [storageKey, additions] of byKeyAdditions.entries()) {
              const cur = readLocalJson<any[]>(storageKey, []);
              const seen = new Set(cur.map((x) => String(x?.id || '')).filter(Boolean));
              const newOnes = additions.filter((a) => a?.id && !seen.has(String(a.id)));
              if (newOnes.length > 0) {
                persistLedgerJsonLocalAndIdb(storageKey, [...newOnes, ...cur], { skipEmit: true });
                touched.push(storageKey);
              }
            }
          } else {
            const kindKeyMap: Record<string, string> = {
              PAYMENT: 'bbl_somiti_payment_requests_v1',
              PROFILE: 'bbl_somiti_profile_requests_v1',
              LOAN: 'bbl_somiti_loan_requests_v1',
              ADMISSION: 'bbl_somiti_admission_requests_v1',
            };
            const byKeyAdditions = new Map<string, any[]>();
            for (const snapDoc of snapshot.docs) {
              if (prevKnown.has(snapDoc.id)) continue;
              const d = snapDoc.data();
              const targetKey = kindKeyMap[String(d?.requestKind || '')];
              if (!targetKey || !d?.payload || d?.status !== 'PENDING') continue;
              const list = byKeyAdditions.get(targetKey) || [];
              list.push(d.payload);
              byKeyAdditions.set(targetKey, list);
            }
            for (const [storageKey, additions] of byKeyAdditions.entries()) {
              const cur = readLocalJson<any[]>(storageKey, []);
              const seen = new Set(cur.map((x) => String(x?.id || '')).filter(Boolean));
              const newOnes = additions.filter((a) => a?.id && !seen.has(String(a.id)));
              if (newOnes.length > 0) {
                writeLocalJson(storageKey, [...newOnes, ...cur]);
                touched.push(storageKey);
              }
            }
          }
        });
        if (touched.length > 0) {
          emitCloudSyncApplied(touched);
        }
      }

      // Alert Admin live when a new remote Partner or Member request arrives
      if (colName === 'partner_records') {
        for (const snapDoc of snapshot.docs) {
          if (!prevKnown.has(snapDoc.id)) {
            const d = snapDoc.data();
            if (
              ['PARTNER_REQUEST', 'WITHDRAWAL', 'PROFILE_REQUEST', 'SUPPORT_TICKET', 'APPLICATION'].includes(d?.recordKind) &&
              ['PENDING', 'OPEN', 'RESUBMITTED'].includes(d?.status)
            ) {
              const pName = d?.payload?.fullNameBn || d?.payload?.partnerName || d?.partnerId || 'পার্টনার';
              const actorName = d?.payload?.submittedByPartnerName;
              const amt = toSafeNumber(d?.payload?.requestedAmount ?? d?.payload?.proposedTotalInvestment ?? d?.amount ?? 0);
              const title =
                d?.recordKind === 'APPLICATION'
                  ? `নতুন পার্টনার ভর্তি রিকোয়েস্ট: ${pName}`
                  : `নতুন পার্টনার রিকোয়েস্ট: ${pName}`;
              const actorSuffix = actorName ? ` (প্রেরক: ${actorName})` : '';
              broadcastNotificationEvent({
                id: snapDoc.id,
                kind: 'PARTNER_REQUEST',
                title,
                message:
                  amt > 0
                    ? `৳ ${amt.toLocaleString()} অনুরোধ এসেছে${actorSuffix} — যাচাই ও অনুমোদন করুন।`
                    : `একটি নতুন অনুরোধ অনুমোদন কেন্দ্রে এসেছে${actorSuffix}।`,
                audience: 'STAFF',
                priority: 'HIGH',
              });
            }
          }
        }
      } else if (colName === 'member_requests') {
        for (const snapDoc of snapshot.docs) {
          if (!prevKnown.has(snapDoc.id)) {
            const d = snapDoc.data();
            if (d?.status === 'PENDING') {
              const mName = d?.payload?.fullNameBn || d?.payload?.memberName || d?.memberId || 'সদস্য';
              const actorName = d?.payload?.submittedByPartnerName;
              const actorSuffix = actorName ? ` (প্রেরক: ${actorName})` : '';
              const amt = toSafeNumber(d?.payload?.requestedAmount ?? d?.payload?.requestedInitialLoanAmount ?? d?.amount ?? 0);
              const kindLabel =
                d?.requestKind === 'ADMISSION'
                  ? `নতুন সদস্য ভর্তি রিকোয়েস্ট এসেছে${actorSuffix} — যাচাই ও অনুমোদন করুন।`
                  : d?.requestKind === 'LOAN'
                  ? `৳ ${amt.toLocaleString()} ঋণ আবেদনের অনুরোধ এসেছে${actorSuffix} — যাচাই ও একসেপ্ট করুন।`
                  : amt > 0
                  ? `৳ ${amt.toLocaleString()} পেমেন্ট অনুরোধ এসেছে${actorSuffix} — যাচাই করুন।`
                  : `একটি নতুন প্রোফাইল/তথ্য সংশোধন অনুরোধ এসেছে${actorSuffix}।`;
              broadcastNotificationEvent({
                id: snapDoc.id,
                kind: 'MEMBER_REQUEST',
                title: d?.requestKind === 'ADMISSION' ? `নতুন সদস্য ভর্তি: ${mName}` : `নতুন সদস্য রিকোয়েস্ট: ${mName}`,
                message: kindLabel,
                audience: 'STAFF',
                priority: 'HIGH',
              });
            }
          }
        }
      }

      if (skipRemoteOverwrite) {
        return;
      }

      if (!this.isWriteQuotaPaused() && this.failedDomains.size === 0 && this.getDirtyDomains().size === 0 && this.pendingDomains.size === 0) {
        this.emitState({
          status: 'CONNECTED',
          lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
      }
    };

    const handleFirstSnap = async (snap: any) => {
      const snapDocs = snap.docs.map((d: any) => ({ id: d.id, data: d.data() }));
      this.trackKnownIds(colName, snapDocs.map((d: any) => d.id));
      await handleInitialDocs(snapDocs);
    };

    try {
      await this.subscribeOnceAndContinue(
        collection(db, colName),
        colName,
        handleFirstSnap,
        handleLiveUpdate,
        {
          initialTimeoutMs,
          onSubsequentError: (error) => {
            this.handleAdminListenerError(colName, error);
          },
        }
      );
    } catch (err: any) {
      if (!this.isTransientStreamError(err) || this.isQuotaExceededError(err)) {
        throw err;
      }
      const errCode = String(err?.code || '').toLowerCase();
      // Skip a second 10s+ listener wait after deadline-exceeded — fall straight back to a single getDocs call.
      if (errCode !== 'deadline-exceeded') {
        await this.recoverFirestoreStream();
        try {
          await this.subscribeOnceAndContinue(
            collection(db, colName),
            colName,
            handleFirstSnap,
            handleLiveUpdate,
            {
              initialTimeoutMs: Math.max(8_000, Math.min(12_000, initialTimeoutMs)),
              onSubsequentError: (error) => {
                this.handleAdminListenerError(colName, error);
              },
            }
          );
          return;
        } catch (retryErr: any) {
          if (!this.isTransientStreamError(retryErr) || this.isQuotaExceededError(retryErr)) {
            throw retryErr;
          }
        }
      }
      const snap = await this.withOpTimeout(getDocs(collection(db, colName)), fallbackTimeoutMs, `${colName}_fallback`);
      await handleFirstSnap(snap);
    }
  }

  private seedCollectionHashes(
    colName: string,
    entries: Array<{ docId: string; data: any }>
  ) {
    for (const entry of entries) {
      try {
        this.lastPushedDocHashes.set(`${colName}/${entry.docId}`, this.computeCanonicalDocHash(entry.data));
      } catch {}
    }
  }

  public async pushAllLocalToCloud(): Promise<{ success: boolean; message: string }> {
    const user = this.currentUser;
    if (!user || !this.isCloudAdmin) {
      return { success: false, message: 'প্রথমে অনুমোদিত Google অফিস অ্যাকাউন্ট দিয়ে যুক্ত হোন।' };
    }
    await this.clearQuotaCooldown();
    this.sessionFailedDocHashes.clear();
    try {
      this.emitState({ status: 'SYNCING', errorMessage: null });
      await this.withOpTimeout(
        this.enqueuePushSpecificDomains(
          [
            'somiti_settings',
            'somiti_settings_biz',
            'members',
            'loans',
            'member_receipts',
            'member_requests',
            'partners',
            'partner_records',
            'businesses',
            'transactions',
            'approvals',
            'notices',
          ],
          true
        ),
        60_000,
        'push_all_local'
      );
      if (this.isWriteQuotaPaused()) {
        return {
          success: false,
          message: this.state.errorMessage || 'Firebase ফ্রি প্ল্যানের দৈনিক ক্লাউড লিমিট পূর্ণ হয়েছে।',
        };
      }
      if (this.failedDomains.size > 0 || this.getDirtyDomains().size > 0) {
        const msg =
          Array.from(this.failedDomains.values())[0] ||
          'কিছু পরিবর্তন এখনও ক্লাউডে আপলোড হয়নি — ইন্টারনেট যাচাই করে আবার চেষ্টা করুন।';
        this.emitState({ status: 'ERROR', errorMessage: msg });
        return { success: false, message: msg };
      }
      this.emitState({
        status: 'CONNECTED',
        autoDriftAlert: null,
        lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        errorMessage: null,
      });
      return { success: true, message: 'সব হিসাব ও ডাটা সফলভাবে Firebase ক্লাউডে আপলোড হয়েছে।' };
    } catch (err: any) {
      const msg = this.formatCloudErrorMessage(err, 'ক্লাউড আপলোড ব্যর্থ হয়েছে।');
      this.emitState({ status: 'ERROR', errorMessage: msg });
      return { success: false, message: msg };
    }
  }

  public async pullCloudToLocal(): Promise<{ success: boolean; message: string }> {
    const user = this.currentUser;
    if (!user || !this.isCloudAdmin) {
      return { success: false, message: 'প্রথমে অনুমোদিত Google অফিস অ্যাকাউন্ট দিয়ে যুক্ত হোন।' };
    }
    await this.clearQuotaCooldown();
    try {
      this.authSyncGeneration++;
      if (this.adminInitialSyncPromise) {
        await this.withOpTimeout(this.adminInitialSyncPromise.catch(() => undefined), 5_000, 'prev_initial_sync').catch(() => undefined);
      }
      this.teardownSnapshotListeners();
      this.emitState({ status: 'SYNCING', errorMessage: null });
      await this.withOpTimeout(this.performInitialSyncAndSubscribe(user), 25_000, 'pull_cloud');
      return { success: true, message: 'ক্লাউড থেকে সর্বশেষ ডাটা এই ডিভাইসে সিঙ্ক সম্পন্ন হয়েছে।' };
    } catch (err: any) {
      const msg = this.formatCloudErrorMessage(err, 'ক্লাউড থেকে ডাটা আনা যায়নি।');
      this.emitState({ status: 'ERROR', errorMessage: msg });
      return { success: false, message: msg };
    }
  }

  /**
   * Pure helper comparing this browser's approved partner deposits against already-fetched
   * Firestore `partner_records` docs (reused by both auto-drift detection and manual parity check).
   */
  private computePartnerDepositParityReport(
    cloudDocs: Array<{ id: string; data: any }>
  ): CloudBalanceParityReport {
    const tombstones = getDeletedDocTombstones('partner_records');
    // HARD LEDGER PROTECTION LOCK: Never hide deposits based on retired full-wipe flags.
    const isPostWipe = (_docData: any, _payload: any): boolean => true;

    const cloudMap = new Map<string, { receiptNo: string; partnerName: string; amount: number; date: string }>();
    for (const snapDoc of cloudDocs) {
      const d = snapDoc.data;
      if (d?.recordKind !== 'INVESTMENT') continue;
      if (tombstones.has(snapDoc.id)) continue;
      const p = d?.payload;
      if (!p || p.approvalStatus !== 'APPROVED') continue;
      const amt = Number(p.amount) || 0;
      if (amt <= 0) continue;
      if (!isPostWipe(d, p)) continue;
      const idKey = sanitizeDocId(`INVESTMENT_${p.id || snapDoc.id}`, 'INVESTMENT');
      cloudMap.set(idKey, {
        receiptNo: normalizeReceiptAscii(p.generatedReceiptNumber || p.id || ''),
        partnerName: String(p.partnerName || p.partnerId || ''),
        amount: amt,
        date: String(p.date || ''),
      });
    }

    const localInvs = readLocalJson<any[]>('bbl_partner_investments_v1', []);
    const localMap = new Map<string, { receiptNo: string; partnerName: string; amount: number; date: string }>();
    for (const inv of localInvs) {
      if (!inv || inv.approvalStatus !== 'APPROVED') continue;
      const amt = Number(inv.amount) || 0;
      if (amt <= 0) continue;
      const idKey = sanitizeDocId(`INVESTMENT_${inv.id || inv.generatedReceiptNumber || ''}`, 'INVESTMENT');
      if (!localMap.has(idKey)) {
        localMap.set(idKey, {
          receiptNo: normalizeReceiptAscii(inv.generatedReceiptNumber || inv.id || ''),
          partnerName: String(inv.partnerName || inv.partnerId || ''),
          amount: amt,
          date: String(inv.date || ''),
        });
      }
    }

    const localDepositTotal = Array.from(localMap.values()).reduce((s, x) => s + x.amount, 0);
    const cloudDepositTotal = Array.from(cloudMap.values()).reduce((s, x) => s + x.amount, 0);

    const onlyLocalSamples: CloudBalanceParityReport['onlyLocalSamples'] = [];
    for (const [k, v] of localMap.entries()) {
      if (!cloudMap.has(k) && onlyLocalSamples.length < 5) {
        onlyLocalSamples.push(v);
      }
    }
    const onlyCloudSamples: CloudBalanceParityReport['onlyCloudSamples'] = [];
    for (const [k, v] of cloudMap.entries()) {
      if (!localMap.has(k) && onlyCloudSamples.length < 5) {
        onlyCloudSamples.push(v);
      }
    }

    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      checkedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      isPreviewOrigin: host.startsWith('ais-dev-'),
      localDepositCount: localMap.size,
      localDepositTotal,
      cloudDepositCount: cloudMap.size,
      cloudDepositTotal,
      diffAmount: localDepositTotal - cloudDepositTotal,
      pendingDomainCount: this.getDirtyDomains().size,
      onlyLocalSamples,
      onlyCloudSamples,
    };
  }

  /**
   * On-demand read-only parity audit comparing this browser's approved partner deposits
   * against Firestore's `partner_records` collection so origin/sync drift is immediately visible.
   */
  public async verifyCloudBalanceParity(): Promise<{
    success: boolean;
    message?: string;
    report?: CloudBalanceParityReport;
  }> {
    const user = this.currentUser;
    if (!user || !this.isCloudAdmin) {
      return { success: false, message: 'হিসাব যাচাই করতে অনুমোদিত অ্যাডমিন Google অ্যাকাউন্ট দিয়ে যুক্ত হোন।' };
    }
    try {
      const snap = await this.withOpTimeout(getDocs(collection(db, 'partner_records')), 12_000, 'parity_audit');
      const cloudDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      const report = this.computePartnerDepositParityReport(cloudDocs);
      const hasDrift =
        report.diffAmount !== 0 ||
        report.onlyLocalSamples.length > 0 ||
        report.onlyCloudSamples.length > 0;
      const shouldClearStaleError =
        !hasDrift &&
        !this.isWriteQuotaPaused() &&
        this.getDirtyDomains().size === 0 &&
        this.pendingDomains.size === 0 &&
        this.failedDomains.size === 0 &&
        this.state.status === 'ERROR';
      if (shouldClearStaleError) {
        this.emitState({
          status: 'CONNECTED',
          autoDriftAlert: null,
          errorMessage: null,
          lastSyncedAt: new Date().toLocaleTimeString('bn-BD', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        });
      } else {
        this.emitState({ autoDriftAlert: hasDrift ? report : null });
      }
      return { success: true, report };
    } catch (err: any) {
      if (this.isQuotaExceededError(err)) {
        this.triggerQuotaCooldown(err);
      }
      return {
        success: false,
        message: this.formatCloudErrorMessage(err, 'ক্লাউড হিসাব যাচাই করা যায়নি।'),
      };
    }
  }

  private async pushSpecificDomains(domains: string[], forceAllSettings = false) {
    const user = this.currentUser;
    if (!user || !this.isCloudAdmin) return;
    if (this.isWriteQuotaPaused()) {
      this.emitState({
        status: 'ERROR',
        errorMessage: this.formatCloudErrorMessage({ code: 'resource-exhausted' }, 'Quota limit exceeded'),
      });
      return;
    }

    // Deduplicate and guarantee parent entities push before dependent entities (e.g., members before loans)
    const uniqueOrdered = Array.from(new Set(domains)).sort((a, b) => {
      const rank = (d: string) => (d === 'members' || d === 'partners' ? 0 : d === 'loans' ? 1 : 2);
      return rank(a) - rank(b);
    });

    const errors: Array<{ domain: string; err: any }> = [];
    const runSingleDomain = async (domain: string) => {
      if (this.isWriteQuotaPaused()) return;
      this.activePushDomains.add(domain);
      const startDomainVersion = this.domainMutationVersion.get(domain) || 0;
      try {
        let domainSucceeded = true;

        if (domain === 'somiti_settings') {
          const partnerEmails = this.getAllPartnerEmailsList();
          const dirtyIds = this.getDirtySettingIds();
          const knownSettings = this.knownDocIds.get('somiti_settings');
          for (const cfg of SETTINGS_DOC_MAP) {
            if (this.isWriteQuotaPaused()) {
              domainSucceeded = false;
              break;
            }
            if (!forceAllSettings && dirtyIds.size > 0 && !dirtyIds.has(cfg.docId)) {
              continue;
            }
            const localVal = readLocalJson<any>(cfg.storageKey, null);
            if (localVal !== null) {
              const startSettingVersion = this.settingMutationVersion.get(cfg.docId) || 0;
              const docPayload = this.buildSettingDocPayload(cfg, localVal, user, partnerEmails);
              const hash = this.computeSettingHash(docPayload);
              const cacheKey = `somiti_settings/${cfg.docId}`;
              if (knownSettings?.has(cfg.docId) && this.lastPushedDocHashes.get(cacheKey) === hash) {
                this.clearSettingIdDirty(cfg.docId, startSettingVersion);
                continue;
              }
              if (this.sessionFailedDocHashes.get(cacheKey) === hash) {
                domainSucceeded = false;
                errors.push({
                  domain: cacheKey,
                  err: new Error('কিছু তথ্য ক্লাউড অনুমতি বা যাচাইকরণের কারণে আপলোড হয়নি — আপনার ডিভাইসের হিসাব নিরাপদ আছে।'),
                });
                continue;
              }
              try {
                await this.upsertDoc(
                  'somiti_settings',
                  cfg.docId,
                  docPayload,
                  ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt']
                );
                this.lastPushedDocHashes.set(cacheKey, hash);
                this.sessionFailedDocHashes.delete(cacheKey);
                this.clearSettingIdDirty(cfg.docId, startSettingVersion);
              } catch (subErr) {
                domainSucceeded = false;
                if (this.isQuotaExceededError(subErr)) {
                  break;
                }
                if (!this.isTransientStreamError(subErr)) {
                  this.sessionFailedDocHashes.set(cacheKey, hash);
                }
                errors.push({ domain: cacheKey, err: subErr });
              }
            }
          }
        } else if (domain === 'somiti_settings_biz') {
          await this.pushBusinessLedgerSetting(user);
          if (this.isWriteQuotaPaused()) domainSucceeded = false;
        } else if (domain === 'members') {
          const list = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
          const res = await this.reconcileCollection('members', list.map((m) => ({
            docId: sanitizeDocId(m.id, 'M'),
            data: this.memberToDoc(m, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
          if (!this.isWriteQuotaPaused()) {
            for (const m of list) {
              if (this.isWriteQuotaPaused()) break;
              if (m?.portalUid) {
                const authEmail = (m.portalAuthEmail || '').trim().toLowerCase() || buildDeterministicPortalEmail('MEMBER', m.id);
                const cleanId = sanitizeDocId(m.id, 'M');
                const candidates = this.collectLookupCandidates([m.id, m.userId, m.mobileNumber, m.linkedGoogleEmail, authEmail]);
                const sigVal = `${String(m.portalUid).trim()}|${authEmail}|${candidates.slice().sort().join(',')}`;
                if (this.lastPortalDirSignatures.get(`MEMBER:${cleanId}`) === sigVal) {
                  continue;
                }
                await this.syncPortalDirectoryEntries(
                  'MEMBER',
                  m.id,
                  m.portalUid,
                  authEmail,
                  candidates,
                  user
                );
              }
            }
          }
        } else if (domain === 'loans') {
          const list = getCloudEntitySnapshot('loans', 'bbl_somiti_loans_v1');
          const knownMembers = this.knownDocIds.get('members');
          if (knownMembers && list.length > 0 && !this.isWriteQuotaPaused()) {
            const missingMemberIds = new Set(
              list.map((l) => sanitizeDocId(l.memberId, 'M')).filter((mId) => !knownMembers.has(mId))
            );
            if (missingMemberIds.size > 0) {
              const allMembers = getCloudEntitySnapshot('members', 'bbl_somiti_members_v1');
              const missingMembers = allMembers.filter((m) => missingMemberIds.has(sanitizeDocId(m.id, 'M')));
              if (missingMembers.length > 0) {
                await this.reconcileCollection(
                  'members',
                  missingMembers.map((m) => ({
                    docId: sanitizeDocId(m.id, 'M'),
                    data: this.memberToDoc(m, user),
                  })),
                  true
                );
              }
            }
          }
          const res = await this.reconcileCollection('loans', list.map((l) => ({
            docId: sanitizeDocId(l.id, 'LN'),
            data: this.loanToDoc(l, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        } else if (domain === 'member_receipts') {
          const res = await this.reconcileCollection('member_receipts', this.buildMemberReceiptDocs(user));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        } else if (domain === 'member_requests') {
          const res = await this.reconcileCollection('member_requests', this.buildMemberRequestDocs(user));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        } else if (domain === 'partners') {
          const list = getCloudEntitySnapshot('partners', 'bbl_partners_v3');
          const res = await this.reconcileCollection('partners', list.map((p) => ({
            docId: sanitizeDocId(p.id, 'PTR'),
            data: this.partnerToDoc(p, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
          if (!this.isWriteQuotaPaused()) {
            for (const p of list) {
              if (this.isWriteQuotaPaused()) break;
              if (p?.portalUid) {
                const authEmail = (p.portalAuthEmail || '').trim().toLowerCase() || buildDeterministicPortalEmail('PARTNER', p.id);
                const cleanId = sanitizeDocId(p.id, 'PTR');
                const rawInputs = this.buildPartnerLookupInputList(p, authEmail);
                const candidates = this.collectLookupCandidates(rawInputs);
                const sigVal = `${String(p.portalUid).trim()}|${authEmail}|${candidates.slice().sort().join(',')}`;
                if (this.lastPortalDirSignatures.get(`PARTNER:${cleanId}`) === sigVal) {
                  continue;
                }
                await this.syncPortalDirectoryEntries(
                  'PARTNER',
                  p.id,
                  p.portalUid,
                  authEmail,
                  rawInputs,
                  user
                );
              }
            }
          }
          const nextPartnerEmailsSig = this.getAllPartnerEmailsList().slice().sort().join(',');
          let refreshedEmails = true;
          if (
            !this.isWriteQuotaPaused() &&
            nextPartnerEmailsSig !== this.lastSyncedPartnerEmailsSig
          ) {
            refreshedEmails = await this.refreshAllPartnerScopeEmails();
          }
          if (refreshedEmails && !this.isWriteQuotaPaused()) {
            this.lastSyncedPartnerEmailsSig = nextPartnerEmailsSig;
            try {
              localStorage.setItem(LAST_PARTNER_EMAILS_SIG_KEY, nextPartnerEmailsSig);
            } catch {}
          }
        } else if (domain === 'partner_records') {
          const res = await this.reconcileCollection('partner_records', this.buildPartnerRecordDocs(user));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        } else if (domain === 'businesses') {
          const list = readLocalJson<any[]>('bbl_biz_enterprises_v2', []);
          const res = await this.reconcileCollection('businesses', list.map((b) => ({
            docId: sanitizeDocId(b.id, 'BIZ'),
            data: this.businessToDoc(b, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
          if (!this.isWriteQuotaPaused() && !uniqueOrdered.includes('somiti_settings_biz')) {
            await this.pushBusinessLedgerSetting(user);
          }
        } else if (domain === 'transactions') {
          const list = readLocalJson<any[]>('bbl_transactions_v1', []);
          const res = await this.reconcileCollection('transactions', list.map((t) => ({
            docId: sanitizeDocId(t.id, 'TRX'),
            data: this.transactionToDoc(t, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        } else if (domain === 'approvals') {
          const list = readLocalJson<any[]>('bbl_approvals_v1', []);
          const res = await this.reconcileCollection('approvals', list.map((a) => ({
            docId: sanitizeDocId(a.id, 'APP'),
            data: this.approvalToDoc(a, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        } else if (domain === 'notices') {
          const list = readLocalJson<any[]>('bbl_notices_v1', []);
          const res = await this.reconcileCollection('notices', list.map((n) => ({
            docId: sanitizeDocId(n.id, 'NTC'),
            data: this.noticeToDoc(n, user),
          })));
          domainSucceeded = res.ok;
          if (!res.ok && res.firstError) errors.push({ domain, err: res.firstError });
        }

        if (domainSucceeded && !this.isWriteQuotaPaused()) {
          this.failedDomains.delete(domain);
          this.clearDomainDirty(domain, startDomainVersion);
        } else if (!domainSucceeded) {
          const domainErr = errors.find((e) => e.domain === domain || e.domain.startsWith(`${domain}/`))?.err;
          const formattedErr = this.formatCloudErrorMessage(domainErr, 'ক্লাউডে ডাটা পাঠাতে সমস্যা হয়েছে।');
          this.failedDomains.set(domain, formattedErr);
        }
      } catch (err: any) {
        errors.push({ domain, err });
        this.failedDomains.set(domain, this.formatCloudErrorMessage(err, 'ক্লাউডে ডাটা পাঠাতে সমস্যা হয়েছে।'));
        if (this.isQuotaExceededError(err)) {
          this.triggerQuotaCooldown(err);
        } else if (!this.isWriteQuotaPaused() && !this.isTransientStreamError(err)) {
          console.warn(`pushSpecificDomains error for ${domain}:`, err?.message || err);
        }
      } finally {
        this.activePushDomains.delete(domain);
      }
    };

    // Push in dependency tiers, parallelizing independent domains within each tier for fast sync
    const rankOf = (d: string) => (d === 'members' || d === 'partners' ? 0 : d === 'loans' ? 1 : 2);
    for (const tier of [0, 1, 2]) {
      if (this.isWriteQuotaPaused()) break;
      const batch = uniqueOrdered.filter((d) => rankOf(d) === tier);
      if (batch.length > 0) {
        await Promise.all(batch.map((d) => runSingleDomain(d)));
      }
    }

    if (this.isWriteQuotaPaused()) {
      return;
    }

    if (errors.length === 0 && this.failedDomains.size === 0 && this.getDirtyDomains().size === 0 && this.pendingDomains.size === 0) {
      this.transientRetryCount = 0;
      this.emitState({
        status: 'CONNECTED',
        lastSyncedAt: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        errorMessage: null,
      });
    } else if (errors.length > 0) {
      const firstErr = errors[0].err;
      const msg = this.formatCloudErrorMessage(firstErr, 'ক্লাউডে ডাটা পাঠাতে সমস্যা হয়েছে।');
      this.emitState({ status: 'ERROR', errorMessage: msg });
      const hasDeadlineTimeout = errors.some(
        (e) => String(e.err?.code || '').toLowerCase() === 'deadline-exceeded'
      );
      if (
        this.transientRetryCount < 2 &&
        errors.every((e) => this.isTransientStreamError(e.err)) &&
        typeof window !== 'undefined' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        this.transientRetryTimer === null
      ) {
        this.transientRetryCount += 1;
        const retryDelayMs = hasDeadlineTimeout ? 20_000 : 12_000;
        this.transientRetryTimer = window.setTimeout(() => {
          this.transientRetryTimer = null;
          if (!this.isWriteQuotaPaused() && this.currentUser && this.isCloudAdmin && this.getDirtyDomains().size > 0) {
            void this.flushDirtyDomainsNow();
          }
        }, retryDelayMs);
      }
    }
  }

  private async reconcileCollection(
    colName: string,
    entries: Array<{ docId: string; data: any }>,
    skipDelete = false
  ): Promise<{ ok: boolean; firstError?: any }> {
    if (this.isWriteQuotaPaused()) return { ok: false };
    const allowedUpdateKeys = this.getAllowedUpdateKeys(colName);
    const nextIds = new Set<string>();
    const known = this.knownDocIds.get(colName);
    const toWrite: Array<{ docId: string; data: Record<string, any>; hash: string }> = [];

    let hadFailure = false;
    let firstError: any = undefined;
    for (const entry of entries) {
      nextIds.add(entry.docId);
      const safeData = enforceDocSizeBudget(entry.data);
      const hash = this.computeCanonicalDocHash(safeData);
      const cacheKey = `${colName}/${entry.docId}`;
      if (known?.has(entry.docId) && this.lastPushedDocHashes.get(cacheKey) === hash) {
        continue;
      }
      if (this.sessionFailedDocHashes.get(cacheKey) === hash) {
        hadFailure = true;
        if (firstError === undefined) {
          firstError = new Error('কিছু তথ্য ক্লাউড অনুমতি বা যাচাইকরণের কারণে আপলোড হয়নি — আপনার ডিভাইসের হিসাব নিরাপদ আছে।');
        }
        continue;
      }
      toWrite.push({ docId: entry.docId, data: safeData, hash });
    }

    if (colName === 'partner_records' && toWrite.length > 1) {
      const priorityOf = (docId: string) => {
        if (docId.startsWith('INVESTMENT_')) return 0;
        if (docId.startsWith('WITHDRAWAL_')) return 1;
        if (docId.startsWith('MONTHLY_CONTRIBUTION_')) return 2;
        if (docId.startsWith('DISTRIBUTION_') || docId.startsWith('PROFIT_')) return 3;
        return 4;
      };
      toWrite.sort((a, b) => priorityOf(a.docId) - priorityOf(b.docId));
    }

    if (toWrite.length > 0) {
      const firstItem = toWrite[0];
      const firstCacheKey = `${colName}/${firstItem.docId}`;
      try {
        await this.upsertDoc(colName, firstItem.docId, firstItem.data, allowedUpdateKeys, true);
        this.lastPushedDocHashes.set(firstCacheKey, firstItem.hash);
        this.sessionFailedDocHashes.delete(firstCacheKey);
      } catch (err) {
        hadFailure = true;
        if (firstError === undefined) firstError = err;
        this.lastPushedDocHashes.delete(firstCacheKey);
        if (this.isQuotaExceededError(err) || this.isWriteQuotaPaused()) {
          return { ok: false, firstError: err };
        }
        if (!this.isTransientStreamError(err)) {
          this.sessionFailedDocHashes.set(firstCacheKey, firstItem.hash);
          console.warn(`reconcileCollection probe write warning in ${colName}:`, err);
        }
      }
    }

    const CHUNK_SIZE = 8;
    for (let i = 1; i < toWrite.length; i += CHUNK_SIZE) {
      if (this.isWriteQuotaPaused()) {
        hadFailure = true;
        break;
      }
      const chunk = toWrite.slice(i, i + CHUNK_SIZE);
      const results = await Promise.allSettled(
        chunk.map(async (item) => {
          const itemKey = `${colName}/${item.docId}`;
          try {
            await this.upsertDoc(colName, item.docId, item.data, allowedUpdateKeys, true);
            this.lastPushedDocHashes.set(itemKey, item.hash);
            this.sessionFailedDocHashes.delete(itemKey);
          } catch (err) {
            this.lastPushedDocHashes.delete(itemKey);
            if (!this.isQuotaExceededError(err) && !this.isTransientStreamError(err)) {
              this.sessionFailedDocHashes.set(itemKey, item.hash);
            }
            throw err;
          }
        })
      );
      for (const r of results) {
        if (r.status === 'rejected') {
          hadFailure = true;
          if (firstError === undefined) firstError = r.reason;
          if (this.isQuotaExceededError(r.reason)) {
            this.triggerQuotaCooldown(r.reason);
            return { ok: false, firstError: r.reason };
          }
          if (!this.isWriteQuotaPaused() && !this.isTransientStreamError(r.reason)) {
            console.warn(`reconcileCollection write warning in ${colName}:`, r.reason);
          }
        }
      }
    }

    const prevIds = this.knownDocIds.get(colName);
    const isProtectedCol =
      PROTECTED_NO_AUTO_DELETE_COLLECTIONS.has(colName) || isProtectedLedgerCollection(colName);
    const deletedTombstones = isProtectedCol ? getDeletedDocTombstones(colName) : new Set<string>();
    const deletedSucceededIds: string[] = [];

    if (!skipDelete && prevIds && !hadFailure && !this.isWriteQuotaPaused()) {
      const toDelete = Array.from(prevIds).filter((oldId) => {
        if (nextIds.has(oldId)) return false;
        // HARD LEDGER PROTECTION LOCK: Protected collections NEVER auto-delete cloud docs
        // unless explicitly tombstoned by an Admin delete/reversal action.
        if (isProtectedCol) {
          if (deletedTombstones.has(oldId) || isExplicitAdminDeleteAuthorized()) {
            return deletedTombstones.has(oldId);
          }
          notifyBlockedAutoDelete(colName, `Blocked un-authorized auto-delete attempt for ${oldId}`);
          return false;
        }
        return true;
      });
      for (let i = 0; i < toDelete.length; i += CHUNK_SIZE) {
        if (this.isWriteQuotaPaused()) {
          hadFailure = true;
          break;
        }
        const chunk = toDelete.slice(i, i + CHUNK_SIZE);
        const delResults = await Promise.allSettled(
          chunk.map(async (oldId) => {
            try {
              await this.withOpTimeout(deleteDoc(doc(db, colName, oldId)), 12_000, `del_${colName}`);
            } catch (delErr: any) {
              const delCode = String(delErr?.code || '').toLowerCase();
              if (delCode !== 'deadline-exceeded' && this.isTransientStreamError(delErr) && !this.isWriteQuotaPaused()) {
                await this.recoverFirestoreStream();
                if (!this.isWriteQuotaPaused()) {
                  await this.withOpTimeout(deleteDoc(doc(db, colName, oldId)), 12_000, `del_retry_${colName}`);
                } else {
                  throw delErr;
                }
              } else {
                throw delErr;
              }
            }
            this.lastPushedDocHashes.delete(`${colName}/${oldId}`);
            deletedSucceededIds.push(oldId);
          })
        );
        for (const r of delResults) {
          if (r.status === 'rejected') {
            hadFailure = true;
            if (firstError === undefined) firstError = r.reason;
            if (this.isQuotaExceededError(r.reason)) {
              this.triggerQuotaCooldown(r.reason);
              return { ok: false, firstError: r.reason };
            }
            if (!this.isWriteQuotaPaused() && !this.isTransientStreamError(r.reason)) {
              console.warn(`reconcileCollection delete warning in ${colName}:`, r.reason);
            }
          }
        }
      }
      if (isProtectedCol && deletedSucceededIds.length > 0) {
        clearDocDeletedTombstones(colName, deletedSucceededIds);
      }
    }
    if (!hadFailure) {
      if ((skipDelete || isProtectedCol) && prevIds) {
        const merged = new Set(prevIds);
        for (const delId of deletedSucceededIds) merged.delete(delId);
        for (const id of nextIds) merged.add(id);
        this.knownDocIds.set(colName, merged);
      } else {
        this.knownDocIds.set(colName, nextIds);
      }
    }
    return { ok: !hadFailure, firstError };
  }

  private buildUpdatePayload(
    safeData: Record<string, any>,
    allowedUpdateFields: string[]
  ): Record<string, any> {
    const updatePayload: Record<string, any> = {};
    for (const k of allowedUpdateFields) {
      if (k === 'updatedAt') {
        updatePayload.updatedAt = serverTimestamp();
      } else if (k in safeData) {
        updatePayload[k] = safeData[k];
      }
    }
    return updatePayload;
  }

  private async upsertDoc(
    colName: string,
    docId: string,
    fullData: Record<string, any>,
    allowedUpdateFields: string[],
    alreadySanitized = false
  ) {
    if (this.isWriteQuotaPaused()) {
      throw new Error('QUOTA_EXCEEDED_PAUSED');
    }
    const safeData = alreadySanitized ? fullData : enforceDocSizeBudget(fullData);
    const ref = doc(db, colName, docId);
    const known = this.knownDocIds.get(colName);
    const existsInCache = known?.has(docId) ?? false;

    if (existsInCache) {
      const updatePayload = this.buildUpdatePayload(safeData, allowedUpdateFields);
      try {
        await this.withOpTimeout(updateDoc(ref, updatePayload), 15_000, `upd_${colName}`);
        return;
      } catch (err: any) {
        if (this.isQuotaExceededError(err)) {
          this.triggerQuotaCooldown(err);
          throw err;
        }
        let activeErr = err;
        const firstCode = String(activeErr?.code || '').toLowerCase();
        // Never double-send a write after a local deadline-exceeded timeout because the original
        // Firestore SDK write remains queued and will commit on the server automatically.
        if (firstCode !== 'deadline-exceeded' && this.isTransientStreamError(activeErr)) {
          await this.recoverFirestoreStream();
          if (this.isWriteQuotaPaused()) {
            throw new Error('QUOTA_EXCEEDED_PAUSED');
          }
          try {
            await this.withOpTimeout(updateDoc(ref, updatePayload), 15_000, `upd_retry_${colName}`);
            return;
          } catch (retryErr: any) {
            if (this.isQuotaExceededError(retryErr)) {
              this.triggerQuotaCooldown(retryErr);
              throw retryErr;
            }
            activeErr = retryErr;
          }
        }
        const errCode = String(activeErr?.code || '').toLowerCase();
        if (errCode !== 'not-found' && !errCode.includes('not-found')) {
          if (this.isTransientStreamError(activeErr)) {
            throw activeErr;
          }
          handleFirestoreError(activeErr, OperationType.UPDATE, `${colName}/${docId}`);
        }
      }
    }

    try {
      await this.withOpTimeout(
        setDoc(ref, {
          ...safeData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        15_000,
        `set_${colName}`
      );
      if (!this.knownDocIds.has(colName)) {
        this.knownDocIds.set(colName, new Set());
      }
      this.knownDocIds.get(colName)!.add(docId);
    } catch (err: any) {
      if (this.isQuotaExceededError(err)) {
        this.triggerQuotaCooldown(err);
        throw err;
      }
      let activeErr = err;
      const firstCreateCode = String(activeErr?.code || '').toLowerCase();
      if (firstCreateCode !== 'deadline-exceeded' && this.isTransientStreamError(activeErr)) {
        await this.recoverFirestoreStream();
        if (this.isWriteQuotaPaused()) {
          throw new Error('QUOTA_EXCEEDED_PAUSED');
        }
        try {
          await this.withOpTimeout(
            setDoc(ref, {
              ...safeData,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            15_000,
            `set_retry_${colName}`
          );
          if (!this.knownDocIds.has(colName)) {
            this.knownDocIds.set(colName, new Set());
          }
          this.knownDocIds.get(colName)!.add(docId);
          return;
        } catch (retryErr: any) {
          if (this.isQuotaExceededError(retryErr)) {
            this.triggerQuotaCooldown(retryErr);
            throw retryErr;
          }
          activeErr = retryErr;
        }
      }
      if (this.isTransientStreamError(activeErr)) {
        throw activeErr;
      }
      const errCode = String(activeErr?.code || '').toLowerCase();
      const errMsg = String(activeErr?.message || '').toLowerCase();
      if (
        !existsInCache &&
        (errCode === 'permission-denied' ||
          errCode === 'already-exists' ||
          errMsg.includes('permission-denied') ||
          errMsg.includes('missing or insufficient permissions'))
      ) {
        try {
          const existingSnap = await this.withOpTimeout(getDoc(ref), 8_000, `exists_${colName}`);
          if (existingSnap.exists()) {
            const updatePayload = this.buildUpdatePayload(safeData, allowedUpdateFields);
            await this.withOpTimeout(updateDoc(ref, updatePayload), 15_000, `upd_exists_${colName}`);
            if (!this.knownDocIds.has(colName)) {
              this.knownDocIds.set(colName, new Set());
            }
            this.knownDocIds.get(colName)!.add(docId);
            return;
          }
        } catch (fallbackErr: any) {
          if (this.isQuotaExceededError(fallbackErr)) {
            this.triggerQuotaCooldown(fallbackErr);
            throw fallbackErr;
          }
          if (this.isTransientStreamError(fallbackErr)) {
            throw fallbackErr;
          }
          handleFirestoreError(fallbackErr, OperationType.UPDATE, `${colName}/${docId}`);
        }
      }
      handleFirestoreError(activeErr, OperationType.CREATE, `${colName}/${docId}`);
    }
  }

  private getAllowedUpdateKeys(colName: string): string[] {
    switch (colName) {
      case 'members':
        return [
          'fullNameBn', 'fullNameEn', 'mobileNumber', 'nidNumber', 'address', 'status',
          'authorizedEmails', 'partnerScope', 'partnerEmails', 'linkedGoogleEmail', 'portalUid',
          'admissionFeeRequired', 'admissionFeePaid', 'admissionFeeStatus',
          'insuranceFeeRequired', 'insuranceFeePaid', 'insuranceStatus',
          'initialSavingsRequired', 'initialSavingsPaid', 'initialSavingsStatus',
          'currentLoanOutstanding', 'totalLoanDisbursedAmount', 'totalLoanPrincipalPaid', 'totalLoanProfitPaid',
          'totalSavingsDeposits', 'totalSavingsWithdrawals', 'currentSavingsBalance',
          'extraData', 'updatedAt',
        ];
      case 'loans':
        return [
          'memberNameBn', 'authorizedEmails', 'partnerScope', 'partnerEmails', 'portalUid', 'principalAmount', 'profitRatePercent',
          'totalPayableAmount', 'totalPaidAmount', 'remainingAmount', 'status',
          'installments', 'extraData', 'updatedAt',
        ];
      case 'member_receipts':
        return [
          'receiptNumber', 'memberNameBn', 'authorizedEmails', 'partnerScope', 'partnerEmails', 'portalUid', 'category',
          'amount', 'paymentMethod', 'date', 'extraData', 'updatedAt',
        ];
      case 'member_requests':
        return ['authorizedEmails', 'portalUid', 'status', 'amount', 'payload', 'updatedAt'];
      case 'partners':
        return [
          'partnerName', 'mobileNumber', 'status', 'authorizedEmails', 'partnerScope', 'partnerEmails', 'linkedGoogleEmail', 'portalUid',
          'totalInvested', 'totalWithdrawn', 'currentBalance', 'extraData', 'updatedAt',
        ];
      case 'partner_records':
        return ['authorizedEmails', 'partnerScope', 'partnerEmails', 'portalUid', 'amount', 'status', 'payload', 'updatedAt'];
      case 'businesses':
        return ['name', 'status', 'authorizedEmails', 'partnerScope', 'partnerEmails', 'capitalInvested', 'payload', 'updatedAt'];
      case 'transactions':
        return [
          'date', 'timestamp', 'referenceName', 'transactionType', 'amount', 'paymentMethod',
          'debitAccount', 'creditAccount', 'receiptNumber',
          'authorizedEmails', 'partnerScope', 'partnerEmails', 'approvalStatus', 'approvedBy', 'postedBy', 'auditTrail', 'updatedAt',
        ];
      case 'approvals':
        return ['authorizedEmails', 'status', 'details', 'updatedAt'];
      case 'notices':
        return ['title', 'content', 'targetAudience', 'isPublished', 'authorizedEmails', 'payload', 'updatedAt'];
      default:
        return ['authorizedEmails', 'partnerScope', 'partnerEmails', 'payload', 'updatedBy', 'updatedAt'];
    }
  }

  // =========================================================================
  // Entity Serializers / Deserializers
  // =========================================================================
  private memberToDoc(m: any, user: User) {
    const id = sanitizeDocId(m.id, 'M');
    const allowedStatus = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(m.status) ? m.status : 'ACTIVE';
    const feeStatus = (s: any) => (['PAID', 'PARTIAL', 'PENDING'].includes(s) ? s : 'PENDING');
    const linkedEmail = clampString(String(m.linkedGoogleEmail || '').trim().toLowerCase(), 200);
    const emails = this.getAllowedEmailsList(linkedEmail ? [linkedEmail] : []);
    const portalUid = clampString(String(m.portalUid || '').trim(), 128);

    const docData: Record<string, any> = {
      id,
      fullNameBn: clampString(m.fullNameBn || '', 120),
      fullNameEn: clampString(m.fullNameEn || m.fullNameBn || '', 120),
      mobileNumber: clampString(m.mobileNumber || '', 30),
      nidNumber: clampString(m.nidNumber || '', 40),
      address: clampString(m.address || '', 300),
      status: allowedStatus,
      ownerUid: user.uid,
      authorizedEmails: emails,
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
      linkedGoogleEmail: linkedEmail,
      admissionFeeRequired: toSafeNumber(m.admissionFeeRequired),
      admissionFeePaid: toSafeNumber(m.admissionFeePaid),
      admissionFeeStatus: feeStatus(m.admissionFeeStatus),
      insuranceFeeRequired: toSafeNumber(m.insuranceFeeRequired),
      insuranceFeePaid: toSafeNumber(m.insuranceFeePaid),
      insuranceStatus: feeStatus(m.insuranceStatus),
      initialSavingsRequired: toSafeNumber(m.initialSavingsRequired),
      initialSavingsPaid: toSafeNumber(m.initialSavingsPaid),
      initialSavingsStatus: feeStatus(m.initialSavingsStatus),
      currentLoanOutstanding: toSafeNumber(m.currentLoanOutstanding),
      totalLoanDisbursedAmount: toSafeNumber(m.totalLoanDisbursedAmount),
      totalLoanPrincipalPaid: toSafeNumber(m.totalLoanPrincipalPaid),
      totalLoanProfitPaid: toSafeNumber(m.totalLoanProfitPaid),
      totalSavingsDeposits: toSafeNumber(m.totalSavingsDeposits),
      totalSavingsWithdrawals: toSafeNumber(m.totalSavingsWithdrawals),
      currentSavingsBalance: toSafeNumber(m.currentSavingsBalance, true),
      extraData: sanitizePayloadForFirestore(m),
    };
    if (portalUid) {
      docData.portalUid = portalUid;
    }
    return docData;
  }

  private docToMember(d: any) {
    return {
      ...(d.extraData || {}),
      id: d.extraData?.id || d.id,
      fullNameBn: d.fullNameBn,
      fullNameEn: d.fullNameEn,
      mobileNumber: d.mobileNumber,
      linkedGoogleEmail: d.linkedGoogleEmail || d.extraData?.linkedGoogleEmail || '',
      portalUid: d.portalUid || d.extraData?.portalUid || '',
      portalAuthEmail: d.extraData?.portalAuthEmail || '',
      nidNumber: d.nidNumber,
      address: d.address,
      status: d.status,
      admissionFeeRequired: d.admissionFeeRequired,
      admissionFeePaid: d.admissionFeePaid,
      admissionFeeStatus: d.admissionFeeStatus,
      insuranceFeeRequired: d.insuranceFeeRequired,
      insuranceFeePaid: d.insuranceFeePaid,
      insuranceStatus: d.insuranceStatus,
      initialSavingsRequired: d.initialSavingsRequired,
      initialSavingsPaid: d.initialSavingsPaid,
      initialSavingsStatus: d.initialSavingsStatus,
      currentLoanOutstanding: d.currentLoanOutstanding,
      totalLoanDisbursedAmount: d.totalLoanDisbursedAmount,
      totalLoanPrincipalPaid: d.totalLoanPrincipalPaid,
      totalLoanProfitPaid: d.totalLoanProfitPaid,
      totalSavingsDeposits: d.totalSavingsDeposits,
      totalSavingsWithdrawals: d.totalSavingsWithdrawals,
      currentSavingsBalance: d.currentSavingsBalance,
    };
  }

  private loanToDoc(l: any, user: User) {
    const id = sanitizeDocId(l.id, 'LN');
    const validStatuses = ['PENDING', 'APPROVED', 'DISBURSED', 'ACTIVE', 'COMPLETED', 'OVERDUE', 'REJECTED', 'CLOSED'];
    const rawStatus = l.loanStatus || l.status;
    let status = 'ACTIVE';
    if (validStatuses.includes(rawStatus)) {
      status = rawStatus;
    } else if (rawStatus === 'SUBMITTED' || rawStatus === 'PENDING_APPROVAL' || rawStatus === 'DRAFT' || rawStatus === 'READY_FOR_DISBURSEMENT') {
      status = 'PENDING';
    } else if (rawStatus === 'CANCELLED') {
      status = 'CLOSED';
    }
    const rawInst = Array.isArray(l.installments || l.schedule) ? (l.installments || l.schedule).slice(0, 240) : [];
    const mId = sanitizeDocId(l.memberId, 'M');
    const memberEmail = this.getMemberEmailMap().get(mId);
    const memberPortalUid = this.getMemberPortalUidMap().get(mId);
    const out: Record<string, any> = {
      id,
      memberId: mId,
      memberNameBn: clampString(l.memberNameBn || l.memberName || '', 120),
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(memberEmail ? [memberEmail] : []),
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
      principalAmount: toSafeNumber(l.principalAmount ?? l.approvedAmount ?? l.requestedAmount),
      profitRatePercent: toSafeNumber(l.profitRatePercent),
      totalPayableAmount: toSafeNumber(l.totalPayableAmount),
      totalPaidAmount: toSafeNumber(l.totalPaidAmount ?? ((l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0))),
      remainingAmount: toSafeNumber(l.remainingAmount ?? l.outstandingTotal),
      status,
      installments: sanitizePayloadForFirestore(rawInst),
      extraData: sanitizePayloadForFirestore({ ...l, installments: undefined }),
    };
    if (memberPortalUid) out.portalUid = clampString(memberPortalUid, 128);
    return out;
  }

  private scoreMemberReceiptRecord(r: any): number {
    let score = 0;
    if (r?.postedStatus !== 'REVERSED') score += 1000;
    const rNo = String(r?.receiptNumber || '').trim();
    if (!/^RCP-.*-K\d+$/i.test(rNo)) score += 200;
    if (r?.metadataEdited) score += 100;
    if (Array.isArray(r?.itemizedLines) && r.itemizedLines.length > 0) score += 50;
    if (r?.paymentTime) score += 20;
    if (r?.transactionReference) score += 15;
    if (r?.detailsNote) score += Math.min(20, String(r.detailsNote).length);
    if (typeof r?.previousInstallmentPaid === 'number') score += 10;
    return score;
  }

  private mapAndDeduplicateMemberReceiptDocs(docs: any[]): any[] {
    const tombstones = getDeletedDocTombstones('member_receipts');
    const mapped = docs
      .filter((d) => !d?.id || !tombstones.has(String(d.id)))
      .map((d) => ({
        ...(d.extraData || {}),
        id: d.extraData?.id || d.id,
        memberId: d.extraData?.memberId || d.memberId,
        memberName: d.extraData?.memberName || d.memberNameBn,
        receiptNumber: String(d.extraData?.receiptNumber || d.receiptNumber || '').trim(),
        amount: d.extraData?.amount ?? d.amount,
        paymentDate: d.extraData?.paymentDate || d.date,
      }))
      .filter((r) => {
        const rNo = String(r.receiptNumber || '').trim();
        if (r.postedStatus === 'REVERSED') {
          if (rNo) retireMemberReceiptNumber(rNo, { skipEmit: true });
          return false;
        }
        if (rNo && isMemberReceiptNumberRetired(rNo)) return false;
        if (rNo && tombstones.has(sanitizeDocId(`RCP_${rNo}`, 'RCP'))) return false;
        if ((Number(r.amount) || 0) <= 0) return false;
        if (r.type === 'SAVINGS_DEPOSIT') return false;
        if (isPseudoOrInternalReceiptNumber(rNo) || /^RCP-.*-K\d+$/i.test(rNo)) return false;
        return true;
      });
    const byKey = new Map<string, any>();
    for (const r of mapped) {
      const cleanNo = String(r.receiptNumber || '').trim();
      const key = cleanNo || String(r.transactionId || r.id || '').trim();
      if (!key) continue;
      const existing = byKey.get(key);
      if (!existing || this.scoreMemberReceiptRecord(r) > this.scoreMemberReceiptRecord(existing)) {
        byKey.set(key, cleanNo ? { ...r, receiptNumber: cleanNo } : r);
      }
    }
    const byTrxId = new Map<string, any>();
    const deduped: any[] = [];
    for (const r of byKey.values()) {
      const trxId = String(r.transactionId || '').trim();
      if (trxId && !/^TRX-\d+$/i.test(trxId)) {
        const existing = byTrxId.get(trxId);
        if (existing) {
          if (this.scoreMemberReceiptRecord(r) > this.scoreMemberReceiptRecord(existing)) {
            const idx = deduped.indexOf(existing);
            if (idx >= 0) deduped[idx] = r;
            byTrxId.set(trxId, r);
          }
          continue;
        }
        byTrxId.set(trxId, r);
      }
      deduped.push(r);
    }
    return deduped;
  }

  private buildMemberReceiptDocs(user: User): Array<{ docId: string; data: any }> {
    const rawList = getCloudEntitySnapshot('member_receipts', 'bbl_somiti_receipts_v1');
    const byDocKey = new Map<string, { docId: string; receipt: any }>();

    rawList.forEach((r, idx) => {
      if (!r) return;
      const cleanNo = String(r.receiptNumber || '').trim();
      const normalized = cleanNo ? { ...r, receiptNumber: cleanNo } : r;
      const rawKey = cleanNo
        ? `RCP_${cleanNo}`
        : r.id || r.transactionId || `RCP_IDX_${idx}`;
      const docId = sanitizeDocId(rawKey, 'RCP');
      const existing = byDocKey.get(docId);
      if (!existing || this.scoreMemberReceiptRecord(normalized) > this.scoreMemberReceiptRecord(existing.receipt)) {
        byDocKey.set(docId, { docId, receipt: normalized });
      }
    });

    return Array.from(byDocKey.values()).map(({ docId, receipt }) => {
      const data = this.receiptToDoc(receipt, user);
      data.id = docId;
      return { docId, data };
    });
  }

  private receiptToDoc(r: any, user: User) {
    const rawKey = r.id || (r.receiptNumber ? `RCP_${r.receiptNumber}` : r.transactionId);
    const id = sanitizeDocId(rawKey, 'RCP');
    const mId = sanitizeDocId(r.memberId || 'M0', 'M');
    const memberEmail = this.getMemberEmailMap().get(mId);
    const memberPortalUid = this.getMemberPortalUidMap().get(mId);
    const out: Record<string, any> = {
      id,
      receiptNumber: clampString(r.receiptNumber || r.id || id, 64),
      memberId: mId,
      memberNameBn: clampString(r.memberNameBn || r.memberName || '', 120),
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(memberEmail ? [memberEmail] : []),
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
      category: clampString(r.category || r.type || 'OTHER', 50),
      amount: toSafeNumber(r.amount),
      paymentMethod: clampString(r.paymentMethod || 'CASH', 30),
      date: clampString(r.date || r.paymentDate || '', 40),
      extraData: sanitizePayloadForFirestore(r),
    };
    if (memberPortalUid) out.portalUid = clampString(memberPortalUid, 128);
    return out;
  }

  private buildMemberRequestDocs(user: User) {
    const payReqs = readLocalJson<any[]>('bbl_somiti_payment_requests_v1', []);
    const profReqs = readLocalJson<any[]>('bbl_somiti_profile_requests_v1', []);
    const loanReqs = readLocalJson<any[]>('bbl_somiti_loan_requests_v1', []);
    const admReqs = readLocalJson<any[]>('bbl_somiti_admission_requests_v1', []);
    const emailMap = this.getMemberEmailMap();
    const portalUidMap = this.getMemberPortalUidMap();
    const partnerEmailMap = this.getPartnerEmailMap();
    const partnerPortalUidMap = this.getPartnerPortalUidMap();

    const memberAliasToDocId = new Map<string, string>();
    for (const m of readLocalJson<any[]>('bbl_somiti_members_v1', [])) {
      if (!m?.id) continue;
      const canonId = sanitizeDocId(m.id, 'M');
      [m.id, m.userId, m.memberCode].forEach((v) => {
        const s = String(v || '').trim();
        if (s) {
          memberAliasToDocId.set(s, canonId);
          memberAliasToDocId.set(s.toUpperCase(), canonId);
        }
      });
    }
    const resolveMemberDocId = (raw: unknown, fallbackPrefix = 'M'): string => {
      const s = String(raw || '').trim();
      if (!s) return sanitizeDocId('M0', fallbackPrefix);
      return memberAliasToDocId.get(s) || memberAliasToDocId.get(s.toUpperCase()) || sanitizeDocId(s, fallbackPrefix);
    };

    const partnerAliasToDocId = new Map<string, string>();
    for (const p of readLocalJson<any[]>('bbl_partners_v3', [])) {
      if (!p?.id) continue;
      const canonId = sanitizeDocId(p.id, 'PTR');
      const addAlias = (v: unknown) => {
        const s = String(v || '').trim();
        if (s) {
          partnerAliasToDocId.set(s, canonId);
          partnerAliasToDocId.set(s.toUpperCase(), canonId);
        }
      };
      addAlias(p.id);
      addAlias(p.partnerCode);
      addAlias(p.loginUserId);
      if (Array.isArray(p.previousIds)) {
        p.previousIds.forEach((entry: any) => addAlias(typeof entry === 'string' ? entry : entry?.oldId));
      }
    }
    const resolvePartnerDocId = (raw: unknown): string => {
      const s = String(raw || '').trim();
      if (!s) return '';
      return partnerAliasToDocId.get(s) || partnerAliasToDocId.get(s.toUpperCase()) || sanitizeDocId(s, 'PTR');
    };

    const out: Array<{ docId: string; data: any }> = [];

    for (const r of payReqs) {
      const docId = sanitizeDocId(`PAY_${r.id}`, 'PAY');
      const mId = resolveMemberDocId(r.memberId || 'M0', 'M');
      const memberEmail = emailMap.get(mId);
      const rawActorPartnerId = String(r.submittedByPartnerId || '').trim();
      const actorPartnerId = rawActorPartnerId ? resolvePartnerDocId(rawActorPartnerId) : '';
      const actorPartnerEmail = actorPartnerId
        ? partnerEmailMap.get(actorPartnerId) || partnerEmailMap.get(rawActorPartnerId)
        : undefined;
      const actorPortalUid = actorPartnerId
        ? partnerPortalUidMap.get(actorPartnerId) ||
          partnerPortalUidMap.get(rawActorPartnerId) ||
          (this.isPortalPasswordSession ? user.uid : '')
        : '';
      const portalUid = actorPartnerId
        ? actorPortalUid
        : portalUidMap.get(mId) || (this.isPortalPasswordSession ? user.uid : '');
      const extraEmails = [memberEmail, actorPartnerEmail].filter((e): e is string => Boolean(e));
      const data: Record<string, any> = {
        id: docId,
        requestKind: 'PAYMENT',
        memberId: mId,
        ownerUid: user.uid,
        authorizedEmails: this.getAllowedEmailsList(extraEmails),
        status: ['PENDING', 'APPROVED', 'REJECTED'].includes(r.status) ? r.status : 'PENDING',
        amount: toSafeNumber(r.requestedAmount ?? r.amount),
        payload: sanitizePayloadForFirestore(r),
      };
      if (actorPartnerId) data.submittedByPartnerId = actorPartnerId;
      if (portalUid) data.portalUid = clampString(portalUid, 128);
      out.push({ docId, data });
    }
    for (const r of profReqs) {
      const docId = sanitizeDocId(`PRF_${r.id}`, 'PRF');
      const mId = resolveMemberDocId(r.memberId || 'M0', 'M');
      const memberEmail = emailMap.get(mId);
      const portalUid = portalUidMap.get(mId) || (this.isPortalPasswordSession ? user.uid : '');
      const data: Record<string, any> = {
        id: docId,
        requestKind: 'PROFILE',
        memberId: mId,
        ownerUid: user.uid,
        authorizedEmails: this.getAllowedEmailsList(memberEmail ? [memberEmail] : []),
        status: ['PENDING', 'APPROVED', 'REJECTED'].includes(r.status) ? r.status : 'PENDING',
        amount: 0,
        payload: sanitizePayloadForFirestore(r),
      };
      if (portalUid) data.portalUid = clampString(portalUid, 128);
      out.push({ docId, data });
    }
    for (const r of loanReqs) {
      const docId = sanitizeDocId(`LON_${r.id}`, 'LON');
      const mId = resolveMemberDocId(r.memberId || 'M0', 'M');
      const memberEmail = emailMap.get(mId);
      const portalUid = portalUidMap.get(mId) || (this.isPortalPasswordSession ? user.uid : '');
      const data: Record<string, any> = {
        id: docId,
        requestKind: 'LOAN',
        memberId: mId,
        ownerUid: user.uid,
        authorizedEmails: this.getAllowedEmailsList(memberEmail ? [memberEmail] : []),
        status: ['PENDING', 'APPROVED', 'REJECTED'].includes(r.status) ? r.status : 'PENDING',
        amount: toSafeNumber(r.requestedAmount ?? r.amount),
        payload: sanitizePayloadForFirestore(r),
      };
      if (portalUid) data.portalUid = clampString(portalUid, 128);
      out.push({ docId, data });
    }
    for (const r of admReqs) {
      const docId = sanitizeDocId(`ADM_${r.id}`, 'ADM');
      const mId = sanitizeDocId(r.createdMemberId || r.id || 'NEW_ADMISSION', 'ADM');
      const rawActorPartnerId = String(r.submittedByPartnerId || '').trim();
      const actorPartnerId = rawActorPartnerId ? resolvePartnerDocId(rawActorPartnerId) : '';
      const actorPartnerEmail = actorPartnerId
        ? partnerEmailMap.get(actorPartnerId) || partnerEmailMap.get(rawActorPartnerId)
        : undefined;
      const portalUid = actorPartnerId
        ? partnerPortalUidMap.get(actorPartnerId) ||
          partnerPortalUidMap.get(rawActorPartnerId) ||
          (this.isPortalPasswordSession ? user.uid : '')
        : this.isPortalPasswordSession
        ? user.uid
        : '';
      const data: Record<string, any> = {
        id: docId,
        requestKind: 'ADMISSION',
        memberId: mId,
        ownerUid: user.uid,
        authorizedEmails: this.getAllowedEmailsList(actorPartnerEmail ? [actorPartnerEmail] : []),
        status: ['PENDING', 'APPROVED', 'REJECTED'].includes(r.status) ? r.status : 'PENDING',
        amount: toSafeNumber(r.requestedInitialLoanAmount ?? 0),
        payload: sanitizePayloadForFirestore(r),
      };
      if (actorPartnerId) data.submittedByPartnerId = actorPartnerId;
      if (portalUid) data.portalUid = clampString(portalUid, 128);
      out.push({ docId, data });
    }
    return out;
  }

  private partnerToDoc(p: any, user: User) {
    const id = sanitizeDocId(p.id, 'PTR');
    const allowedStatus = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(p.status) ? p.status : 'ACTIVE';
    const rawEmail = String(p.linkedGoogleEmail || p.email || '').trim().toLowerCase();
    const linkedEmail = clampString(rawEmail.endsWith('@somiti.org') ? '' : rawEmail, 200);
    const emails = this.getAllowedEmailsList(linkedEmail ? [linkedEmail] : []);
    const portalUid = clampString(String(p.portalUid || '').trim(), 128);

    const aliasSet = new Set<string>();
    const addAlias = (v: unknown) => {
      const s = String(v || '').trim();
      if (s) {
        aliasSet.add(s);
        aliasSet.add(s.toUpperCase());
      }
    };
    addAlias(p.id);
    addAlias(p.partnerCode);
    addAlias(p.loginUserId);
    if (Array.isArray(p.previousIds)) {
      p.previousIds.forEach((entry: any) => addAlias(typeof entry === 'string' ? entry : entry?.oldId));
    }
    const matchesPartnerAlias = (rowId: unknown, rowCode?: unknown) => {
      const rId = String(rowId || '').trim();
      const rCode = String(rowCode || '').trim();
      return (
        (rId && (aliasSet.has(rId) || aliasSet.has(rId.toUpperCase()))) ||
        (rCode && (aliasSet.has(rCode) || aliasSet.has(rCode.toUpperCase())))
      );
    };

    const invs = readLocalJson<any[]>('bbl_partner_investments_v1', []);
    const wths = readLocalJson<any[]>('bbl_partner_withdrawals_v1', []);
    const mcs = readLocalJson<any[]>('bbl_partner_monthly_contributions', []);
    const finSettings = readLocalJson<any>('bbl_partner_financial_settings', null);
    const initialTarget = Number(p.initialDepositAmount) || Number(finSettings?.initialDepositTarget) || 10000;

    const partnerInvSum = invs
      .filter((i) => i?.approvalStatus === 'APPROVED' && matchesPartnerAlias(i?.partnerId, i?.partnerCode))
      .reduce((sum, i) => sum + (Number(i?.amount) || 0), 0);
    const partnerWthSum = wths
      .filter((w) => w?.status === 'APPROVED' && matchesPartnerAlias(w?.partnerId, w?.partnerCode))
      .reduce((sum, w) => sum + (Number(w?.requestedAmount) || 0), 0);
    const partnerMcPaid = mcs
      .filter((m) => matchesPartnerAlias(m?.partnerId))
      .reduce((sum, m) => sum + (Number(m?.paidAmount) || 0), 0);

    const partnerLedgersLoaded =
      !this.failedDomains.has('partner_records') && (invs.length > 0 || wths.length > 0);
    const hasHydratedLedgers = partnerLedgersLoaded;
    const computedInvested = hasHydratedLedgers
      ? partnerInvSum
      : toSafeNumber(p.totalInvested ?? p.totalAdditionalInvestment ?? p.equityCapital ?? 0);
    const computedWithdrawn = hasHydratedLedgers
      ? partnerWthSum
      : toSafeNumber(p.totalWithdrawn ?? p.totalCapitalReturned ?? 0);
    const runningInitial = Math.min(computedInvested, initialTarget);
    const totalAdditional = Math.max(0, computedInvested - runningInitial);
    const excessWthFromInitial = Math.max(0, computedWithdrawn - totalAdditional);
    const netInitial = Math.max(0, runningInitial - excessWthFromInitial);
    const netAdditional =
      runningInitial >= initialTarget
        ? Math.max(0, totalAdditional - computedWithdrawn - Math.min(partnerMcPaid, Math.max(0, totalAdditional - computedWithdrawn)))
        : 0;
    const waterfallBalance = netInitial + netAdditional;
    const computedBalance = toSafeNumber(
      hasHydratedLedgers ? waterfallBalance : (p.equityCapital ?? p.currentBalance ?? waterfallBalance),
      true
    );

    const docData: Record<string, any> = {
      id,
      partnerName: clampString(p.partnerName || '', 120),
      mobileNumber: clampString(p.mobileNumber || '', 30),
      status: allowedStatus,
      ownerUid: user.uid,
      authorizedEmails: emails,
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
      linkedGoogleEmail: linkedEmail,
      totalInvested: computedInvested,
      totalWithdrawn: computedWithdrawn,
      currentBalance: computedBalance,
      extraData: sanitizePayloadForFirestore(p),
    };
    if (portalUid) {
      docData.portalUid = portalUid;
    }
    return docData;
  }

  private docToPartner(d: any) {
    return {
      ...(d.extraData || {}),
      id: d.extraData?.id || d.id,
      partnerName: d.partnerName,
      mobileNumber: d.mobileNumber,
      linkedGoogleEmail: d.linkedGoogleEmail || d.extraData?.linkedGoogleEmail || '',
      portalUid: d.portalUid || d.extraData?.portalUid || '',
      portalAuthEmail: d.extraData?.portalAuthEmail || '',
      status: d.status,
      totalInvested: d.totalInvested ?? d.extraData?.totalInvested ?? d.extraData?.totalAdditionalInvestment ?? 0,
      totalWithdrawn: d.totalWithdrawn ?? d.extraData?.totalWithdrawn ?? d.extraData?.totalCapitalReturned ?? 0,
      currentBalance: d.currentBalance ?? d.extraData?.currentBalance ?? d.extraData?.equityCapital ?? 0,
    };
  }

  private buildPartnerRecordDocs(user: User) {
    const partnerEmailMap = this.getPartnerEmailMap();
    const partnerPortalUidMap = this.getPartnerPortalUidMap();
    const allPartnerEmails = this.getAllPartnerEmailsList();
    const allPartners = readLocalJson<any[]>('bbl_partners_v3', []);
    const partnerAliasToDocId = new Map<string, string>();
    for (const p of allPartners) {
      if (!p?.id) continue;
      const canonDocId = sanitizeDocId(p.id, 'PTR');
      const addAlias = (v: unknown) => {
        const s = String(v || '').trim();
        if (s) {
          partnerAliasToDocId.set(s, canonDocId);
          partnerAliasToDocId.set(s.toUpperCase(), canonDocId);
        }
      };
      addAlias(p.id);
      addAlias(p.partnerCode);
      addAlias(p.loginUserId);
      if (Array.isArray(p.previousIds)) {
        p.previousIds.forEach((entry: any) => addAlias(typeof entry === 'string' ? entry : entry?.oldId));
      }
    }
    const resolveCanonPartnerDocId = (raw: unknown): string => {
      const s = String(raw || '').trim();
      if (!s || s === 'ALL') return s === 'ALL' ? 'ALL' : '';
      return partnerAliasToDocId.get(s) || partnerAliasToDocId.get(s.toUpperCase()) || sanitizeDocId(s, 'PTR');
    };
    const requestKindDefaults = new Set([
      'PARTNER_REQUEST',
      'PROFILE_REQUEST',
      'SUPPORT_TICKET',
      'WITHDRAWAL',
      'APPLICATION',
    ]);
    const out: Array<{ docId: string; data: any }> = [];
    const seenDocIds = new Set<string>();
    const seenInvRcpKeys = new Set<string>();

    for (const mapping of PARTNER_RECORD_KEY_MAP) {
      const rawItems = readLocalJson<any[]>(mapping.key, []);
      if (!Array.isArray(rawItems)) continue;
      const items =
        mapping.kind === 'INVESTMENT'
          ? [...rawItems].sort((a, b) => {
              const aOk = a?.approvalStatus === 'APPROVED' ? 0 : 1;
              const bOk = b?.approvalStatus === 'APPROVED' ? 0 : 1;
              return aOk - bOk;
            })
          : rawItems;
      items.forEach((item, idx) => {
        const rawId = item?.id || item?.certificateNumber || `${mapping.kind}_${idx}`;
        const docId = sanitizeDocId(`${mapping.kind}_${rawId}`, mapping.kind);
        if (seenDocIds.has(docId)) return;
        if (mapping.kind === 'INVESTMENT' && item?.approvalStatus === 'APPROVED') {
          const rcpNo = normalizeReceiptAscii(item?.generatedReceiptNumber);
          if (rcpNo) {
            const rcpKey = `${rcpNo}|${item?.partnerId || ''}|${Number(item?.amount) || 0}|${String(item?.date || '').trim()}`;
            if (seenInvRcpKeys.has(rcpKey)) return;
            seenInvRcpKeys.add(rcpKey);
          }
        }
        seenDocIds.add(docId);
        const rawPartnerId = item?.convertedPartnerId || item?.partnerId || item?.applicantId || 'ALL';
        const pId = rawPartnerId === 'ALL' ? 'ALL' : resolveCanonPartnerDocId(rawPartnerId);
        const partnerEmail = partnerEmailMap.get(pId) || partnerEmailMap.get(String(rawPartnerId));
        const rawActorPartnerId = String(item?.submittedByPartnerId || '').trim();
        const actorPartnerId = rawActorPartnerId ? resolveCanonPartnerDocId(rawActorPartnerId) : '';
        const actorEmail = actorPartnerId
          ? partnerEmailMap.get(actorPartnerId) || partnerEmailMap.get(rawActorPartnerId)
          : undefined;
        const actorPortalUid = actorPartnerId
          ? partnerPortalUidMap.get(actorPartnerId) ||
            partnerPortalUidMap.get(rawActorPartnerId) ||
            (this.isPortalPasswordSession ? user.uid : '')
          : '';
        const partnerPortalUid = actorPartnerId
          ? actorPortalUid
          : partnerPortalUidMap.get(pId) ||
            partnerPortalUidMap.get(String(rawPartnerId)) ||
            (this.isPortalPasswordSession ? user.uid : '');
        const extraEmails = [partnerEmail, actorEmail].filter((e): e is string => Boolean(e));
        const defaultStatus =
          mapping.kind === 'SUPPORT_TICKET'
            ? 'OPEN'
            : requestKindDefaults.has(mapping.kind)
            ? 'PENDING'
            : 'ACTIVE';
        const data: Record<string, any> = {
          id: docId,
          recordKind: mapping.kind,
          partnerId: pId,
          ownerUid: user.uid,
          authorizedEmails: this.getAllowedEmailsList(extraEmails),
          amount: toSafeNumber(
            item?.requestedAmount ??
              item?.proposedTotalInvestment ??
              item?.amount ??
              item?.profitAmount ??
              item?.totalAmount ??
              0
          ),
          status: clampString(item?.status || defaultStatus, 40),
          payload: sanitizePayloadForFirestore(item),
        };
        if (actorPartnerId) {
          data.submittedByPartnerId = actorPartnerId;
        }
        if (PARTNER_SHARED_RECORD_KINDS.has(mapping.kind) && this.isCloudAdmin) {
          data.partnerScope = 'PARTNER_VIEW';
          data.partnerEmails = allPartnerEmails;
        }
        if (partnerPortalUid) {
          data.portalUid = clampString(partnerPortalUid, 128);
        }
        out.push({ docId, data });
      });
    }
    return out;
  }

  private replacePartnerReceiptsFromRemote(remoteItems: any[]): any[] {
    // SAFETY LOCK: Never silently drop valid cloud partner receipts based on retired purge/wipe/reset cutoffs.
    const byKey = new Map<string, any>();
    const activeInvReceiptNos = new Set(
      readLocalJson<any[]>('bbl_partner_investments_v1', [])
        .filter((i) => i && i.approvalStatus === 'APPROVED' && (Number(i.amount) || 0) > 0)
        .map((i) => normalizeReceiptAscii(i.generatedReceiptNumber))
        .filter(Boolean)
    );
    const keyOf = (r: any) => {
      const rNo = normalizeReceiptAscii(r?.receiptNumber);
      return rNo ? `${String(r?.memberId || '').trim()}|${rNo}` : normalizeReceiptAscii(r?.transactionId);
    };

    if (Array.isArray(remoteItems)) {
      for (const item of remoteItems) {
        if (!item) continue;
        const rNo = normalizeReceiptAscii(item?.receiptNumber);
        const isActiveInvRcp = Boolean(rNo && activeInvReceiptNos.has(rNo));
        if (item?.postedStatus === 'REVERSED') {
          continue;
        }
        if (rNo && !isActiveInvRcp && isPartnerReceiptNumberRetired(rNo)) continue;
        if ((Number(item?.amount) || 0) <= 0) continue;
        const k = keyOf(item);
        if (k) byKey.set(k, rNo && rNo !== item.receiptNumber ? { ...item, receiptNumber: rNo } : item);
      }
    }
    const clean = Array.from(byKey.values());
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', clean, { skipEmit: true });
    return clean;
  }

  private mergeAndPersistPartnerReceipts(remoteItems: any[]): any[] {
    // SAFETY LOCK: Never silently drop valid partner receipts; always scope receipt keys by owning memberId!
    const localItems = readLocalJson<any[]>('bbl_partner_receipts_v1', []);
    const byKey = new Map<string, any>();
    const activeInvReceiptNos = new Set(
      readLocalJson<any[]>('bbl_partner_investments_v1', [])
        .filter((i) => i && i.approvalStatus === 'APPROVED' && (Number(i.amount) || 0) > 0)
        .map((i) => normalizeReceiptAscii(i.generatedReceiptNumber))
        .filter(Boolean)
    );
    const keyOf = (r: any) => {
      const rNo = normalizeReceiptAscii(r?.receiptNumber);
      return rNo ? `${String(r?.memberId || '').trim()}|${rNo}` : normalizeReceiptAscii(r?.transactionId);
    };

    if (Array.isArray(localItems)) {
      for (const item of localItems) {
        if (!item) continue;
        const rNo = normalizeReceiptAscii(item?.receiptNumber);
        const isActiveInvRcp = Boolean(rNo && activeInvReceiptNos.has(rNo));
        if (item?.postedStatus === 'REVERSED') continue;
        if (rNo && !isActiveInvRcp && isPartnerReceiptNumberRetired(rNo)) continue;
        if ((Number(item?.amount) || 0) <= 0) continue;
        const k = keyOf(item);
        if (k) byKey.set(k, rNo && rNo !== item.receiptNumber ? { ...item, receiptNumber: rNo } : item);
      }
    }
    if (Array.isArray(remoteItems)) {
      for (const item of remoteItems) {
        if (!item) continue;
        const rNo = normalizeReceiptAscii(item?.receiptNumber);
        const isActiveInvRcp = Boolean(rNo && activeInvReceiptNos.has(rNo));
        if (item?.postedStatus === 'REVERSED') continue;
        if (rNo && !isActiveInvRcp && isPartnerReceiptNumberRetired(rNo)) continue;
        if ((Number(item?.amount) || 0) <= 0) continue;
        const k = keyOf(item);
        if (!k) continue;
        byKey.set(k, rNo && rNo !== item.receiptNumber ? { ...item, receiptNumber: rNo } : item);
      }
    }
    const merged = Array.from(byKey.values());
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', merged, { skipEmit: true });
    return merged;
  }

  private applyPartnerRecordDocs(
    docs: any[],
    preserveLocalPending = false,
    replaceAllFinancialKinds = false
  ): string[] {
    const updatedKeys: string[] = [];
    const tombstones = getDeletedDocTombstones('partner_records');
    // SAFETY LOCK: All legacy purge/full-wipe/reset cutoff filters are permanently disabled
    // so every valid partner deposit, withdrawal, and receipt stored in Cloud Firestore is preserved.
    const sajalPurged = false;
    const sajalIds = new Set<string>();
    const fullLedgerWiped = false;
    const isCreatedAfterFullWipe = (_item: any, _kind?: string, _wrapperDoc?: any): boolean => true;
    const isPreShReset = (_payload: any, _kind: string, _wrapperDoc?: any): boolean => false;

    // First collect all active, approved, non-reversed receipt numbers from Firestore so stale local
    // retired receipt guards on another origin/browser can never hide a valid cloud deposit.
    const activeCloudReceiptNos = new Set<string>();
    for (const d of docs) {
      if (d?.id && tombstones.has(String(d.id))) continue;
      const payload = d?.payload || d;
      if (sajalPurged && isSajal12860MistakenItem(payload, sajalIds)) continue;
      const kind = String(d?.recordKind || '');
      if (isPreShReset(payload, kind, d)) continue;
      if (fullLedgerWiped && PARTNER_WIPED_RECORD_KINDS.has(kind) && !isCreatedAfterFullWipe(payload, kind, d)) {
        continue;
      }
      const isApprovedActive =
        (kind === 'INVESTMENT' &&
          payload?.approvalStatus === 'APPROVED' &&
          (Number(payload?.amount) || 0) > 0 &&
          !String(payload?.adminNote || '').includes('বাতিল/রিভার্সকৃত')) ||
        (kind === 'WITHDRAWAL' && payload?.status === 'APPROVED') ||
        (kind === 'PROFIT_PAYMENT' && payload?.status === 'POSTED');
      if (!isApprovedActive) continue;
      const rcpNo = normalizeReceiptAscii(payload?.generatedReceiptNumber || payload?.receiptNumber);
      if (rcpNo) activeCloudReceiptNos.add(rcpNo);
    }
    if (activeCloudReceiptNos.size > 0) {
      unretirePartnerReceiptNumbers(Array.from(activeCloudReceiptNos), { skipEmit: true });
    }

    const cleanDocs = docs.filter((d) => {
      if (d?.id && tombstones.has(String(d.id))) return false;
      const payload = d?.payload || d;
      if (sajalPurged && isSajal12860MistakenItem(payload, sajalIds)) return false;
      const kind = String(d?.recordKind || '');
      if (isPreShReset(payload, kind, d)) return false;
      if (fullLedgerWiped && PARTNER_WIPED_RECORD_KINDS.has(kind) && !isCreatedAfterFullWipe(payload, kind, d)) {
        return false;
      }
      const rcpNo = normalizeReceiptAscii(payload?.generatedReceiptNumber || payload?.receiptNumber);
      if (rcpNo && !activeCloudReceiptNos.has(rcpNo) && isPartnerReceiptNumberRetired(rcpNo)) return false;
      if (
        kind === 'INVESTMENT' &&
        payload?.approvalStatus === 'REJECTED' &&
        String(payload?.adminNote || '').includes('বাতিল/রিভার্সকৃত')
      ) {
        return false;
      }
      if (
        kind === 'PARTNER_REQUEST' &&
        payload?.status === 'REJECTED' &&
        String(payload?.adminReviewNote || '').includes('রিভার্সকৃত')
      ) {
        return false;
      }
      return true;
    });
    const pendingPreserveKinds = new Set([
      'PARTNER_REQUEST',
      'PROFILE_REQUEST',
      'SUPPORT_TICKET',
      'WITHDRAWAL',
      'APPLICATION',
    ]);
    const financialUnionKinds = new Set([
      'INVESTMENT',
      'WITHDRAWAL',
      'DISTRIBUTION',
      'PROFIT_ALLOCATION',
      'PROFIT_PAYMENT',
      'MONTHLY_CONTRIBUTION',
      'SHARE_SNAPSHOT',
      'APPLICATION',
      'CERTIFICATE',
      'CERT_AUDIT',
      'LIFECYCLE_REQUEST',
    ]);
    const getRecordKey = (item: any, kind: string): string => {
      if (kind === 'MONTHLY_CONTRIBUTION') {
        return String(item?.id || `${item?.partnerId || ''}_${item?.monthKey || ''}`);
      }
      return String(item?.id || item?.certificateNumber || '');
    };

    for (const mapping of PARTNER_RECORD_KEY_MAP) {
      const filtered = cleanDocs
        .filter((d) => d.recordKind === mapping.kind && d.payload)
        .map((d) => d.payload);

      if (preserveLocalPending && pendingPreserveKinds.has(mapping.kind)) {
        const remoteIds = new Set(filtered.map((item: any) => getRecordKey(item, mapping.kind)).filter(Boolean));
        const localUnpushed = readLocalJson<any[]>(mapping.key, []).filter((item) => {
          if (sajalPurged && isSajal12860MistakenItem(item, sajalIds)) return false;
          if (fullLedgerWiped && PARTNER_WIPED_RECORD_KINDS.has(mapping.kind) && !isCreatedAfterFullWipe(item, mapping.kind)) {
            return false;
          }
          const key = getRecordKey(item, mapping.kind);
          if (!key || remoteIds.has(key)) return false;
          const docId = sanitizeDocId(`${mapping.kind}_${item?.id || key}`, mapping.kind);
          if (tombstones.has(docId)) return false;
          if (this.isCloudAdmin) return this.hasUnsyncedLocalChanges('partner_records');
          return ['PENDING', 'OPEN'].includes(item?.status);
        });
        persistLedgerJsonLocalAndIdb(mapping.key, [...localUnpushed, ...filtered], { skipEmit: true });
      } else if (!replaceAllFinancialKinds && financialUnionKinds.has(mapping.kind)) {
        const remoteIds = new Set(filtered.map((item: any) => getRecordKey(item, mapping.kind)).filter(Boolean));
        const localMissing = readLocalJson<any[]>(mapping.key, []).filter((item) => {
          if (sajalPurged && isSajal12860MistakenItem(item, sajalIds)) return false;
          if (fullLedgerWiped && PARTNER_WIPED_RECORD_KINDS.has(mapping.kind) && !isCreatedAfterFullWipe(item, mapping.kind)) {
            return false;
          }
          const key = getRecordKey(item, mapping.kind);
          if (!key || remoteIds.has(key)) return false;
          const docId = sanitizeDocId(`${mapping.kind}_${item?.id || key}`, mapping.kind);
          if (tombstones.has(docId)) return false;
          return true;
        });
        persistLedgerJsonLocalAndIdb(mapping.key, [...localMissing, ...filtered], { skipEmit: true });
      } else {
        if (filtered.length === 0 && this.failedDomains.has('partner_records')) {
          const existingLocal = readLocalJson<any[]>(mapping.key, []);
          if (Array.isArray(existingLocal) && existingLocal.length > 0) {
            continue;
          }
        }
        persistLedgerJsonLocalAndIdb(mapping.key, filtered, { skipEmit: true });
      }
      updatedKeys.push(mapping.key);
    }
    return updatedKeys;
  }

  private businessToDoc(b: any, user: User) {
    const id = sanitizeDocId(b.id, 'BIZ');
    return {
      id,
      name: clampString(b.nameBn || b.nameEn || 'Business', 150),
      status: clampString(b.status || 'ACTIVE', 40),
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(),
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
      capitalInvested: toSafeNumber(b.currentCapital ?? b.initialCapital ?? 0),
      payload: sanitizePayloadForFirestore(b),
    };
  }

  private transactionToDoc(t: any, user: User) {
    const id = sanitizeDocId(t.id, 'TRX');
    const refTypes = ['MEMBER', 'PARTNER', 'LOAN', 'SAVINGS', 'DPS', 'INSURANCE', 'ADMISSION', 'EXPENSE', 'BUSINESS'];
    const methods = ['CASH', 'BANK', 'BKASH', 'NAGAD', 'ROCKET'];
    const statuses = ['PENDING', 'APPROVED', 'POSTED', 'REJECTED', 'CANCELLED'];
    return {
      id,
      date: clampString(t.date || '', 40),
      timestamp: clampString(t.timestamp || '', 40),
      referenceType: refTypes.includes(t.referenceType) ? t.referenceType : 'LOAN',
      referenceId: clampString(t.referenceId || '', 80),
      referenceName: clampString(t.referenceName || '', 150),
      transactionType: clampString(t.transactionType || '', 250),
      amount: toSafeNumber(t.amount),
      paymentMethod: methods.includes(t.paymentMethod) ? t.paymentMethod : 'CASH',
      debitAccount: clampString(t.debitAccount || '', 100),
      creditAccount: clampString(t.creditAccount || '', 100),
      approvalStatus: statuses.includes(t.approvalStatus) ? t.approvalStatus : 'POSTED',
      approvedBy: clampString(t.approvedBy || '', 120),
      postedBy: clampString(t.postedBy || '', 120),
      receiptNumber: clampString(t.receiptNumber || '', 64),
      auditTrail: clampString(t.auditTrail || '', 400),
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(),
      partnerScope: 'PARTNER_VIEW',
      partnerEmails: this.getAllPartnerEmailsList(),
    };
  }

  private docToTransaction(d: any) {
    return {
      id: d.id,
      date: d.date,
      timestamp: d.timestamp,
      referenceType: d.referenceType,
      referenceId: d.referenceId,
      referenceName: d.referenceName,
      transactionType: d.transactionType,
      amount: d.amount,
      paymentMethod: d.paymentMethod,
      debitAccount: d.debitAccount,
      creditAccount: d.creditAccount,
      approvalStatus: d.approvalStatus,
      approvedBy: d.approvedBy,
      postedBy: d.postedBy,
      receiptNumber: d.receiptNumber,
      auditTrail: d.auditTrail,
    };
  }

  private approvalToDoc(a: any, user: User) {
    const id = sanitizeDocId(a.id, 'APP');
    const statuses = ['PENDING', 'APPROVED', 'REJECTED', 'REVISION_NEEDED'];
    return {
      id,
      type: clampString(a.type || 'LOAN_REQUEST', 64),
      applicantName: clampString(a.applicantName || '', 150),
      applicantId: clampString(a.applicantId || '', 80),
      amount: toSafeNumber(a.amount),
      requestDate: clampString(a.requestDate || '', 40),
      status: statuses.includes(a.status) ? a.status : 'PENDING',
      details: clampString(a.details || '', 500),
      submittedBy: clampString(a.submittedBy || '', 120),
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(),
    };
  }

  private docToApproval(d: any) {
    return {
      id: d.id,
      type: d.type,
      applicantName: d.applicantName,
      applicantId: d.applicantId,
      amount: d.amount,
      requestDate: d.requestDate,
      status: d.status,
      details: d.details,
      submittedBy: d.submittedBy,
    };
  }

  private noticeToDoc(n: any, user: User) {
    const id = sanitizeDocId(n.id, 'NTC');
    return {
      id,
      title: clampString(n.titleBn || n.title || 'Notice', 200),
      content: clampString(n.contentBn || n.content || '', 2000),
      targetAudience: clampString(n.targetAudience || 'ALL', 40),
      isPublished: Boolean(n.isPublished ?? (n.status ? n.status === 'PUBLISHED' : true)),
      ownerUid: user.uid,
      authorizedEmails: this.getAllowedEmailsList(),
      payload: sanitizePayloadForFirestore(n),
    };
  }

  public async syncPortalUsageCheckpoint(role: PortalActorRole, actorId: string): Promise<void> {
    const user = this.currentUser;
    if (!user || this.isCloudAdmin || this.isWriteQuotaPaused()) return;
    const cleanActorId = String(actorId || '').trim();
    if (!cleanActorId) return;

    const rec = portalUsageService.getUsageRecord(role, cleanActorId, user.uid);
    const safeActorId = sanitizeDocId(cleanActorId, role === 'PARTNER' ? 'PTR' : 'M');
    const docData = {
      uid: user.uid,
      role,
      actorId: safeActorId,
      dateKey: clampString(rec.dateKey || '', 16),
      activeSeconds: Math.min(86400, Math.max(0, Math.round(rec.activeSeconds || 0))),
      visits: Math.min(1000, Math.max(0, Math.round(rec.visits || 0))),
      syncCount: Math.min(1000, Math.max(0, Math.round(rec.syncCount || 0))),
      lastSyncMs: Math.max(0, Math.round(rec.lastSyncMs || 0)),
      lastResetStamp: clampString(rec.lastResetStamp || '', 40),
      ownerUid: user.uid,
    };

    const usageHash = stableStringify({
      dateKey: docData.dateKey,
      activeSeconds: docData.activeSeconds,
      visits: docData.visits,
      syncCount: docData.syncCount,
      lastResetStamp: docData.lastResetStamp,
    });
    if (this.lastPortalUsageHash === usageHash && this.knownDocIds.get('portal_usage')?.has(user.uid)) {
      return;
    }

    try {
      await this.upsertDoc('portal_usage', user.uid, docData, [
        'dateKey',
        'activeSeconds',
        'visits',
        'syncCount',
        'lastSyncMs',
        'lastResetStamp',
        'updatedAt',
      ]);
      this.lastPortalUsageHash = usageHash;
      portalUsageService.markCloudCheckpointDone(role, cleanActorId);
    } catch (err: any) {
      if (this.isQuotaExceededError(err)) {
        this.triggerQuotaCooldown(err);
      } else {
        console.warn('Portal usage checkpoint skipped:', err?.message || err);
      }
    }
  }

  public pauseForPortalQuotaLimit(): void {
    // Partners & Members are never paused or locked out by quota limits.
  }

  public resumeScopedListenersIfAllowed(role: PortalActorRole, actorId: string): void {
    if (this.isCloudAdmin || !this.currentUser) return;
    const ctx = this.scopedListenerContext;
    if (!ctx) return;
    portalUsageService.recordCloudSyncCompleted(role, actorId, this.currentUser.uid);
    void this.syncPortalUsageCheckpoint(role, actorId);
    this.teardownNonPolicySnapshotListeners(true);
    this.attachScopedRealtimeListeners(ctx.scopeValue, ctx.isPasswordSession, ctx.isPartnerUser, {
      role,
      actorId,
    });
  }

  public async fetchAllPortalUsageRecordsForAdmin(): Promise<PortalUsageRecord[]> {
    if (!this.isCloudAdmin || !this.currentUser || this.isWriteQuotaPaused()) {
      return [];
    }
    try {
      const snap = await getDocs(collection(db, 'portal_usage'));
      const records: PortalUsageRecord[] = [];
      for (const docSnap of snap.docs) {
        const d = docSnap.data();
        if (!d || (d.role !== 'MEMBER' && d.role !== 'PARTNER') || !d.actorId) continue;
        const rec: PortalUsageRecord = {
          uid: String(d.uid || docSnap.id),
          role: d.role,
          actorId: String(d.actorId),
          dateKey: String(d.dateKey || ''),
          activeSeconds: Number(d.activeSeconds || 0),
          visits: Number(d.visits || 0),
          syncCount: Number(d.syncCount || 0),
          lastSyncMs: Number(d.lastSyncMs || 0),
          lastResetStamp: String(d.lastResetStamp || ''),
          updatedAt: new Date().toISOString(),
        };
        records.push(rec);
        portalUsageService.mergeRemoteUsageRecord(rec);
      }
      return records;
    } catch (err: any) {
      if (this.isQuotaExceededError(err)) {
        this.triggerQuotaCooldown(err);
      } else {
        console.warn('Admin fetch portal_usage skipped:', err?.message || err);
      }
      return [];
    }
  }
}

export const cloudSyncService = new CloudSyncService();
