import { markDocDeletedTombstones } from './memberIdbStorage';
import { persistLedgerJsonLocalAndIdb, persistPartnersLocalAndIdb } from './partnerIdbStorage';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';
import { buildLiveFinancialState } from './somitiFundHelper';

export const SAJAL_12860_PURGE_LOCAL_FLAG = 'bbl_purge_sajal_12860_v1';
export const SAJAL_12860_PURGE_CUTOFF_MS = Date.parse('2026-12-09T12:00:00.000Z');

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

export function isSajalName(raw: unknown): boolean {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s.\-_'"`]/g, '');
  if (!s) return false;
  return (
    s.includes('সজল') ||
    s.includes('সাজল') ||
    s.includes('sajal') ||
    s.includes('sajol') ||
    s.includes('sojol') ||
    s.includes('sojal') ||
    s.includes('sazol')
  );
}

export function collectSajalPartnerIdSet(partnersInput?: any[]): Set<string> {
  const partners = Array.isArray(partnersInput) ? partnersInput : readJson<any[]>('bbl_partners_v3', []);
  const ids = new Set<string>();
  for (const p of partners) {
    if (!p) continue;
    if (
      isSajalName(p?.partnerName) ||
      isSajalName(p?.partnerNameEn) ||
      isSajalName(p?.fullNameBn) ||
      isSajalName(p?.fullNameEn)
    ) {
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
  }
  return ids;
}

export function isSajal12860BeforeCutoff(item: any): boolean {
  const rawTs =
    item?.createdAt ||
    item?.submittedAt ||
    item?.approvedAt ||
    item?.timestamp ||
    item?.updatedAt;
  if (rawTs) {
    const parsed = Date.parse(String(rawTs));
    if (Number.isFinite(parsed)) return parsed <= SAJAL_12860_PURGE_CUTOFF_MS;
  }
  const dateField = item?.paymentDate || item?.date || item?.depositDate || item?.submittedDate;
  if (dateField) {
    const dateMs = Date.parse(`${String(dateField).trim()}T00:00:00.000Z`);
    if (Number.isFinite(dateMs)) return dateMs <= SAJAL_12860_PURGE_CUTOFF_MS;
  }
  // If synthetic recovery ID/receipt/trx has no timestamp, still allow cutoff match
  const idStr = String(item?.id || item?.receiptNumber || item?.generatedReceiptNumber || '');
  if (idStr.startsWith('REC-') || idStr.startsWith('INV-REC-') || idStr.startsWith('TRX-PTR-REC-')) {
    return true;
  }
  return false;
}

export function isSajal12860MistakenItem(_item: any, _sajalPartnerIds?: Set<string>): boolean {
  // Permanently disabled: legacy one-time purge must never silently hide or delete any Sajal record.
  return false;
}

function mentionsDeletedAmountOrRef(text: unknown, removedRefs: Set<string>): boolean {
  const str = String(text || '');
  if (!str) return false;
  for (const ref of removedRefs) {
    if (ref && str.includes(ref)) return true;
  }
  const has12860 =
    str.includes('12,860') ||
    str.includes('12860') ||
    str.includes('১২,৮৬০') ||
    str.includes('১২৮৬০');
  return has12860 && isSajalName(str);
}

export interface Sajal12860PurgeResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
  deletedPartnerRecordDocIds: string[];
  deletedTransactionDocIds: string[];
  deletedApprovalDocIds: string[];
}

export function runSilentSajal12860Purge(_options?: {
  ignoreLocalFlag?: boolean;
}): Sajal12860PurgeResult {
  // Permanently disabled: clear any stale local purge flag so Sajal deposits are never auto-deleted.
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SAJAL_12860_PURGE_LOCAL_FLAG);
    }
  } catch {}
  return {
    changed: false,
    changedKeys: [],
    affectedDomains: [],
    deletedPartnerRecordDocIds: [],
    deletedTransactionDocIds: [],
    deletedApprovalDocIds: [],
  };
}

function __legacyUnusedSajal12860PurgeBody(): Sajal12860PurgeResult {
  const options: { ignoreLocalFlag?: boolean } = {};
  if (typeof window === 'undefined') {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      deletedPartnerRecordDocIds: [],
      deletedTransactionDocIds: [],
      deletedApprovalDocIds: [],
    };
  }

  if (
    !options?.ignoreLocalFlag &&
    localStorage.getItem(SAJAL_12860_PURGE_LOCAL_FLAG) === 'true'
  ) {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      deletedPartnerRecordDocIds: [],
      deletedTransactionDocIds: [],
      deletedApprovalDocIds: [],
    };
  }

  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  const deletedPartnerRecordDocIds: string[] = [];
  const deletedTransactionDocIds: string[] = [];
  const deletedApprovalDocIds: string[] = [];

  const partners = readJson<any[]>('bbl_partners_v3', []);
  const sajalPartnerIds = collectSajalPartnerIdSet(partners);

  const removedRefs = new Set<string>();
  const removedTrxIds = new Set<string>();
  const removedReceiptNos = new Set<string>();
  const affectedPartnerIds = new Set<string>();

  // 1. Partner Investments (bbl_partner_investments_v1)
  const rawInvs = readJson<any[]>('bbl_partner_investments_v1', []);
  let invRemoved = false;
  const keptInvs = rawInvs.filter((inv) => {
    if (isSajal12860MistakenItem(inv, sajalPartnerIds)) {
      invRemoved = true;
      if (inv?.id) {
        const cleanId = String(inv.id).trim();
        removedRefs.add(cleanId);
        deletedPartnerRecordDocIds.push(sanitizeDocId(`INVESTMENT_${cleanId}`, 'INVESTMENT'));
      }
      if (inv?.generatedReceiptNumber) {
        const rcpNo = String(inv.generatedReceiptNumber).trim();
        removedReceiptNos.add(rcpNo);
        removedRefs.add(rcpNo);
      }
      if (inv?.postedTransactionId) {
        const trxId = String(inv.postedTransactionId).trim();
        removedTrxIds.add(trxId);
        removedRefs.add(trxId);
      }
      if (inv?.partnerId) affectedPartnerIds.add(String(inv.partnerId).trim());
      return false;
    }
    return true;
  });

  // 2. Partner Payment Requests (bbl_partner_payments_v3)
  const rawPartnerReqs = readJson<any[]>('bbl_partner_payments_v3', []);
  let partnerReqRemoved = false;
  const keptPartnerReqs = rawPartnerReqs.filter((req) => {
    const linkedDeleted =
      (req?.generatedReceiptNumber && removedReceiptNos.has(String(req.generatedReceiptNumber).trim())) ||
      (req?.postedTransactionId && removedTrxIds.has(String(req.postedTransactionId).trim()));
    if (linkedDeleted || isSajal12860MistakenItem(req, sajalPartnerIds)) {
      partnerReqRemoved = true;
      if (req?.id) {
        const cleanId = String(req.id).trim();
        removedRefs.add(cleanId);
        deletedPartnerRecordDocIds.push(sanitizeDocId(`PARTNER_REQUEST_${cleanId}`, 'PARTNER_REQUEST'));
      }
      if (req?.generatedReceiptNumber) {
        const rcpNo = String(req.generatedReceiptNumber).trim();
        removedReceiptNos.add(rcpNo);
        removedRefs.add(rcpNo);
      }
      if (req?.postedTransactionId) {
        const trxId = String(req.postedTransactionId).trim();
        removedTrxIds.add(trxId);
        removedRefs.add(trxId);
      }
      if (req?.partnerId) affectedPartnerIds.add(String(req.partnerId).trim());
      return false;
    }
    return true;
  });

  // 3. Partner Withdrawals (bbl_partner_withdrawals_v1) - only if explicitly linked to removed ref
  const rawWithdrawals = readJson<any[]>('bbl_partner_withdrawals_v1', []);
  let withdrawalRemoved = false;
  const keptWithdrawals = rawWithdrawals.filter((w) => {
    const linkedDeleted =
      (w?.postedTransactionId && removedTrxIds.has(String(w.postedTransactionId).trim())) ||
      (w?.generatedReceiptNumber && removedReceiptNos.has(String(w.generatedReceiptNumber).trim()));
    if (linkedDeleted) {
      withdrawalRemoved = true;
      if (w?.id) {
        const cleanId = String(w.id).trim();
        removedRefs.add(cleanId);
        deletedPartnerRecordDocIds.push(sanitizeDocId(`WITHDRAWAL_${cleanId}`, 'WITHDRAWAL'));
      }
      if (w?.partnerId) affectedPartnerIds.add(String(w.partnerId).trim());
      return false;
    }
    return true;
  });

  // 4. Partner Receipts (bbl_partner_receipts_v1)
  const rawPartnerReceipts = readJson<any[]>('bbl_partner_receipts_v1', []);
  let partnerReceiptRemoved = false;
  const keptPartnerReceipts = rawPartnerReceipts.filter((r) => {
    const linkedDeleted =
      (r?.receiptNumber && removedReceiptNos.has(String(r.receiptNumber).trim())) ||
      (r?.transactionId && removedTrxIds.has(String(r.transactionId).trim()));
    if (linkedDeleted || isSajal12860MistakenItem(r, sajalPartnerIds)) {
      partnerReceiptRemoved = true;
      if (r?.receiptNumber) {
        const rcpNo = String(r.receiptNumber).trim();
        removedReceiptNos.add(rcpNo);
        removedRefs.add(rcpNo);
      }
      if (r?.transactionId) {
        const trxId = String(r.transactionId).trim();
        removedTrxIds.add(trxId);
        removedRefs.add(trxId);
      }
      if (r?.memberId) affectedPartnerIds.add(String(r.memberId).trim());
      return false;
    }
    return true;
  });

  // 5. Transactions (bbl_transactions_v1)
  const rawTrx = readJson<any[]>('bbl_transactions_v1', []);
  let trxRemoved = false;
  const keptTrx = rawTrx.filter((t) => {
    const tId = String(t?.id || '').trim();
    const rcpNo = String(t?.receiptNumber || '').trim();
    const linkedDeleted =
      (tId && removedTrxIds.has(tId)) ||
      (rcpNo && removedReceiptNos.has(rcpNo));
    const isPartnerSajal12860 =
      t?.referenceType === 'PARTNER' && isSajal12860MistakenItem(t, sajalPartnerIds);
    if (linkedDeleted || isPartnerSajal12860) {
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
      if (t?.referenceId) affectedPartnerIds.add(String(t.referenceId).trim());
      return false;
    }
    return true;
  });

  // 6. Approvals (bbl_approvals_v1)
  const rawApprovals = readJson<any[]>('bbl_approvals_v1', []);
  let approvalsRemoved = false;
  const keptApprovals = rawApprovals.filter((a) => {
    const str = `${a?.id || ''} ${a?.title || ''} ${a?.details || ''} ${a?.referenceId || ''}`;
    const amt = Number(a?.amount);
    const linkedDeleted = Array.from(removedRefs).some((ref) => ref && str.includes(ref));
    const isSajal12860Approval =
      Math.abs(amt - 12860) < 0.01 &&
      (sajalPartnerIds.has(String(a?.referenceId || '').trim()) || isSajalName(str)) &&
      isSajal12860BeforeCutoff(a);
    if (linkedDeleted || isSajal12860Approval) {
      approvalsRemoved = true;
      if (a?.id) {
        deletedApprovalDocIds.push(sanitizeDocId(String(a.id), 'APP'));
      }
      return false;
    }
    return true;
  });

  // Persist removed transaction / request / withdrawal / receipt / approval ledgers cleanly (localStorage + IDB)
  if (invRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', keptInvs, { skipEmit: true });
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }
  if (partnerReqRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_payments_v3', keptPartnerReqs, { skipEmit: true });
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }
  if (withdrawalRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_withdrawals_v1', keptWithdrawals, { skipEmit: true });
    changedKeys.add('bbl_partner_withdrawals_v1');
    affectedDomains.add('partner_records');
  }
  if (partnerReceiptRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', keptPartnerReceipts, { skipEmit: true });
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
  }
  if (trxRemoved) {
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', keptTrx, { skipEmit: true });
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');

    // Recompute live financial state when transactions change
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
  if (approvalsRemoved) {
    writeJson('bbl_approvals_v1', keptApprovals);
    changedKeys.add('bbl_approvals_v1');
    affectedDomains.add('approvals');
  }

  // 7. Reconcile affected Sajal PartnerRecord(s), surviving receipt running totals, and active Share %
  const targetsToReconcile = new Set<string>([...affectedPartnerIds, ...sajalPartnerIds]);
  if (
    invRemoved ||
    partnerReqRemoved ||
    withdrawalRemoved ||
    partnerReceiptRemoved ||
    trxRemoved ||
    targetsToReconcile.size > 0
  ) {
    const finSettings = readJson<any>('bbl_partner_financial_settings', {});
    const targetDefault = Number(finSettings?.initialDepositTarget) || 10000;
    const shareEligibleMonthly = Boolean(finSettings?.monthlyContributionShareEligible);

    const monthlyContribs = readJson<any[]>('bbl_partner_monthly_contributions', []);
    let contribsChanged = false;
    const partnerApps = readJson<any[]>('bbl_partner_applications_v1', []);
    let appsChanged = false;
    let partnersChanged = false;
    let receiptBalancesUpdated = false;
    let invBalancesUpdated = false;

    for (const partner of partners) {
      if (!partner?.id) continue;
      if (!targetsToReconcile.has(String(partner.id).trim())) continue;

      const target = Number(partner.initialDepositAmount) || targetDefault;
      const pInvs = keptInvs
        .filter((i) => i?.partnerId === partner.id && i?.approvalStatus === 'APPROVED')
        .sort((a, b) => {
          const d = String(a?.date || '').localeCompare(String(b?.date || ''));
          if (d !== 0) return d;
          return String(a?.createdAt || a?.approvedAt || '').localeCompare(
            String(b?.createdAt || b?.approvedAt || '')
          );
        });

      let runningInitial = 0;
      let totalAdditional = 0;
      let runningTotal = 0;

      for (const inv of pInvs) {
        const amt = Number(inv.amount) || 0;
        const needed = Math.max(0, target - runningInitial);
        const toInit = Math.min(amt, needed);
        const toAdd = Math.max(0, amt - toInit);
        if (
          inv.allocatedToInitial !== toInit ||
          inv.allocatedToAdditional !== toAdd ||
          inv.previousDeposit !== runningTotal ||
          inv.totalDepositAfter !== runningTotal + amt
        ) {
          inv.allocatedToInitial = toInit;
          inv.allocatedToAdditional = toAdd;
          inv.previousDeposit = runningTotal;
          inv.totalDepositAfter = runningTotal + amt;
          invBalancesUpdated = true;
        }
        runningInitial += toInit;
        totalAdditional += toAdd;
        runningTotal += amt;

        // Update matching surviving OfficialReceipt previousDeposit/totalDepositAfter
        const rcpNo = String(inv.generatedReceiptNumber || '').trim();
        const trxId = String(inv.postedTransactionId || '').trim();
        for (const r of keptPartnerReceipts) {
          if (!r || r.postedStatus === 'REVERSED') continue;
          if (
            (rcpNo && String(r.receiptNumber || '').trim() === rcpNo) ||
            (trxId && String(r.transactionId || '').trim() === trxId)
          ) {
            if (r.previousDeposit !== inv.previousDeposit || r.totalDepositAfter !== inv.totalDepositAfter) {
              r.previousDeposit = inv.previousDeposit;
              r.totalDepositAfter = inv.totalDepositAfter;
              receiptBalancesUpdated = true;
            }
          }
        }
      }

      const approvedWth = keptWithdrawals
        .filter((w) => w?.partnerId === partner.id && w?.status === 'APPROVED')
        .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);

      const maxAdd = Math.max(0, totalAdditional - approvedWth);
      const pMcs = monthlyContribs
        .filter((m) => m?.partnerId === partner.id && m?.paymentSource === 'ADDITIONAL_BALANCE')
        .sort((a, b) => String(b?.monthKey || '').localeCompare(String(a?.monthKey || '')));
      const currentMcDeducted = pMcs.reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);
      if (currentMcDeducted > maxAdd) {
        let excess = currentMcDeducted - maxAdd;
        for (const mc of pMcs) {
          if (excess <= 0) break;
          const rollback = Math.min(Number(mc.paidAmount) || 0, excess);
          mc.paidAmount = Math.max(0, (Number(mc.paidAmount) || 0) - rollback);
          mc.outstandingAmount = Math.max(0, (Number(mc.targetAmount) || 0) - mc.paidAmount);
          mc.status =
            mc.paidAmount <= 0
              ? 'UNPAID'
              : mc.outstandingAmount <= 0
              ? 'PAID'
              : 'PARTIALLY_PAID';
          if (mc.paidAmount === 0) {
            mc.paymentSource = undefined;
            mc.paidDate = undefined;
            mc.transactionId = undefined;
            mc.notes = '';
          }
          if (partner.monthlyDeposits?.[mc.monthKey]) {
            partner.monthlyDeposits[mc.monthKey].status = mc.status === 'PAID' ? 'PAID' : 'MISSED';
          }
          excess -= rollback;
          contribsChanged = true;
        }
      }

      const finalMcDeducted = monthlyContribs
        .filter((m) => m?.partnerId === partner.id && m?.paymentSource === 'ADDITIONAL_BALANCE')
        .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);
      const currentAddBal = Math.max(0, totalAdditional - approvedWth - finalMcDeducted);
      const initStatus = runningInitial >= target ? 'PAID' : 'DUE';
      const nextEquity = runningInitial + currentAddBal;
      const nextLastDate = pInvs.length > 0 ? pInvs[pInvs.length - 1].date : partner.joinedDate;

      if (
        partner.actualInitialDeposit !== runningInitial ||
        partner.additionalBalance !== currentAddBal ||
        partner.initialDepositStatus !== initStatus ||
        partner.totalAdditionalInvestment !== runningTotal ||
        partner.totalInvested !== runningTotal ||
        partner.totalWithdrawn !== approvedWth ||
        partner.totalCapitalReturned !== approvedWth ||
        partner.equityCapital !== nextEquity ||
        partner.currentBalance !== nextEquity ||
        (nextLastDate && partner.lastTransactionDate !== nextLastDate)
      ) {
        partner.actualInitialDeposit = runningInitial;
        partner.additionalBalance = currentAddBal;
        partner.initialDepositStatus = initStatus;
        partner.totalAdditionalInvestment = runningTotal;
        partner.totalInvested = runningTotal;
        partner.totalWithdrawn = approvedWth;
        partner.totalCapitalReturned = approvedWth;
        partner.equityCapital = nextEquity;
        partner.currentBalance = nextEquity;
        if (nextLastDate) partner.lastTransactionDate = nextLastDate;
        partnersChanged = true;
      }

      if (Array.isArray(partner.auditTrail)) {
        const filteredAudit = partner.auditTrail.filter((entry: string) => {
          const eStr = String(entry || '');
          for (const ref of removedRefs) {
            if (ref && eStr.includes(ref)) return false;
          }
          if (
            eStr.includes('12,860') ||
            eStr.includes('12860') ||
            eStr.includes('১২,৮৬০') ||
            eStr.includes('১২৮৬০')
          ) {
            return false;
          }
          return true;
        });
        if (filteredAudit.length !== partner.auditTrail.length) {
          partner.auditTrail = filteredAudit;
          partnersChanged = true;
        }
      }

      const app = partnerApps.find((a) => a?.partnerId === partner.id);
      if (app) {
        const nextOutstanding = Math.max(0, (Number(app.approvedTotalInvestment) || 0) - runningTotal);
        if (app.depositedCapital !== runningTotal || app.outstandingCommitment !== nextOutstanding) {
          app.depositedCapital = runningTotal;
          app.outstandingCommitment = nextOutstanding;
          appsChanged = true;
        }
      }
    }

    // Recompute active share percentages cleanly if Sajal was touched or data changed
    if (
      invRemoved ||
      partnerReqRemoved ||
      withdrawalRemoved ||
      partnerReceiptRemoved ||
      trxRemoved ||
      partnersChanged
    ) {
      const activePartners = partners.filter((p) => p?.status === 'ACTIVE');
      const eligibleTotals = new Map<string, number>();
      let grandTotal = 0;
      for (const p of activePartners) {
        const pApprovedInvs = keptInvs
          .filter((i) => i?.partnerId === p.id && i?.approvalStatus === 'APPROVED')
          .reduce((s, i) => s + (Number(i?.amount) || 0), 0);
        const pWths = keptWithdrawals
          .filter((w) => w?.partnerId === p.id && w?.status === 'APPROVED')
          .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);
        const mcComp = shareEligibleMonthly
          ? monthlyContribs
              .filter((m) => m?.partnerId === p.id)
              .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0)
          : 0;
        const elig = Math.max(0, pApprovedInvs - pWths) + mcComp;
        eligibleTotals.set(String(p.id), elig);
        grandTotal += elig;
      }

      for (const p of activePartners) {
        const elig = eligibleTotals.get(String(p.id)) || 0;
        const pct = grandTotal > 0 && elig > 0 ? Math.round((elig / grandTotal) * 10000) / 100 : 0;
        if (p.sharePercent !== pct || p.agreedProfitSharePercent !== pct) {
          p.sharePercent = pct;
          p.agreedProfitSharePercent = pct;
          partnersChanged = true;
        }
      }
    }

    // Clean share snapshots referencing Sajal's removed 12,860 entry
    const rawSnaps = readJson<any[]>('bbl_partner_share_snapshots_v1', []);
    let snapsChanged = false;
    const keptSnaps = rawSnaps.filter((s) => {
      if (
        targetsToReconcile.has(String(s?.partnerId || '').trim()) &&
        (mentionsDeletedAmountOrRef(s?.reasonBn, removedRefs) ||
          (isSajal12860BeforeCutoff({ createdAt: s?.timestamp }) &&
            (Number(s?.eligibleCapital) === 12860 ||
              String(s?.reasonBn || '').includes('12,860') ||
              String(s?.reasonBn || '').includes('12860') ||
              String(s?.reasonBn || '').includes('১২,৮৬০') ||
              String(s?.reasonBn || '').includes('১২৮৬০'))))
      ) {
        snapsChanged = true;
        if (s?.id) {
          deletedPartnerRecordDocIds.push(sanitizeDocId(`SHARE_SNAPSHOT_${String(s.id)}`, 'SHARE_SNAPSHOT'));
        }
        return false;
      }
      return true;
    });

    if (invBalancesUpdated && !invRemoved) {
      persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', keptInvs, { skipEmit: true });
      changedKeys.add('bbl_partner_investments_v1');
      affectedDomains.add('partner_records');
    } else if (invRemoved && invBalancesUpdated) {
      persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', keptInvs, { skipEmit: true });
    }
    if (receiptBalancesUpdated && !partnerReceiptRemoved) {
      persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', keptPartnerReceipts, { skipEmit: true });
      changedKeys.add('bbl_partner_receipts_v1');
      affectedDomains.add('somiti_settings');
    } else if (partnerReceiptRemoved && receiptBalancesUpdated) {
      persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', keptPartnerReceipts, { skipEmit: true });
    }
    if (contribsChanged) {
      persistLedgerJsonLocalAndIdb('bbl_partner_monthly_contributions', monthlyContribs, { skipEmit: true });
      changedKeys.add('bbl_partner_monthly_contributions');
      affectedDomains.add('partner_records');
    }
    if (appsChanged) {
      persistLedgerJsonLocalAndIdb('bbl_partner_applications_v1', partnerApps, { skipEmit: true });
      changedKeys.add('bbl_partner_applications_v1');
      affectedDomains.add('partner_records');
    }
    if (snapsChanged) {
      persistLedgerJsonLocalAndIdb('bbl_partner_share_snapshots_v1', keptSnaps, { skipEmit: true });
      changedKeys.add('bbl_partner_share_snapshots_v1');
      affectedDomains.add('partner_records');
    }
    if (partnersChanged) {
      persistPartnersLocalAndIdb('bbl_partners_v3', partners);
      changedKeys.add('bbl_partners_v3');
      affectedDomains.add('partners');
    }
  }

  // 8. Clean member/partner audit logs mentioning Sajal's removed 12,860 entry
  const rawMemberAudits = readJson<any[]>('bbl_somiti_member_audits_v1', []);
  let auditsChanged = false;
  const keptMemberAudits = rawMemberAudits.filter((a) => {
    const str = `${a?.details || ''} ${a?.action || ''} ${a?.targetName || ''} ${a?.targetId || ''}`;
    if (
      (sajalPartnerIds.has(String(a?.targetId || '').trim()) || isSajalName(str)) &&
      (mentionsDeletedAmountOrRef(str, removedRefs) ||
        str.includes('12860') ||
        str.includes('12,860') ||
        str.includes('১২৮৬০') ||
        str.includes('১২,৮৬০'))
    ) {
      auditsChanged = true;
      return false;
    }
    return true;
  });
  if (auditsChanged) {
    writeJson('bbl_somiti_member_audits_v1', keptMemberAudits);
    changedKeys.add('bbl_somiti_member_audits_v1');
    affectedDomains.add('somiti_settings');
  }

  // Record cloud deletion tombstones so neither IDB nor cloud reconciliation resurrects removed docs
  if (deletedPartnerRecordDocIds.length > 0) {
    markDocDeletedTombstones('partner_records', deletedPartnerRecordDocIds);
  }
  if (deletedTransactionDocIds.length > 0) {
    markDocDeletedTombstones('transactions', deletedTransactionDocIds);
  }
  if (deletedApprovalDocIds.length > 0) {
    markDocDeletedTombstones('approvals', deletedApprovalDocIds);
  }

  try {
    localStorage.setItem(SAJAL_12860_PURGE_LOCAL_FLAG, 'true');
  } catch {}

  return {
    changed: changedKeys.size > 0,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
    deletedPartnerRecordDocIds: Array.from(new Set(deletedPartnerRecordDocIds)),
    deletedTransactionDocIds: Array.from(new Set(deletedTransactionDocIds)),
    deletedApprovalDocIds: Array.from(new Set(deletedApprovalDocIds)),
  };
}
