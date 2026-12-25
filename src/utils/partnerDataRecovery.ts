import { getDeletedDocTombstones } from './memberIdbStorage';
import {
  getCachedIdbPartnerLedger,
  persistLedgerJsonLocalAndIdb,
  persistPartnersLocalAndIdb,
} from './partnerIdbStorage';
import { buildLiveFinancialState } from './somitiFundHelper';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';
import { isAlaminName } from './alaminPurgeHelper';
import {
  SAJAL_12860_PURGE_LOCAL_FLAG,
  collectSajalPartnerIdSet,
  isSajalName,
  isSajal12860MistakenItem,
} from './sajal12860PurgeHelper';
import {
  JEHAD_ALAMIN_PURGE_LOCAL_FLAG,
  collectJehadAlaminPartnerIdSet,
  getJehadAlaminPurgedAtMs,
  isJehadAlaminFinancialRecord,
  isTargetJehadAlaminPartner,
} from './jehadAlaminPurgeHelper';
import { compareInvestmentsChronological } from './partnerIdentityHelper';
import { runPartnerDedupeAndRemap } from './partnerDedupeHelper';
import {
  getPartnerReceiptSerialFloor,
  isPartnerReceiptNumberRetired,
  readReceiptSerialGuard,
  retirePartnerReceiptNumber,
} from './receiptDeletionRegistry';

export interface PartnerRecoveryResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
  recoveredInvestmentsCount: number;
  recoveredReceiptsCount: number;
  recoveredTransactionsCount: number;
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

function writeJsonWithIdb(key: string, val: unknown[]): void {
  persistLedgerJsonLocalAndIdb(key, val, { skipEmit: true });
}

function normalizeMobile(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeName(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isWithdrawalText(text?: string): boolean {
  const s = String(text || '').toLowerCase();
  return (
    s.includes('উত্তোলন') ||
    s.includes('ফেরত') ||
    s.includes('withdraw') ||
    s.includes('capital return')
  );
}

function isProfitPayoutText(text?: string): boolean {
  const s = String(text || '').toLowerCase();
  return (
    s.includes('মুনাফা প্রদান') ||
    s.includes('লভ্যাংশ প্রদান') ||
    s.includes('মুনাফা বিতরণ') ||
    s.includes('মুনাফা পরিশোধ') ||
    s.includes('profit payout') ||
    s.includes('profit payment')
  );
}

function isContraText(id?: string, text?: string): boolean {
  return (
    String(id || '').startsWith('TRX-CONTRA') ||
    String(text || '').includes('কন্ট্রা')
  );
}

function isValidMethod(m: unknown): 'CASH' | 'BANK' | 'BKASH' | 'NAGAD' | 'ROCKET' {
  const up = String(m || 'CASH').toUpperCase();
  if (up === 'BANK' || up === 'BKASH' || up === 'NAGAD' || up === 'ROCKET') {
    return up;
  }
  return 'CASH';
}

function sanitizeRecordDocId(kind: string, id: string): string {
  return `${kind}_${String(id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function appendTransactionIfMissingLocal(trx: any): boolean {
  if (typeof window === 'undefined' || !trx || !trx.id) return false;
  try {
    const raw = localStorage.getItem('bbl_transactions_v1');
    const list: any[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    const trxId = String(trx.id).trim();
    const rcp = String(trx.receiptNumber || '').trim();
    const exists = safeList.some(
      (t) =>
        t &&
        (String(t.id || '').trim() === trxId ||
          (rcp &&
            t.referenceType === trx.referenceType &&
            t.referenceId === trx.referenceId &&
            String(t.receiptNumber || '').trim() === rcp &&
            Number(t.amount) === Number(trx.amount)))
    );
    if (exists) return false;
    const next = [trx, ...safeList];
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }
    return true;
  } catch {
    return false;
  }
}

export interface PartnerRecoveryOptions {
  skipIdbResurrection?: boolean;
  allowSyntheticFallback?: boolean;
  skipDedupeRemap?: boolean;
}

/**
 * Deterministic, tombstone-aware, reversal-safe recovery & cross-ledger healing for Partner deposits,
 * receipts, transactions, share percentages, and Somiti society balances.
 */
export function runPartnerDepositRecoveryAndHeal(
  options?: PartnerRecoveryOptions
): PartnerRecoveryResult {
  if (typeof window === 'undefined') {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      recoveredInvestmentsCount: 0,
      recoveredReceiptsCount: 0,
      recoveredTransactionsCount: 0,
    };
  }

  const skipIdbResurrection = Boolean(options?.skipIdbResurrection);
  const allowSyntheticFallback = options?.allowSyntheticFallback ?? true;
  const skipDedupeRemap = Boolean(options?.skipDedupeRemap);

  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  let recoveredInvestmentsCount = 0;
  let recoveredReceiptsCount = 0;
  let recoveredTransactionsCount = 0;

  if (!skipDedupeRemap) {
    const dedupePreRes = runPartnerDedupeAndRemap({
      recomputeFinState: false,
      skipIdbResurrection,
    });
    for (const k of dedupePreRes.changedKeys) changedKeys.add(k);
    for (const d of dedupePreRes.affectedDomains) affectedDomains.add(d);
  }

  const partners = readJson<any[]>('bbl_partners_v3', []);
  if (!Array.isArray(partners) || partners.length === 0) {
    return {
      changed: changedKeys.size > 0,
      changedKeys: Array.from(changedKeys),
      affectedDomains: Array.from(affectedDomains),
      recoveredInvestmentsCount: 0,
      recoveredReceiptsCount: 0,
      recoveredTransactionsCount: 0,
    };
  }

  const partnerRecordTombstones = getDeletedDocTombstones('partner_records');
  const trxTombstones = getDeletedDocTombstones('transactions');

  const isInvTombstoned = (id?: string) => {
    if (!id) return false;
    return (
      partnerRecordTombstones.has(`INVESTMENT_${id}`) ||
      partnerRecordTombstones.has(sanitizeRecordDocId('INVESTMENT', id))
    );
  };

  const sajalPurged = false;
  const sajalIds = collectSajalPartnerIdSet(partners);
  const jehadAlaminPurged = false;
  const jehadAlaminIds = collectJehadAlaminPartnerIdSet(partners);
  const jehadAlaminPurgedAtMs = 0;

  const fullLedgerWiped = false;
  const fullLedgerWipeAtMs = 0;
  const isCreatedAfterFullWipe = (item: any): boolean => {
    if (!fullLedgerWiped) return true;
    if (!fullLedgerWipeAtMs) return true;
    for (const rawTs of [
      item?.createdAt,
      item?.approvedAt,
      item?.submittedAt,
      item?.reviewedAt,
      item?.distributedAt,
      item?.allocatedAt,
      item?.paymentDate,
      item?.paidDate,
      item?.snapshotDate,
      item?.requestedAt,
      item?.updatedAt,
    ]) {
      if (!rawTs) continue;
      const rawStr = String(rawTs).trim();
      const parseInput = /^\d{4}-\d{2}-\d{2}$/.test(rawStr) ? `${rawStr}T23:59:59.999Z` : rawStr;
      const ms = Date.parse(parseInput);
      if (Number.isFinite(ms)) {
        return ms > fullLedgerWipeAtMs + 2000;
      }
    }
    return true;
  };
  const FULL_WIPE_SKIP_KEYS = new Set<string>([
    'bbl_partner_investments_v1',
    'bbl_partner_withdrawals_v1',
    'bbl_partner_distributions_v1',
    'bbl_partner_payments_v3',
    'bbl_partner_profit_allocations_v1',
    'bbl_partner_profit_payments_v1',
    'bbl_partner_monthly_contributions',
    'bbl_partner_share_snapshots_v1',
    'bbl_partner_lifecycle_requests_v1',
    'bbl_partner_receipts_v1',
  ]);

  // Load current localStorage arrays + merge any cached IndexedDB rows missing locally ONLY when pre-cloud recovery allows
  const mergeWithIdbCache = (storageKey: string, kind?: string): { items: any[]; restoredFromIdb: boolean } => {
    const localArr = readJson<any[]>(storageKey, []);
    const cachedArr = skipIdbResurrection ? [] : getCachedIdbPartnerLedger(storageKey);
    const out = Array.isArray(localArr) ? [...localArr] : [];
    let restoredFromIdb = false;

    if (Array.isArray(cachedArr) && cachedArr.length > 0) {
      const seen = new Set(out.map((x) => String(x?.id || x?.receiptNumber || x?.monthKey || '')).filter(Boolean));
      for (const c of cachedArr) {
        const key = String(c?.id || c?.receiptNumber || c?.monthKey || '');
        if (!key || seen.has(key)) continue;
        if (fullLedgerWiped) {
          const isWipedPartnerItem =
            FULL_WIPE_SKIP_KEYS.has(storageKey) ||
            (storageKey === 'bbl_transactions_v1' && c?.referenceType === 'PARTNER');
          if (isWipedPartnerItem && !isCreatedAfterFullWipe(c)) {
            continue;
          }
        }
        if (storageKey === 'bbl_transactions_v1' && c?.id && trxTombstones.has(String(c.id))) continue;
        if (kind && c?.id && (partnerRecordTombstones.has(`${kind}_${c.id}`) || partnerRecordTombstones.has(sanitizeRecordDocId(kind, c.id)))) {
          continue;
        }
        if (sajalPurged && isSajal12860MistakenItem(c, sajalIds)) continue;
        if (
          jehadAlaminPurged &&
          storageKey !== 'bbl_partner_applications_v1' &&
          isJehadAlaminFinancialRecord(c, jehadAlaminIds, {
            cutoffMs: jehadAlaminPurgedAtMs,
            requirePartnerContext: storageKey === 'bbl_transactions_v1',
          })
        ) {
          continue;
        }
        out.push(c);
        seen.add(key);
        restoredFromIdb = true;
      }
    }
    return { items: out, restoredFromIdb };
  };

  const invLoad = mergeWithIdbCache('bbl_partner_investments_v1', 'INVESTMENT');
  const wthLoad = mergeWithIdbCache('bbl_partner_withdrawals_v1', 'WITHDRAWAL');
  const reqLoad = mergeWithIdbCache('bbl_partner_payments_v3', 'PARTNER_REQUEST');
  const allocLoad = mergeWithIdbCache('bbl_partner_profit_allocations_v1', 'PROFIT_ALLOCATION');
  const profitPayLoad = mergeWithIdbCache('bbl_partner_profit_payments_v1', 'PROFIT_PAYMENT');
  const mcLoad = mergeWithIdbCache('bbl_partner_monthly_contributions', 'MONTHLY_CONTRIBUTION');
  const rcpLoad = mergeWithIdbCache('bbl_partner_receipts_v1');
  const trxLoad = mergeWithIdbCache('bbl_transactions_v1');
  const appLoad = mergeWithIdbCache('bbl_partner_applications_v1', 'APPLICATION');

  const investments = invLoad.items.map((x) => ({ ...x }));
  const withdrawals = wthLoad.items.map((x) => ({ ...x }));
  const requests = reqLoad.items.map((x) => ({ ...x }));
  const profitAllocations = allocLoad.items.map((x) => ({ ...x }));
  const profitPayments = profitPayLoad.items.map((x) => ({ ...x }));
  const monthlyContribs = mcLoad.items.map((x) => ({ ...x }));
  const partnerReceipts = rcpLoad.items.map((x) => ({ ...x }));
  const transactions = trxLoad.items.map((x) => ({ ...x }));
  const partnerApps = appLoad.items.map((x) => ({ ...x }));

  let partnersChanged = false;
  let invChanged = invLoad.restoredFromIdb;
  let wthChanged = wthLoad.restoredFromIdb;
  let reqChanged = reqLoad.restoredFromIdb;
  let allocChanged = allocLoad.restoredFromIdb;
  let profitPayChanged = profitPayLoad.restoredFromIdb;
  let mcChanged = mcLoad.restoredFromIdb;
  let receiptsChanged = rcpLoad.restoredFromIdb;
  let trxChanged = trxLoad.restoredFromIdb;
  let appsChanged = appLoad.restoredFromIdb;

  // Build Canonical Partner Alias Map
  const partnerById = new Map<string, any>();
  const aliasToPartnerId = new Map<string, string>();
  const nameCounts = new Map<string, number>();

  for (const p of partners) {
    if (!p?.id) continue;
    partnerById.set(p.id, p);
    const n = normalizeName(p.partnerName);
    if (n) nameCounts.set(n, (nameCounts.get(n) || 0) + 1);
  }

  for (const p of partners) {
    if (!p?.id) continue;
    const registerAlias = (val?: string) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      aliasToPartnerId.set(clean, p.id);
      aliasToPartnerId.set(clean.toUpperCase(), p.id);
    };
    registerAlias(p.id);
    registerAlias(p.partnerCode);
    registerAlias(p.loginUserId);
    if (Array.isArray(p.previousIds)) {
      p.previousIds.forEach((pid: any) =>
        registerAlias(typeof pid === 'string' ? pid : pid?.oldId)
      );
    }
    const mob = normalizeMobile(p.mobileNumber);
    if (mob && !aliasToPartnerId.has(`MOB:${mob}`)) {
      aliasToPartnerId.set(`MOB:${mob}`, p.id);
    }
    const nm = normalizeName(p.partnerName);
    if (nm && nameCounts.get(nm) === 1) {
      aliasToPartnerId.set(`NAME:${nm}`, p.id);
    }
  }

  const resolveCanonicalPartnerId = (
    rawId?: string,
    rawCode?: string,
    rawName?: string,
    rawMobile?: string
  ): string | undefined => {
    const check = (val?: string): string | undefined => {
      const clean = String(val || '').trim();
      if (!clean) return undefined;
      return aliasToPartnerId.get(clean) || aliasToPartnerId.get(clean.toUpperCase());
    };
    const byId = check(rawId);
    if (byId) return byId;
    const byCode = check(rawCode);
    if (byCode) return byCode;
    const mob = normalizeMobile(rawMobile);
    if (mob && aliasToPartnerId.has(`MOB:${mob}`)) {
      return aliasToPartnerId.get(`MOB:${mob}`);
    }
    const nm = normalizeName(rawName);
    if (nm && aliasToPartnerId.has(`NAME:${nm}`)) {
      return aliasToPartnerId.get(`NAME:${nm}`);
    }
    return undefined;
  };

  // Canonicalize orphaned IDs across partner ledgers
  for (const inv of investments) {
    const canon = resolveCanonicalPartnerId(inv.partnerId, inv.partnerCode, inv.partnerName);
    if (canon && inv.partnerId !== canon) {
      const p = partnerById.get(canon);
      inv.partnerId = canon;
      if (p) {
        inv.partnerName = p.partnerName;
        inv.partnerCode = p.partnerCode;
      }
      invChanged = true;
    }
  }
  for (const w of withdrawals) {
    const canon = resolveCanonicalPartnerId(w.partnerId, w.partnerCode, w.partnerName);
    if (canon && w.partnerId !== canon) {
      w.partnerId = canon;
      wthChanged = true;
    }
  }
  for (const r of requests) {
    const canon = resolveCanonicalPartnerId(r.partnerId, r.partnerCode, r.partnerName, r.mobileNumber);
    if (canon && r.partnerId !== canon) {
      r.partnerId = canon;
      reqChanged = true;
    }
  }
  for (const a of profitAllocations) {
    const canon = resolveCanonicalPartnerId(a.partnerId, a.partnerCode, a.partnerName);
    if (canon && a.partnerId !== canon) {
      a.partnerId = canon;
      allocChanged = true;
    }
  }
  for (const pp of profitPayments) {
    const canon = resolveCanonicalPartnerId(pp.partnerId, pp.partnerCode, pp.partnerName);
    if (canon && pp.partnerId !== canon) {
      pp.partnerId = canon;
      profitPayChanged = true;
    }
  }
  for (const mc of monthlyContribs) {
    const canon = resolveCanonicalPartnerId(mc.partnerId, undefined, mc.partnerName);
    if (canon && mc.partnerId !== canon) {
      mc.partnerId = canon;
      mcChanged = true;
    }
  }
  for (const rcp of partnerReceipts) {
    if (!rcp) continue;
    const canon = resolveCanonicalPartnerId(rcp.memberId, undefined, rcp.memberName, rcp.memberMobile);
    if (canon && rcp.memberId !== canon) {
      rcp.memberId = canon;
      receiptsChanged = true;
    }
  }
  for (const trx of transactions) {
    if (trx?.referenceType === 'PARTNER') {
      const canon = resolveCanonicalPartnerId(trx.referenceId, undefined, trx.referenceName);
      if (canon && trx.referenceId !== canon) {
        trx.referenceId = canon;
        trxChanged = true;
      }
    }
  }
  for (const app of partnerApps) {
    const canon = resolveCanonicalPartnerId(app.partnerId, undefined, app.fullNameBn, app.primaryMobile);
    if (canon && app.partnerId !== canon) {
      app.partnerId = canon;
      appsChanged = true;
    }
  }

  // Track explicitly REVERSED / REJECTED / RETIRED receipts & trxs so we NEVER resurrect deleted or reversed items
  const reversedOrRejectedReceipts = new Set<string>(readReceiptSerialGuard().partnerRetiredNumbers);
  const reversedOrRejectedTrxIds = new Set<string>();
  for (const rcp of partnerReceipts) {
    if (rcp?.postedStatus === 'REVERSED') {
      if (rcp.receiptNumber) {
        const no = String(rcp.receiptNumber).trim();
        reversedOrRejectedReceipts.add(no);
        retirePartnerReceiptNumber(no, { skipEmit: true });
      }
      if (rcp.transactionId) reversedOrRejectedTrxIds.add(String(rcp.transactionId).trim());
    }
  }
  for (const inv of investments) {
    if (inv?.approvalStatus === 'REJECTED') {
      if (inv.generatedReceiptNumber) reversedOrRejectedReceipts.add(String(inv.generatedReceiptNumber).trim());
      if (inv.postedTransactionId) reversedOrRejectedTrxIds.add(String(inv.postedTransactionId).trim());
    }
  }
  for (const trx of transactions) {
    if (trx?.referenceType === 'PARTNER' && (trx.approvalStatus === 'REJECTED' || trx.approvalStatus === 'CANCELLED')) {
      if (trx.id) reversedOrRejectedTrxIds.add(String(trx.id).trim());
      if (trx.receiptNumber) reversedOrRejectedReceipts.add(String(trx.receiptNumber).trim());
    }
  }

  // Helper to check if an investment already exists in `investments` and backfill missing original receiptNumber
  const hasMatchingInvestment = (
    partnerId: string,
    amount: number,
    date: string,
    receiptNo?: string,
    trxId?: string,
    ref?: string
  ): boolean => {
    const cleanRcp = String(receiptNo || '').trim();
    const cleanTrx = String(trxId || '').trim();
    const cleanRef = String(ref || '').trim().toLowerCase();
    const match = investments.find((inv) => {
      if (!inv || inv.approvalStatus === 'REJECTED') return false;
      if (cleanRcp && String(inv.generatedReceiptNumber || '').trim() === cleanRcp) return true;
      if (cleanTrx && String(inv.postedTransactionId || '').trim() === cleanTrx) return true;
      if (
        cleanRef &&
        inv.partnerId === partnerId &&
        String(inv.transactionReference || '').trim().toLowerCase() === cleanRef
      ) {
        return true;
      }
      return (
        inv.partnerId === partnerId &&
        Math.abs(Number(inv.amount || 0) - amount) < 0.01 &&
        String(inv.date || '').trim() === String(date || '').trim() &&
        (!cleanRcp || !inv.generatedReceiptNumber || /^REC-PTR-/i.test(String(inv.generatedReceiptNumber)))
      );
    });
    if (match) {
      if (
        cleanRcp &&
        !/^REC-PTR-/i.test(cleanRcp) &&
        (!match.generatedReceiptNumber || /^REC-PTR-/i.test(String(match.generatedReceiptNumber)))
      ) {
        match.generatedReceiptNumber = cleanRcp;
        invChanged = true;
      }
      return true;
    }
    return false;
  };

  // SOURCE A: Recover missing approved capital deposits from surviving Partner Receipts
  for (const rcp of partnerReceipts) {
    if (!rcp || rcp.postedStatus === 'REVERSED') continue;
    if (fullLedgerWiped && !isCreatedAfterFullWipe(rcp)) continue;
    if (sajalPurged && isSajal12860MistakenItem(rcp, sajalIds)) continue;
    if (
      jehadAlaminPurged &&
      isJehadAlaminFinancialRecord(rcp, jehadAlaminIds, { cutoffMs: jehadAlaminPurgedAtMs })
    ) {
      continue;
    }
    const rcpNo = String(rcp.receiptNumber || '').trim();
    if (!rcpNo || rcpNo.startsWith('RCP-MC-')) continue;
    if (reversedOrRejectedReceipts.has(rcpNo)) continue;
    if (rcp.transactionId && reversedOrRejectedTrxIds.has(String(rcp.transactionId).trim())) continue;
    const desc = `${rcp.detailsNote || ''}`;
    if (isWithdrawalText(desc) || isProfitPayoutText(desc)) continue;

    const pId = resolveCanonicalPartnerId(rcp.memberId, undefined, rcp.memberName, rcp.memberMobile);
    if (!pId || !partnerById.has(pId)) continue;
    const partner = partnerById.get(pId);
    const amt = Number(rcp.amount) || 0;
    if (amt <= 0) continue;

    const dateStr = String(rcp.paymentDate || partner.joinedDate || '2026-01-01').trim();
    if (hasMatchingInvestment(pId, amt, dateStr, rcpNo, rcp.transactionId, rcp.transactionReference)) {
      continue;
    }

    const invId = `INV-REC-${rcpNo.replace(/[^a-zA-Z0-9_-]/g, '') || Date.now()}`;
    if (isInvTombstoned(invId)) continue;

    const trxId = rcp.transactionId || `TRX-PTR-REC-${rcpNo.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    investments.push({
      id: invId,
      partnerId: pId,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      date: dateStr,
      createdAt: `${dateStr}T10:00:00.000Z`,
      amount: amt,
      previousDeposit: typeof rcp.previousDeposit === 'number' ? rcp.previousDeposit : undefined,
      totalDepositAfter: typeof rcp.totalDepositAfter === 'number' ? rcp.totalDepositAfter : undefined,
      paymentMethod: isValidMethod(rcp.paymentMethod),
      transactionReference: rcp.transactionReference,
      purpose: rcp.detailsNote || 'পার্টনার মূলধন জমা (রসিদ হতে পুনরুদ্ধারকৃত)',
      businessId: 'MAIN_SOMITI',
      businessName: 'BBL SOMITI মূল তহবিল',
      supportingDocuments: [],
      approvalStatus: 'APPROVED',
      approvedBy: rcp.receivedBy || 'সিস্টেম অটো-রিকভারি',
      approvedAt: `${dateStr}T10:00:00.000Z`,
      postedTransactionId: trxId,
      generatedReceiptNumber: rcpNo,
      adminNote: 'রসিদ রেকর্ড হতে স্বয়ংক্রিয়ভাবে পুনরুদ্ধারকৃত ডিপোজিট',
    });
    invChanged = true;
    recoveredInvestmentsCount++;
  }

  // SOURCE B: Recover missing deposits from APPROVED Partner Payment Requests (bbl_partner_payments_v3)
  for (const req of requests) {
    if (!req || req.status !== 'APPROVED') continue;
    if (fullLedgerWiped && !isCreatedAfterFullWipe(req)) continue;
    if (sajalPurged && isSajal12860MistakenItem(req, sajalIds)) continue;
    if (
      jehadAlaminPurged &&
      isJehadAlaminFinancialRecord(req, jehadAlaminIds, { cutoffMs: jehadAlaminPurgedAtMs })
    ) {
      continue;
    }
    if (req.type !== 'PARTNER_CAPITAL_DEPOSIT' && req.type !== 'PARTNER_MONTHLY_CONTRIBUTION') continue;
    const rcpNo = String(req.generatedReceiptNumber || '').trim();
    const trxId = String(req.postedTransactionId || '').trim();
    if (rcpNo && reversedOrRejectedReceipts.has(rcpNo)) continue;
    if (trxId && reversedOrRejectedTrxIds.has(trxId)) continue;

    const pId = resolveCanonicalPartnerId(req.partnerId, req.partnerCode, req.partnerName, req.mobileNumber);
    if (!pId || !partnerById.has(pId)) continue;
    const partner = partnerById.get(pId);
    const amt = Number(req.requestedAmount) || 0;
    if (amt <= 0) continue;

    const dateStr = String(req.depositDate || req.submittedDate || partner.joinedDate || '2026-01-01').trim();
    if (hasMatchingInvestment(pId, amt, dateStr, rcpNo, trxId, req.transactionReference)) {
      continue;
    }

    const invId = `INV-REQ-${String(req.id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
    if (isInvTombstoned(invId)) continue;

    investments.push({
      id: invId,
      partnerId: pId,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      date: dateStr,
      createdAt: req.reviewedAt || `${dateStr}T10:00:00.000Z`,
      amount: amt,
      paymentMethod: isValidMethod(req.paymentMethod),
      transactionReference: req.transactionReference,
      purpose: req.notes || 'অনুমোদিত পার্টনার ডিপোজিট (রিকোয়েস্ট হতে পুনরুদ্ধারকৃত)',
      businessId: 'MAIN_SOMITI',
      businessName: 'BBL SOMITI মূল তহবিল',
      supportingDocuments: req.paymentEvidenceUrl ? [req.paymentEvidenceUrl] : [],
      approvalStatus: 'APPROVED',
      approvedBy: req.reviewedBy || 'সিস্টেম অটো-রিকভারি',
      approvedAt: req.reviewedAt || `${dateStr}T10:00:00.000Z`,
      postedTransactionId: trxId || `TRX-${invId}`,
      generatedReceiptNumber: rcpNo || undefined,
      adminNote: `অনুমোদিত পেমেন্ট রিকোয়েস্ট (${req.id}) হতে পুনরুদ্ধারকৃত`,
    });
    invChanged = true;
    recoveredInvestmentsCount++;
  }

  // SOURCE C: Recover missing deposits from POSTED Partner Capital Transactions (bbl_transactions_v1)
  for (const trx of transactions) {
    if (!trx || trx.referenceType !== 'PARTNER' || trx.approvalStatus !== 'POSTED') continue;
    if (fullLedgerWiped && !isCreatedAfterFullWipe(trx)) continue;
    if (sajalPurged && isSajal12860MistakenItem(trx, sajalIds)) continue;
    if (
      jehadAlaminPurged &&
      isJehadAlaminFinancialRecord(trx, jehadAlaminIds, {
        cutoffMs: jehadAlaminPurgedAtMs,
        requirePartnerContext: true,
      })
    ) {
      continue;
    }
    if (isContraText(trx.id, trx.transactionType)) continue;
    if (isWithdrawalText(trx.transactionType) || isProfitPayoutText(trx.transactionType)) continue;
    if (reversedOrRejectedTrxIds.has(String(trx.id || '').trim())) continue;
    const rcpNo = String(trx.receiptNumber || '').trim();
    if (rcpNo && reversedOrRejectedReceipts.has(rcpNo)) continue;
    // Skip pure monthly deduction entries (ADJ-*)
    if (rcpNo.startsWith('RCP-MC-') || rcpNo.startsWith('ADJ-') || rcpNo.startsWith('BAL-ADJ-')) continue;

    const pId = resolveCanonicalPartnerId(trx.referenceId, undefined, trx.referenceName);
    if (!pId || !partnerById.has(pId)) continue;
    const partner = partnerById.get(pId);
    const amt = Number(trx.amount) || 0;
    if (amt <= 0) continue;

    const dateStr = String(trx.date || partner.joinedDate || '2026-01-01').trim();
    if (hasMatchingInvestment(pId, amt, dateStr, rcpNo, trx.id)) {
      continue;
    }

    const invId = `INV-TRX-${String(trx.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
    if (isInvTombstoned(invId)) continue;

    investments.push({
      id: invId,
      partnerId: pId,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      date: dateStr,
      createdAt: `${dateStr}T10:00:00.000Z`,
      amount: amt,
      paymentMethod: isValidMethod(trx.paymentMethod),
      purpose: trx.transactionType || 'পার্টনার মূলধন জমা (লেজার জার্নাল হতে পুনরুদ্ধারকৃত)',
      businessId: 'MAIN_SOMITI',
      businessName: 'BBL SOMITI মূল তহবিল',
      supportingDocuments: [],
      approvalStatus: 'APPROVED',
      approvedBy: trx.approvedBy || 'সিস্টেম অটো-রিকভারি',
      approvedAt: `${dateStr}T10:00:00.000Z`,
      postedTransactionId: trx.id,
      generatedReceiptNumber: rcpNo || undefined,
      adminNote: `জার্নাল ট্রানজেকশন (${trx.id}) হতে পুনরুদ্ধারকৃত`,
    });
    invChanged = true;
    recoveredInvestmentsCount++;
  }

  // SOURCE D: Persisted Partner Capital Integrity Fallback
  // Only executes when allowSyntheticFallback is enabled AND a surviving partner has ZERO approved investments
  // AND zero reversed receipts/investments yet still carries persisted historical capital.
  const alaminPurged = false;
  for (const partner of allowSyntheticFallback && !fullLedgerWiped ? partners : []) {
    if (!partner?.id) continue;
    const currentApproved = investments.filter(
      (i) => i?.partnerId === partner.id && i?.approvalStatus === 'APPROVED'
    );
    if (currentApproved.length > 0) continue;

    const hasReversedForPartner =
      partnerReceipts.some((r) => r?.memberId === partner.id && r?.postedStatus === 'REVERSED') ||
      investments.some((i) => i?.partnerId === partner.id && i?.approvalStatus === 'REJECTED');
    if (hasReversedForPartner) continue;

    // Never synthesize fallback capital for Alamin 10k if purged
    const approvedWth = withdrawals
      .filter((w) => w?.partnerId === partner.id && w?.status === 'APPROVED')
      .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);

    const floorFromTotals = Math.max(
      Number(partner.totalAdditionalInvestment) || 0,
      Number(partner.totalInvested) || 0,
      (Number(partner.actualInitialDeposit) || 0) + (Number(partner.additionalBalance) || 0) + approvedWth,
      (Number(partner.equityCapital) || 0) + approvedWth
    );
    if (floorFromTotals <= 0) continue;
    if (alaminPurged && floorFromTotals === 10000 && isAlaminName(partner.partnerName)) continue;
    if (
      jehadAlaminPurged &&
      (jehadAlaminIds.has(String(partner.id || '').trim()) || isTargetJehadAlaminPartner(partner))
    ) {
      continue;
    }
    if (
      sajalPurged &&
      Math.abs(floorFromTotals - 12860) < 0.01 &&
      (sajalIds.has(String(partner.id || '').trim()) || isSajalName(partner.partnerName))
    ) {
      continue;
    }

    const recInvId = `REC-${partner.id}`;
    if (isInvTombstoned(recInvId)) continue;

    const dateStr = partner.lastTransactionDate || partner.joinedDate || '2026-06-01';
    const recRcpNo = `REC-PTR-${partner.id}`;
    const recTrxId = `TRX-PTR-REC-${partner.id}`;

    investments.push({
      id: recInvId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      date: dateStr,
      createdAt: `${dateStr}T09:00:00.000Z`,
      amount: floorFromTotals,
      paymentMethod: isValidMethod(partner.payoutMethod || 'CASH'),
      purpose: 'পুনরুদ্ধারকৃত পূর্ববর্তী মূলধন জমা (ব্যালেন্স অখণ্ডতা সুরক্ষা)',
      businessId: 'MAIN_SOMITI',
      businessName: 'BBL SOMITI মূল তহবিল',
      supportingDocuments: [],
      approvalStatus: 'APPROVED',
      approvedBy: 'সিস্টেম অটো-রিকভারি',
      approvedAt: `${dateStr}T09:00:00.000Z`,
      postedTransactionId: recTrxId,
      generatedReceiptNumber: recRcpNo,
      adminNote: 'পার্টনার প্রোফাইল ব্যালেন্স হতে হারানো মূলধন ডিপোজিট পুনরুদ্ধার',
    });
    invChanged = true;
    recoveredInvestmentsCount++;
  }

  // Reconcile chronological allocations, monthly contribution safety caps, receipts, transactions, & balances
  const finSettings = readJson<any>('bbl_partner_financial_settings', {});
  const targetDefault = Number(finSettings?.initialDepositTarget) || 10000;
  const shareEligibleMonthly = Boolean(finSettings?.monthlyContributionShareEligible);

  // Track next available serial receipt number for any investment missing a receipt number
  let maxSerial = getPartnerReceiptSerialFloor();
  const scanSerial = (val?: string) => {
    const clean = String(val || '').trim();
    if (/^\d{1,7}$/.test(clean)) {
      const n = parseInt(clean, 10);
      if (n > maxSerial) maxSerial = n;
    }
  };
  investments.forEach((i) => scanSerial(i.generatedReceiptNumber));
  withdrawals.forEach((w) => scanSerial(w.generatedReceiptNumber));
  profitPayments.forEach((pp) => scanSerial(pp.receiptNumber));
  requests.forEach((rq) => scanSerial(rq.generatedReceiptNumber));
  partnerReceipts.forEach((r) => scanSerial(r.receiptNumber));

  const usedInvReceiptNos = new Set<string>(
    investments
      .map((i) => {
        const r = String(i?.generatedReceiptNumber || '').trim();
        return r && !/^REC-PTR-/i.test(r) ? `${String(i?.partnerId || '').trim()}|${r}` : '';
      })
      .filter(Boolean)
  );

  for (const partner of partners) {
    if (!partner?.id) continue;
    const target = Number(partner.initialDepositAmount) || targetDefault;

    const pInvs = investments
      .filter((i) => i?.partnerId === partner.id && i?.approvalStatus === 'APPROVED')
      .sort(compareInvestmentsChronological);

    let runningInitial = 0;
    let totalAdditional = 0;
    let runningTotal = 0;

    for (const inv of pInvs) {
      const amt = Math.max(0, Number(inv.amount) || 0);
      const needed = Math.max(0, target - runningInitial);
      const toInit = Math.min(amt, needed);
      const toAdd = Math.max(0, amt - toInit);
      const expectedNote =
        toAdd > 0
          ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${toInit.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${toAdd.toLocaleString()}`
          : `প্রাথমিক জমার কিস্তি: ৳ ${toInit.toLocaleString()}`;

      if (!inv.noReceipt && (!inv.generatedReceiptNumber || /^REC-PTR-/i.test(String(inv.generatedReceiptNumber)))) {
        // First try to recover the original receipt number from existing Partner Receipts, Payment Requests, or Transactions strictly owned by THIS partner
        const cleanTrx = String(inv.postedTransactionId || '').trim();
        const cleanRef = String(inv.transactionReference || '').trim().toLowerCase();
        const matchedOrigRcp = partnerReceipts.find((r) => {
          if (String(r?.memberId || '').trim() !== partner.id) return false;
          const rNo = String(r?.receiptNumber || '').trim();
          if (!rNo || /^REC-PTR-/i.test(rNo) || usedInvReceiptNos.has(`${partner.id}|${rNo}`) || r.postedStatus === 'REVERSED') return false;
          if (cleanTrx && String(r.transactionId || '').trim() === cleanTrx) return true;
          if (cleanRef && String(r.transactionReference || '').trim().toLowerCase() === cleanRef) return true;
          return (
            Math.abs((Number(r.amount) || 0) - amt) < 0.01 &&
            String(r.paymentDate || '').trim() === String(inv.date || '').trim()
          );
        });
        const matchedOrigReq = !matchedOrigRcp
          ? requests.find((rq) => {
              if (String(rq?.partnerId || '').trim() !== partner.id) return false;
              const rNo = String(rq?.generatedReceiptNumber || '').trim();
              if (!rNo || /^REC-PTR-/i.test(rNo) || usedInvReceiptNos.has(`${partner.id}|${rNo}`) || rq.status !== 'APPROVED') return false;
              if (cleanTrx && String(rq.postedTransactionId || '').trim() === cleanTrx) return true;
              return (
                Math.abs((Number(rq.requestedAmount) || 0) - amt) < 0.01 &&
                String(rq.depositDate || rq.submittedDate || '').trim() === String(inv.date || '').trim()
              );
            })
          : undefined;
        const matchedOrigTrx =
          !matchedOrigRcp && !matchedOrigReq
            ? transactions.find((t) => {
                if (t?.referenceType !== 'PARTNER' || String(t?.referenceId || '').trim() !== partner.id) return false;
                const rNo = String(t?.receiptNumber || '').trim();
                if (!rNo || /^REC-PTR-/i.test(rNo) || usedInvReceiptNos.has(`${partner.id}|${rNo}`) || t.approvalStatus !== 'POSTED') return false;
                if (cleanTrx && String(t.id || '').trim() === cleanTrx) return true;
                return (
                  Math.abs((Number(t.amount) || 0) - amt) < 0.01 &&
                  String(t.date || '').trim() === String(inv.date || '').trim()
                );
              })
            : undefined;
        const recoveredRcpNo = String(
          matchedOrigRcp?.receiptNumber || matchedOrigReq?.generatedReceiptNumber || matchedOrigTrx?.receiptNumber || ''
        ).trim();
        if (recoveredRcpNo && !isPartnerReceiptNumberRetired(recoveredRcpNo)) {
          inv.generatedReceiptNumber = recoveredRcpNo;
          usedInvReceiptNos.add(`${partner.id}|${recoveredRcpNo}`);
          invChanged = true;
        } else if (!inv.generatedReceiptNumber) {
          do {
            maxSerial += 1;
          } while (isPartnerReceiptNumberRetired(String(maxSerial)));
          inv.generatedReceiptNumber = String(maxSerial);
          usedInvReceiptNos.add(`${partner.id}|${inv.generatedReceiptNumber}`);
          invChanged = true;
        }
      }
      if (!inv.postedTransactionId) {
        inv.postedTransactionId = `TRX-PTR-${String(inv.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
        invChanged = true;
      }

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
        if (!inv.allocationNote) inv.allocationNote = expectedNote;
        invChanged = true;
      }

      runningInitial += toInit;
      totalAdditional += toAdd;
      runningTotal += amt;

      // Ensure OfficialReceipt exists ONLY for numbered deposits & STRICTLY matching THIS partner (never steal/overwrite another partner's receipt!)
      const rcpNo = inv.noReceipt ? '' : String(inv.generatedReceiptNumber || '').trim();
      if (rcpNo) {
        const existingRcpIdx = partnerReceipts.findIndex(
          (r) =>
            (inv.postedTransactionId &&
              String(r?.transactionId || '').trim() === String(inv.postedTransactionId).trim() &&
              (!r?.memberId || String(r.memberId).trim() === partner.id)) ||
            (String(r?.receiptNumber || '').trim() === rcpNo &&
              String(r?.memberId || '').trim() === partner.id)
        );

        if (existingRcpIdx >= 0) {
          const curRcp = partnerReceipts[existingRcpIdx];
          if (curRcp.postedStatus !== 'REVERSED') {
            if (
              curRcp.amount !== amt ||
              curRcp.previousDeposit !== inv.previousDeposit ||
              curRcp.totalDepositAfter !== inv.totalDepositAfter ||
              !curRcp.memberId
            ) {
              curRcp.amount = amt;
              curRcp.previousDeposit = inv.previousDeposit;
              curRcp.totalDepositAfter = inv.totalDepositAfter;
              curRcp.memberId = partner.id;
              curRcp.memberName = partner.partnerName;
              curRcp.memberMobile = partner.mobileNumber || curRcp.memberMobile || '';
              receiptsChanged = true;
            }
          }
        } else if (!reversedOrRejectedReceipts.has(rcpNo)) {
          const timeSource = inv.approvedAt || inv.createdAt;
          const paymentTime = timeSource
            ? new Date(timeSource).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : '';
          partnerReceipts.unshift({
            receiptNumber: rcpNo,
            transactionId: inv.postedTransactionId,
            memberId: partner.id,
            memberName: partner.partnerName,
            memberMobile: partner.mobileNumber || '',
            variant: 'PARTNER',
            type: 'SAVINGS_DEPOSIT',
            amount: amt,
            previousDeposit: inv.previousDeposit,
            totalDepositAfter: inv.totalDepositAfter,
            paymentMethod: isValidMethod(inv.paymentMethod),
            paymentDate: inv.date || partner.joinedDate || new Date().toISOString().split('T')[0],
            paymentTime,
            transactionReference: inv.transactionReference,
            receivedBy: inv.approvedBy || 'সমিতি কর্তৃপক্ষ',
            postedStatus: 'POSTED',
            detailsNote: inv.allocationNote || inv.purpose || 'পার্টনার মূলধন জমা',
          });
          receiptsChanged = true;
          recoveredReceiptsCount++;
        }
      }

      // Ensure POSTED Journal Transaction exists in bbl_transactions_v1 (skip if tombstoned)
      const trxId = String(inv.postedTransactionId).trim();
      if (!trxTombstones.has(trxId) && !reversedOrRejectedTrxIds.has(trxId)) {
        const hasTrx = transactions.some(
          (t) =>
            t &&
            (String(t.id || '').trim() === trxId ||
              (rcpNo &&
                t.referenceType === 'PARTNER' &&
                t.referenceId === partner.id &&
                String(t.receiptNumber || '').trim() === rcpNo &&
                Number(t.amount) === amt))
        );
        if (!hasTrx) {
          const method = isValidMethod(inv.paymentMethod);
          const debitAccount =
            method === 'CASH'
              ? '1001-Cash in Hand'
              : method === 'BANK'
              ? '1002-Bank Account'
              : '1004-MFS Wallet';
          transactions.unshift({
            id: trxId,
            date: inv.date || partner.joinedDate || new Date().toISOString().split('T')[0],
            timestamp: '10:00 AM',
            referenceType: 'PARTNER',
            referenceId: partner.id,
            referenceName: `${partner.partnerName} (${partner.partnerCode || partner.id})`,
            transactionType: `অংশীদার মূলধন বিনিয়োগ (${inv.purpose || 'মূলধন জমা'})`,
            amount: amt,
            paymentMethod: method,
            debitAccount,
            creditAccount: '3001-Partner Equity Capital',
            approvalStatus: 'POSTED',
            approvedBy: inv.approvedBy || 'সমিতি কর্তৃপক্ষ',
            postedBy: `${inv.approvedBy || 'সিস্টেম'} (অংশীদার মডিউল)`,
            receiptNumber: rcpNo,
            auditTrail: `Partner investment ${inv.id} synchronized. Capital increased by ৳${amt.toLocaleString()}.`,
          });
          trxChanged = true;
          recoveredTransactionsCount++;
        }
      }
    }

    // Ensure Approved Withdrawals also have Receipts & Journal Transactions
    const pApprovedWths = withdrawals.filter(
      (w) => w?.partnerId === partner.id && w?.status === 'APPROVED'
    );
    for (const w of pApprovedWths) {
      const wAmt = Math.max(0, Number(w.requestedAmount) || 0);
      const wDate = w.approvedAt ? String(w.approvedAt).split('T')[0] : String(w.date || '2026-01-01');
      if (!w.generatedReceiptNumber) {
        do {
          maxSerial += 1;
        } while (isPartnerReceiptNumberRetired(String(maxSerial)));
        w.generatedReceiptNumber = String(maxSerial);
        wthChanged = true;
      }
      if (!w.postedTransactionId) {
        w.postedTransactionId = `TRX-PTR-WTH-${String(w.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
        wthChanged = true;
      }
      const wRcp = String(w.generatedReceiptNumber).trim();
      const hasRcp = partnerReceipts.some((r) => String(r?.receiptNumber || '').trim() === wRcp);
      if (!hasRcp && !reversedOrRejectedReceipts.has(wRcp)) {
        partnerReceipts.unshift({
          receiptNumber: wRcp,
          transactionId: w.postedTransactionId,
          memberId: partner.id,
          memberName: partner.partnerName,
          memberMobile: partner.mobileNumber || '',
          variant: 'PARTNER',
          type: 'SAVINGS_DEPOSIT',
          amount: wAmt,
          previousDeposit: w.currentCapitalBalance || runningTotal,
          totalDepositAfter: Math.max(0, (w.currentCapitalBalance || runningTotal) - wAmt),
          paymentMethod: isValidMethod(w.paymentMethod),
          paymentDate: wDate,
          paymentTime: '',
          receivedBy: w.approvedBy || 'সমিতি কর্তৃপক্ষ',
          postedStatus: 'POSTED',
          detailsNote: w.reason || 'মূলধন উত্তোলন ভাউচার',
        });
        receiptsChanged = true;
        recoveredReceiptsCount++;
      }

      const wTrxId = String(w.postedTransactionId).trim();
      if (!trxTombstones.has(wTrxId) && !reversedOrRejectedTrxIds.has(wTrxId)) {
        const hasTrx = transactions.some(
          (t) =>
            t &&
            (String(t.id || '').trim() === wTrxId ||
              (t.referenceType === 'PARTNER' &&
                t.referenceId === partner.id &&
                String(t.receiptNumber || '').trim() === wRcp))
        );
        if (!hasTrx) {
          const method = isValidMethod(w.paymentMethod);
          const creditAccount =
            method === 'CASH'
              ? '1001-Cash in Hand'
              : method === 'BANK'
              ? '1002-Bank Account'
              : '1004-MFS Wallet';
          transactions.unshift({
            id: wTrxId,
            date: wDate,
            timestamp: '10:00 AM',
            referenceType: 'PARTNER',
            referenceId: partner.id,
            referenceName: `${partner.partnerName} (${partner.partnerCode || partner.id})`,
            transactionType: 'অংশীদার মূলধন ফেরত উত্তোলন (Capital Return)',
            amount: wAmt,
            paymentMethod: method,
            debitAccount: '3001-Partner Equity Capital',
            creditAccount,
            approvalStatus: 'POSTED',
            approvedBy: w.approvedBy || 'সমিতি কর্তৃপক্ষ',
            postedBy: `${w.approvedBy || 'সিস্টেম'} (অনুমোদন)`,
            receiptNumber: wRcp,
            auditTrail: `Capital withdrawal ${w.id} synchronized.`,
          });
          trxChanged = true;
          recoveredTransactionsCount++;
        }
      }
    }

    // Reconcile monthly contributions deducted from Additional Balance (strictly require Initial Deposit 100% full!)
    const approvedWthSum = pApprovedWths.reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);
    const isInitialCompleted = runningInitial >= target;
    const maxAdditional = isInitialCompleted ? Math.max(0, totalAdditional - approvedWthSum) : 0;
    const pMcs = monthlyContribs
      .filter(
        (m) =>
          m?.partnerId === partner.id &&
          ((Number(m?.paidAmount) || 0) > 0 || m?.status === 'PAID' || m?.status === 'PARTIALLY_PAID')
      )
      .sort((a, b) => String(b?.monthKey || '').localeCompare(String(a?.monthKey || '')));

    const currentMcDeducted = pMcs.reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);
    if (currentMcDeducted > maxAdditional) {
      let excess = currentMcDeducted - maxAdditional;
      for (const mc of pMcs) {
        if (excess <= 0 && (Number(mc.paidAmount) || 0) > 0) {
          if (mc.paymentSource !== 'ADDITIONAL_BALANCE') {
            mc.paymentSource = 'ADDITIONAL_BALANCE';
            mc.receiptNumber = undefined;
            mcChanged = true;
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
        mcChanged = true;
      }
    } else {
      for (const mc of pMcs) {
        if ((Number(mc.paidAmount) || 0) > 0 && mc.paymentSource !== 'ADDITIONAL_BALANCE') {
          mc.paymentSource = 'ADDITIONAL_BALANCE';
          mc.receiptNumber = undefined;
          mcChanged = true;
        }
      }
    }

    const finalMcDeducted = monthlyContribs
      .filter((m) => m?.partnerId === partner.id)
      .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0);
    const excessWthFromInitial = Math.max(0, approvedWthSum - totalAdditional);
    const netInitial = Math.max(0, runningInitial - excessWthFromInitial);
    const currentAddBal = isInitialCompleted
      ? Math.max(0, totalAdditional - approvedWthSum - finalMcDeducted)
      : 0;
    const currentEquity = netInitial + currentAddBal;
    const initStatus = netInitial >= target ? 'PAID' : 'DUE';
    const lastTrxDate = pInvs.length > 0 ? pInvs[pInvs.length - 1].date : partner.joinedDate;

    // Profit reconciliation from posted allocations & payments
    const totalAllocProfit = profitAllocations
      .filter((a) => a?.partnerId === partner.id && a?.status === 'POSTED')
      .reduce((s, a) => s + (Number(a?.allocatedAmount) || 0), 0);
    const totalPaidProfit = profitPayments
      .filter((pp) => pp?.partnerId === partner.id && pp?.status === 'POSTED')
      .reduce((s, pp) => s + (Number(pp?.amount) || 0), 0);

    const nextProfitEarned = Math.max(totalAllocProfit, Number(partner.totalProfitEarned) || 0);
    const nextProfitWithdrawn = Math.max(totalPaidProfit, Number(partner.totalProfitWithdrawn) || 0);
    const nextCurrentProfitBal = Math.max(0, nextProfitEarned - nextProfitWithdrawn);

    const skipZeroingDueToEmptyLedger =
      investments.length === 0 && withdrawals.length === 0 && (Number(partner.totalInvested) || 0) > 0;
    if (
      !skipZeroingDueToEmptyLedger &&
      (partner.actualInitialDeposit !== netInitial ||
        partner.additionalBalance !== currentAddBal ||
        partner.initialDepositStatus !== initStatus ||
        partner.totalAdditionalInvestment !== runningTotal ||
        partner.totalInvested !== runningTotal ||
        partner.totalWithdrawn !== approvedWthSum ||
        partner.totalCapitalReturned !== approvedWthSum ||
        partner.equityCapital !== currentEquity ||
        partner.currentBalance !== currentEquity ||
        partner.totalProfitEarned !== nextProfitEarned ||
        partner.totalProfitWithdrawn !== nextProfitWithdrawn ||
        partner.currentProfitBalance !== nextCurrentProfitBal)
    ) {
      partner.actualInitialDeposit = netInitial;
      partner.additionalBalance = currentAddBal;
      partner.initialDepositStatus = initStatus;
      partner.totalAdditionalInvestment = runningTotal;
      partner.totalInvested = runningTotal;
      partner.totalWithdrawn = approvedWthSum;
      partner.totalCapitalReturned = approvedWthSum;
      partner.equityCapital = currentEquity;
      partner.currentBalance = currentEquity;
      partner.totalProfitEarned = nextProfitEarned;
      partner.totalProfitWithdrawn = nextProfitWithdrawn;
      partner.currentProfitBalance = nextCurrentProfitBal;
      if (lastTrxDate) partner.lastTransactionDate = lastTrxDate;
      partnersChanged = true;
    }

    const app = partnerApps.find((a) => a?.partnerId === partner.id);
    if (app) {
      const nextRemaining = Math.max(0, (Number(app.approvedTotalInvestment) || 0) - runningTotal);
      if (app.depositedCapital !== runningTotal || app.outstandingCommitment !== nextRemaining) {
        app.depositedCapital = runningTotal;
        app.outstandingCommitment = nextRemaining;
        appsChanged = true;
      }
    }
  }

  // Automatic Share % calculation across ACTIVE partners
  const activePartners = partners.filter((p) => p?.status === 'ACTIVE');
  const eligMap = new Map<string, number>();
  let grandTotalElig = 0;
  for (const p of activePartners) {
    const pApprovedInvs = investments
      .filter((i) => i?.partnerId === p.id && i?.approvalStatus === 'APPROVED')
      .reduce((s, i) => s + (Number(i?.amount) || 0), 0);
    const pWths = withdrawals
      .filter((w) => w?.partnerId === p.id && w?.status === 'APPROVED')
      .reduce((s, w) => s + (Number(w?.requestedAmount) || 0), 0);
    const mcComp = shareEligibleMonthly
      ? monthlyContribs
          .filter((m) => m?.partnerId === p.id)
          .reduce((s, m) => s + (Number(m?.paidAmount) || 0), 0)
      : 0;
    const elig = Math.max(0, pApprovedInvs - pWths) + mcComp;
    eligMap.set(String(p.id), elig);
    grandTotalElig += elig;
  }

  for (const p of activePartners) {
    const elig = eligMap.get(String(p.id)) || 0;
    const pct = grandTotalElig > 0 && elig > 0 ? Math.round((elig / grandTotalElig) * 10000) / 100 : 0;
    if (p.sharePercent !== pct || p.agreedProfitSharePercent !== pct) {
      p.sharePercent = pct;
      p.agreedProfitSharePercent = pct;
      partnersChanged = true;
    }
  }

  // Persist modified ledgers to both localStorage and IndexedDB
  if (invChanged) {
    writeJsonWithIdb('bbl_partner_investments_v1', investments);
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }
  if (wthChanged) {
    writeJsonWithIdb('bbl_partner_withdrawals_v1', withdrawals);
    changedKeys.add('bbl_partner_withdrawals_v1');
    affectedDomains.add('partner_records');
  }
  if (reqChanged) {
    writeJsonWithIdb('bbl_partner_payments_v3', requests);
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }
  if (allocChanged) {
    writeJsonWithIdb('bbl_partner_profit_allocations_v1', profitAllocations);
    changedKeys.add('bbl_partner_profit_allocations_v1');
    affectedDomains.add('partner_records');
  }
  if (profitPayChanged) {
    writeJsonWithIdb('bbl_partner_profit_payments_v1', profitPayments);
    changedKeys.add('bbl_partner_profit_payments_v1');
    affectedDomains.add('partner_records');
  }
  if (mcChanged) {
    writeJsonWithIdb('bbl_partner_monthly_contributions', monthlyContribs);
    changedKeys.add('bbl_partner_monthly_contributions');
    affectedDomains.add('partner_records');
  }
  if (receiptsChanged) {
    writeJsonWithIdb('bbl_partner_receipts_v1', partnerReceipts);
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
  }
  if (trxChanged) {
    writeJsonWithIdb('bbl_transactions_v1', transactions);
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');
  }
  if (appsChanged) {
    writeJsonWithIdb('bbl_partner_applications_v1', partnerApps);
    changedKeys.add('bbl_partner_applications_v1');
    affectedDomains.add('partner_records');
  }
  if (partnersChanged) {
    persistPartnersLocalAndIdb('bbl_partners_v3', partners);
    changedKeys.add('bbl_partners_v3');
    affectedDomains.add('partners');
  }

  // Always check if live Society Financial State needs resync so balances match Admin Dashboard 100%
  if (changedKeys.size > 0) {
    try {
      const baseFin = readJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const nextFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        transactions
      );
      localStorage.setItem('bbl_user_financial_state', JSON.stringify(nextFin));
      changedKeys.add('bbl_user_financial_state');
      affectedDomains.add('somiti_settings');
    } catch {}
  }

  return {
    changed: changedKeys.size > 0,
    changedKeys: Array.from(changedKeys),
    affectedDomains: Array.from(affectedDomains),
    recoveredInvestmentsCount,
    recoveredReceiptsCount,
    recoveredTransactionsCount,
  };
}
