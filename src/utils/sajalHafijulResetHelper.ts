import { PartnerRecord } from '../types/partner';
import { markDocDeletedTombstones } from './memberIdbStorage';
import { persistLedgerJsonLocalAndIdb, persistPartnersLocalAndIdb } from './partnerIdbStorage';
import {
  normalizeReceiptAscii,
  sanitizeCloudDocId,
  unretirePartnerReceiptNumbers,
} from './receiptDeletionRegistry';
import { isSajalName } from './sajal12860PurgeHelper';
import { buildLiveFinancialState } from './somitiFundHelper';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';

export const SAJAL_HAFIJUL_RESET_LOCAL_FLAG = 'bbl_reset_sajal_hafijul_2026_v1';
export const SAJAL_HAFIJUL_RESET_TS_KEY = 'bbl_reset_sajal_hafijul_2026_v1_ts';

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

function writeJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function getSajalHafijulResetAtMs(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(SAJAL_HAFIJUL_RESET_TS_KEY);
    if (!raw) return 0;
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return num;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function isHafijulName(raw: unknown): boolean {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s.\-_'"`]/g, '');
  if (!s) return false;
  return (
    s.includes('হাফিজুল') ||
    s.includes('হাফীজুল') ||
    s.includes('হাফিজুর') ||
    s.includes('হাফিজ') ||
    s.includes('hafijul') ||
    s.includes('hafizul') ||
    s.includes('hafijur') ||
    s.includes('hafizur') ||
    s.includes('hafij') ||
    s.includes('hafiz')
  );
}

export function isSajalOrHafijulName(raw: unknown): boolean {
  return isSajalName(raw) || isHafijulName(raw);
}

export function isTargetSajalOrHafijulPartner(p: any): boolean {
  if (!p || typeof p !== 'object') return false;
  return (
    isSajalOrHafijulName(p?.partnerName) ||
    isSajalOrHafijulName(p?.partnerNameEn) ||
    isSajalOrHafijulName(p?.fullNameBn) ||
    isSajalOrHafijulName(p?.fullNameEn)
  );
}

export function collectSajalHafijulPartnerIdSet(partnersInput?: any[]): Set<string> {
  const partners = Array.isArray(partnersInput) ? partnersInput : readJson<any[]>('bbl_partners_v3', []);
  const ids = new Set<string>();
  for (const p of partners) {
    if (!isTargetSajalOrHafijulPartner(p)) continue;
    if (p?.id) ids.add(String(p.id).trim());
    if (p?.partnerCode) ids.add(String(p.partnerCode).trim());
    if (p?.loginUserId) ids.add(String(p.loginUserId).trim());
    if (Array.isArray(p?.previousIds)) {
      for (const prev of p.previousIds) {
        const prevId = typeof prev === 'string' ? prev : prev?.oldId;
        if (prevId) ids.add(String(prevId).trim());
      }
    }
  }
  return ids;
}

/**
 * Checks whether a financial record was created before or at `cutoffMs`.
 * Always prioritizes explicit ISO creation/approval timestamps so that newly
 * re-entered deposits (even with a historical `date`, same amount, and same
 * receipt number!) are strictly preserved.
 */
export function isCreatedBeforeOrAtSajalHafijulCutoff(item: any, cutoffMs?: number): boolean {
  if (!cutoffMs || cutoffMs <= 0) return false;

  const tsCandidates = [
    item?.createdAt,
    item?.approvedAt,
    item?.submittedAt,
    item?.distributedAt,
    item?.updatedAt,
  ];
  for (const rawTs of tsCandidates) {
    if (!rawTs) continue;
    const ms = Date.parse(String(rawTs));
    if (Number.isFinite(ms)) {
      return ms <= cutoffMs;
    }
  }

  // SAFE DEFAULT: Never delete records lacking an explicit ISO creation timestamp.
  return false;
}

export function isSajalHafijulFinancialRecord(
  item: any,
  targetIds?: Set<string>,
  cutoffMs?: number
): boolean {
  if (!item || typeof item !== 'object') return false;
  const payload =
    item?.payload && typeof item.payload === 'object'
      ? { ...item, ...item.payload }
      : item?.extraData && typeof item.extraData === 'object'
      ? { ...item, ...item.extraData }
      : item;
  const ids = targetIds || collectSajalHafijulPartnerIdSet();

  const candidateIds = [
    payload?.partnerId,
    payload?.memberId,
    payload?.referenceId,
    payload?.targetId,
    payload?.partnerCode,
    item?.partnerId,
    item?.memberId,
    item?.referenceId,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  const matchById = candidateIds.some((id) => ids.has(id));
  const matchByName =
    isSajalOrHafijulName(payload?.partnerName) ||
    isSajalOrHafijulName(payload?.memberName) ||
    isSajalOrHafijulName(payload?.referenceName) ||
    isSajalOrHafijulName(item?.partnerName) ||
    isSajalOrHafijulName(item?.referenceName);

  if (!matchById && !matchByName) return false;
  return isCreatedBeforeOrAtSajalHafijulCutoff(payload, cutoffMs);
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

function hasNonZeroFinancialFields(p: PartnerRecord): boolean {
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

export interface SajalHafijulResetResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
  deletedPartnerRecordDocIds: string[];
  deletedTransactionDocIds: string[];
  deletedApprovalDocIds: string[];
  deletedMemberReceiptDocIds: string[];
  freedReceiptNumbers: string[];
  zeroedPartnerIds: string[];
  removedRecordCount: number;
  resetAtMs: number;
}

export function runSilentSajalHafijulFullReset(options?: {
  ignoreLocalFlag?: boolean;
  cutoffMs?: number;
  skipMarkFlag?: boolean;
  extraTargetIds?: Set<string>;
  manualResetMode?: boolean;
}): SajalHafijulResetResult {
  const empty: SajalHafijulResetResult = {
    changed: false,
    changedKeys: [],
    affectedDomains: [],
    deletedPartnerRecordDocIds: [],
    deletedTransactionDocIds: [],
    deletedApprovalDocIds: [],
    deletedMemberReceiptDocIds: [],
    freedReceiptNumbers: [],
    zeroedPartnerIds: [],
    removedRecordCount: 0,
    resetAtMs: 0,
  };

  if (typeof window === 'undefined') return empty;

  // CRITICAL SAFEGUARD: Never execute automatically during startup, login, sync, or listeners.
  // Only execute when the Admin explicitly clicks the manual Reset confirmation button.
  if (options?.manualResetMode !== true) {
    return empty;
  }

  const existingTs = getSajalHafijulResetAtMs();
  const cutoffMs = options?.cutoffMs && options.cutoffMs > 0 ? options.cutoffMs : existingTs > 0 ? existingTs : Date.now();

  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  const deletedPartnerRecordDocIds: string[] = [];
  const deletedTransactionDocIds: string[] = [];
  const deletedApprovalDocIds: string[] = [];
  const deletedMemberReceiptDocIds: string[] = [];
  const freedReceiptNos = new Set<string>();
  const removedTrxIds = new Set<string>();
  let removedRecordCount = 0;

  const collectReceipt = (val: unknown) => {
    const clean = normalizeReceiptAscii(val);
    if (clean && !/^REC-PTR-/i.test(clean) && !/^RCP-MC-/i.test(clean)) {
      freedReceiptNos.add(clean);
      if (/^\d{1,7}$/.test(clean)) {
        const unpadded = String(parseInt(clean, 10));
        freedReceiptNos.add(unpadded);
        freedReceiptNos.add(unpadded.padStart(2, '0'));
      }
    }
  };

  const partners = readJson<PartnerRecord[]>('bbl_partners_v3', []);
  const targetIds = collectSajalHafijulPartnerIdSet(partners);
  if (options?.extraTargetIds) {
    options.extraTargetIds.forEach((id) => {
      if (id) targetIds.add(String(id).trim());
    });
  }

  // 1. Investments
  const investments = readJson<any[]>('bbl_partner_investments_v1', []);
  const nextInvestments = investments.filter((inv) => {
    if (!inv) return false;
    if (isSajalHafijulFinancialRecord(inv, targetIds, cutoffMs)) {
      collectReceipt(inv.generatedReceiptNumber);
      if (inv.postedTransactionId) removedTrxIds.add(String(inv.postedTransactionId).trim());
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`INVESTMENT_${inv.id}`, 'INVESTMENT'));
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextInvestments.length !== investments.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', nextInvestments, { skipEmit: true });
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }

  // 2. Withdrawals
  const withdrawals = readJson<any[]>('bbl_partner_withdrawals_v1', []);
  const nextWithdrawals = withdrawals.filter((w) => {
    if (!w) return false;
    if (isSajalHafijulFinancialRecord(w, targetIds, cutoffMs)) {
      collectReceipt(w.generatedReceiptNumber);
      if (w.postedTransactionId) removedTrxIds.add(String(w.postedTransactionId).trim());
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`WITHDRAWAL_${w.id}`, 'WITHDRAWAL'));
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextWithdrawals.length !== withdrawals.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_withdrawals_v1', nextWithdrawals, { skipEmit: true });
    changedKeys.add('bbl_partner_withdrawals_v1');
    affectedDomains.add('partner_records');
  }

  // 3. Payment Requests
  const requests = readJson<any[]>('bbl_partner_payments_v3', []);
  const nextRequests = requests.filter((req) => {
    if (!req) return false;
    if (isSajalHafijulFinancialRecord(req, targetIds, cutoffMs)) {
      collectReceipt(req.generatedReceiptNumber);
      if (req.postedTransactionId) removedTrxIds.add(String(req.postedTransactionId).trim());
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`PARTNER_REQUEST_${req.id}`, 'PARTNER_REQUEST'));
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextRequests.length !== requests.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_payments_v3', nextRequests, { skipEmit: true });
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }

  // 4. Monthly Contributions
  const monthly = readJson<any[]>('bbl_partner_monthly_contributions', []);
  const nextMonthly = monthly.filter((m) => {
    if (!m) return false;
    if (isSajalHafijulFinancialRecord(m, targetIds, cutoffMs)) {
      collectReceipt(m.receiptNumber);
      const mcKey = String(m.id || `${m.partnerId || ''}_${m.monthKey || ''}`);
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`MONTHLY_CONTRIBUTION_${mcKey}`, 'MONTHLY_CONTRIBUTION'));
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextMonthly.length !== monthly.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_monthly_contributions', nextMonthly, { skipEmit: true });
    changedKeys.add('bbl_partner_monthly_contributions');
    affectedDomains.add('partner_records');
  }

  // 5. Profit Payments
  const profitPayments = readJson<any[]>('bbl_partner_profit_payments_v1', []);
  const nextProfitPayments = profitPayments.filter((pp) => {
    if (!pp) return false;
    if (isSajalHafijulFinancialRecord(pp, targetIds, cutoffMs)) {
      collectReceipt(pp.receiptNumber);
      if (pp.transactionId) removedTrxIds.add(String(pp.transactionId).trim());
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`PROFIT_PAYMENT_${pp.id}`, 'PROFIT_PAYMENT'));
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextProfitPayments.length !== profitPayments.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profit_payments_v1', nextProfitPayments, { skipEmit: true });
    changedKeys.add('bbl_partner_profit_payments_v1');
    affectedDomains.add('partner_records');
  }

  // 6. Profit Allocations
  const profitAllocs = readJson<any[]>('bbl_partner_profit_allocations_v1', []);
  let allocChanged = false;
  const nextProfitAllocs: any[] = [];
  for (const a of profitAllocs) {
    if (!a) continue;
    if (isSajalHafijulFinancialRecord(a, targetIds, cutoffMs)) {
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`PROFIT_ALLOCATION_${a.id}`, 'PROFIT_ALLOCATION'));
      allocChanged = true;
      removedRecordCount++;
      continue;
    }
    if (Array.isArray(a.partnerAllocations)) {
      const filteredShares = a.partnerAllocations.filter(
        (sh: any) => !isSajalHafijulFinancialRecord(sh, targetIds, cutoffMs)
      );
      if (filteredShares.length !== a.partnerAllocations.length) {
        allocChanged = true;
        if (filteredShares.length === 0) {
          deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`PROFIT_ALLOCATION_${a.id}`, 'PROFIT_ALLOCATION'));
          continue;
        }
        nextProfitAllocs.push({ ...a, partnerAllocations: filteredShares });
        continue;
      }
    }
    nextProfitAllocs.push(a);
  }
  if (allocChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profit_allocations_v1', nextProfitAllocs, { skipEmit: true });
    changedKeys.add('bbl_partner_profit_allocations_v1');
    affectedDomains.add('partner_records');
  }

  // 7. Distributions
  const dists = readJson<any[]>('bbl_partner_distributions_v1', []);
  let distChanged = false;
  const nextDists = dists.map((d) => {
    if (!d || !Array.isArray(d.partnerShares)) return d;
    if (!isCreatedBeforeOrAtSajalHafijulCutoff(d, cutoffMs)) return d;
    const filteredShares = d.partnerShares.filter((sh: any) => {
      const hit = isSajalHafijulFinancialRecord(sh, targetIds, cutoffMs);
      if (hit) {
        collectReceipt(sh?.receiptNumber);
        if (sh?.transactionId) removedTrxIds.add(String(sh.transactionId).trim());
        removedRecordCount++;
      }
      return !hit;
    });
    if (filteredShares.length !== d.partnerShares.length) {
      distChanged = true;
      return { ...d, partnerShares: filteredShares };
    }
    return d;
  });
  if (distChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_distributions_v1', nextDists, { skipEmit: true });
    changedKeys.add('bbl_partner_distributions_v1');
    affectedDomains.add('partner_records');
  }

  // 8. Share Snapshots
  const snaps = readJson<any[]>('bbl_partner_share_snapshots_v1', []);
  const nextSnaps = snaps.filter((s) => {
    if (!s) return false;
    if (isSajalHafijulFinancialRecord(s, targetIds, cutoffMs)) {
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`SHARE_SNAPSHOT_${s.id}`, 'SHARE_SNAPSHOT'));
      return false;
    }
    return true;
  });
  if (nextSnaps.length !== snaps.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_share_snapshots_v1', nextSnaps, { skipEmit: true });
    changedKeys.add('bbl_partner_share_snapshots_v1');
    affectedDomains.add('partner_records');
  }

  // 9. Lifecycle Requests
  const lifecycle = readJson<any[]>('bbl_partner_lifecycle_requests_v1', []);
  const nextLifecycle = lifecycle.filter((lr) => {
    if (!lr) return false;
    if (isSajalHafijulFinancialRecord(lr, targetIds, cutoffMs)) {
      deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`LIFECYCLE_REQUEST_${lr.id}`, 'LIFECYCLE_REQUEST'));
      return false;
    }
    return true;
  });
  if (nextLifecycle.length !== lifecycle.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_lifecycle_requests_v1', nextLifecycle, { skipEmit: true });
    changedKeys.add('bbl_partner_lifecycle_requests_v1');
    affectedDomains.add('partner_records');
  }

  // 10. Official Partner Receipts
  const receipts = readJson<any[]>('bbl_partner_receipts_v1', []);
  const nextReceipts = receipts.filter((r) => {
    if (!r) return false;
    const linkedTrxRemoved = r.transactionId && removedTrxIds.has(String(r.transactionId).trim());
    if (linkedTrxRemoved || isSajalHafijulFinancialRecord(r, targetIds, cutoffMs)) {
      collectReceipt(r.receiptNumber);
      if (r.receiptNumber) {
        deletedMemberReceiptDocIds.push(sanitizeCloudDocId(`RCP_${r.receiptNumber}`, 'RCP'));
        deletedMemberReceiptDocIds.push(sanitizeCloudDocId(String(r.receiptNumber), 'RCP'));
      }
      if (r.transactionId) removedTrxIds.add(String(r.transactionId).trim());
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextReceipts.length !== receipts.length) {
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', nextReceipts, { skipEmit: true });
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
    affectedDomains.add('member_receipts');
  }

  // 11. Journal Transactions
  const trxs = readJson<any[]>('bbl_transactions_v1', []);
  const nextTrxs = trxs.filter((t) => {
    if (!t) return false;
    const tid = String(t.id || '').trim();
    const linkedRemoved = tid && removedTrxIds.has(tid);
    const isPartnerTrx = t.referenceType === 'PARTNER' && isSajalHafijulFinancialRecord(t, targetIds, cutoffMs);
    if (linkedRemoved || isPartnerTrx) {
      collectReceipt(t.receiptNumber);
      if (tid) deletedTransactionDocIds.push(sanitizeCloudDocId(tid, 'TRX'));
      removedRecordCount++;
      return false;
    }
    return true;
  });
  if (nextTrxs.length !== trxs.length) {
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', nextTrxs, { skipEmit: true });
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');
  }

  // 12. Approvals
  const approvals = readJson<any[]>('bbl_approvals_v1', []);
  const nextApprovals = approvals.filter((a) => {
    if (!a) return false;
    if (
      String(a?.referenceType || '').toUpperCase() === 'PARTNER' ||
      String(a?.category || '').toUpperCase().includes('PARTNER')
    ) {
      const hit = isSajalHafijulFinancialRecord(a, targetIds, cutoffMs);
      if (hit && !String(a?.type || '').toUpperCase().includes('APPLICATION') && !String(a?.type || '').toUpperCase().includes('PROFILE')) {
        if (a?.id) deletedApprovalDocIds.push(sanitizeCloudDocId(a.id, 'APP'));
        return false;
      }
    }
    return true;
  });
  if (nextApprovals.length !== approvals.length) {
    persistLedgerJsonLocalAndIdb('bbl_approvals_v1', nextApprovals, { skipEmit: true });
    changedKeys.add('bbl_approvals_v1');
    affectedDomains.add('approvals');
  }

  // 13. Zero out Sajal & Hafijul financial fields ONLY if they have zero post-cutoff investments
  const postCutoffActiveInvs = nextInvestments.filter(
    (i) => i && i.approvalStatus === 'APPROVED' && targetIds.has(String(i.partnerId || '').trim())
  );
  const partnerIdsWithNewInvs = new Set(postCutoffActiveInvs.map((i) => String(i.partnerId || '').trim()));
  const zeroedPartnerIds: string[] = [];
  let partnersChanged = false;
  const nextPartners = partners.map((p) => {
    if (!isTargetSajalOrHafijulPartner(p)) return p;
    if (partnerIdsWithNewInvs.has(p.id)) return p;
    if (hasNonZeroFinancialFields(p)) {
      partnersChanged = true;
      zeroedPartnerIds.push(p.id);
      return zeroPartnerFinancialFields(p);
    }
    return p;
  });
  if (partnersChanged) {
    persistPartnersLocalAndIdb('bbl_partners_v3', nextPartners);
    changedKeys.add('bbl_partners_v3');
    affectedDomains.add('partners');
  }

  // 14. CRITICAL: UNRETIRE every freed receipt number so the user can reuse them immediately!
  const freedReceiptNumbers = Array.from(freedReceiptNos);
  if (freedReceiptNumbers.length > 0) {
    const unretired = unretirePartnerReceiptNumbers(freedReceiptNumbers, { skipEmit: true });
    if (unretired.length > 0) {
      changedKeys.add('bbl_receipt_serial_guard_v1');
      affectedDomains.add('somiti_settings');
    }
  }

  // Record tombstones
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

  // Recompute financial state if transactions changed
  if (changedKeys.has('bbl_transactions_v1')) {
    const baseFin = readJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
    const recomputedFin = buildLiveFinancialState(
      { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
      nextTrxs
    );
    writeJson('bbl_user_financial_state', recomputedFin);
    changedKeys.add('bbl_user_financial_state');
    affectedDomains.add('somiti_settings');
  }

  // Save flags only when not deferred to caller after server confirmation
  if (!options?.skipMarkFlag) {
    try {
      localStorage.setItem(SAJAL_HAFIJUL_RESET_LOCAL_FLAG, 'true');
      localStorage.setItem(SAJAL_HAFIJUL_RESET_TS_KEY, String(cutoffMs));
    } catch {}
  }

  return {
    changed: changedKeys.size > 0,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
    deletedPartnerRecordDocIds,
    deletedTransactionDocIds,
    deletedApprovalDocIds,
    deletedMemberReceiptDocIds,
    freedReceiptNumbers,
    zeroedPartnerIds,
    removedRecordCount,
    resetAtMs: cutoffMs,
  };
}
