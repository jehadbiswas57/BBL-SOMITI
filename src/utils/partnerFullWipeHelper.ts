import { PartnerRecord } from '../types/partner';
import { PartnerApplicationRecord } from '../types/partnerApplication';
import { getDeletedDocTombstones, markDocDeletedTombstones } from './memberIdbStorage';
import {
  persistLedgerJsonLocalAndIdb,
  persistPartnersLocalAndIdb,
} from './partnerIdbStorage';
import {
  collectActivePartnerReceiptNumbersFromLocal,
  readReceiptSerialGuard,
  rebuildPartnerSerialGuardFromActive,
  sanitizeCloudDocId,
  writeReceiptSerialGuard,
} from './receiptDeletionRegistry';
import { buildLiveFinancialState } from './somitiFundHelper';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';

export const PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG = 'bbl_partner_ledger_wipe_2026_v1';
export const PARTNER_FULL_LEDGER_WIPE_TS_KEY = 'bbl_partner_ledger_wipe_2026_ts_v1';

/**
 * Only partner financial/transaction/receipt record kinds are wiped.
 * Profile & document kinds (`APPLICATION`, `CERTIFICATE`, `CERT_AUDIT`,
 * `PROFILE_REQUEST`, `SUPPORT_TICKET`, `SOCIETY_NOTICE`) are strictly preserved.
 */
export const PARTNER_WIPED_RECORD_KINDS = new Set<string>([
  'INVESTMENT',
  'WITHDRAWAL',
  'DISTRIBUTION',
  'PARTNER_REQUEST',
  'PROFIT_ALLOCATION',
  'PROFIT_PAYMENT',
  'MONTHLY_CONTRIBUTION',
  'SHARE_SNAPSHOT',
  'LIFECYCLE_REQUEST',
]);

const WIPED_PARTNER_LEDGER_MAPPINGS: Array<{ key: string; kind: string }> = [
  { key: 'bbl_partner_investments_v1', kind: 'INVESTMENT' },
  { key: 'bbl_partner_withdrawals_v1', kind: 'WITHDRAWAL' },
  { key: 'bbl_partner_distributions_v1', kind: 'DISTRIBUTION' },
  { key: 'bbl_partner_payments_v3', kind: 'PARTNER_REQUEST' },
  { key: 'bbl_partner_profit_allocations_v1', kind: 'PROFIT_ALLOCATION' },
  { key: 'bbl_partner_profit_payments_v1', kind: 'PROFIT_PAYMENT' },
  { key: 'bbl_partner_monthly_contributions', kind: 'MONTHLY_CONTRIBUTION' },
  { key: 'bbl_partner_share_snapshots_v1', kind: 'SHARE_SNAPSHOT' },
  { key: 'bbl_partner_lifecycle_requests_v1', kind: 'LIFECYCLE_REQUEST' },
];

export interface PartnerFullLedgerWipeResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
  deletedPartnerRecordDocIds: string[];
  deletedTransactionDocIds: string[];
  deletedApprovalDocIds: string[];
  deletedMemberReceiptDocIds: string[];
  wipedAtMs: number;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function isPartnerFinancialApprovalDoc(a: any): boolean {
  if (!a || typeof a !== 'object') return false;
  const payload = a?.payload && typeof a.payload === 'object' ? a.payload : a;
  const typeStr = String(payload?.type || a?.type || '').toUpperCase();
  const catStr = String(payload?.category || a?.category || '').toUpperCase();
  const refType = String(payload?.referenceType || a?.referenceType || '').toUpperCase();

  if (typeStr.includes('APPLICATION') || typeStr.includes('PROFILE')) return false;
  if (catStr.includes('APPLICATION') || catStr.includes('PROFILE')) return false;
  if (refType === 'PARTNER') return true;

  if (
    [
      'PARTNER_INVESTMENT',
      'PARTNER_PAYMENT',
      'PARTNER_WITHDRAWAL',
      'PARTNER_DEPOSIT',
      'PARTNER_PROFIT',
      'PARTNER_CONTRIBUTION',
    ].some((prefix) => typeStr.includes(prefix))
  ) {
    return true;
  }

  return catStr.includes('PARTNER');
}

export function isPartnerReceiptDoc(d: any): boolean {
  if (!d || typeof d !== 'object') return false;
  const extra = d?.extraData && typeof d.extraData === 'object' ? d.extraData : d;
  return extra?.variant === 'PARTNER' || d?.variant === 'PARTNER';
}

function zeroPartnerFinancialFields(p: PartnerRecord): PartnerRecord {
  const next: PartnerRecord = {
    ...p,
    actualInitialDeposit: 0,
    additionalBalance: 0,
    totalAdditionalDeposits: 0,
    totalMonthlyContributionsPaid: 0,
    initialDepositStatus: 'DUE',
    totalInvested: 0,
    totalAdditionalInvestment: 0,
    totalWithdrawn: 0,
    totalCapitalReturned: 0,
    equityCapital: 0,
    currentBalance: 0,
    totalProfitEarned: 0,
    totalProfitWithdrawn: 0,
    currentProfitBalance: 0,
    sharePercent: 0,
    agreedProfitSharePercent: 0,
    monthlyDeposits: {},
  };
  delete (next as Partial<PartnerRecord>).lastTransactionDate;
  return next;
}

function hasPartnerNonZeroFinancialFields(p: PartnerRecord): boolean {
  return (
    (Number(p.actualInitialDeposit) || 0) !== 0 ||
    (Number(p.additionalBalance) || 0) !== 0 ||
    (Number(p.totalAdditionalDeposits) || 0) !== 0 ||
    (Number(p.totalMonthlyContributionsPaid) || 0) !== 0 ||
    p.initialDepositStatus !== 'DUE' ||
    (Number(p.totalInvested) || 0) !== 0 ||
    (Number(p.totalAdditionalInvestment) || 0) !== 0 ||
    (Number(p.totalWithdrawn) || 0) !== 0 ||
    (Number(p.totalCapitalReturned) || 0) !== 0 ||
    (Number(p.equityCapital) || 0) !== 0 ||
    (Number(p.currentBalance) || 0) !== 0 ||
    (Number(p.totalProfitEarned) || 0) !== 0 ||
    (Number(p.totalProfitWithdrawn) || 0) !== 0 ||
    (Number(p.currentProfitBalance) || 0) !== 0 ||
    (Number(p.sharePercent) || 0) !== 0 ||
    (Number(p.agreedProfitSharePercent) || 0) !== 0 ||
    Object.keys(p.monthlyDeposits || {}).length > 0
  );
}

function getRecordKey(item: any, kind: string): string {
  if (kind === 'MONTHLY_CONTRIBUTION') {
    return String(item?.id || `${item?.partnerId || ''}_${item?.monthKey || ''}`);
  }
  return String(item?.id || item?.certificateNumber || '');
}

function isCreatedBeforeCutoff(item: any, cutoffMs: number): boolean {
  if (!item || typeof item !== 'object' || !Number.isFinite(cutoffMs) || cutoffMs <= 0) return false;
  for (const rawTs of [
    item.createdAt,
    item.approvedAt,
    item.submittedAt,
    item.reviewedAt,
    item.distributedAt,
    item.paidDate,
    item.date,
    item.updatedAt,
  ]) {
    if (!rawTs) continue;
    const rawStr = String(rawTs).trim();
    const parseInput = /^\d{4}-\d{2}-\d{2}$/.test(rawStr) ? `${rawStr}T23:59:59.999Z` : rawStr;
    const ms = Date.parse(parseInput);
    if (Number.isFinite(ms)) {
      return ms <= cutoffMs + 2000;
    }
  }
  return false;
}

/**
 * Removes ALL partner financial transactions, deposits, withdrawals, monthly contributions,
 * profit allocations/payouts, share snapshots, financial requests, and money receipts locally & from IDB,
 * while strictly preserving every partner profile, credentials, linkedGoogleEmail, NID/nominee/bank info,
 * photos, agreements, uploaded documents, certificates, profile requests, support tickets, and notices.
 */
export function runSilentPartnerFullLedgerWipe(_options?: {
  ignoreLocalFlag?: boolean;
  cutoffMs?: number;
}): PartnerFullLedgerWipeResult {
  // Permanently disabled: legacy full-ledger wipe must NEVER run automatically or hide partner deposits.
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG);
      localStorage.removeItem(PARTNER_FULL_LEDGER_WIPE_TS_KEY);
    }
  } catch {}
  return {
    changed: false,
    changedKeys: [],
    affectedDomains: [],
    deletedPartnerRecordDocIds: [],
    deletedTransactionDocIds: [],
    deletedApprovalDocIds: [],
    deletedMemberReceiptDocIds: [],
    wipedAtMs: 0,
  };
}

function __legacyUnusedPartnerFullLedgerWipeBody(): PartnerFullLedgerWipeResult {
  const options: { ignoreLocalFlag?: boolean; cutoffMs?: number } = {};
  const emptyRes: PartnerFullLedgerWipeResult = {
    changed: false,
    changedKeys: [],
    affectedDomains: [],
    deletedPartnerRecordDocIds: [],
    deletedTransactionDocIds: [],
    deletedApprovalDocIds: [],
    deletedMemberReceiptDocIds: [],
    wipedAtMs: Number(readJson<string>(PARTNER_FULL_LEDGER_WIPE_TS_KEY, '0')) || 0,
  };
  if (typeof window === 'undefined') return emptyRes;

  const alreadyWiped = localStorage.getItem(PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG) === 'true';
  if (!options?.ignoreLocalFlag && alreadyWiped) {
    return emptyRes;
  }

  const cutoffMs =
    typeof options?.cutoffMs === 'number' && Number.isFinite(options.cutoffMs) && options.cutoffMs > 0
      ? options.cutoffMs
      : 0;
  const wipedAtMs = cutoffMs || Date.now();

  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  const deletedPartnerRecordDocIds: string[] = [];
  const deletedTransactionDocIds: string[] = [];
  const deletedApprovalDocIds: string[] = [];
  const deletedMemberReceiptDocIds: string[] = [];

  // 1. Wipe all financial partner_records collections (both localStorage & IDB)
  for (const mapping of WIPED_PARTNER_LEDGER_MAPPINGS) {
    const existing = readJson<any[]>(mapping.key, []);
    const safeList = Array.isArray(existing) ? existing : [];
    const kept: any[] = [];
    for (let idx = 0; idx < safeList.length; idx++) {
      const item = safeList[idx];
      if (!item) continue;
      if (cutoffMs > 0 && !isCreatedBeforeCutoff(item, cutoffMs)) {
        kept.push(item);
        continue;
      }
      const rawId = getRecordKey(item, mapping.kind) || `${mapping.kind}_${idx}`;
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`${mapping.kind}_${rawId}`, mapping.kind));
    }
    if (kept.length !== safeList.length || (cutoffMs === 0 && safeList.length > 0)) {
      persistLedgerJsonLocalAndIdb(mapping.key, kept, { skipEmit: true });
      changedKeys.add(mapping.key);
      affectedDomains.add('partner_records');
    } else if (cutoffMs === 0 && localStorage.getItem(mapping.key) !== '[]') {
      persistLedgerJsonLocalAndIdb(mapping.key, [], { skipEmit: true });
    }
  }

  // 2. Wipe partner money receipts ledger
  const existingPartnerReceipts = readJson<any[]>('bbl_partner_receipts_v1', []);
  const keptPartnerReceipts =
    cutoffMs > 0 && Array.isArray(existingPartnerReceipts)
      ? existingPartnerReceipts.filter((r) => !isCreatedBeforeCutoff(r, cutoffMs))
      : [];
  if (
    keptPartnerReceipts.length !== (Array.isArray(existingPartnerReceipts) ? existingPartnerReceipts.length : 0) ||
    (cutoffMs === 0 && localStorage.getItem('bbl_partner_receipts_v1') !== '[]')
  ) {
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', keptPartnerReceipts, { skipEmit: true });
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
  }

  // 3. Clear partner financial settings change history (keep bbl_partner_financial_settings intact)
  if (cutoffMs === 0) {
    try {
      const prevHist = readJson<any[]>('bbl_partner_financial_settings_history', []);
      if (Array.isArray(prevHist) && prevHist.length > 0) {
        localStorage.setItem('bbl_partner_financial_settings_history', '[]');
        changedKeys.add('bbl_partner_financial_settings_history');
        affectedDomains.add('somiti_settings');
      }
    } catch {}
  }

  // 4. Wipe ONLY PARTNER rows from member_receipts cache (preserve all MEMBER receipts 100%)
  const existingMemberReceipts = readJson<any[]>('bbl_somiti_receipts_v1', []);
  if (Array.isArray(existingMemberReceipts) && existingMemberReceipts.length > 0) {
    const keptMemberReceipts = existingMemberReceipts.filter((r) => {
      if (!r || r.variant !== 'PARTNER') return true;
      if (cutoffMs > 0 && !isCreatedBeforeCutoff(r, cutoffMs)) return true;
      const rNo = String(r.receiptNumber || '').trim();
      const docId = sanitizeCloudDocId(rNo ? `RCP_${rNo}` : r.transactionId || `RCP_${Date.now()}`, 'RCP');
      deletedMemberReceiptDocIds.push(docId);
      return false;
    });
    if (keptMemberReceipts.length !== existingMemberReceipts.length) {
      localStorage.setItem('bbl_somiti_receipts_v1', JSON.stringify(keptMemberReceipts));
      changedKeys.add('bbl_somiti_receipts_v1');
      affectedDomains.add('member_receipts');
    }
  }

  // 5. Filter out ONLY PARTNER transactions from general ledger (preserve all Member/Loan/Savings/Expense/Business rows)
  const existingTransactions = readJson<any[]>('bbl_transactions_v1', []);
  if (Array.isArray(existingTransactions) && existingTransactions.length > 0) {
    const keptTransactions = existingTransactions.filter((t) => {
      if (!t || t.referenceType !== 'PARTNER') return true;
      if (cutoffMs > 0 && !isCreatedBeforeCutoff(t, cutoffMs)) return true;
      if (t.id) {
        deletedTransactionDocIds.push(sanitizeCloudDocId(String(t.id), 'TRX'));
      }
      return false;
    });
    if (keptTransactions.length !== existingTransactions.length) {
      persistLedgerJsonLocalAndIdb('bbl_transactions_v1', keptTransactions, { skipEmit: true });
      changedKeys.add('bbl_transactions_v1');
      affectedDomains.add('transactions');
    }
  }

  // 6. Filter out ONLY partner financial approval queue items
  const existingApprovals = readJson<any[]>('bbl_approvals_v1', []);
  if (Array.isArray(existingApprovals) && existingApprovals.length > 0) {
    const keptApprovals = existingApprovals.filter((a) => {
      if (!isPartnerFinancialApprovalDoc(a)) return true;
      if (cutoffMs > 0 && !isCreatedBeforeCutoff(a, cutoffMs)) return true;
      if (a?.id) {
        deletedApprovalDocIds.push(sanitizeCloudDocId(String(a.id), 'APP'));
      }
      return false;
    });
    if (keptApprovals.length !== existingApprovals.length) {
      localStorage.setItem('bbl_approvals_v1', JSON.stringify(keptApprovals));
      changedKeys.add('bbl_approvals_v1');
      affectedDomains.add('approvals');
    }
  }

  // 7. Reset partner receipt serial counter cleanly while keeping member receipt guard intact
  {
    const guard = readReceiptSerialGuard();
    const guardResetMs = guard.partnerResetAt ? Date.parse(guard.partnerResetAt) || 0 : 0;
    const resetStampIso = new Date(wipedAtMs).toISOString();
    if (cutoffMs === 0) {
      if (guard.partnerRetiredNumbers.length > 0 || guard.maxPartnerSerial > 0 || !guard.partnerResetAt) {
        writeReceiptSerialGuard(
          {
            ...guard,
            partnerRetiredNumbers: [],
            maxPartnerSerial: 0,
            partnerResetAt: resetStampIso,
            updatedAt: resetStampIso,
          },
          { skipEmit: true }
        );
        changedKeys.add('bbl_receipt_serial_guard_v1');
        affectedDomains.add('somiti_settings');
      }
    } else if (guardResetMs < wipedAtMs - 1000) {
      const activeNumbers = collectActivePartnerReceiptNumbersFromLocal();
      rebuildPartnerSerialGuardFromActive(activeNumbers, resetStampIso, { skipEmit: true });
      changedKeys.add('bbl_receipt_serial_guard_v1');
      affectedDomains.add('somiti_settings');
    }
  }

  // 8. Reset partner financial balances to 0 while strictly preserving ALL profile & document data
  const remainingInvs = readJson<any[]>('bbl_partner_investments_v1', []);
  const partners = readJson<PartnerRecord[]>('bbl_partners_v3', []);
  if (Array.isArray(partners) && partners.length > 0) {
    let partnersMutated = false;
    const nextPartners = partners.map((p) => {
      if (!p?.id) return p;
      const hasPostWipeInv =
        cutoffMs > 0 &&
        Array.isArray(remainingInvs) &&
        remainingInvs.some((inv) => inv?.partnerId === p.id && inv?.approvalStatus === 'APPROVED');
      if (hasPostWipeInv) return p;
      if (hasPartnerNonZeroFinancialFields(p) || p.lastTransactionDate) {
        partnersMutated = true;
        return zeroPartnerFinancialFields(p);
      }
      return p;
    });
    if (partnersMutated) {
      persistPartnersLocalAndIdb('bbl_partners_v3', nextPartners);
      changedKeys.add('bbl_partners_v3');
      affectedDomains.add('partners');
    }
  }

  // 9. Reset only depositedCapital/outstandingCommitment on preserved applications (keep agreements & files intact!)
  const apps = readJson<PartnerApplicationRecord[]>('bbl_partner_applications_v1', []);
  if (Array.isArray(apps) && apps.length > 0 && cutoffMs === 0) {
    let appsMutated = false;
    const nextApps = apps.map((app) => {
      if (!app) return app;
      const committed = Number(app.approvedTotalInvestment) || 0;
      if ((Number(app.depositedCapital) || 0) !== 0 || (Number(app.outstandingCommitment) || 0) !== committed) {
        appsMutated = true;
        return {
          ...app,
          depositedCapital: 0,
          outstandingCommitment: committed,
        };
      }
      return app;
    });
    if (appsMutated) {
      persistLedgerJsonLocalAndIdb('bbl_partner_applications_v1', nextApps, { skipEmit: true });
      changedKeys.add('bbl_partner_applications_v1');
      affectedDomains.add('partner_records');
    }
  }

  // 10. Clean up any legacy deleted-doc tombstones for the wiped partner items if cutoff === 0
  if (cutoffMs === 0) {
    try {
      const stalePtrTombstones = Array.from(getDeletedDocTombstones('partner_records'));
      if (stalePtrTombstones.length > 0) {
        // Leave existing non-wiped tombstones untouched, no extra action needed here.
      }
    } catch {}
  } else {
    if (deletedPartnerRecordDocIds.length > 0) {
      markDocDeletedTombstones('partner_records', deletedPartnerRecordDocIds);
    }
    if (deletedTransactionDocIds.length > 0) {
      markDocDeletedTombstones('transactions', deletedTransactionDocIds);
    }
    if (deletedApprovalDocIds.length > 0) {
      markDocDeletedTombstones('approvals', deletedApprovalDocIds);
    }
    if (deletedMemberReceiptDocIds.length > 0) {
      markDocDeletedTombstones('member_receipts', deletedMemberReceiptDocIds);
    }
  }

  // 11. Recompute society live financial state
  if (changedKeys.size > 0) {
    try {
      const latestTransactions = readJson<any[]>('bbl_transactions_v1', []);
      const baseFin = readJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const nextFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        latestTransactions
      );
      localStorage.setItem('bbl_user_financial_state', JSON.stringify(nextFin));
      changedKeys.add('bbl_user_financial_state');
      affectedDomains.add('somiti_settings');
    } catch {}
  }

  try {
    localStorage.setItem(PARTNER_FULL_LEDGER_WIPE_LOCAL_FLAG, 'true');
    localStorage.setItem(PARTNER_FULL_LEDGER_WIPE_TS_KEY, String(wipedAtMs));
    if (changedKeys.size > 0) {
      window.dispatchEvent(new CustomEvent('bbl_partners_wiped'));
      window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
    }
  } catch {}

  return {
    changed: changedKeys.size > 0,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
    deletedPartnerRecordDocIds,
    deletedTransactionDocIds,
    deletedApprovalDocIds,
    deletedMemberReceiptDocIds,
    wipedAtMs,
  };
}
