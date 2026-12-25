import { PartnerRecord } from '../types/partner';
import { OfficialReceipt } from '../types/member';
import {
  markDocDeletedTombstones,
  unmarkDocDeletedTombstone,
} from './memberIdbStorage';
import {
  persistLedgerJsonLocalAndIdb,
  persistPartnersLocalAndIdb,
  getCachedIdbPartnerLedger,
} from './partnerIdbStorage';
import { buildLiveFinancialState } from './somitiFundHelper';
import { EMPTY_FINANCIAL_STATE } from '../data/mockFinancialData';
import {
  compareInvestmentsChronological,
  deduplicatePartnerList,
  findMatchingExistingPartner,
  getPartnerStrongIdentityKeys,
  normalizePartnerCode,
  normalizePartnerMobile,
  normalizePartnerName,
  normalizePartnerNid,
  partnersShareIdentity,
  toAsciiDigits,
} from './partnerIdentityHelper';

export {
  compareInvestmentsChronological,
  deduplicatePartnerList,
  findMatchingExistingPartner,
  getPartnerStrongIdentityKeys,
  normalizePartnerCode,
  normalizePartnerMobile,
  normalizePartnerName,
  normalizePartnerNid,
  partnersShareIdentity,
  toAsciiDigits,
};

function sanitizeRecordDocId(kind: string, id: string): string {
  return `${kind}_${String(id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

function sanitizePartnerDocId(id: string): string {
  const clean = String(id || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64);
  return clean || 'PTR';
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

export interface PartnerDedupeAndRemapResult {
  changed: boolean;
  changedKeys: string[];
  affectedDomains: string[];
  removedPartnerIds: string[];
  removedPartnerDocIds: string[];
  deletedPartnerRecordDocIds: string[];
  deletedTransactionDocIds: string[];
  remappedCount: number;
}

/**
 * Full persistent deduplication of PartnerRecord entries + cascading FK remap across all
 * investments, receipts, transactions, withdrawals, monthly dues, and applications +
 * removal of cloned deposits created for duplicate partner copies.
 */
export function runPartnerDedupeAndRemap(options?: {
  recomputeFinState?: boolean;
  skipIdbResurrection?: boolean;
}): PartnerDedupeAndRemapResult {
  if (typeof window === 'undefined') {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      removedPartnerIds: [],
      removedPartnerDocIds: [],
      deletedPartnerRecordDocIds: [],
      deletedTransactionDocIds: [],
      remappedCount: 0,
    };
  }

  const rawPartners = readJson<PartnerRecord[]>('bbl_partners_v3', []);
  if (!Array.isArray(rawPartners) || rawPartners.length === 0) {
    return {
      changed: false,
      changedKeys: [],
      affectedDomains: [],
      removedPartnerIds: [],
      removedPartnerDocIds: [],
      deletedPartnerRecordDocIds: [],
      deletedTransactionDocIds: [],
      remappedCount: 0,
    };
  }

  const skipIdb = Boolean(options?.skipIdbResurrection);
  const loadWithIdb = (storageKey: string): any[] => {
    const loc = readJson<any[]>(storageKey, []);
    const idb = skipIdb ? [] : getCachedIdbPartnerLedger(storageKey);
    const out = Array.isArray(loc) ? [...loc] : [];
    if (Array.isArray(idb) && idb.length > 0) {
      const seen = new Set(out.map((x) => String(x?.id || x?.receiptNumber || '')).filter(Boolean));
      for (const c of idb) {
        const k = String(c?.id || c?.receiptNumber || '');
        if (k && !seen.has(k)) {
          out.push(c);
          seen.add(k);
        }
      }
    }
    return out;
  };

  const investments = loadWithIdb('bbl_partner_investments_v1');
  const partnerReceipts: OfficialReceipt[] = loadWithIdb('bbl_partner_receipts_v1');
  const withdrawals = loadWithIdb('bbl_partner_withdrawals_v1');
  const distributions = loadWithIdb('bbl_partner_distributions_v1');
  const requests = loadWithIdb('bbl_partner_payments_v3');
  const profitAllocations = loadWithIdb('bbl_partner_profit_allocations_v1');
  const profitPayments = loadWithIdb('bbl_partner_profit_payments_v1');
  const profileRequests = loadWithIdb('bbl_partner_profile_requests_v1');
  const supportTickets = loadWithIdb('bbl_partner_support_tickets_v1');
  const monthlyContribs = loadWithIdb('bbl_partner_monthly_contributions');
  const shareSnapshots = loadWithIdb('bbl_partner_share_snapshots_v1');
  const certificates = readJson<any[]>('bbl_partner_certificates_v2', []);
  const partnerApps = loadWithIdb('bbl_partner_applications_v1');
  const transactions = loadWithIdb('bbl_transactions_v1');
  const notices = readJson<any[]>('bbl_notices_v1', []);

  const dedupeRes = deduplicatePartnerList(rawPartners, investments, partnerReceipts);
  const partners = dedupeRes.partners;
  const canonicalById = new Map<string, PartnerRecord>();
  const aliasToCanon = new Map<string, string>(dedupeRes.remapIdMap);

  for (const p of partners) {
    if (!p?.id) continue;
    canonicalById.set(p.id, p);
    aliasToCanon.set(p.id, p.id);
    aliasToCanon.set(p.id.toUpperCase(), p.id);
    if (p.partnerCode) {
      aliasToCanon.set(p.partnerCode.trim(), p.id);
      aliasToCanon.set(p.partnerCode.trim().toUpperCase(), p.id);
    }
    for (const prev of p.previousIds || []) {
      const oldId = String(typeof prev === 'string' ? prev : prev?.oldId || '').trim();
      if (oldId) {
        aliasToCanon.set(oldId, p.id);
        aliasToCanon.set(oldId.toUpperCase(), p.id);
      }
    }
  }

  const resolvePid = (raw?: string | null): string | undefined => {
    const clean = String(raw || '').trim();
    if (!clean) return undefined;
    return aliasToCanon.get(clean) || aliasToCanon.get(clean.toUpperCase());
  };

  const changedKeys = new Set<string>();
  const affectedDomains = new Set<string>();
  const deletedPartnerRecordDocIds: string[] = [];
  const deletedTransactionDocIds: string[] = [];
  let remappedCount = 0;

  if (dedupeRes.changed) {
    changedKeys.add('bbl_partners_v3');
    affectedDomains.add('partners');
  }

  let invChanged = false;
  for (const inv of investments) {
    const canon = resolvePid(inv?.partnerId);
    if (canon && inv.partnerId !== canon) {
      const p = canonicalById.get(canon);
      inv.partnerId = canon;
      if (p) {
        inv.partnerName = p.partnerName;
        inv.partnerCode = p.partnerCode;
      }
      invChanged = true;
      remappedCount++;
    }
  }

  const seenInvIds = new Set<string>();
  const seenInvRcp = new Map<string, any>();
  const seenInvTrx = new Set<string>();
  const seenInvRef = new Set<string>();
  const realDepositPartners = new Set<string>();
  for (const inv of investments) {
    if (!inv || inv.approvalStatus !== 'APPROVED') continue;
    const rcp = String(inv.generatedReceiptNumber || '').trim();
    if (!String(inv.id || '').startsWith('REC-') && !/^REC-PTR-/i.test(rcp)) {
      if (inv.partnerId) realDepositPartners.add(inv.partnerId);
    }
  }

  const dedupedInvs: any[] = [];
  const invCandidates = [...investments].sort((a, b) => {
    const synA = String(a?.id || '').startsWith('REC-') || /^REC-PTR-/i.test(String(a?.generatedReceiptNumber || '')) ? 1 : 0;
    const synB = String(b?.id || '').startsWith('REC-') || /^REC-PTR-/i.test(String(b?.generatedReceiptNumber || '')) ? 1 : 0;
    if (synA !== synB) return synA - synB;
    return compareInvestmentsChronological(a, b);
  });

  for (const inv of invCandidates) {
    if (!inv?.id) {
      invChanged = true;
      continue;
    }
    const rcp = String(inv.generatedReceiptNumber || '').trim();
    const isSyntheticRec = String(inv.id).startsWith('REC-') || /^REC-PTR-/i.test(rcp);
    if (isSyntheticRec && inv.partnerId && realDepositPartners.has(inv.partnerId)) {
      invChanged = true;
      deletedPartnerRecordDocIds.push(sanitizeRecordDocId('INVESTMENT', inv.id));
      if (inv.postedTransactionId) deletedTransactionDocIds.push(sanitizePartnerDocId(inv.postedTransactionId));
      continue;
    }
    if (seenInvIds.has(inv.id)) {
      invChanged = true;
      continue;
    }
    const trxKey = String(inv.postedTransactionId || '').trim();
    const refKey = inv.transactionReference
      ? `${inv.partnerId}|${String(inv.transactionReference).trim().toLowerCase()}`
      : '';
    const rcpKey = rcp && !/^REC-PTR-/i.test(rcp) ? `${inv.partnerId}|${rcp}` : '';

    if (
      (trxKey && seenInvTrx.has(trxKey)) ||
      (refKey && seenInvRef.has(refKey)) ||
      (rcpKey && seenInvRcp.has(rcpKey))
    ) {
      invChanged = true;
      deletedPartnerRecordDocIds.push(sanitizeRecordDocId('INVESTMENT', inv.id));
      continue;
    }
    seenInvIds.add(inv.id);
    if (trxKey) seenInvTrx.add(trxKey);
    if (refKey) seenInvRef.add(refKey);
    if (rcpKey) seenInvRcp.set(rcpKey, inv);
    dedupedInvs.push(inv);
  }

  let wthChanged = false;
  for (const w of withdrawals) {
    const canon = resolvePid(w?.partnerId);
    if (canon && w.partnerId !== canon) {
      const p = canonicalById.get(canon);
      w.partnerId = canon;
      if (p) {
        w.partnerName = p.partnerName;
        w.partnerCode = p.partnerCode;
      }
      wthChanged = true;
      remappedCount++;
    }
  }

  let distChanged = false;
  for (const d of distributions) {
    if (Array.isArray(d?.partnerShares)) {
      for (const s of d.partnerShares) {
        const canon = resolvePid(s?.partnerId);
        if (canon && s.partnerId !== canon) {
          s.partnerId = canon;
          distChanged = true;
          remappedCount++;
        }
      }
    }
  }

  let reqChanged = false;
  for (const r of requests) {
    const canon = resolvePid(r?.partnerId);
    if (canon && r.partnerId !== canon) {
      const p = canonicalById.get(canon);
      r.partnerId = canon;
      if (p) {
        r.partnerName = p.partnerName;
        r.partnerCode = p.partnerCode;
      }
      reqChanged = true;
      remappedCount++;
    }
  }

  let allocChanged = false;
  for (const a of profitAllocations) {
    const canon = resolvePid(a?.partnerId);
    if (canon && a.partnerId !== canon) {
      a.partnerId = canon;
      allocChanged = true;
      remappedCount++;
    }
  }

  let profitPayChanged = false;
  for (const pp of profitPayments) {
    const canon = resolvePid(pp?.partnerId);
    if (canon && pp.partnerId !== canon) {
      pp.partnerId = canon;
      profitPayChanged = true;
      remappedCount++;
    }
  }

  let profReqChanged = false;
  for (const pr of profileRequests) {
    const canon = resolvePid(pr?.partnerId);
    if (canon && pr.partnerId !== canon) {
      pr.partnerId = canon;
      profReqChanged = true;
      remappedCount++;
    }
  }

  let ticketChanged = false;
  for (const t of supportTickets) {
    const canon = resolvePid(t?.partnerId);
    if (canon && t.partnerId !== canon) {
      t.partnerId = canon;
      ticketChanged = true;
      remappedCount++;
    }
  }

  let mcChanged = false;
  const mcByKey = new Map<string, any>();
  for (const mc of monthlyContribs) {
    if (!mc) {
      mcChanged = true;
      continue;
    }
    const canon = resolvePid(mc.partnerId) || mc.partnerId;
    if (canon && mc.partnerId !== canon) {
      mc.partnerId = canon;
      const p = canonicalById.get(canon);
      if (p) mc.partnerName = p.partnerName;
      if (mc.monthKey) {
        const nextId = `MC-${canon}-${mc.monthKey}`;
        if (mc.id && mc.id !== nextId) {
          deletedPartnerRecordDocIds.push(sanitizeRecordDocId('MONTHLY_CONTRIBUTION', mc.id));
        }
        mc.id = nextId;
      }
      mcChanged = true;
      remappedCount++;
    }
    const key = `${mc.partnerId}|${mc.monthKey || mc.id}`;
    const prev = mcByKey.get(key);
    if (!prev) {
      mcByKey.set(key, mc);
    } else {
      mcChanged = true;
      const prevPaid = Number(prev.paidAmount) || 0;
      const curPaid = Number(mc.paidAmount) || 0;
      const winner = curPaid > prevPaid ? mc : prev;
      const loser = winner === mc ? prev : mc;
      if (loser?.id && loser.id !== winner.id) {
        deletedPartnerRecordDocIds.push(sanitizeRecordDocId('MONTHLY_CONTRIBUTION', loser.id));
      }
      mcByKey.set(key, winner);
    }
  }
  const dedupedMc = Array.from(mcByKey.values());

  let snapChanged = false;
  for (const s of shareSnapshots) {
    const canon = resolvePid(s?.partnerId);
    if (canon && s.partnerId !== canon) {
      s.partnerId = canon;
      snapChanged = true;
      remappedCount++;
    }
  }

  let certChanged = false;
  for (const c of certificates) {
    const canon = resolvePid(c?.partnerId);
    if (canon && c.partnerId !== canon) {
      c.partnerId = canon;
      certChanged = true;
      remappedCount++;
    }
  }

  let appsChanged = false;
  for (const a of partnerApps) {
    const canon = resolvePid(a?.partnerId);
    if (canon && a.partnerId !== canon) {
      a.partnerId = canon;
      appsChanged = true;
      remappedCount++;
    }
  }

  let rcpChanged = false;
  const dedupedReceipts: OfficialReceipt[] = [];
  const seenRcpNos = new Set<string>();
  for (const r of partnerReceipts) {
    if (!r) continue;
    const canon = resolvePid(r.memberId);
    if (canon && r.memberId !== canon) {
      const p = canonicalById.get(canon);
      r.memberId = canon;
      if (p) {
        r.memberName = p.partnerName;
        r.memberMobile = p.mobileNumber || r.memberMobile;
      }
      rcpChanged = true;
      remappedCount++;
    }
    const cleanNo = String(r.receiptNumber || '').trim();
    if (/^REC-PTR-/i.test(cleanNo) && r.memberId && realDepositPartners.has(r.memberId)) {
      rcpChanged = true;
      continue;
    }
    const ownerKey = cleanNo ? `${String(r.memberId || '').trim()}|${cleanNo}` : '';
    if (ownerKey && seenRcpNos.has(ownerKey)) {
      rcpChanged = true;
      continue;
    }
    if (ownerKey) seenRcpNos.add(ownerKey);
    dedupedReceipts.push(r);
  }

  let trxChanged = false;
  const seenTrxIds = new Set<string>();
  const dedupedTransactions: any[] = [];
  for (const t of transactions) {
    if (!t) continue;
    if (t.referenceType === 'PARTNER') {
      const canon = resolvePid(t.referenceId);
      if (canon && t.referenceId !== canon) {
        t.referenceId = canon;
        trxChanged = true;
        remappedCount++;
      }
      const rcp = String(t.receiptNumber || '').trim();
      if (
        (/^REC-PTR-/i.test(rcp) || String(t.id || '').startsWith('TRX-PTR-REC-')) &&
        t.referenceId &&
        realDepositPartners.has(t.referenceId)
      ) {
        trxChanged = true;
        if (t.id) deletedTransactionDocIds.push(sanitizePartnerDocId(t.id));
        continue;
      }
    }
    if (t.id && seenTrxIds.has(t.id)) {
      trxChanged = true;
      continue;
    }
    if (t.id) seenTrxIds.add(t.id);
    dedupedTransactions.push(t);
  }

  let noticeChanged = false;
  for (const n of notices) {
    if (Array.isArray(n?.targetRecipientIds)) {
      let touched = false;
      const mapped = Array.from(
        new Set(
          n.targetRecipientIds.map((idVal: string) => {
            const canon = resolvePid(idVal);
            if (canon && canon !== idVal) {
              touched = true;
              return canon;
            }
            return idVal;
          })
        )
      );
      if (touched) {
        n.targetRecipientIds = mapped;
        noticeChanged = true;
      }
    }
  }

  const removedPartnerDocIds = dedupeRes.removedPartnerIds.map((id) => sanitizePartnerDocId(id));
  if (removedPartnerDocIds.length > 0) {
    markDocDeletedTombstones('partners', [...dedupeRes.removedPartnerIds, ...removedPartnerDocIds]);
  }
  for (const p of partners) {
    if (p?.id) {
      unmarkDocDeletedTombstone('partners', p.id);
      unmarkDocDeletedTombstone('partners', sanitizePartnerDocId(p.id));
    }
  }
  if (deletedPartnerRecordDocIds.length > 0) {
    markDocDeletedTombstones('partner_records', deletedPartnerRecordDocIds);
  }
  if (deletedTransactionDocIds.length > 0) {
    markDocDeletedTombstones('transactions', deletedTransactionDocIds);
  }

  if (dedupeRes.changed) {
    persistPartnersLocalAndIdb('bbl_partners_v3', partners);
  }
  if (invChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', dedupedInvs, { skipEmit: true });
    changedKeys.add('bbl_partner_investments_v1');
    affectedDomains.add('partner_records');
  }
  if (wthChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_withdrawals_v1', withdrawals, { skipEmit: true });
    changedKeys.add('bbl_partner_withdrawals_v1');
    affectedDomains.add('partner_records');
  }
  if (distChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_distributions_v1', distributions, { skipEmit: true });
    changedKeys.add('bbl_partner_distributions_v1');
    affectedDomains.add('partner_records');
  }
  if (reqChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_payments_v3', requests, { skipEmit: true });
    changedKeys.add('bbl_partner_payments_v3');
    affectedDomains.add('partner_records');
  }
  if (allocChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profit_allocations_v1', profitAllocations, { skipEmit: true });
    changedKeys.add('bbl_partner_profit_allocations_v1');
    affectedDomains.add('partner_records');
  }
  if (profitPayChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profit_payments_v1', profitPayments, { skipEmit: true });
    changedKeys.add('bbl_partner_profit_payments_v1');
    affectedDomains.add('partner_records');
  }
  if (profReqChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_profile_requests_v1', profileRequests, { skipEmit: true });
    changedKeys.add('bbl_partner_profile_requests_v1');
    affectedDomains.add('partner_records');
  }
  if (ticketChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_support_tickets_v1', supportTickets, { skipEmit: true });
    changedKeys.add('bbl_partner_support_tickets_v1');
    affectedDomains.add('partner_records');
  }
  if (mcChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_monthly_contributions', dedupedMc, { skipEmit: true });
    changedKeys.add('bbl_partner_monthly_contributions');
    affectedDomains.add('partner_records');
  }
  if (snapChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_share_snapshots_v1', shareSnapshots, { skipEmit: true });
    changedKeys.add('bbl_partner_share_snapshots_v1');
    affectedDomains.add('partner_records');
  }
  if (certChanged) {
    localStorage.setItem('bbl_partner_certificates_v2', JSON.stringify(certificates));
    changedKeys.add('bbl_partner_certificates_v2');
  }
  if (appsChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_applications_v1', partnerApps, { skipEmit: true });
    changedKeys.add('bbl_partner_applications_v1');
    affectedDomains.add('partner_records');
  }
  if (rcpChanged) {
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', dedupedReceipts, { skipEmit: true });
    changedKeys.add('bbl_partner_receipts_v1');
    affectedDomains.add('somiti_settings');
  }
  if (trxChanged) {
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', dedupedTransactions, { skipEmit: true });
    changedKeys.add('bbl_transactions_v1');
    affectedDomains.add('transactions');
  }
  if (noticeChanged) {
    localStorage.setItem('bbl_notices_v1', JSON.stringify(notices));
    changedKeys.add('bbl_notices_v1');
    affectedDomains.add('notices');
  }

  if (options?.recomputeFinState !== false && changedKeys.size > 0) {
    try {
      const baseFin = readJson<any>('bbl_user_financial_state', EMPTY_FINANCIAL_STATE);
      const nextFin = buildLiveFinancialState(
        { ...EMPTY_FINANCIAL_STATE, ...(baseFin || {}) },
        dedupedTransactions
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
    removedPartnerIds: dedupeRes.removedPartnerIds,
    removedPartnerDocIds: Array.from(new Set(removedPartnerDocIds)),
    deletedPartnerRecordDocIds: Array.from(new Set(deletedPartnerRecordDocIds)),
    deletedTransactionDocIds: Array.from(new Set(deletedTransactionDocIds)),
    remappedCount,
  };
}
