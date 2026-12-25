import { MemberLoan, MemberRecord, OfficialReceipt } from '../types/member';
import {
  markDocDeletedTombstones,
  persistLoansLocalAndIdb,
  persistMembersLocalAndIdb,
  persistReceiptsLocalAndIdb,
} from './memberIdbStorage';
import {
  persistLedgerJsonLocalAndIdb,
  persistPartnersLocalAndIdb,
} from './partnerIdbStorage';
import { compareInvestmentsChronological } from './partnerIdentityHelper';
import {
  isMemberReceiptNumberRetired,
  isPartnerReceiptNumberRetired,
  retireMemberReceiptNumber,
  retirePartnerReceiptNumber,
} from './receiptDeletionRegistry';

export const DEDUPE_HEAL_LOCAL_FLAG = 'bbl_dedupe_receipts_heal_v3';

export function isPseudoOrInternalReceiptNumber(receiptNumber?: string | null): boolean {
  const clean = String(receiptNumber || '').trim();
  if (!clean) return false;
  return /^(RCP-MC-|RCP-ST-|ADJ-|BAL-ADJ-|TRX-CONTRA-)/i.test(clean);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function normalizeBillingMonthKey(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  return /^\d{4}-\d{2}/.test(clean) ? clean.slice(0, 7) : '';
}

function getReceiptCategoryAmounts(r: OfficialReceipt): {
  installmentAmt: number;
  savingsAmt: number;
  dpsAmt: number;
  admissionAmt: number;
  insuranceAmt: number;
} {
  let installmentAmt = 0;
  let savingsAmt = 0;
  let dpsAmt = 0;
  let admissionAmt = 0;
  let insuranceAmt = 0;

  if (Array.isArray(r.itemizedLines) && r.itemizedLines.length > 0) {
    for (const line of r.itemizedLines) {
      const a = Number(line?.amount) || 0;
      if (a <= 0) continue;
      const cat = String((line as { category?: string })?.category || '');
      const lbl = String(line?.label || '');
      if (cat === 'LOAN_INSTALLMENT' || lbl.includes('কিস্তি') || lbl.toLowerCase().includes('installment')) {
        installmentAmt += a;
      } else if (
        cat === 'SAVINGS_DEPOSIT' ||
        lbl.includes('সঞ্চয়') ||
        lbl.includes('সঞ্চয়') ||
        lbl.toLowerCase().includes('savings')
      ) {
        savingsAmt += a;
      } else if (cat === 'DPS_DEPOSIT' || lbl.includes('ডিপিএস') || lbl.toLowerCase().includes('dps')) {
        dpsAmt += a;
      } else if (cat === 'ADMISSION_FEE' || lbl.includes('ভর্তি') || lbl.toLowerCase().includes('admission')) {
        admissionAmt += a;
      } else if (cat === 'INSURANCE_FEE' || lbl.includes('বীমা') || lbl.includes('ইনস্যুরেন্স') || lbl.toLowerCase().includes('insurance')) {
        insuranceAmt += a;
      }
    }
    return { installmentAmt, savingsAmt, dpsAmt, admissionAmt, insuranceAmt };
  }

  if (typeof r.currentInstallmentPaid === 'number' && r.currentInstallmentPaid > 0) {
    installmentAmt = r.currentInstallmentPaid;
  }
  if (typeof r.currentSavingsDeposit === 'number' && r.currentSavingsDeposit > 0) {
    savingsAmt = r.currentSavingsDeposit;
  }

  if (installmentAmt === 0 && savingsAmt === 0) {
    const rType = String(r.type || '');
    if (rType === 'LOAN_INSTALLMENT') installmentAmt = Number(r.amount) || 0;
    else if (rType === 'SAVINGS_DEPOSIT') savingsAmt = Number(r.amount) || 0;
    else if (rType === 'DPS_DEPOSIT') dpsAmt = Number(r.amount) || 0;
    else if (rType === 'ADMISSION_FEE') admissionAmt = Number(r.amount) || 0;
    else if (rType === 'INSURANCE_FEE') insuranceAmt = Number(r.amount) || 0;
  }

  return { installmentAmt, savingsAmt, dpsAmt, admissionAmt, insuranceAmt };
}

export function isLoanDisbursementReceipt(r: OfficialReceipt): boolean {
  const rNo = String(r.receiptNumber || '').trim();
  if (/^LV-\d+$/i.test(rNo)) return true;
  const isInst =
    Boolean(r.installmentNumber) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('Installment'));
  if (isInst) return false;
  return Boolean(
    r.detailsNote?.includes('বিতরণ ভাউচার') ||
      r.detailsNote?.includes('Principal Disbursed') ||
      r.detailsNote?.includes('ঋণ বিতরণ') ||
      r.detailsNote?.includes('বিতরণ') ||
      r.detailsNote?.includes('Disbursed') ||
      r.detailsNote?.includes('Disbursement')
  );
}

function scoreMemberReceipt(r: OfficialReceipt): number {
  let score = 0;
  if (r.postedStatus !== 'REVERSED') score += 1000;
  const rNo = String(r.receiptNumber || '').trim();
  if (!/^RCP-.*-K\d+$/i.test(rNo)) score += 300;
  if (/^\d{1,7}$/.test(rNo) || /^LV-\d+$/i.test(rNo)) score += 100;
  if (r.metadataEdited) score += 120;
  if (Array.isArray(r.itemizedLines) && r.itemizedLines.length > 0) score += 50;
  if (r.paymentTime) score += 20;
  if (r.transactionReference) score += 15;
  if (r.detailsNote) score += Math.min(20, r.detailsNote.length);
  if (typeof r.previousInstallmentPaid === 'number') score += 10;
  if (r.authoritySignatureUrl || r.customerSignatureUrl) score += 25;
  return score;
}

/**
 * Inspects raw Firestore `member_receipts` documents and returns invalid or duplicate cloned document IDs
 * while preserving strictly 1 canonical document per unique valid receipt.
 */
export function collectDuplicateMemberReceiptCloudDocIds(
  docs: Array<{ id: string; data: any }>
): string[] {
  const toDelete = new Set<string>();
  const groups = new Map<string, Array<{ id: string; data: any }>>();
  const byTrxId = new Map<string, Array<{ id: string; data: any }>>();

  for (const d of docs) {
    if (!d?.id || !d?.data) continue;
    const extra = d.data?.extraData || {};
    const status = extra.postedStatus || d.data?.postedStatus;
    const amt = Number(extra.amount ?? d.data?.amount) || 0;
    const rType = String(extra.type || d.data?.type || '');
    const rawNo = String(extra.receiptNumber || d.data?.receiptNumber || '').trim();

    // Flag invalid / reversed / retired / zero-amount / savings-only / pseudo receipts for deletion
    if (status === 'REVERSED' && rawNo) {
      retireMemberReceiptNumber(rawNo, { skipEmit: true });
    }
    if (
      status === 'REVERSED' ||
      isMemberReceiptNumberRetired(rawNo) ||
      amt <= 0 ||
      rType === 'SAVINGS_DEPOSIT' ||
      isPseudoOrInternalReceiptNumber(rawNo) ||
      /^RCP-.*-K\d+$/i.test(rawNo)
    ) {
      toDelete.add(d.id);
      continue;
    }

    const rawTrx = String(extra.transactionId || '').trim();
    const key = rawNo || rawTrx || d.id;
    const arr = groups.get(key);
    if (arr) arr.push(d);
    else groups.set(key, [d]);

    if (rawTrx && !/^TRX-\d+$/i.test(rawTrx)) {
      const tArr = byTrxId.get(rawTrx);
      if (tArr) tArr.push(d);
      else byTrxId.set(rawTrx, [d]);
    }
  }

  const scoreCloudDoc = (entry: { id: string; data: any }, keyHint = ''): number => {
    const extra = entry.data?.extraData || {};
    const rawNo = String(extra.receiptNumber || entry.data?.receiptNumber || keyHint).trim();
    const cleanCanonDocId = rawNo
      ? `RCP_${rawNo}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64)
      : '';
    let s = 0;
    if (extra.postedStatus !== 'REVERSED') s += 1000;
    if (cleanCanonDocId && entry.id === cleanCanonDocId) s += 300;
    if (!/_\d+$/.test(entry.id)) s += 150;
    if (!/^RCP-.*-K\d+$/i.test(rawNo)) s += 100;
    if (/^\d{1,7}$/.test(rawNo) || /^LV-\d+$/i.test(rawNo)) s += 80;
    if (extra.metadataEdited) s += 50;
    if (Array.isArray(extra.itemizedLines) && extra.itemizedLines.length > 0) s += 25;
    return s;
  };

  for (const [key, list] of groups.entries()) {
    if (list.length <= 1) continue;
    const sorted = [...list].sort((a, b) => scoreCloudDoc(b, key) - scoreCloudDoc(a, key));
    for (let i = 1; i < sorted.length; i++) {
      toDelete.add(sorted[i].id);
    }
  }

  for (const list of byTrxId.values()) {
    const remaining = list.filter((e) => !toDelete.has(e.id));
    if (remaining.length <= 1) continue;
    const sorted = [...remaining].sort((a, b) => scoreCloudDoc(b) - scoreCloudDoc(a));
    for (let i = 1; i < sorted.length; i++) {
      toDelete.add(sorted[i].id);
    }
  }

  return Array.from(toDelete);
}

/**
 * Inspects raw Firestore `partner_records` documents and returns duplicate or invalid cloned document IDs
 * sharing identical recordKind + payload id, duplicate investment date/amount/receipt, or bogus adjustments.
 */
export function collectDuplicatePartnerRecordCloudDocIds(
  docs: Array<{ id: string; data: any }>
): string[] {
  const toDelete = new Set<string>();
  const byLogicalKey = new Map<string, Array<{ id: string; data: any }>>();
  const invByPartnerDateAmt = new Map<string, Array<{ id: string; data: any }>>();

  for (const d of docs) {
    if (!d?.id || !d?.data) continue;
    const kind = String(d.data?.recordKind || '');
    const payload = d.data?.payload || {};
    let logicalKey = '';
    if (kind === 'INVESTMENT') {
      const rcp = String(payload?.generatedReceiptNumber || '').trim();
      const pid = String(payload?.partnerId || d.data?.partnerId || '').trim();
      const amt = Number(payload?.amount ?? d.data?.amount ?? 0);
      const date = String(payload?.date || '').trim();
      if (
        amt <= 0 ||
        isPseudoOrInternalReceiptNumber(rcp) ||
        isPartnerReceiptNumberRetired(rcp) ||
        (payload?.approvalStatus === 'REJECTED' && String(payload?.adminNote || '').includes('বাতিল/রিভার্সকৃত'))
      ) {
        toDelete.add(d.id);
        continue;
      }
      logicalKey = rcp ? `INV_RCP|${pid}|${rcp}|${amt}|${date}` : payload?.id ? `INV_ID|${payload.id}` : '';
      if (pid && amt > 0 && date) {
        const daKey = `${pid}|${date}|${amt}`;
        const daList = invByPartnerDateAmt.get(daKey);
        if (daList) daList.push(d);
        else invByPartnerDateAmt.set(daKey, [d]);
      }
    } else if (kind === 'WITHDRAWAL' || kind === 'PROFIT_PAYMENT' || kind === 'PARTNER_REQUEST') {
      const rcp = String(payload?.generatedReceiptNumber || payload?.receiptNumber || '').trim();
      if (rcp && isPartnerReceiptNumberRetired(rcp)) {
        toDelete.add(d.id);
        continue;
      }
      if (payload?.id) {
        logicalKey = `${kind}|${payload.id}`;
      }
    } else if (payload?.id) {
      logicalKey = `${kind}|${payload.id}`;
    }
    if (!logicalKey) continue;
    const arr = byLogicalKey.get(logicalKey);
    if (arr) arr.push(d);
    else byLogicalKey.set(logicalKey, [d]);
  }

  const scorePartnerInv = (entry: { id: string; data: any }) => {
    const p = entry.data?.payload || {};
    const rcp = String(p?.generatedReceiptNumber || '').trim();
    let s = 0;
    if (p?.approvalStatus === 'APPROVED') s += 1000;
    if (rcp && !/^REC-PTR-/i.test(rcp) && !/^RCP-INV-/i.test(rcp)) s += 300;
    if (/^\d+$/.test(rcp)) s += 200;
    if (!/_\d+$/.test(entry.id)) s += 100;
    if (p?.transactionReference) s += 30;
    return s;
  };

  for (const list of byLogicalKey.values()) {
    if (list.length <= 1) continue;
    const sorted = [...list].sort((a, b) => {
      const aSuffix = /_\d+$/.test(a.id) ? 0 : 1;
      const bSuffix = /_\d+$/.test(b.id) ? 0 : 1;
      if (aSuffix !== bSuffix) return bSuffix - aSuffix;
      return a.id.localeCompare(b.id);
    });
    for (let i = 1; i < sorted.length; i++) {
      toDelete.add(sorted[i].id);
    }
  }

  // If a synthetic REC-PTR-* investment coexists on the exact same partner+date+amount with a numbered investment, drop the synthetic clone
  for (const list of invByPartnerDateAmt.values()) {
    const remaining = list.filter((e) => !toDelete.has(e.id));
    if (remaining.length <= 1) continue;
    const hasRealNumbered = remaining.some((e) => {
      const rcp = String(e.data?.payload?.generatedReceiptNumber || '').trim();
      return Boolean(rcp && !/^REC-PTR-/i.test(rcp) && !/^RCP-INV-/i.test(rcp));
    });
    const hasSynthetic = remaining.some((e) =>
      /^(REC-PTR-|RCP-INV-)/i.test(String(e.data?.payload?.generatedReceiptNumber || '').trim())
    );
    if (hasRealNumbered && hasSynthetic) {
      const sorted = [...remaining].sort((a, b) => scorePartnerInv(b) - scorePartnerInv(a));
      for (let i = 1; i < sorted.length; i++) {
        if (/^(REC-PTR-|RCP-INV-)/i.test(String(sorted[i].data?.payload?.generatedReceiptNumber || '').trim())) {
          toDelete.add(sorted[i].id);
        }
      }
    }
  }

  return Array.from(toDelete);
}

export interface LedgerDedupeHealResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
  removedReceiptNumbers: string[];
  removedTransactionIds: string[];
}

export function runSilentLedgerDedupeAndHeal(options?: {
  ignoreLocalFlag?: boolean;
}): LedgerDedupeHealResult {
  if (typeof window === 'undefined') {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      removedReceiptNumbers: [],
      removedTransactionIds: [],
    };
  }

  if (
    !options?.ignoreLocalFlag &&
    localStorage.getItem(DEDUPE_HEAL_LOCAL_FLAG) === 'true'
  ) {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      removedReceiptNumbers: [],
      removedTransactionIds: [],
    };
  }

  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  const removedReceiptNumbers = new Set<string>();
  const removedTransactionIds = new Set<string>();

  const rawReceipts = readJson<OfficialReceipt[]>('bbl_somiti_receipts_v1', []);
  const rawLoans = readJson<MemberLoan[]>('bbl_somiti_loans_v1', []);
  const rawMembers = readJson<MemberRecord[]>('bbl_somiti_members_v1', []);
  const rawMemberPayReqs = readJson<any[]>('bbl_somiti_payment_requests_v1', []);
  const rawTransactions = readJson<any[]>('bbl_transactions_v1', []);

  const finalLoans: MemberLoan[] = Array.isArray(rawLoans) ? rawLoans.map((l) => ({ ...l })) : [];
  const finalMembers: MemberRecord[] = Array.isArray(rawMembers) ? rawMembers.map((m) => ({ ...m })) : [];
  const finalMemberPayReqs: any[] = [];

  const normMemberKey = (val?: string | null) =>
    String(val || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toUpperCase();
  const validMemberIds = new Set<string>();
  for (const m of finalMembers) {
    if (m?.id) {
      validMemberIds.add(m.id);
      validMemberIds.add(normMemberKey(m.id));
    }
  }
  const loanById = new Map<string, MemberLoan>();
  for (const l of finalLoans) {
    if (l?.id) loanById.set(l.id, l);
  }
  const activeLoanCountForMember = (memberId: string) =>
    finalLoans.filter(
      (l) =>
        l.memberId === memberId &&
        (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
    ).length;

  const findSingleMemberLoan = (memberId: string): MemberLoan | undefined => {
    const memberLoans = finalLoans.filter(
      (l) =>
        l.memberId === memberId &&
        (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
    );
    return memberLoans.length === 1 ? memberLoans[0] : memberLoans[0];
  };

  // Track non-loan deltas ONLY for duplicate active collection receipts removed in this pass
  const removedSavingsDeltaByMember = new Map<string, number>();
  const removedAdmissionDeltaByMember = new Map<string, number>();
  const removedInsuranceDeltaByMember = new Map<string, number>();
  const removedDuplicateReceiptNos = new Set<string>();

  let receiptsChanged = false;
  let memberPayReqsChanged = false;
  let trxChanged = false;

  // 1. Strip invalid receipts (malformed, pseudo/internal, REVERSED, amount <= 0, SAVINGS_DEPOSIT, orphan memberId/loanId)
  //    and deduplicate exact duplicate receiptNumbers & duplicate transactionIds
  const byRcpKey = new Map<string, OfficialReceipt[]>();
  for (const raw of Array.isArray(rawReceipts) ? rawReceipts : []) {
    if (!raw) {
      receiptsChanged = true;
      continue;
    }
    const cleanNo = String(raw.receiptNumber || '').trim();
    const amt = Number(raw.amount) || 0;
    const linkedLoan = raw.loanId ? loanById.get(raw.loanId) : undefined;
    const orphanLoanRef =
      Boolean(raw.loanId) &&
      finalLoans.length > 0 &&
      (!linkedLoan || linkedLoan.loanStatus === 'REJECTED');

    if (raw.postedStatus === 'REVERSED' && cleanNo) {
      retireMemberReceiptNumber(cleanNo, { skipEmit: true });
    }
    if (
      amt <= 0 ||
      raw.postedStatus === 'REVERSED' ||
      isMemberReceiptNumberRetired(cleanNo) ||
      raw.type === 'SAVINGS_DEPOSIT' ||
      isPseudoOrInternalReceiptNumber(cleanNo) ||
      orphanLoanRef ||
      (validMemberIds.size > 0 &&
        raw.memberId &&
        !validMemberIds.has(raw.memberId) &&
        !validMemberIds.has(normMemberKey(raw.memberId)))
    ) {
      receiptsChanged = true;
      if (cleanNo) removedReceiptNumbers.add(cleanNo);
      if (raw.transactionId && raw.type !== 'SAVINGS_DEPOSIT') {
        removedTransactionIds.add(String(raw.transactionId));
      }
      continue;
    }

    const key = cleanNo || String(raw.transactionId || (raw as any).id || '').trim();
    if (!key) {
      receiptsChanged = true;
      continue;
    }
    const normalized: OfficialReceipt =
      cleanNo && cleanNo !== raw.receiptNumber ? { ...raw, receiptNumber: cleanNo } : { ...raw };
    const group = byRcpKey.get(key);
    if (group) group.push(normalized);
    else byRcpKey.set(key, [normalized]);
  }

  const stageUniqueReceipts: OfficialReceipt[] = [];
  const keptTransactionIds = new Set<string>();
  const discardedCloneReceipts: OfficialReceipt[] = [];

  for (const list of byRcpKey.values()) {
    if (list.length === 1) {
      stageUniqueReceipts.push(list[0]);
      if (list[0].transactionId) keptTransactionIds.add(String(list[0].transactionId));
      continue;
    }
    receiptsChanged = true;
    const sorted = [...list].sort((a, b) => scoreMemberReceipt(b) - scoreMemberReceipt(a));
    const winner = sorted[0];
    stageUniqueReceipts.push(winner);
    if (winner.transactionId) keptTransactionIds.add(String(winner.transactionId));
    for (let i = 1; i < sorted.length; i++) {
      discardedCloneReceipts.push(sorted[i]);
      const cats = getReceiptCategoryAmounts(sorted[i]);
      const mId = String(sorted[i].memberId || '');
      if (mId) {
        if (cats.savingsAmt > 0) {
          removedSavingsDeltaByMember.set(mId, (removedSavingsDeltaByMember.get(mId) || 0) + cats.savingsAmt);
        }
        if (cats.admissionAmt > 0) {
          removedAdmissionDeltaByMember.set(mId, (removedAdmissionDeltaByMember.get(mId) || 0) + cats.admissionAmt);
        }
        if (cats.insuranceAmt > 0) {
          removedInsuranceDeltaByMember.set(mId, (removedInsuranceDeltaByMember.get(mId) || 0) + cats.insuranceAmt);
        }
      }
      if (sorted[i].receiptNumber) {
        removedReceiptNumbers.add(String(sorted[i].receiptNumber));
      }
    }
  }

  // Also deduplicate receipts that share the exact same non-empty transactionId under different receiptNumbers
  const keptUniqueReceipts: OfficialReceipt[] = [];
  const byTrxMap = new Map<string, OfficialReceipt>();
  for (const r of stageUniqueReceipts) {
    const tId = String(r.transactionId || '').trim();
    if (!tId) {
      keptUniqueReceipts.push(r);
      continue;
    }
    const prev = byTrxMap.get(tId);
    if (!prev) {
      byTrxMap.set(tId, r);
    } else {
      receiptsChanged = true;
      const keepNew = scoreMemberReceipt(r) > scoreMemberReceipt(prev);
      const loser = keepNew ? prev : r;
      const winner = keepNew ? r : prev;
      byTrxMap.set(tId, winner);
      discardedCloneReceipts.push(loser);
      const cats = getReceiptCategoryAmounts(loser);
      const mId = String(loser.memberId || '');
      if (mId) {
        if (cats.savingsAmt > 0) {
          removedSavingsDeltaByMember.set(mId, (removedSavingsDeltaByMember.get(mId) || 0) + cats.savingsAmt);
        }
        if (cats.admissionAmt > 0) {
          removedAdmissionDeltaByMember.set(mId, (removedAdmissionDeltaByMember.get(mId) || 0) + cats.admissionAmt);
        }
        if (cats.insuranceAmt > 0) {
          removedInsuranceDeltaByMember.set(mId, (removedInsuranceDeltaByMember.get(mId) || 0) + cats.insuranceAmt);
        }
      }
      if (loser.receiptNumber) {
        removedReceiptNumbers.add(String(loser.receiptNumber));
      }
    }
  }
  for (const r of byTrxMap.values()) {
    keptUniqueReceipts.push(r);
  }

  for (const dup of discardedCloneReceipts) {
    if (dup.transactionId && !keptTransactionIds.has(String(dup.transactionId))) {
      removedTransactionIds.add(String(dup.transactionId));
    }
  }

  // 1b. Clean spurious synthetic RCP-<loanId>-K<n> receipts & invalid installment records
  const realInstReceipts = keptUniqueReceipts.filter((r) => {
    if (isLoanDisbursementReceipt(r)) return false;
    if (r.type !== 'LOAN_INSTALLMENT') return false;
    const rNo = String(r.receiptNumber || '').trim();
    return !/^RCP-.*-K\d+$/i.test(rNo);
  });

  const loansWithRealReceipts = new Set<string>();
  const realInstKeysByLoan = new Set<string>();
  const realDateAmtKeysByLoan = new Set<string>();
  const realMonthKeysByLoan = new Set<string>();

  for (const r of realInstReceipts) {
    const resolvedLoanId = r.loanId || findSingleMemberLoan(r.memberId)?.id || '';
    if (resolvedLoanId) {
      loansWithRealReceipts.add(resolvedLoanId);
      if (r.installmentNumber) realInstKeysByLoan.add(`${resolvedLoanId}|${r.installmentNumber}`);
      const instAmt = getReceiptCategoryAmounts(r).installmentAmt;
      if (r.paymentDate && instAmt > 0) {
        realDateAmtKeysByLoan.add(`${resolvedLoanId}|${r.paymentDate}|${instAmt}`);
      }
      const mk = normalizeBillingMonthKey(r.paymentDate);
      const loan = loanById.get(resolvedLoanId);
      if (mk && loan?.repaymentFrequency !== 'WEEKLY') {
        realMonthKeysByLoan.add(`${resolvedLoanId}|${mk}`);
      }
    }
  }

  const afterSyntheticFilter: OfficialReceipt[] = [];
  for (const r of keptUniqueReceipts) {
    const rNo = String(r.receiptNumber || '').trim();
    const isSynthetic = /^RCP-.*-K\d+$/i.test(rNo);
    if (isSynthetic) {
      const resolvedLoanId = r.loanId || findSingleMemberLoan(r.memberId)?.id || '';
      const loan = resolvedLoanId ? loanById.get(resolvedLoanId) : undefined;
      const instAmt = getReceiptCategoryAmounts(r).installmentAmt;
      const mk = normalizeBillingMonthKey(r.paymentDate);

      const hasApprovedReqEvidence = rawMemberPayReqs.some(
        (p) =>
          p?.status === 'APPROVED' &&
          p.generatedReceiptNumber &&
          String(p.generatedReceiptNumber) === rNo
      );

      const duplicatesRealByInst = Boolean(
        resolvedLoanId && r.installmentNumber && realInstKeysByLoan.has(`${resolvedLoanId}|${r.installmentNumber}`)
      );
      const duplicatesRealByDateAmt = Boolean(
        resolvedLoanId && r.paymentDate && instAmt > 0 && realDateAmtKeysByLoan.has(`${resolvedLoanId}|${r.paymentDate}|${instAmt}`)
      );
      const duplicatesRealByMonth = Boolean(
        resolvedLoanId && mk && loan?.repaymentFrequency !== 'WEEKLY' && realMonthKeysByLoan.has(`${resolvedLoanId}|${mk}`)
      );
      const loanHasRealAndNoApproval = Boolean(
        resolvedLoanId && loansWithRealReceipts.has(resolvedLoanId) && !hasApprovedReqEvidence
      );

      if (
        r.type !== 'LOAN_INSTALLMENT' ||
        instAmt <= 0 ||
        duplicatesRealByInst ||
        duplicatesRealByDateAmt ||
        duplicatesRealByMonth ||
        loanHasRealAndNoApproval
      ) {
        receiptsChanged = true;
        removedReceiptNumbers.add(rNo);
        if (r.transactionId) {
          removedTransactionIds.add(String(r.transactionId));
        }
        continue;
      }
    }
    afterSyntheticFilter.push(r);
  }

  // 1c. Separate Loan Disbursement Vouchers (migrating to LV-001, LV-002...) &
  //     Strictly deduplicate same-month / same-installment double installments per loan
  const disbursementVouchers: OfficialReceipt[] = [];
  const installmentReceiptsAll: OfficialReceipt[] = [];
  const otherFeeReceipts: OfficialReceipt[] = [];

  for (const r of afterSyntheticFilter) {
    if (r.type === 'LOAN_INSTALLMENT' && isLoanDisbursementReceipt(r)) {
      disbursementVouchers.push(r);
    } else if (r.type === 'LOAN_INSTALLMENT') {
      installmentReceiptsAll.push(r);
    } else {
      otherFeeReceipts.push(r);
    }
  }

  // Deduplicate & renumber Loan Disbursement Vouchers -> LV-001, LV-002...
  const vouchersByLoanKey = new Map<string, OfficialReceipt[]>();
  for (const v of disbursementVouchers) {
    const inferredLoan = v.loanId ? loanById.get(v.loanId) : findSingleMemberLoan(v.memberId);
    const lId = v.loanId || inferredLoan?.id || `MEM_${v.memberId}`;
    if (!v.loanId && inferredLoan?.id) {
      v.loanId = inferredLoan.id;
      receiptsChanged = true;
    }
    const arr = vouchersByLoanKey.get(lId);
    if (arr) arr.push(v);
    else vouchersByLoanKey.set(lId, [v]);
  }

  const keptVouchers: OfficialReceipt[] = [];
  for (const list of vouchersByLoanKey.values()) {
    const sorted = [...list].sort((a, b) => scoreMemberReceipt(b) - scoreMemberReceipt(a));
    const winner = sorted[0];
    keptVouchers.push(winner);
    for (let i = 1; i < sorted.length; i++) {
      receiptsChanged = true;
      const dupNo = String(sorted[i].receiptNumber || '').trim();
      if (dupNo) removedReceiptNumbers.add(dupNo);
      if (sorted[i].transactionId && sorted[i].transactionId !== winner.transactionId) {
        removedTransactionIds.add(String(sorted[i].transactionId));
      }
    }
  }

  // Sort surviving disbursement vouchers chronologically and assign clean LV-00X numbers if not already unique LV-
  keptVouchers.sort((a, b) => {
    const da = (a.loanId && loanById.get(a.loanId)?.disbursementDate) || a.paymentDate || '';
    const db = (b.loanId && loanById.get(b.loanId)?.disbursementDate) || b.paymentDate || '';
    if (da !== db) return da.localeCompare(db);
    return String(a.loanId || a.receiptNumber || '').localeCompare(String(b.loanId || b.receiptNumber || ''));
  });

  const usedLvNums = new Set<number>();
  for (const v of keptVouchers) {
    const m = /^LV-(\d+)$/i.exec(String(v.receiptNumber || '').trim());
    if (m) {
      const num = parseInt(m[1], 10);
      if (!usedLvNums.has(num)) {
        usedLvNums.add(num);
      }
    }
  }

  const voucherRenumberMap = new Map<string, string>(); // oldNo -> newLvNo
  let nextLvCandidate = 1;
  const seenLvAssigned = new Set<string>();

  for (const v of keptVouchers) {
    const oldNo = String(v.receiptNumber || '').trim();
    const m = /^LV-(\d+)$/i.exec(oldNo);
    const canonicalFormatted = m ? `LV-${String(parseInt(m[1], 10)).padStart(3, '0')}` : '';

    if (canonicalFormatted && !seenLvAssigned.has(canonicalFormatted)) {
      seenLvAssigned.add(canonicalFormatted);
      if (oldNo !== canonicalFormatted) {
        v.receiptNumber = canonicalFormatted;
        receiptsChanged = true;
        if (oldNo) {
          removedReceiptNumbers.add(oldNo);
          voucherRenumberMap.set(oldNo, canonicalFormatted);
        }
      }
    } else {
      while (usedLvNums.has(nextLvCandidate) || seenLvAssigned.has(`LV-${String(nextLvCandidate).padStart(3, '0')}`)) {
        nextLvCandidate += 1;
      }
      const newLvNo = `LV-${String(nextLvCandidate).padStart(3, '0')}`;
      usedLvNums.add(nextLvCandidate);
      seenLvAssigned.add(newLvNo);
      nextLvCandidate += 1;
      if (oldNo && oldNo !== newLvNo) {
        removedReceiptNumbers.add(oldNo);
        voucherRenumberMap.set(oldNo, newLvNo);
      }
      v.receiptNumber = newLvNo;
      receiptsChanged = true;
    }

    // Align disbursement voucher date with loan disbursementDate if not manually edited
    if (v.loanId && !v.metadataEdited) {
      const loan = loanById.get(v.loanId);
      if (loan?.disbursementDate && v.paymentDate !== loan.disbursementDate) {
        v.paymentDate = loan.disbursementDate;
        receiptsChanged = true;
      }
    }
  }

  // Deduplicate Installment Receipts:
  //   - For monthly loans: strictly 1 installment receipt per billing month (YYYY-MM) per loan
  //   - No duplicate installmentNumber on the same loan
  //   - Remove zero-installment invalid entries
  const instByLoanGroup = new Map<string, OfficialReceipt[]>();
  for (const r of installmentReceiptsAll) {
    const cats = getReceiptCategoryAmounts(r);
    if (cats.installmentAmt <= 0) {
      receiptsChanged = true;
      if (r.receiptNumber) removedReceiptNumbers.add(String(r.receiptNumber));
      if (r.transactionId) removedTransactionIds.add(String(r.transactionId));
      continue;
    }
    const inferredLoan = r.loanId ? loanById.get(r.loanId) : findSingleMemberLoan(r.memberId);
    const groupKey = r.loanId || inferredLoan?.id || `MEM_${r.memberId}`;
    if (!r.loanId && inferredLoan?.id) {
      r.loanId = inferredLoan.id;
      receiptsChanged = true;
    }
    const arr = instByLoanGroup.get(groupKey);
    if (arr) arr.push(r);
    else instByLoanGroup.set(groupKey, [r]);
  }

  const keptInstallmentReceipts: OfficialReceipt[] = [];
  const discardDuplicateInstallment = (dup: OfficialReceipt, winner: OfficialReceipt) => {
    receiptsChanged = true;
    const dupNo = String(dup.receiptNumber || '').trim();
    if (dupNo) {
      removedReceiptNumbers.add(dupNo);
      removedDuplicateReceiptNos.add(dupNo);
    }
    if (dup.transactionId && dup.transactionId !== winner.transactionId) {
      removedTransactionIds.add(String(dup.transactionId));
    }
    const cats = getReceiptCategoryAmounts(dup);
    const mId = String(dup.memberId || '');
    if (mId) {
      if (cats.savingsAmt > 0) {
        removedSavingsDeltaByMember.set(mId, (removedSavingsDeltaByMember.get(mId) || 0) + cats.savingsAmt);
      }
      if (cats.admissionAmt > 0) {
        removedAdmissionDeltaByMember.set(mId, (removedAdmissionDeltaByMember.get(mId) || 0) + cats.admissionAmt);
      }
      if (cats.insuranceAmt > 0) {
        removedInsuranceDeltaByMember.set(mId, (removedInsuranceDeltaByMember.get(mId) || 0) + cats.insuranceAmt);
      }
    }
  };

  for (const [groupKey, list] of instByLoanGroup.entries()) {
    const loan = loanById.get(groupKey);
    const isWeekly = loan?.repaymentFrequency === 'WEEKLY';

    // 1) Deduplicate by same billing month YYYY-MM for monthly loans
    let stage1: OfficialReceipt[] = [];
    if (!isWeekly) {
      const byMonth = new Map<string, OfficialReceipt[]>();
      const noDateList: OfficialReceipt[] = [];
      for (const r of list) {
        const mk = normalizeBillingMonthKey(r.paymentDate);
        if (!mk) {
          noDateList.push(r);
          continue;
        }
        const arr = byMonth.get(mk);
        if (arr) arr.push(r);
        else byMonth.set(mk, [r]);
      }
      for (const monthList of byMonth.values()) {
        if (monthList.length === 1) {
          stage1.push(monthList[0]);
        } else {
          const sorted = [...monthList].sort((a, b) => {
            const diff = scoreMemberReceipt(b) - scoreMemberReceipt(a);
            if (diff !== 0) return diff;
            return String(a.receiptNumber || '').localeCompare(String(b.receiptNumber || ''), undefined, { numeric: true });
          });
          const winner = sorted[0];
          stage1.push(winner);
          for (let i = 1; i < sorted.length; i++) {
            discardDuplicateInstallment(sorted[i], winner);
          }
        }
      }
      stage1 = stage1.concat(noDateList);
    } else {
      stage1 = list;
    }

    // 2) Deduplicate if two receipts explicitly claim the exact same installmentNumber AND same date
    //    (Note: serial re-numbering in Step 3 will assign 1..N sequentially by date)
    const byExactDateInst = new Map<string, OfficialReceipt[]>();
    for (const r of stage1) {
      const key = `${r.paymentDate || ''}|${getReceiptCategoryAmounts(r).installmentAmt}`;
      const arr = byExactDateInst.get(key);
      if (arr) arr.push(r);
      else byExactDateInst.set(key, [r]);
    }
    for (const sameList of byExactDateInst.values()) {
      if (sameList.length === 1) {
        keptInstallmentReceipts.push(sameList[0]);
      } else {
        const sorted = [...sameList].sort((a, b) => scoreMemberReceipt(b) - scoreMemberReceipt(a));
        const winner = sorted[0];
        keptInstallmentReceipts.push(winner);
        for (let i = 1; i < sorted.length; i++) {
          discardDuplicateInstallment(sorted[i], winner);
        }
      }
    }
  }

  // Recombine surviving receipts (kept newest-first order by paymentDate descending as standard store convention)
  const finalMemberReceipts: OfficialReceipt[] = [
    ...keptInstallmentReceipts,
    ...keptVouchers,
    ...otherFeeReceipts,
  ].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));

  // 2. Deduplicate Member Payment Requests by id & void requests tied to removed duplicates
  const seenMemReqIds = new Set<string>();
  for (const req of Array.isArray(rawMemberPayReqs) ? rawMemberPayReqs : []) {
    if (!req?.id) {
      memberPayReqsChanged = true;
      continue;
    }
    if (seenMemReqIds.has(req.id)) {
      memberPayReqsChanged = true;
      continue;
    }
    seenMemReqIds.add(req.id);
    const clonedReq = { ...req };
    const genNo = String(clonedReq.generatedReceiptNumber || '').trim();
    if (genNo && voucherRenumberMap.has(genNo)) {
      clonedReq.generatedReceiptNumber = voucherRenumberMap.get(genNo);
      memberPayReqsChanged = true;
    } else if (genNo && removedDuplicateReceiptNos.has(genNo) && clonedReq.status === 'APPROVED') {
      clonedReq.status = 'REJECTED';
      clonedReq.adminReviewNote = `${clonedReq.adminReviewNote ? `${clonedReq.adminReviewNote} | ` : ''}ডুপ্লিকেট/অবৈধ কিস্তি রসিদ অটো-সমন্বয়`;
      memberPayReqsChanged = true;
    }
    finalMemberPayReqs.push(clonedReq);
  }

  // 3. Chronological Serial Alignment & Loan Schedule Sync
  let loansChanged = false;
  for (const loan of finalLoans) {
    if (
      loan.loanStatus !== 'ACTIVE' &&
      loan.loanStatus !== 'COMPLETED' &&
      loan.loanStatus !== 'OVERDUE'
    ) {
      continue;
    }

    if ((!loan.schedule || loan.schedule.length === 0) && Array.isArray((loan as any).installments) && (loan as any).installments.length > 0) {
      loan.schedule = (loan as any).installments;
      loansChanged = true;
    }

    const memberLoansCount = activeLoanCountForMember(loan.memberId);
    const seenLoanRcps = new Set<string>();
    // Strictly chronological ascending order: paymentDate asc, numeric receiptNumber asc
    const matchingReceipts = keptInstallmentReceipts
      .filter((r) => {
        const cleanNo = String(r.receiptNumber || '').trim();
        if (cleanNo) {
          if (seenLoanRcps.has(cleanNo)) return false;
          seenLoanRcps.add(cleanNo);
        }
        const belongs =
          r.loanId === loan.id ||
          (!r.loanId && memberLoansCount === 1 && r.memberId === loan.memberId);
        if (!belongs) return false;
        return getReceiptCategoryAmounts(r).installmentAmt > 0;
      })
      .sort((a, b) => {
        const da = a.paymentDate || '';
        const db = b.paymentDate || '';
        if (da !== db) return da.localeCompare(db);
        const rNoCmp = String(a.receiptNumber || '').localeCompare(String(b.receiptNumber || ''), undefined, { numeric: true });
        if (rNoCmp !== 0) return rNoCmp;
        return (a.installmentNumber || 9999) - (b.installmentNumber || 9999);
      });

    // Assign strict serial installmentNumber 1..N aligned chronologically with receipt dates
    matchingReceipts.forEach((r, idx) => {
      const serialNo = idx + 1;
      if (r.installmentNumber !== serialNo) {
        r.installmentNumber = serialNo;
        receiptsChanged = true;
      }
      if (!r.loanId) {
        r.loanId = loan.id;
        receiptsChanged = true;
      }
      if (r.detailsNote && /^\d+\s*নং\s*কিস্তি/.test(r.detailsNote.trim())) {
        const nextNote = r.detailsNote.trim().replace(/^\d+\s*নং\s*কিস্তি/, `${serialNo} নং কিস্তি`);
        if (nextNote !== r.detailsNote) {
          r.detailsNote = nextNote;
          receiptsChanged = true;
        }
      }
    });

    if (Array.isArray(loan.schedule) && loan.schedule.length > 0) {
      loan.schedule.sort((a, b) => a.installmentNumber - b.installmentNumber);
      for (let idx = 0; idx < loan.schedule.length; idx++) {
        const row = loan.schedule[idx];
        const matchedR = matchingReceipts[idx];
        if (matchedR) {
          const amt = getReceiptCategoryAmounts(matchedR).installmentAmt;
          if (row.status !== 'PAID' || (row.paidAmount || 0) !== amt || row.paidDate !== matchedR.paymentDate) {
            row.status = 'PAID';
            row.paidAmount = amt;
            row.paidDate = matchedR.paymentDate;
            loansChanged = true;
          }
        } else if (row.status !== 'PENDING' || (row.paidAmount || 0) > 0 || row.paidDate) {
          row.status = 'PENDING';
          row.paidAmount = 0;
          row.paidDate = undefined;
          loansChanged = true;
        }
      }
    }

    const sumInstFromReceipts = matchingReceipts.reduce(
      (s, r) => s + getReceiptCategoryAmounts(r).installmentAmt,
      0
    );
    const recordedRepaid = Math.round((loan.totalPrincipalRepaid || 0) + (loan.totalProfitRepaid || 0));
    const paidCount = matchingReceipts.length;

    if (loan.installmentsPaidCount !== paidCount) {
      loan.installmentsPaidCount = paidCount;
      loansChanged = true;
    }

    if (Math.abs(sumInstFromReceipts - recordedRepaid) > 1) {
      const principalRatio =
        loan.totalPayableAmount > 0 ? loan.approvedAmount / loan.totalPayableAmount : 1;
      const newPrin = Math.min(loan.approvedAmount, Math.round(sumInstFromReceipts * principalRatio));
      const newProf = Math.max(0, sumInstFromReceipts - newPrin);
      loan.totalPrincipalRepaid = newPrin;
      loan.totalProfitRepaid = newProf;
      loan.outstandingPrincipal = Math.max(0, loan.approvedAmount - newPrin);
      loan.outstandingTotal = Math.max(0, (loan.totalPayableAmount || 0) - sumInstFromReceipts);
      if (loan.outstandingTotal <= 0) {
        loan.outstandingTotal = 0;
        loan.outstandingPrincipal = 0;
        loan.loanStatus = 'COMPLETED';
        loan.nextInstallmentDueDate = undefined;
      } else {
        if (loan.loanStatus === 'COMPLETED') {
          loan.loanStatus = 'ACTIVE';
        }
      }
      loansChanged = true;
    }

    if (Array.isArray(loan.schedule) && loan.schedule.length > 0 && loan.outstandingTotal > 0) {
      const nextPending = loan.schedule.find((s) => s.status !== 'PAID');
      if (nextPending && loan.nextInstallmentDueDate !== nextPending.dueDate) {
        loan.nextInstallmentDueDate = nextPending.dueDate;
        loansChanged = true;
      }
    }

    // Sync chronological running installment balances & itemizedLines totals on receipts
    let runningInst = 0;
    for (const r of matchingReceipts) {
      const cats = getReceiptCategoryAmounts(r);
      const curr = cats.installmentAmt;
      const expPrev = runningInst;
      const expAfter = runningInst + curr;
      const expRem = Math.max(0, (loan.totalPayableAmount || 0) - expAfter);
      if (
        r.previousInstallmentPaid !== expPrev ||
        r.currentInstallmentPaid !== curr ||
        r.totalInstallmentPaidAfter !== expAfter ||
        r.remainingLoanDueAfter !== expRem
      ) {
        r.previousInstallmentPaid = expPrev;
        r.currentInstallmentPaid = curr;
        r.totalInstallmentPaidAfter = expAfter;
        r.remainingLoanDueAfter = expRem;
        if (cats.savingsAmt === 0 && cats.dpsAmt === 0 && cats.admissionAmt === 0 && cats.insuranceAmt === 0) {
          r.previousDeposit = expPrev;
          r.totalDepositAfter = expAfter;
        }
        receiptsChanged = true;
      }
      if (Array.isArray(r.itemizedLines) && r.itemizedLines.length > 0) {
        for (const line of r.itemizedLines) {
          const lbl = String(line?.label || '');
          if ((lbl.includes('কিস্তি') || lbl.toLowerCase().includes('installment')) && line.totalAfter !== expAfter) {
            line.totalAfter = expAfter;
            receiptsChanged = true;
          }
        }
      }
      runningInst = expAfter;
    }
  }

  // Tombstone all removed / renumbered receipt doc IDs in Firestore
  if (removedReceiptNumbers.size > 0) {
    const finalNoSet = new Set(finalMemberReceipts.map((r) => String(r.receiptNumber || '').trim()));
    const goneNos = Array.from(removedReceiptNumbers).filter((no) => no && !finalNoSet.has(no));
    if (goneNos.length > 0) {
      markDocDeletedTombstones(
        'member_receipts',
        goneNos.map((no) => `RCP_${no}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64))
      );
    }
  }

  // 4. Synchronize Member loan & savings summaries + running savings totals on receipts
  let membersChanged = false;
  for (const m of finalMembers) {
    if (!m?.id) continue;
    const savDelta = removedSavingsDeltaByMember.get(m.id) || 0;
    if (savDelta > 0) {
      m.totalSavingsDeposits = Math.max(0, (m.totalSavingsDeposits || 0) - savDelta);
      membersChanged = true;
    }
    const admDelta = removedAdmissionDeltaByMember.get(m.id) || 0;
    if (admDelta > 0) {
      m.admissionFeePaid = Math.max(0, (m.admissionFeePaid || 0) - admDelta);
      m.admissionFeeStatus =
        m.admissionFeePaid >= (m.admissionFeeRequired || 0)
          ? 'PAID'
          : m.admissionFeePaid > 0
          ? 'PARTIAL'
          : 'PENDING';
      membersChanged = true;
    }
    const insDelta = removedInsuranceDeltaByMember.get(m.id) || 0;
    if (insDelta > 0) {
      m.insuranceFeePaid = Math.max(0, (m.insuranceFeePaid || 0) - insDelta);
      m.insuranceStatus =
        m.insuranceFeePaid >= (m.insuranceFeeRequired || 0)
          ? 'PAID'
          : m.insuranceFeePaid > 0
          ? 'PARTIAL'
          : 'PENDING';
      membersChanged = true;
    }

    const expectedSavBal = Math.max(0, (m.totalSavingsDeposits || 0) - (m.totalSavingsWithdrawals || 0));
    if ((m.currentSavingsBalance || 0) !== expectedSavBal) {
      m.currentSavingsBalance = expectedSavBal;
      membersChanged = true;
    }

    // Update running savings totalAfter backwards from currentSavingsBalance across surviving member receipts
    const mReceiptsAsc = finalMemberReceipts
      .filter((r) => r.memberId === m.id && !isLoanDisbursementReceipt(r))
      .sort((a, b) => (a.paymentDate || '').localeCompare(b.paymentDate || '') || (a.installmentNumber || 0) - (b.installmentNumber || 0));
    if (mReceiptsAsc.length > 0) {
      let laterSav = 0;
      for (let i = mReceiptsAsc.length - 1; i >= 0; i--) {
        const r = mReceiptsAsc[i];
        const cats = getReceiptCategoryAmounts(r);
        if (cats.savingsAmt > 0) {
          const expTotalAfter = Math.max(cats.savingsAmt, expectedSavBal - laterSav);
          const expPrevSav = Math.max(0, expTotalAfter - cats.savingsAmt);
          if (r.previousSavingsBalance !== expPrevSav || r.totalSavingsAfter !== expTotalAfter) {
            r.previousSavingsBalance = expPrevSav;
            r.totalSavingsAfter = expTotalAfter;
            receiptsChanged = true;
          }
          if (Array.isArray(r.itemizedLines)) {
            for (const line of r.itemizedLines) {
              const lbl = String(line?.label || '');
              if ((lbl.includes('সঞ্চয়') || lbl.includes('সঞ্চয়') || lbl.toLowerCase().includes('savings')) && line.totalAfter !== expTotalAfter) {
                line.totalAfter = expTotalAfter;
                receiptsChanged = true;
              }
            }
          }
          laterSav += cats.savingsAmt;
        }
      }
    }

    const mLoans = finalLoans.filter(
      (l) =>
        l.memberId === m.id &&
        (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
    );
    if (mLoans.length > 0) {
      const sumPrin = mLoans.reduce((s, l) => s + (l.totalPrincipalRepaid || 0), 0);
      const sumProf = mLoans.reduce((s, l) => s + (l.totalProfitRepaid || 0), 0);
      const sumOut = mLoans
        .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
        .reduce((s, l) => s + (l.outstandingPrincipal || 0), 0);
      if (
        m.totalLoanPrincipalPaid !== sumPrin ||
        m.totalLoanProfitPaid !== sumProf ||
        m.currentLoanOutstanding !== sumOut
      ) {
        m.totalLoanPrincipalPaid = sumPrin;
        m.totalLoanProfitPaid = sumProf;
        m.currentLoanOutstanding = sumOut;
        membersChanged = true;
      }

      const activeFocus =
        (m.activeLoanId ? mLoans.find((l) => l.id === m.activeLoanId) : undefined) ||
        mLoans.find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE');
      if (activeFocus && activeFocus.loanStatus !== 'COMPLETED') {
        const nextPending = activeFocus.schedule?.find((s) => s.status !== 'PAID');
        const expNextDate = activeFocus.nextInstallmentDueDate || nextPending?.dueDate;
        const expNextAmt =
          nextPending?.totalAmount || activeFocus.regularInstallmentAmount || activeFocus.monthlyInstallmentAmount || 0;
        if (expNextDate && m.nextInstallmentDate !== expNextDate) {
          m.nextInstallmentDate = expNextDate;
          membersChanged = true;
        }
        if (expNextAmt > 0 && m.nextInstallmentAmount !== expNextAmt) {
          m.nextInstallmentAmount = expNextAmt;
          membersChanged = true;
        }
      } else if (mLoans.every((l) => l.loanStatus === 'COMPLETED') && m.activeLoanId) {
        m.activeLoanId = undefined;
        m.nextInstallmentDate = undefined;
        m.nextInstallmentAmount = 0;
        membersChanged = true;
      }
    }
  }

  // 5. Deduplicate & Purge Fake/Adjustment Partner Receipts, Investments & Payment Requests + Reconcile Partner Totals
  const rawPartners = readJson<any[]>('bbl_partners_v3', []);
  const validPartnerIds = new Set<string>(
    (Array.isArray(rawPartners) ? rawPartners : []).map((p) => String(p?.id || '').trim()).filter(Boolean)
  );
  const partnerAliasToId = new Map<string, string>();
  for (const p of Array.isArray(rawPartners) ? rawPartners : []) {
    if (!p?.id) continue;
    const reg = (v?: string) => {
      const c = String(v || '').trim();
      if (!c) return;
      partnerAliasToId.set(c, p.id);
      partnerAliasToId.set(c.toUpperCase(), p.id);
    };
    reg(p.id);
    reg(p.partnerCode);
    reg(p.loginUserId);
    if (Array.isArray(p.previousIds)) {
      p.previousIds.forEach((prev: any) => reg(typeof prev === 'string' ? prev : prev?.oldId));
    }
  }
  const rawPartnerReceipts = readJson<OfficialReceipt[]>('bbl_partner_receipts_v1', []);
  const seenPartnerRcp = new Map<string, OfficialReceipt>();
  const keptPartnerTrxIds = new Set<string>();
  let partnerReceiptsChanged = false;

  const scorePartnerReceipt = (r: OfficialReceipt): number => {
    let s = 0;
    if (r.postedStatus !== 'REVERSED') s += 1000;
    const no = String(r.receiptNumber || '').trim();
    if (/^\d+$/.test(no)) s += 300;
    if (!/^(REC-PTR-|TRX-)/i.test(no)) s += 200;
    if (r.transactionReference) s += 30;
    if (r.detailsNote) s += Math.min(20, r.detailsNote.length);
    return s;
  };

  for (const r of Array.isArray(rawPartnerReceipts) ? rawPartnerReceipts : []) {
    if (!r) {
      partnerReceiptsChanged = true;
      continue;
    }
    const cleanNo = String(r.receiptNumber || '').trim();
    const amt = Number(r.amount) || 0;
    const rawPid = String(r.memberId || '').trim();
    const resolvedPid = partnerAliasToId.get(rawPid) || partnerAliasToId.get(rawPid.toUpperCase()) || rawPid;
    if (r.postedStatus === 'REVERSED' && cleanNo) {
      retirePartnerReceiptNumber(cleanNo, { skipEmit: true });
    }
    if (
      amt <= 0 ||
      r.postedStatus === 'REVERSED' ||
      isPartnerReceiptNumberRetired(cleanNo) ||
      isPseudoOrInternalReceiptNumber(cleanNo) ||
      (validPartnerIds.size > 0 && resolvedPid && !validPartnerIds.has(resolvedPid)) ||
      (r.detailsNote &&
        (r.detailsNote.includes('মাসিক চাঁদা বাবদ অতিরিক্ত ব্যালেন্স') ||
          r.detailsNote.includes('মাসিক চাঁদার রসিদ প্রযোজ্য নয়')) &&
        /^RCP-MC-/i.test(cleanNo))
    ) {
      partnerReceiptsChanged = true;
      if (cleanNo) removedReceiptNumbers.add(cleanNo);
      if (r.transactionId) removedTransactionIds.add(String(r.transactionId));
      continue;
    }

    const key = cleanNo || String(r.transactionId || '').trim();
    if (!key) {
      partnerReceiptsChanged = true;
      continue;
    }
    let normalized = cleanNo && cleanNo !== r.receiptNumber ? { ...r, receiptNumber: cleanNo } : r;
    if (resolvedPid && normalized.memberId !== resolvedPid) {
      normalized = { ...normalized, memberId: resolvedPid };
      partnerReceiptsChanged = true;
    }
    const prev = seenPartnerRcp.get(key);
    if (!prev) {
      seenPartnerRcp.set(key, normalized);
      if (normalized.transactionId) keptPartnerTrxIds.add(String(normalized.transactionId));
    } else {
      partnerReceiptsChanged = true;
      const keepNew = scorePartnerReceipt(normalized) > scorePartnerReceipt(prev);
      const winner = keepNew ? normalized : prev;
      const loser = keepNew ? prev : normalized;
      seenPartnerRcp.set(key, winner);
      if (winner.transactionId) keptPartnerTrxIds.add(String(winner.transactionId));
      if (loser.receiptNumber) removedReceiptNumbers.add(String(loser.receiptNumber));
      if (loser.transactionId && loser.transactionId !== winner.transactionId) {
        removedTransactionIds.add(String(loser.transactionId));
      }
    }
  }

  // Deduplicate partner receipts sharing identical transactionId or synthetic TRX-/REC-PTR- receiptNumber matching a real numbered receipt
  const stagePartnerReceipts = Array.from(seenPartnerRcp.values());
  const byPartnerTrxId = new Map<string, OfficialReceipt>();
  const finalPartnerReceiptsBeforeDateDup: OfficialReceipt[] = [];
  for (const r of stagePartnerReceipts) {
    const tId = String(r.transactionId || '').trim();
    if (!tId) {
      finalPartnerReceiptsBeforeDateDup.push(r);
      continue;
    }
    const prev = byPartnerTrxId.get(tId);
    if (!prev) {
      byPartnerTrxId.set(tId, r);
    } else {
      partnerReceiptsChanged = true;
      const winner = scorePartnerReceipt(r) > scorePartnerReceipt(prev) ? r : prev;
      const loser = winner === r ? prev : r;
      byPartnerTrxId.set(tId, winner);
      if (loser.receiptNumber) removedReceiptNumbers.add(String(loser.receiptNumber));
    }
  }
  for (const r of byPartnerTrxId.values()) {
    finalPartnerReceiptsBeforeDateDup.push(r);
  }

  // Drop ONLY synthetic REC-PTR-* / TRX-* partner receipts if a real numbered receipt exists for exact same (partnerId|date|amount)
  const realPartnerDateAmtKeys = new Set<string>();
  for (const r of finalPartnerReceiptsBeforeDateDup) {
    const no = String(r.receiptNumber || '').trim();
    if (no && !/^(REC-PTR-|TRX-)/i.test(no)) {
      realPartnerDateAmtKeys.add(`${r.memberId}|${r.paymentDate || ''}|${Number(r.amount) || 0}`);
    }
  }
  const finalPartnerReceipts = finalPartnerReceiptsBeforeDateDup.filter((r) => {
    const no = String(r.receiptNumber || '').trim();
    if (
      /^(REC-PTR-|TRX-)/i.test(no) &&
      realPartnerDateAmtKeys.has(`${r.memberId}|${r.paymentDate || ''}|${Number(r.amount) || 0}`)
    ) {
      partnerReceiptsChanged = true;
      removedReceiptNumbers.add(no);
      return false;
    }
    return true;
  });

  const rawInvs = readJson<any[]>('bbl_partner_investments_v1', []);
  let partnerInvsChanged = false;
  const seenInvIds = new Set<string>();
  const seenInvRcpKeys = new Set<string>();
  const seenInvTrxIds = new Set<string>();
  const realInvDateAmtKeys = new Set<string>();
  for (const inv of Array.isArray(rawInvs) ? rawInvs : []) {
    const rcp = String(inv?.generatedReceiptNumber || '').trim();
    if (
      inv?.approvalStatus === 'APPROVED' &&
      rcp &&
      !/^REC-PTR-/i.test(rcp) &&
      !isPseudoOrInternalReceiptNumber(rcp)
    ) {
      const pAlias = partnerAliasToId.get(String(inv.partnerId || '').trim()) || inv.partnerId;
      realInvDateAmtKeys.add(`${pAlias}|${inv.date || ''}|${Number(inv.amount) || 0}`);
    }
  }
  const finalInvs: any[] = [];
  for (const inv of Array.isArray(rawInvs) ? rawInvs : []) {
    if (!inv?.id || (Number(inv.amount) || 0) <= 0) {
      partnerInvsChanged = true;
      continue;
    }
    const rcpNo = String(inv.generatedReceiptNumber || '').trim();
    if (
      isPseudoOrInternalReceiptNumber(rcpNo) ||
      isPartnerReceiptNumberRetired(rcpNo) ||
      (inv.approvalStatus === 'REJECTED' && String(inv.adminNote || '').includes('বাতিল/রিভার্সকৃত'))
    ) {
      partnerInvsChanged = true;
      if (rcpNo) {
        removedReceiptNumbers.add(rcpNo);
        retirePartnerReceiptNumber(rcpNo, { skipEmit: true });
      }
      if (inv.postedTransactionId) removedTransactionIds.add(String(inv.postedTransactionId));
      continue;
    }
    const resolvedInvPid = partnerAliasToId.get(String(inv.partnerId || '').trim()) || inv.partnerId;
    if (
      /^REC-PTR-/i.test(rcpNo) &&
      realInvDateAmtKeys.has(`${resolvedInvPid}|${inv.date || ''}|${Number(inv.amount) || 0}`)
    ) {
      partnerInvsChanged = true;
      removedReceiptNumbers.add(rcpNo);
      if (inv.postedTransactionId) removedTransactionIds.add(String(inv.postedTransactionId));
      continue;
    }
    const rcpKey = rcpNo ? `${rcpNo}|${resolvedInvPid}|${inv.amount}|${inv.date}` : '';
    const trxKey = inv.postedTransactionId ? String(inv.postedTransactionId).trim() : '';
    if (seenInvIds.has(inv.id) || (rcpKey && seenInvRcpKeys.has(rcpKey)) || (trxKey && seenInvTrxIds.has(trxKey))) {
      partnerInvsChanged = true;
      if (rcpNo) removedReceiptNumbers.add(rcpNo);
      if (trxKey && !keptPartnerTrxIds.has(trxKey)) {
        removedTransactionIds.add(trxKey);
      }
      continue;
    }
    seenInvIds.add(inv.id);
    if (rcpKey) seenInvRcpKeys.add(rcpKey);
    if (trxKey) seenInvTrxIds.add(trxKey);
    finalInvs.push(inv);
  }

  const rawPartnerReqs = readJson<any[]>('bbl_partner_payments_v3', []);
  let partnerReqsChanged = false;
  const seenPartnerReqIds = new Set<string>();
  const finalPartnerReqs: any[] = [];
  for (const req of Array.isArray(rawPartnerReqs) ? rawPartnerReqs : []) {
    if (!req?.id) {
      partnerReqsChanged = true;
      continue;
    }
    if (seenPartnerReqIds.has(req.id)) {
      partnerReqsChanged = true;
      continue;
    }
    seenPartnerReqIds.add(req.id);
    const clonedReq = { ...req };
    const genNo = String(clonedReq.generatedReceiptNumber || '').trim();
    if (clonedReq.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION' || isPseudoOrInternalReceiptNumber(genNo)) {
      if (clonedReq.generatedReceiptNumber) {
        delete clonedReq.generatedReceiptNumber;
        partnerReqsChanged = true;
      }
    }
    finalPartnerReqs.push(clonedReq);
  }

  // Clean orphaned/duplicate/contra/monthly-adjustment entries in bbl_transactions_v1 & apply renumbered LV- voucher numbers
  const seenTrxIds = new Set<string>();
  const seenTrxReceiptSignatures = new Set<string>();
  const finalTransactions: any[] = [];
  for (const t of Array.isArray(rawTransactions) ? rawTransactions : []) {
    if (!t?.id || (Number(t.amount) || 0) <= 0) {
      trxChanged = true;
      continue;
    }
    if (removedTransactionIds.has(String(t.id))) {
      trxChanged = true;
      continue;
    }
    const rawRcp = String(t.receiptNumber || '').trim();
    const isRetiredRcp =
      Boolean(rawRcp) &&
      (t.referenceType === 'PARTNER'
        ? isPartnerReceiptNumberRetired(rawRcp)
        : t.referenceType === 'MEMBER'
        ? isMemberReceiptNumberRetired(rawRcp)
        : false);
    if (
      String(t.id).startsWith('TRX-CONTRA') ||
      String(t.id).startsWith('TRX-ADJ-') ||
      isPseudoOrInternalReceiptNumber(rawRcp) ||
      isRetiredRcp ||
      String(t.transactionType || '').includes('[বাতিল]') ||
      t.transactionType?.includes('কন্ট্রা')
    ) {
      trxChanged = true;
      removedTransactionIds.add(String(t.id));
      continue;
    }
    if (seenTrxIds.has(t.id)) {
      trxChanged = true;
      continue;
    }
    const mappedRcp =
      rawRcp && t.referenceType !== 'PARTNER' && voucherRenumberMap.has(rawRcp)
        ? voucherRenumberMap.get(rawRcp)!
        : rawRcp;
    const nextTrx = mappedRcp !== rawRcp ? { ...t, receiptNumber: mappedRcp } : t;
    if (mappedRcp !== rawRcp) {
      trxChanged = true;
    }

    if (mappedRcp) {
      const sig = `${mappedRcp}|${nextTrx.referenceType || ''}|${nextTrx.referenceId || ''}|${nextTrx.transactionType || ''}|${Number(nextTrx.amount) || 0}|${nextTrx.date || ''}`;
      if (seenTrxReceiptSignatures.has(sig)) {
        trxChanged = true;
        removedTransactionIds.add(String(nextTrx.id));
        continue;
      }
      seenTrxReceiptSignatures.add(sig);
    }
    seenTrxIds.add(nextTrx.id);
    finalTransactions.push(nextTrx);
  }

  if (removedTransactionIds.size > 0) {
    markDocDeletedTombstones(
      'transactions',
      Array.from(removedTransactionIds).map((id) => String(id).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64))
    );
  }

  // Reconcile Partner running allocations & balances when partner duplicates removed OR partner balance diverged
  let partnersChanged = false;
  let partnerAppsChanged = false;
  let finSettingsChanged = false;
  let partnerMcChanged = false;
  const finalPartners = Array.isArray(rawPartners) ? rawPartners.map((p) => ({ ...p })) : [];
  const rawPartnerApps = readJson<any[]>('bbl_partner_applications_v1', []);
  const finalPartnerApps = Array.isArray(rawPartnerApps) ? rawPartnerApps.map((a) => ({ ...a })) : [];
  const finSettings = readJson<any>('bbl_partner_financial_settings', {});

  // Enforce: monthly contribution is strictly internal visibility only (never share-eligible / never inflates fund)
  if (finSettings && typeof finSettings === 'object' && finSettings.monthlyContributionShareEligible === true) {
    finSettings.monthlyContributionShareEligible = false;
    finSettingsChanged = true;
  }

  if (finalPartners.length > 0) {
    const monthlyContribs = readJson<any[]>('bbl_partner_monthly_contributions', []);
    const rawWithdrawals = readJson<any[]>('bbl_partner_withdrawals_v1', []);
    const targetDefault = Number(finSettings?.initialDepositTarget) || 10000;

    for (const partner of finalPartners) {
      if (!partner?.id) continue;
      const target = Number(partner.initialDepositAmount) || targetDefault;
      const pInvs = finalInvs
        .filter((i) => i?.partnerId === partner.id && i?.approvalStatus === 'APPROVED')
        .sort(compareInvestmentsChronological);

      let runningInitial = 0;
      let totalAdditional = 0;
      let runningTotal = 0;
      for (const inv of pInvs) {
        const needed = Math.max(0, target - runningInitial);
        const toInit = Math.min(Number(inv.amount) || 0, needed);
        const toAdd = Math.max(0, (Number(inv.amount) || 0) - toInit);
        if (
          inv.allocatedToInitial !== toInit ||
          inv.allocatedToAdditional !== toAdd ||
          inv.previousDeposit !== runningTotal ||
          inv.totalDepositAfter !== runningTotal + (Number(inv.amount) || 0)
        ) {
          inv.allocatedToInitial = toInit;
          inv.allocatedToAdditional = toAdd;
          inv.previousDeposit = runningTotal;
          inv.totalDepositAfter = runningTotal + (Number(inv.amount) || 0);
          partnerInvsChanged = true;
        }
        runningInitial += toInit;
        totalAdditional += toAdd;
        runningTotal += Number(inv.amount) || 0;
      }

      const approvedWth = (Array.isArray(rawWithdrawals) ? rawWithdrawals : [])
        .filter((w) => w?.partnerId === partner.id && w?.status === 'APPROVED')
        .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);

      const isInitialCompleted = runningInitial >= target;
      const maxAdditionalForMonthly = isInitialCompleted
        ? Math.max(0, totalAdditional - approvedWth)
        : 0;

      const pPaidMc = (Array.isArray(monthlyContribs) ? monthlyContribs : [])
        .filter(
          (m) =>
            m?.partnerId === partner.id &&
            ((Number(m?.paidAmount) || 0) > 0 || m?.status === 'PAID' || m?.status === 'PARTIALLY_PAID')
        )
        .sort((a, b) => String(b?.monthKey || '').localeCompare(String(a?.monthKey || '')));

      const curMcPaid = pPaidMc.reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);
      if (curMcPaid > maxAdditionalForMonthly) {
        let excess = curMcPaid - maxAdditionalForMonthly;
        for (const mc of pPaidMc) {
          if (excess <= 0 && (Number(mc.paidAmount) || 0) > 0) {
            if (mc.paymentSource !== 'ADDITIONAL_BALANCE') {
              mc.paymentSource = 'ADDITIONAL_BALANCE';
              mc.receiptNumber = undefined;
              partnerMcChanged = true;
            }
            continue;
          }
          const prevPaid = Number(mc.paidAmount) || 0;
          const rollback = prevPaid > 0 ? Math.min(prevPaid, excess) : 0;
          mc.paidAmount = Math.max(0, prevPaid - rollback);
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
            mc.receiptNumber = undefined;
            mc.transactionId = undefined;
            mc.notes = '';
          } else {
            mc.paymentSource = 'ADDITIONAL_BALANCE';
            mc.receiptNumber = undefined;
          }
          if (partner.monthlyDeposits?.[mc.monthKey]) {
            partner.monthlyDeposits[mc.monthKey].status = mc.status === 'PAID' ? 'PAID' : 'MISSED';
            if (mc.paidAmount === 0) {
              partner.monthlyDeposits[mc.monthKey].paidDate = undefined;
              partner.monthlyDeposits[mc.monthKey].receiptNo = undefined;
            }
          }
          excess -= rollback;
          partnerMcChanged = true;
        }
      } else {
        for (const mc of pPaidMc) {
          if ((Number(mc.paidAmount) || 0) > 0 && mc.paymentSource !== 'ADDITIONAL_BALANCE') {
            mc.paymentSource = 'ADDITIONAL_BALANCE';
            mc.receiptNumber = undefined;
            partnerMcChanged = true;
          }
        }
      }

      const finalMcDeducted = (Array.isArray(monthlyContribs) ? monthlyContribs : [])
        .filter((m) => m?.partnerId === partner.id)
        .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);

      const excessWthFromInitial = Math.max(0, approvedWth - totalAdditional);
      const netInitial = Math.max(0, runningInitial - excessWthFromInitial);
      const currentAddBal = isInitialCompleted
        ? Math.max(0, totalAdditional - approvedWth - finalMcDeducted)
        : 0;
      const nextInitStatus = netInitial >= target ? 'PAID' : 'DUE';
      const nextEquity = netInitial + currentAddBal;
      if (
        partner.actualInitialDeposit !== netInitial ||
        partner.additionalBalance !== currentAddBal ||
        partner.initialDepositStatus !== nextInitStatus ||
        partner.totalAdditionalInvestment !== runningTotal ||
        partner.totalInvested !== runningTotal ||
        partner.totalWithdrawn !== approvedWth ||
        partner.totalCapitalReturned !== approvedWth ||
        partner.equityCapital !== nextEquity ||
        partner.currentBalance !== nextEquity
      ) {
        partner.actualInitialDeposit = netInitial;
        partner.additionalBalance = currentAddBal;
        partner.initialDepositStatus = nextInitStatus;
        partner.totalAdditionalInvestment = runningTotal;
        partner.totalInvested = runningTotal;
        partner.totalWithdrawn = approvedWth;
        partner.totalCapitalReturned = approvedWth;
        partner.equityCapital = nextEquity;
        partner.currentBalance = nextEquity;
        partnersChanged = true;
      }

      const app = finalPartnerApps.find((a) => a?.partnerId === partner.id);
      if (app) {
        const expRem = Math.max(0, (Number(app.approvedTotalInvestment) || 0) - runningTotal);
        if (app.depositedCapital !== runningTotal || app.outstandingCommitment !== expRem) {
          app.depositedCapital = runningTotal;
          app.outstandingCommitment = expRem;
          partnerAppsChanged = true;
        }
      }
    }

    // Recompute share percentages strictly from real deposited capital minus approved withdrawals
    // (Monthly deductions from Extra Balance are display-only and NEVER alter Share % or capital totals)
    const activePartners = finalPartners.filter((p) => p?.status === 'ACTIVE');
    const eligMap = new Map<string, number>();
    let grandTotal = 0;
    for (const p of activePartners) {
      const pApprovedInvs = finalInvs
        .filter((i) => i?.partnerId === p.id && i?.approvalStatus === 'APPROVED')
        .reduce((s, i) => s + (Number(i?.amount) || 0), 0);
      const pWths = (Array.isArray(rawWithdrawals) ? rawWithdrawals : [])
        .filter((w) => w?.partnerId === p.id && w?.status === 'APPROVED')
        .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);
      const elig = Math.max(0, pApprovedInvs - pWths);
      eligMap.set(String(p.id), elig);
      grandTotal += elig;
    }
    for (const p of activePartners) {
      const elig = eligMap.get(String(p.id)) || 0;
      const pct = grandTotal > 0 && elig > 0 ? Math.round((elig / grandTotal) * 10000) / 100 : 0;
      if (p.sharePercent !== pct || p.agreedProfitSharePercent !== pct) {
        p.sharePercent = pct;
        p.agreedProfitSharePercent = pct;
        partnersChanged = true;
      }
    }
  }

  // Persist updates
  if (receiptsChanged) {
    persistReceiptsLocalAndIdb('bbl_somiti_receipts_v1', finalMemberReceipts);
    changedKeys.add('bbl_somiti_receipts_v1');
    affectedDomains.add('member_receipts');
  }
  if (memberPayReqsChanged) {
    writeJson('bbl_somiti_payment_requests_v1', finalMemberPayReqs);
    changedKeys.add('bbl_somiti_payment_requests_v1');
    affectedDomains.add('member_requests');
  }
  if (loansChanged) {
    persistLoansLocalAndIdb('bbl_somiti_loans_v1', finalLoans);
    changedKeys.add('bbl_somiti_loans_v1');
    affectedDomains.add('loans');
  }
  if (membersChanged) {
    persistMembersLocalAndIdb('bbl_somiti_members_v1', finalMembers);
    changedKeys.add('bbl_somiti_members_v1');
    affectedDomains.add('members');
  }
  if (partnerReceiptsChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', finalPartnerReceipts, { skipEmit: true });
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
  }
  if (finSettingsChanged) {
    writeJson('bbl_partner_financial_settings', finSettings);
    changedKeys.add('bbl_partner_financial_settings');
    affectedDomains.add('somiti_settings');
  }
  if (partnerInvsChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', finalInvs, { skipEmit: true });
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }
  if (partnerReqsChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_payments_v3', finalPartnerReqs, { skipEmit: true });
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }
  if (partnersChanged) {
    persistPartnersLocalAndIdb('bbl_partners_v3', finalPartners);
    changedKeys.add('bbl_partners_v3');
    affectedDomains.add('partners');
  }
  if (partnerMcChanged) {
    const rawMonthlyPersist = readJson<any[]>('bbl_partner_monthly_contributions', []);
    if (Array.isArray(rawMonthlyPersist)) {
      persistLedgerJsonLocalAndIdb('bbl_partner_monthly_contributions', rawMonthlyPersist, { skipEmit: true });
    }
    changedKeys.add('bbl_partner_monthly_contributions');
    affectedDomains.add('partner_records');
  }
  if (partnerAppsChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_applications_v1', finalPartnerApps, { skipEmit: true });
    changedKeys.add('bbl_partner_applications_v1');
    affectedDomains.add('partner_records');
  }
  if (trxChanged) {
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', finalTransactions, { skipEmit: true });
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');
  }

  try {
    localStorage.setItem(DEDUPE_HEAL_LOCAL_FLAG, 'true');
  } catch {}

  return {
    changed: changedKeys.size > 0,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
    removedReceiptNumbers: Array.from(removedReceiptNumbers),
    removedTransactionIds: Array.from(removedTransactionIds),
  };
}
