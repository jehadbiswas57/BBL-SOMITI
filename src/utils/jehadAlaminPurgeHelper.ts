import { markDocDeletedTombstones } from './memberIdbStorage';
import { persistLedgerJsonLocalAndIdb, persistPartnersLocalAndIdb } from './partnerIdbStorage';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';
import { buildLiveFinancialState } from './somitiFundHelper';
import { isAlaminName } from './alaminPurgeHelper';

export const JEHAD_ALAMIN_PURGE_LOCAL_FLAG = 'bbl_purge_jehad_alamin_full_v1';
export const JEHAD_ALAMIN_PURGE_TS_KEY = 'bbl_purge_jehad_alamin_full_v1_ts';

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

function sanitizeDocId(rawId: string, fallbackPrefix = 'DOC'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

export function getJehadAlaminPurgedAtMs(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(JEHAD_ALAMIN_PURGE_TS_KEY);
    if (!raw) return 0;
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return num;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function isJehadName(raw: unknown): boolean {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s.\-_'"`]/g, '');
  if (!s) return false;
  return (
    s.includes('জিহাদ') ||
    s.includes('জীহাদ') ||
    s.includes('jehad') ||
    s.includes('jihad') ||
    s.includes('zehad') ||
    s.includes('zihad')
  );
}

export function isJehadOrAlaminPartnerName(raw: unknown): boolean {
  return isJehadName(raw) || isAlaminName(raw);
}

export function isTargetJehadAlaminPartner(p: any): boolean {
  if (!p || typeof p !== 'object') return false;
  return (
    isJehadOrAlaminPartnerName(p?.partnerName) ||
    isJehadOrAlaminPartnerName(p?.partnerNameEn) ||
    isJehadOrAlaminPartnerName(p?.fullNameBn) ||
    isJehadOrAlaminPartnerName(p?.fullNameEn)
  );
}

export function collectJehadAlaminPartnerIdSet(partnersInput?: any[]): Set<string> {
  const partners = Array.isArray(partnersInput) ? partnersInput : readJson<any[]>('bbl_partners_v3', []);
  const ids = new Set<string>();
  for (const p of partners) {
    if (!isTargetJehadAlaminPartner(p)) continue;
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
 * If `cutoffMs` is omitted / 0, returns true (full purge mode).
 * NOTE: Checks explicit creation/approval ISO timestamps first so that newly re-entered
 * deposits with a historical `date` field are never mistakenly treated as pre-purge!
 */
export function isCreatedBeforeOrAtPurgeCutoff(_item: any, _cutoffMs?: number): boolean {
  // Permanently disabled: historical auto-purge caused valid Jihad & Alamin deposits to disappear.
  return false;
}

export function isJehadAlaminFinancialRecord(
  _item: any,
  _targetIds?: Set<string>,
  _options?: { cutoffMs?: number; requirePartnerContext?: boolean }
): boolean {
  // Permanently disabled so Jihad Hossain & MD Alamin financial records are never silently filtered or wiped.
  return false;
}

export interface JehadAlaminPurgeResult {
  changed: boolean;
  purgedAtMs: number;
  changedKeys: string[];
  affectedDomains: string[];
  targetPartnerIds: string[];
  deletedPartnerRecordDocIds: string[];
  deletedTransactionDocIds: string[];
  deletedApprovalDocIds: string[];
  deletedMemberReceiptDocIds: string[];
}

export function runSilentJehadAlaminFullPurge(_options?: {
  ignoreLocalFlag?: boolean;
  cutoffMs?: number;
}): JehadAlaminPurgeResult {
  // Permanently disabled: clear any stale local purge flags so no device ever wipes Jihad or Alamin again.
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(JEHAD_ALAMIN_PURGE_LOCAL_FLAG);
      localStorage.removeItem(JEHAD_ALAMIN_PURGE_TS_KEY);
    }
  } catch {}

  return {
    changed: false,
    purgedAtMs: 0,
    changedKeys: [],
    affectedDomains: [],
    targetPartnerIds: [],
    deletedPartnerRecordDocIds: [],
    deletedTransactionDocIds: [],
    deletedApprovalDocIds: [],
    deletedMemberReceiptDocIds: [],
  };
}

function __legacyUnusedJehadAlaminPurgeBody(): JehadAlaminPurgeResult {
  const emptyResult: JehadAlaminPurgeResult = {
    changed: false,
    purgedAtMs: 0,
    changedKeys: [],
    affectedDomains: [],
    targetPartnerIds: [],
    deletedPartnerRecordDocIds: [],
    deletedTransactionDocIds: [],
    deletedApprovalDocIds: [],
    deletedMemberReceiptDocIds: [],
  };
  return emptyResult;
  const cutoffMs: number | undefined = undefined;
  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  const deletedPartnerRecordDocIds: string[] = [];
  const deletedTransactionDocIds: string[] = [];
  const deletedApprovalDocIds: string[] = [];
  const deletedMemberReceiptDocIds: string[] = [];

  const partners = readJson<any[]>('bbl_partners_v3', []);
  const targetPartnerIds = collectJehadAlaminPartnerIdSet(partners);

  const removedRefs = new Set<string>();
  const removedTrxIds = new Set<string>();
  const removedReceiptNos = new Set<string>();

  const collectRefsFromItem = (item: any) => {
    const idVal = String(item?.id || '').trim();
    if (idVal) removedRefs.add(idVal);
    const rcpVal = String(item?.generatedReceiptNumber || item?.receiptNumber || '').trim();
    if (rcpVal) {
      removedReceiptNos.add(rcpVal);
      removedRefs.add(rcpVal);
    }
    const trxVal = String(item?.postedTransactionId || item?.transactionId || '').trim();
    if (trxVal) {
      removedTrxIds.add(trxVal);
      removedRefs.add(trxVal);
    }
  };

  // 1. Partner Investments
  const rawInvs = readJson<any[]>('bbl_partner_investments_v1', []);
  let invRemoved = false;
  const keptInvs = rawInvs.filter((inv) => {
    if (isJehadAlaminFinancialRecord(inv, targetPartnerIds, { cutoffMs })) {
      invRemoved = true;
      collectRefsFromItem(inv);
      if (inv?.id) {
        deletedPartnerRecordDocIds.push(sanitizeDocId(`INVESTMENT_${String(inv.id).trim()}`, 'INVESTMENT'));
      }
      return false;
    }
    return true;
  });

  // 2. Partner Withdrawals
  const rawWithdrawals = readJson<any[]>('bbl_partner_withdrawals_v1', []);
  let wthRemoved = false;
  const keptWithdrawals = rawWithdrawals.filter((w) => {
    if (isJehadAlaminFinancialRecord(w, targetPartnerIds, { cutoffMs })) {
      wthRemoved = true;
      collectRefsFromItem(w);
      if (w?.id) {
        deletedPartnerRecordDocIds.push(sanitizeDocId(`WITHDRAWAL_${String(w.id).trim()}`, 'WITHDRAWAL'));
      }
      return false;
    }
    return true;
  });

  // 3. Partner Payment Requests (v3 + legacy v1/v2 cleanup)
  const rawReqs = readJson<any[]>('bbl_partner_payments_v3', []);
  let reqRemoved = false;
  const keptReqs = rawReqs.filter((req) => {
    if (isJehadAlaminFinancialRecord(req, targetPartnerIds, { cutoffMs })) {
      reqRemoved = true;
      collectRefsFromItem(req);
      if (req?.id) {
        deletedPartnerRecordDocIds.push(
          sanitizeDocId(`PARTNER_REQUEST_${String(req.id).trim()}`, 'PARTNER_REQUEST')
        );
      }
      return false;
    }
    return true;
  });

  // 4. Partner Profit Allocations
  const rawAlloc = readJson<any[]>('bbl_partner_profit_allocations_v1', []);
  let allocRemoved = false;
  const keptAlloc = rawAlloc.filter((a) => {
    if (isJehadAlaminFinancialRecord(a, targetPartnerIds, { cutoffMs })) {
      allocRemoved = true;
      collectRefsFromItem(a);
      if (a?.id) {
        deletedPartnerRecordDocIds.push(
          sanitizeDocId(`PROFIT_ALLOCATION_${String(a.id).trim()}`, 'PROFIT_ALLOCATION')
        );
      }
      return false;
    }
    return true;
  });

  // 5. Partner Profit Payments
  const rawProfitPays = readJson<any[]>('bbl_partner_profit_payments_v1', []);
  let profitPayRemoved = false;
  const keptProfitPays = rawProfitPays.filter((p) => {
    if (isJehadAlaminFinancialRecord(p, targetPartnerIds, { cutoffMs })) {
      profitPayRemoved = true;
      collectRefsFromItem(p);
      if (p?.id) {
        deletedPartnerRecordDocIds.push(
          sanitizeDocId(`PROFIT_PAYMENT_${String(p.id).trim()}`, 'PROFIT_PAYMENT')
        );
      }
      return false;
    }
    return true;
  });

  // 6. Partner Profit Distributions (strip matching rows inside partnerShares)
  const rawDists = readJson<any[]>('bbl_partner_distributions_v1', []);
  let distChanged = false;
  const keptDists: any[] = [];
  for (const dist of rawDists) {
    if (!dist || typeof dist !== 'object') continue;
    const shares = Array.isArray(dist.partnerShares) ? dist.partnerShares : [];
    const distWithinCutoff = !cutoffMs || isCreatedBeforeOrAtPurgeCutoff(dist, cutoffMs);
    if (!distWithinCutoff || shares.length === 0) {
      keptDists.push(dist);
      continue;
    }
    const remainingShares = shares.filter((s: any) => {
      const pid = String(s?.partnerId || '').trim();
      const match =
        (pid && targetPartnerIds.has(pid)) || isJehadOrAlaminPartnerName(s?.partnerName);
      if (match) {
        distChanged = true;
        if (s?.receiptNumber) {
          const rcpNo = String(s.receiptNumber).trim();
          removedReceiptNos.add(rcpNo);
          removedRefs.add(rcpNo);
        }
        if (s?.transactionId) {
          const trxId = String(s.transactionId).trim();
          removedTrxIds.add(trxId);
          removedRefs.add(trxId);
        }
        return false;
      }
      return true;
    });

    if (remainingShares.length !== shares.length) {
      if (remainingShares.length === 0) {
        if (dist?.id) {
          deletedPartnerRecordDocIds.push(
            sanitizeDocId(`DISTRIBUTION_${String(dist.id).trim()}`, 'DISTRIBUTION')
          );
        }
      } else {
        const nextTotal = remainingShares.reduce(
          (sum: number, s: any) => sum + (Number(s?.currentDistributionAmount) || 0),
          0
        );
        keptDists.push({
          ...dist,
          partnerShares: remainingShares,
          totalDistributedAmount: nextTotal,
        });
      }
    } else {
      keptDists.push(dist);
    }
  }

  // 7. Partner Monthly Contributions
  const rawMonthly = readJson<any[]>('bbl_partner_monthly_contributions', []);
  let monthlyRemoved = false;
  const keptMonthly = rawMonthly.filter((m) => {
    if (isJehadAlaminFinancialRecord(m, targetPartnerIds, { cutoffMs })) {
      monthlyRemoved = true;
      collectRefsFromItem(m);
      if (m?.id) {
        deletedPartnerRecordDocIds.push(
          sanitizeDocId(`MONTHLY_CONTRIBUTION_${String(m.id).trim()}`, 'MONTHLY_CONTRIBUTION')
        );
      }
      return false;
    }
    return true;
  });

  // 8. Partner Share Snapshots
  const rawSnaps = readJson<any[]>('bbl_partner_share_snapshots_v1', []);
  let snapRemoved = false;
  const keptSnaps = rawSnaps.filter((s) => {
    if (isJehadAlaminFinancialRecord(s, targetPartnerIds, { cutoffMs })) {
      snapRemoved = true;
      if (s?.id) {
        deletedPartnerRecordDocIds.push(
          sanitizeDocId(`SHARE_SNAPSHOT_${String(s.id).trim()}`, 'SHARE_SNAPSHOT')
        );
      }
      return false;
    }
    return true;
  });

  // 9. Partner Lifecycle Requests (if any financial exit/adjust requests exist)
  const rawLifecycle = readJson<any[]>('bbl_partner_lifecycle_requests_v1', []);
  let lifecycleRemoved = false;
  const keptLifecycle = rawLifecycle.filter((l) => {
    if (isJehadAlaminFinancialRecord(l, targetPartnerIds, { cutoffMs })) {
      lifecycleRemoved = true;
      collectRefsFromItem(l);
      if (l?.id) {
        deletedPartnerRecordDocIds.push(
          sanitizeDocId(`LIFECYCLE_REQUEST_${String(l.id).trim()}`, 'LIFECYCLE_REQUEST')
        );
      }
      return false;
    }
    return true;
  });

  // 10. Partner Receipts (bbl_partner_receipts_v1)
  const rawPartnerReceipts = readJson<any[]>('bbl_partner_receipts_v1', []);
  let partnerReceiptsRemoved = false;
  const keptPartnerReceipts = rawPartnerReceipts.filter((r) => {
    const rcpNo = String(r?.receiptNumber || '').trim();
    const trxId = String(r?.transactionId || '').trim();
    const memId = String(r?.memberId || '').trim();
    const linked =
      (rcpNo && removedReceiptNos.has(rcpNo)) ||
      (trxId && removedTrxIds.has(trxId));
    const matchesTarget =
      (memId && targetPartnerIds.has(memId)) ||
      isJehadOrAlaminPartnerName(r?.memberName) ||
      isJehadOrAlaminPartnerName(r?.partnerName);

    if ((linked || matchesTarget) && isCreatedBeforeOrAtPurgeCutoff(r, cutoffMs)) {
      partnerReceiptsRemoved = true;
      if (rcpNo) {
        removedReceiptNos.add(rcpNo);
        removedRefs.add(rcpNo);
      }
      if (trxId) {
        removedTrxIds.add(trxId);
        removedRefs.add(trxId);
      }
      return false;
    }
    return true;
  });

  // 11. Transactions (bbl_transactions_v1) - ONLY partner transactions or directly linked removedTrxIds
  const rawTrx = readJson<any[]>('bbl_transactions_v1', []);
  let trxRemoved = false;
  const keptTrx = rawTrx.filter((t) => {
    const tId = String(t?.id || '').trim();
    const rcpNo = String(t?.receiptNumber || '').trim();
    const isPartnerTrx = t?.referenceType === 'PARTNER';
    const linkedDeleted =
      (tId && removedTrxIds.has(tId)) ||
      (isPartnerTrx && rcpNo && removedReceiptNos.has(rcpNo));
    const matchesPartner =
      isPartnerTrx &&
      ((t?.referenceId && targetPartnerIds.has(String(t.referenceId).trim())) ||
        isJehadOrAlaminPartnerName(t?.referenceName));

    if ((linkedDeleted || matchesPartner) && isCreatedBeforeOrAtPurgeCutoff(t, cutoffMs)) {
      trxRemoved = true;
      if (tId) {
        removedTrxIds.add(tId);
        removedRefs.add(tId);
        deletedTransactionDocIds.push(sanitizeDocId(tId, 'TRX'));
      }
      if (rcpNo) {
        removedReceiptNos.add(rcpNo);
        removedRefs.add(rcpNo);
      }
      return false;
    }
    return true;
  });

  // 12. Shared Receipts fallback (bbl_somiti_receipts_v1) - ONLY PARTNER variant or directly linked trxId
  const rawSomitiReceipts = readJson<any[]>('bbl_somiti_receipts_v1', []);
  let somitiReceiptsRemoved = false;
  const keptSomitiReceipts = rawSomitiReceipts.filter((r) => {
    const rcpNo = String(r?.receiptNumber || '').trim();
    const trxId = String(r?.transactionId || '').trim();
    const memId = String(r?.memberId || '').trim();
    const isPartnerRcp = r?.variant === 'PARTNER' || (memId && targetPartnerIds.has(memId));
    const linkedTrx = trxId && removedTrxIds.has(trxId);
    const linkedPartnerRcp =
      isPartnerRcp &&
      ((rcpNo && removedReceiptNos.has(rcpNo)) ||
        (memId && targetPartnerIds.has(memId)) ||
        isJehadOrAlaminPartnerName(r?.memberName));

    if ((linkedTrx || linkedPartnerRcp) && isCreatedBeforeOrAtPurgeCutoff(r, cutoffMs)) {
      somitiReceiptsRemoved = true;
      if (rcpNo) deletedMemberReceiptDocIds.push(sanitizeDocId(rcpNo, 'RCP'));
      return false;
    }
    return true;
  });

  // 13. Approvals (bbl_approvals_v1) - ONLY partner approvals / linked refs
  const rawApprovals = readJson<any[]>('bbl_approvals_v1', []);
  let approvalsRemoved = false;
  const keptApprovals = rawApprovals.filter((a) => {
    const appId = String(a?.id || '').trim();
    const refId = String(a?.referenceId || '').trim();
    const typeStr = String(a?.type || '').toUpperCase();
    const str = `${appId} ${a?.title || ''} ${a?.details || ''} ${refId}`;
    const linkedRef = Array.from(removedRefs).some((ref) => ref && str.includes(ref));
    const isPartnerApp =
      typeStr.includes('PARTNER') ||
      a?.referenceType === 'PARTNER' ||
      (refId && targetPartnerIds.has(refId));
    const matchesTargetPartner =
      isPartnerApp && ((refId && targetPartnerIds.has(refId)) || isJehadOrAlaminPartnerName(str));

    if ((linkedRef || matchesTargetPartner) && isCreatedBeforeOrAtPurgeCutoff(a, cutoffMs)) {
      approvalsRemoved = true;
      if (appId) deletedApprovalDocIds.push(sanitizeDocId(appId, 'APP'));
      return false;
    }
    return true;
  });

  // 14. Reset Target PartnerRecords financial fields to 0 (preserving IDs, login, nominee & documents)
  let partnersChanged = false;
  for (const p of partners) {
    if (!p?.id) continue;
    const isTarget =
      targetPartnerIds.has(String(p.id).trim()) || isTargetJehadAlaminPartner(p);
    if (!isTarget) continue;

    // Only zero PartnerRecord totals if not a post-cutoff deposit state
    const hasPostCutoffInvs =
      Boolean(cutoffMs) &&
      keptInvs.some((i) => i?.partnerId === p.id && i?.approvalStatus === 'APPROVED');

    if (hasPostCutoffInvs) continue;

    const alreadyZero =
      (Number(p.initialInvestmentAmount) || 0) === 0 &&
      (Number(p.sharePercent) || 0) === 0 &&
      (Number(p.agreedProfitSharePercent) || 0) === 0 &&
      (Number(p.equityCapital) || 0) === 0 &&
      (Number(p.totalAdditionalInvestment) || 0) === 0 &&
      (Number(p.totalInvested) || 0) === 0 &&
      (Number(p.actualInitialDeposit) || 0) === 0 &&
      (Number(p.additionalBalance) || 0) === 0 &&
      (Number(p.totalAdditionalDeposits) || 0) === 0 &&
      (Number(p.totalMonthlyContributionsPaid) || 0) === 0 &&
      (Number(p.totalCapitalReturned) || 0) === 0 &&
      (Number(p.totalWithdrawn) || 0) === 0 &&
      (Number(p.currentBalance) || 0) === 0 &&
      (Number(p.totalProfitEarned) || 0) === 0 &&
      (Number(p.totalProfitWithdrawn) || 0) === 0 &&
      (Number(p.currentProfitBalance) || 0) === 0 &&
      (Number(p.agentFloatBalance) || 0) === 0 &&
      (Number(p.profitAssignedAmount) || 0) === 0 &&
      (Number(p.profitAssignedPercent) || 0) === 0 &&
      p.initialDepositStatus === 'DUE' &&
      (!p.monthlyDeposits || Object.keys(p.monthlyDeposits).length === 0) &&
      !p.lastTransactionDate &&
      (!Array.isArray(p.auditTrail) || p.auditTrail.length === 0);

    if (!alreadyZero) {
      p.initialInvestmentAmount = 0;
      p.sharePercent = 0;
      p.agreedProfitSharePercent = 0;
      p.equityCapital = 0;
      p.totalAdditionalInvestment = 0;
      p.totalInvested = 0;
      p.actualInitialDeposit = 0;
      p.additionalBalance = 0;
      p.totalAdditionalDeposits = 0;
      p.totalMonthlyContributionsPaid = 0;
      p.totalCapitalReturned = 0;
      p.totalWithdrawn = 0;
      p.currentBalance = 0;
      p.totalProfitEarned = 0;
      p.totalProfitWithdrawn = 0;
      p.currentProfitBalance = 0;
      p.agentFloatBalance = 0;
      p.profitAssignedAmount = 0;
      p.profitAssignedPercent = 0;
      p.initialDepositStatus = 'DUE';
      p.monthlyDeposits = {};
      delete p.lastTransactionDate;
      p.auditTrail = [];
      partnersChanged = true;
    }
  }

  // Recompute share percentages for all remaining active partners
  if (invRemoved || wthRemoved || monthlyRemoved || partnersChanged) {
    const finSettings = readJson<any>('bbl_partner_financial_settings', {});
    const shareEligibleMonthly = Boolean(finSettings?.monthlyContributionShareEligible);
    const activePartners = partners.filter((p) => p?.status === 'ACTIVE');
    const eligibleMap = new Map<string, number>();
    let grandTotal = 0;
    for (const ap of activePartners) {
      const pInv = keptInvs
        .filter((i) => i?.partnerId === ap.id && i?.approvalStatus === 'APPROVED')
        .reduce((s, i) => s + (Number(i?.amount) || 0), 0);
      const pWth = keptWithdrawals
        .filter((w) => w?.partnerId === ap.id && w?.status === 'APPROVED')
        .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);
      const mcComp = shareEligibleMonthly
        ? keptMonthly
            .filter((m) => m?.partnerId === ap.id)
            .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0)
        : 0;
      const elig = Math.max(0, pInv - pWth) + mcComp;
      eligibleMap.set(String(ap.id), elig);
      grandTotal += elig;
    }
    for (const ap of activePartners) {
      const elig = eligibleMap.get(String(ap.id)) || 0;
      const pct = grandTotal > 0 && elig > 0 ? Math.round((elig / grandTotal) * 10000) / 100 : 0;
      if (ap.sharePercent !== pct || ap.agreedProfitSharePercent !== pct) {
        ap.sharePercent = pct;
        ap.agreedProfitSharePercent = pct;
        partnersChanged = true;
      }
    }
  }

  // 15. Clean Partner Applications depositedCapital for target partners
  const rawApps = readJson<any[]>('bbl_partner_applications_v1', []);
  let appsChanged = false;
  for (const app of rawApps) {
    if (!app || typeof app !== 'object') continue;
    const pid = String(app?.partnerId || app?.convertedPartnerId || '').trim();
    const isTargetApp =
      (pid && targetPartnerIds.has(pid)) ||
      isJehadOrAlaminPartnerName(app?.fullNameBn) ||
      isJehadOrAlaminPartnerName(app?.fullNameEn);
    if (!isTargetApp) continue;
    const hasPostCutoffInvs =
      Boolean(cutoffMs) &&
      keptInvs.some((i) => i?.partnerId === pid && i?.approvalStatus === 'APPROVED');
    if (hasPostCutoffInvs) continue;

    const targetCommitment = Number(app.approvedTotalInvestment) || 0;
    if (
      (Number(app.depositedCapital) || 0) !== 0 ||
      (Number(app.outstandingCommitment) || 0) !== targetCommitment
    ) {
      app.depositedCapital = 0;
      app.outstandingCommitment = targetCommitment;
      appsChanged = true;
    }
  }

  // 16. Clean Audit Logs mentioning target partners' removed financial records
  const rawAudits = readJson<any[]>('bbl_somiti_member_audits_v1', []);
  let auditsRemoved = false;
  const keptAudits = rawAudits.filter((a) => {
    const tId = String(a?.targetId || '').trim();
    const str = `${a?.details || ''} ${a?.action || ''} ${a?.targetName || ''} ${tId}`;
    const linked = Array.from(removedRefs).some((ref) => ref && str.includes(ref));
    const targetAudit =
      (tId && targetPartnerIds.has(tId)) ||
      (String(a?.targetType || '').toUpperCase() === 'PARTNER' && isJehadOrAlaminPartnerName(a?.targetName));
    if ((linked || targetAudit) && isCreatedBeforeOrAtPurgeCutoff(a, cutoffMs)) {
      auditsRemoved = true;
      return false;
    }
    return true;
  });

  // Persist all modified stores cleanly to both localStorage and IndexedDB
  if (invRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', keptInvs, { skipEmit: true });
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }
  if (wthRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_withdrawals_v1', keptWithdrawals, { skipEmit: true });
    changedKeys.add('bbl_partner_withdrawals_v1');
    affectedDomains.add('partner_records');
  }
  if (reqRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_payments_v3', keptReqs, { skipEmit: true });
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }
  if (allocRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profit_allocations_v1', keptAlloc, { skipEmit: true });
    changedKeys.add('bbl_partner_profit_allocations_v1');
    affectedDomains.add('partner_records');
  }
  if (profitPayRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profit_payments_v1', keptProfitPays, { skipEmit: true });
    changedKeys.add('bbl_partner_profit_payments_v1');
    affectedDomains.add('partner_records');
  }
  if (distChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_distributions_v1', keptDists, { skipEmit: true });
    changedKeys.add('bbl_partner_distributions_v1');
    affectedDomains.add('partner_records');
  }
  if (monthlyRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_monthly_contributions', keptMonthly, { skipEmit: true });
    changedKeys.add('bbl_partner_monthly_contributions');
    affectedDomains.add('partner_records');
  }
  if (snapRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_share_snapshots_v1', keptSnaps, { skipEmit: true });
    changedKeys.add('bbl_partner_share_snapshots_v1');
    affectedDomains.add('partner_records');
  }
  if (lifecycleRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_lifecycle_requests_v1', keptLifecycle, { skipEmit: true });
    changedKeys.add('bbl_partner_lifecycle_requests_v1');
    affectedDomains.add('partner_records');
  }
  if (partnerReceiptsRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', keptPartnerReceipts, { skipEmit: true });
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
  }
  if (trxRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', keptTrx, { skipEmit: true });
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');

    try {
      const baseFin = readJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const nextFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        keptTrx
      );
      writeJson('bbl_user_financial_state', nextFin);
      changedKeys.add('bbl_user_financial_state');
      affectedDomains.add('somiti_settings');
    } catch {}
  }
  if (somitiReceiptsRemoved) {
    writeJson('bbl_somiti_receipts_v1', keptSomitiReceipts);
    changedKeys.add('bbl_somiti_receipts_v1');
    affectedDomains.add('member_receipts');
  }
  if (approvalsRemoved) {
    writeJson('bbl_approvals_v1', keptApprovals);
    changedKeys.add('bbl_approvals_v1');
    affectedDomains.add('approvals');
  }
  if (appsChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_applications_v1', rawApps, { skipEmit: true });
    changedKeys.add('bbl_partner_applications_v1');
    affectedDomains.add('partner_records');
  }
  if (auditsRemoved) {
    writeJson('bbl_somiti_member_audits_v1', keptAudits);
    changedKeys.add('bbl_somiti_member_audits_v1');
    affectedDomains.add('somiti_settings');
  }
  if (partnersChanged) {
    persistPartnersLocalAndIdb('bbl_partners_v3', partners);
    changedKeys.add('bbl_partners_v3');
    affectedDomains.add('partners');
  }

  // Record deletion tombstones for deleted record IDs (never touches receipt numbers themselves)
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

  const purgedAtMs = cutoffMs || getJehadAlaminPurgedAtMs() || Date.now();
  try {
    localStorage.setItem(JEHAD_ALAMIN_PURGE_LOCAL_FLAG, 'true');
    if (!localStorage.getItem(JEHAD_ALAMIN_PURGE_TS_KEY) || !cutoffMs) {
      localStorage.setItem(JEHAD_ALAMIN_PURGE_TS_KEY, String(purgedAtMs));
    }
  } catch {}

  return {
    changed: changedKeys.size > 0,
    purgedAtMs,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
    targetPartnerIds: Array.from(targetPartnerIds),
    deletedPartnerRecordDocIds: Array.from(new Set(deletedPartnerRecordDocIds)),
    deletedTransactionDocIds: Array.from(new Set(deletedTransactionDocIds)),
    deletedApprovalDocIds: Array.from(new Set(deletedApprovalDocIds)),
    deletedMemberReceiptDocIds: Array.from(new Set(deletedMemberReceiptDocIds)),
  };
}
