import { markDocDeletedTombstones } from './memberIdbStorage';
import { persistLedgerJsonLocalAndIdb } from './partnerIdbStorage';
import { emitLocalStorageMutation } from './cloudSyncBus';

export const STORAGE_RECEIPT_SERIAL_GUARD = 'bbl_receipt_serial_guard_v1';

export interface ReceiptSerialGuard {
  memberRetiredNumbers: string[];
  partnerRetiredNumbers: string[];
  maxMemberSerial: number;
  maxPartnerSerial: number;
  partnerResetAt?: string;
  memberResetAt?: string;
  updatedAt?: string;
}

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

export function normalizeReceiptAscii(val: unknown): string {
  return String(val ?? '')
    .replace(/[০-৯]/g, (ch) => BENGALI_TO_ASCII_DIGITS[ch] ?? ch)
    .trim();
}

export function sanitizeCloudDocId(rawId: string, fallbackPrefix = 'DOC'): string {
  const cleaned = normalizeReceiptAscii(rawId)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function normalizeReceiptSet(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    const clean = normalizeReceiptAscii(item);
    if (clean) out.add(clean);
  }
  return Array.from(out);
}

function extractNumericSerial(raw: unknown): number {
  const clean = normalizeReceiptAscii(raw);
  if (!clean) return 0;
  if (/^\d{1,7}$/.test(clean)) {
    const n = parseInt(clean, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

function emptyGuard(): ReceiptSerialGuard {
  return {
    memberRetiredNumbers: [],
    partnerRetiredNumbers: [],
    maxMemberSerial: 0,
    maxPartnerSerial: 0,
  };
}

export function readReceiptSerialGuard(): ReceiptSerialGuard {
  if (typeof window === 'undefined') return emptyGuard();
  try {
    const raw = localStorage.getItem(STORAGE_RECEIPT_SERIAL_GUARD);
    if (!raw) return emptyGuard();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyGuard();
    const memberRetiredNumbers = normalizeReceiptSet((parsed as any).memberRetiredNumbers);
    const partnerRetiredNumbers = normalizeReceiptSet((parsed as any).partnerRetiredNumbers);
    let maxMemberSerial = Number((parsed as any).maxMemberSerial) || 0;
    let maxPartnerSerial = Number((parsed as any).maxPartnerSerial) || 0;
    for (const no of memberRetiredNumbers) {
      const s = extractNumericSerial(no);
      if (s > maxMemberSerial) maxMemberSerial = s;
    }
    for (const no of partnerRetiredNumbers) {
      const s = extractNumericSerial(no);
      if (s > maxPartnerSerial) maxPartnerSerial = s;
    }
    const partnerResetAt =
      typeof (parsed as any).partnerResetAt === 'string' && (parsed as any).partnerResetAt
        ? (parsed as any).partnerResetAt
        : undefined;
    const memberResetAt =
      typeof (parsed as any).memberResetAt === 'string' && (parsed as any).memberResetAt
        ? (parsed as any).memberResetAt
        : undefined;
    return {
      memberRetiredNumbers,
      partnerRetiredNumbers,
      maxMemberSerial: Math.max(0, maxMemberSerial),
      maxPartnerSerial: Math.max(0, maxPartnerSerial),
      ...(partnerResetAt ? { partnerResetAt } : {}),
      ...(memberResetAt ? { memberResetAt } : {}),
      updatedAt: typeof (parsed as any).updatedAt === 'string' ? (parsed as any).updatedAt : undefined,
    };
  } catch {
    return emptyGuard();
  }
}

export function writeReceiptSerialGuard(
  guard: ReceiptSerialGuard,
  options?: { skipEmit?: boolean }
): ReceiptSerialGuard {
  const memberSet = new Set(normalizeReceiptSet(guard.memberRetiredNumbers));
  const partnerSet = new Set(normalizeReceiptSet(guard.partnerRetiredNumbers));
  let maxMemberSerial = Math.max(0, Number(guard.maxMemberSerial) || 0);
  let maxPartnerSerial = Math.max(0, Number(guard.maxPartnerSerial) || 0);

  for (const no of memberSet) {
    const s = extractNumericSerial(no);
    if (s > maxMemberSerial) maxMemberSerial = s;
  }
  for (const no of partnerSet) {
    const s = extractNumericSerial(no);
    if (s > maxPartnerSerial) maxPartnerSerial = s;
  }

  const normalized: ReceiptSerialGuard = {
    memberRetiredNumbers: Array.from(memberSet),
    partnerRetiredNumbers: Array.from(partnerSet),
    maxMemberSerial,
    maxPartnerSerial,
    ...(guard.partnerResetAt ? { partnerResetAt: guard.partnerResetAt } : {}),
    ...(guard.memberResetAt ? { memberResetAt: guard.memberResetAt } : {}),
    updatedAt: guard.updatedAt || new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_RECEIPT_SERIAL_GUARD, JSON.stringify(normalized));
      if (!options?.skipEmit) {
        emitLocalStorageMutation(STORAGE_RECEIPT_SERIAL_GUARD);
      }
    } catch {}
  }

  return normalized;
}

function parseIsoMs(iso?: unknown): number {
  if (typeof iso !== 'string' || !iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function mergeReceiptSerialGuards(
  local: ReceiptSerialGuard,
  remote: Partial<ReceiptSerialGuard> | null | undefined,
  activePartnerReceiptNumbers?: Iterable<string>
): ReceiptSerialGuard {
  if (!remote || typeof remote !== 'object') {
    if (!activePartnerReceiptNumbers) return local;
    const activeSet = new Set(Array.from(activePartnerReceiptNumbers).map(normalizeReceiptAscii).filter(Boolean));
    if (activeSet.size === 0) return local;
    const filtered = local.partnerRetiredNumbers.filter((n) => !activeSet.has(normalizeReceiptAscii(n)));
    return filtered.length === local.partnerRetiredNumbers.length
      ? local
      : { ...local, partnerRetiredNumbers: filtered };
  }

  const localMemberResetMs = parseIsoMs(local.memberResetAt);
  const remoteMemberResetMs = parseIsoMs(remote.memberResetAt);
  let memberSet: Set<string>;
  let maxMemberSerial: number;
  let memberResetAt: string | undefined;

  if (localMemberResetMs > remoteMemberResetMs + 1000) {
    memberSet = new Set(normalizeReceiptSet(local.memberRetiredNumbers));
    maxMemberSerial = Math.max(0, Number(local.maxMemberSerial) || 0);
    memberResetAt = local.memberResetAt;
  } else if (remoteMemberResetMs > localMemberResetMs + 1000) {
    memberSet = new Set(normalizeReceiptSet(remote.memberRetiredNumbers));
    maxMemberSerial = Math.max(0, Number(remote.maxMemberSerial) || 0);
    memberResetAt = typeof remote.memberResetAt === 'string' ? remote.memberResetAt : undefined;
  } else {
    memberSet = new Set<string>([
      ...normalizeReceiptSet(local.memberRetiredNumbers),
      ...normalizeReceiptSet(remote.memberRetiredNumbers),
    ]);
    maxMemberSerial = Math.max(
      0,
      Number(local.maxMemberSerial) || 0,
      Number(remote.maxMemberSerial) || 0
    );
    memberResetAt =
      local.memberResetAt || (typeof remote.memberResetAt === 'string' ? remote.memberResetAt : undefined);
  }

  const localPartnerResetMs = parseIsoMs(local.partnerResetAt);
  const remotePartnerResetMs = parseIsoMs(remote.partnerResetAt);
  let partnerSet: Set<string>;
  let maxPartnerSerial: number;
  let partnerResetAt: string | undefined;

  if (localPartnerResetMs > remotePartnerResetMs + 1000) {
    partnerSet = new Set(normalizeReceiptSet(local.partnerRetiredNumbers));
    maxPartnerSerial = Math.max(0, Number(local.maxPartnerSerial) || 0);
    partnerResetAt = local.partnerResetAt;
  } else if (remotePartnerResetMs > localPartnerResetMs + 1000) {
    partnerSet = new Set(normalizeReceiptSet(remote.partnerRetiredNumbers));
    maxPartnerSerial = Math.max(0, Number(remote.maxPartnerSerial) || 0);
    partnerResetAt = typeof remote.partnerResetAt === 'string' ? remote.partnerResetAt : undefined;
  } else {
    partnerSet = new Set<string>([
      ...normalizeReceiptSet(local.partnerRetiredNumbers),
      ...normalizeReceiptSet(remote.partnerRetiredNumbers),
    ]);
    maxPartnerSerial = Math.max(
      0,
      Number(local.maxPartnerSerial) || 0,
      Number(remote.maxPartnerSerial) || 0
    );
    partnerResetAt =
      local.partnerResetAt || (typeof remote.partnerResetAt === 'string' ? remote.partnerResetAt : undefined);
  }

  if (activePartnerReceiptNumbers) {
    for (const rawActive of activePartnerReceiptNumbers) {
      const cleanActive = normalizeReceiptAscii(rawActive);
      if (cleanActive) partnerSet.delete(cleanActive);
    }
  }
  for (const no of memberSet) {
    const s = extractNumericSerial(no);
    if (s > maxMemberSerial) maxMemberSerial = s;
  }
  for (const no of partnerSet) {
    const s = extractNumericSerial(no);
    if (s > maxPartnerSerial) maxPartnerSerial = s;
  }
  return {
    memberRetiredNumbers: Array.from(memberSet),
    partnerRetiredNumbers: Array.from(partnerSet),
    maxMemberSerial,
    maxPartnerSerial,
    ...(partnerResetAt ? { partnerResetAt } : {}),
    ...(memberResetAt ? { memberResetAt } : {}),
    updatedAt: new Date().toISOString(),
  };
}

export function retireMemberReceiptNumbers(
  receiptNumbers: Array<string | undefined | null>,
  options?: { skipEmit?: boolean }
): string[] {
  const candidates = normalizeReceiptSet(receiptNumbers);
  if (candidates.length === 0) return [];
  const current = readReceiptSerialGuard();
  const memberSet = new Set(current.memberRetiredNumbers);
  let maxSerial = current.maxMemberSerial;
  let changed = false;

  for (const raw of candidates) {
    if (!memberSet.has(raw)) {
      memberSet.add(raw);
      changed = true;
    }
    const s = extractNumericSerial(raw);
    if (s > maxSerial) {
      maxSerial = s;
      changed = true;
    }
  }

  if (changed) {
    writeReceiptSerialGuard(
      {
        ...current,
        memberRetiredNumbers: Array.from(memberSet),
        maxMemberSerial: maxSerial,
        updatedAt: new Date().toISOString(),
      },
      options
    );
  }
  return candidates;
}

export function retireMemberReceiptNumber(
  receiptNo?: string | null,
  options?: { skipEmit?: boolean }
): void {
  if (!receiptNo) return;
  retireMemberReceiptNumbers([receiptNo], options);
}

export function retirePartnerReceiptNumbers(
  receiptNumbers: Array<string | undefined | null>,
  options?: { skipEmit?: boolean }
): string[] {
  const candidates = normalizeReceiptSet(receiptNumbers);
  if (candidates.length === 0) return [];
  const current = readReceiptSerialGuard();
  const partnerSet = new Set(current.partnerRetiredNumbers);
  let maxSerial = current.maxPartnerSerial;
  let changed = false;

  for (const raw of candidates) {
    if (!partnerSet.has(raw)) {
      partnerSet.add(raw);
      changed = true;
    }
    const s = extractNumericSerial(raw);
    if (s > maxSerial) {
      maxSerial = s;
      changed = true;
    }
  }

  if (changed) {
    writeReceiptSerialGuard(
      {
        ...current,
        partnerRetiredNumbers: Array.from(partnerSet),
        maxPartnerSerial: maxSerial,
        updatedAt: new Date().toISOString(),
      },
      options
    );
  }
  return candidates;
}

export function retirePartnerReceiptNumber(
  receiptNo?: string | null,
  options?: { skipEmit?: boolean }
): void {
  if (!receiptNo) return;
  retirePartnerReceiptNumbers([receiptNo], options);
}

export function unretirePartnerReceiptNumber(
  receiptNo?: string | null,
  options?: { skipEmit?: boolean }
): boolean {
  return unretirePartnerReceiptNumbers([receiptNo], options).length > 0;
}

export function unretirePartnerReceiptNumbers(
  receiptNumbers: Array<string | undefined | null>,
  options?: { skipEmit?: boolean }
): string[] {
  const candidates = normalizeReceiptSet(receiptNumbers);
  if (candidates.length === 0) return [];
  const current = readReceiptSerialGuard();
  const candidateSet = new Set(candidates);
  const removed: string[] = [];
  const nextRetired = current.partnerRetiredNumbers.filter((n) => {
    const clean = normalizeReceiptAscii(n);
    if (candidateSet.has(clean)) {
      removed.push(clean);
      return false;
    }
    return true;
  });
  if (removed.length === 0) return [];
  writeReceiptSerialGuard(
    {
      ...current,
      partnerRetiredNumbers: nextRetired,
      updatedAt: new Date().toISOString(),
    },
    options
  );
  return removed;
}

export function collectActivePartnerReceiptNumbersFromLocal(): string[] {
  if (typeof localStorage === 'undefined') return [];
  const numbers = new Set<string>();
  const addNo = (val: unknown) => {
    const clean = normalizeReceiptAscii(val);
    if (clean && !/^REC-PTR-/i.test(clean) && !/^RCP-MC-/i.test(clean)) {
      numbers.add(clean);
    }
  };
  const readArr = (key: string): any[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  for (const inv of readArr('bbl_partner_investments_v1')) {
    if (inv && inv.approvalStatus !== 'REJECTED' && (Number(inv.amount) || 0) > 0) {
      addNo(inv.generatedReceiptNumber);
    }
  }
  for (const wth of readArr('bbl_partner_withdrawals_v1')) {
    if (wth && wth.status !== 'REJECTED') {
      addNo(wth.generatedReceiptNumber);
    }
  }
  for (const pay of readArr('bbl_partner_profit_payments_v1')) {
    if (pay && pay.status !== 'REVERSED') {
      addNo(pay.receiptNumber);
    }
  }
  for (const req of readArr('bbl_partner_payments_v3')) {
    if (req && req.status !== 'REJECTED') {
      addNo(req.generatedReceiptNumber);
    }
  }
  for (const dist of readArr('bbl_partner_distributions_v1')) {
    if (dist && dist.status !== 'DRAFT' && Array.isArray(dist.partnerShares)) {
      for (const share of dist.partnerShares) {
        addNo(share?.receiptNumber);
      }
    }
  }
  for (const rcp of readArr('bbl_partner_receipts_v1')) {
    if (rcp && rcp.postedStatus !== 'REVERSED' && (Number(rcp.amount) || 0) > 0) {
      addNo(rcp.receiptNumber);
    }
  }
  return Array.from(numbers);
}

export function rebuildPartnerSerialGuardFromActive(
  activeReceiptNumbers: Array<string | undefined | null>,
  resetIso?: string,
  options?: { skipEmit?: boolean }
): ReceiptSerialGuard {
  const current = readReceiptSerialGuard();
  let maxPartnerSerial = 0;
  for (const raw of activeReceiptNumbers) {
    const s = extractNumericSerial(raw);
    if (s > maxPartnerSerial) maxPartnerSerial = s;
  }
  const stamp = resetIso || new Date().toISOString();
  return writeReceiptSerialGuard(
    {
      ...current,
      partnerRetiredNumbers: [],
      maxPartnerSerial,
      partnerResetAt: stamp,
      updatedAt: stamp,
    },
    options
  );
}

export function isMemberReceiptNumberRetired(receiptNo?: string | null): boolean {
  const clean = normalizeReceiptAscii(receiptNo);
  if (!clean) return false;
  const guard = readReceiptSerialGuard();
  return guard.memberRetiredNumbers.includes(clean);
}

export function isPartnerReceiptNumberRetired(receiptNo?: string | null): boolean {
  const clean = normalizeReceiptAscii(receiptNo);
  if (!clean) return false;
  const guard = readReceiptSerialGuard();
  return guard.partnerRetiredNumbers.includes(clean);
}

export function getMemberReceiptSerialFloor(): number {
  return readReceiptSerialGuard().maxMemberSerial;
}

export function getPartnerReceiptSerialFloor(): number {
  return readReceiptSerialGuard().maxPartnerSerial;
}

export function getMemberReceiptCloudDocIds(
  receiptNo?: string | null,
  receiptId?: string | null,
  trxId?: string | null
): string[] {
  const ids = new Set<string>();
  const cleanNo = normalizeReceiptAscii(receiptNo);
  const cleanId = normalizeReceiptAscii(receiptId);
  const cleanTrx = normalizeReceiptAscii(trxId);
  if (cleanNo) {
    ids.add(sanitizeCloudDocId(`RCP_${cleanNo}`, 'RCP'));
    ids.add(sanitizeCloudDocId(cleanNo, 'RCP'));
  }
  if (cleanId) {
    ids.add(sanitizeCloudDocId(cleanId, 'RCP'));
  }
  if (cleanTrx) {
    ids.add(sanitizeCloudDocId(cleanTrx, 'RCP'));
  }
  return Array.from(ids);
}

export interface PurgeMatchingLedgerParams {
  kind: 'MEMBER' | 'PARTNER' | 'ANY';
  receiptNumbers?: Array<string | undefined | null>;
  transactionIds?: Array<string | undefined | null>;
  referenceIds?: Array<string | undefined | null>;
  requestIds?: Array<string | undefined | null>;
  skipEmit?: boolean;
}

export interface PurgeMatchingLedgerResult {
  deletedTransactionDocIds: string[];
  deletedApprovalDocIds: string[];
  removedTransactionsCount: number;
  removedApprovalsCount: number;
  removedTransactionIds: string[];
}

export function purgeMatchingTransactionsAndApprovals(
  params: PurgeMatchingLedgerParams
): PurgeMatchingLedgerResult {
  const rcpSet = new Set(normalizeReceiptSet(params.receiptNumbers || []));
  const trxSet = new Set(normalizeReceiptSet(params.transactionIds || []));
  const refSet = new Set(normalizeReceiptSet(params.referenceIds || []));
  const reqSet = new Set(normalizeReceiptSet(params.requestIds || []));

  const deletedTransactionDocIds: string[] = [];
  const deletedApprovalDocIds: string[] = [];
  const removedTransactionIds: string[] = [];
  let removedTransactionsCount = 0;
  let removedApprovalsCount = 0;

  if (typeof window === 'undefined') {
    return {
      deletedTransactionDocIds,
      deletedApprovalDocIds,
      removedTransactionsCount,
      removedApprovalsCount,
      removedTransactionIds,
    };
  }

  // 1. Purge matching entries from bbl_transactions_v1 (RAM/localStorage + IndexedDB)
  try {
    const rawTrx = localStorage.getItem('bbl_transactions_v1');
    const parsedTrx = rawTrx ? JSON.parse(rawTrx) : [];
    if (Array.isArray(parsedTrx)) {
      const keptTrx: any[] = [];
      for (const t of parsedTrx) {
        if (!t || typeof t !== 'object') continue;
        const tid = normalizeReceiptAscii(t.id);
        const rNo = normalizeReceiptAscii(t.receiptNumber);
        const refType = String(t.referenceType || '').toUpperCase();
        const kindMatch =
          params.kind === 'ANY' ||
          (params.kind === 'MEMBER' && refType === 'MEMBER') ||
          (params.kind === 'PARTNER' && refType === 'PARTNER') ||
          !refType;

        const matchesTrxId = Boolean(tid && trxSet.has(tid));
        const matchesRcp = Boolean(rNo && rcpSet.has(rNo) && kindMatch);
        const matchesRcpInTrxId = Boolean(tid && rcpSet.has(tid) && kindMatch);
        const isReversedZeroLegacy =
          Boolean(rNo && rcpSet.has(rNo) && kindMatch) &&
          (t.approvalStatus === 'REJECTED' || String(t.transactionType || '').includes('[বাতিল]'));

        if (matchesTrxId || matchesRcp || matchesRcpInTrxId || isReversedZeroLegacy) {
          removedTransactionsCount++;
          if (tid) {
            removedTransactionIds.push(tid);
            deletedTransactionDocIds.push(sanitizeCloudDocId(tid, 'TRX'));
            trxSet.add(tid);
          }
          if (rNo && kindMatch) {
            rcpSet.add(rNo);
          }
        } else {
          keptTrx.push(t);
        }
      }

      if (removedTransactionsCount > 0) {
        if (deletedTransactionDocIds.length > 0) {
          markDocDeletedTombstones('transactions', deletedTransactionDocIds);
        }
        persistLedgerJsonLocalAndIdb('bbl_transactions_v1', keptTrx, { skipEmit: Boolean(params.skipEmit) });
        if (!params.skipEmit) {
          try {
            window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
          } catch {}
        }
      }
    }
  } catch {}

  // 2. Purge matching entries from bbl_approvals_v1
  try {
    const rawApp = localStorage.getItem('bbl_approvals_v1');
    const parsedApp = rawApp ? JSON.parse(rawApp) : [];
    if (Array.isArray(parsedApp)) {
      const keptApp: any[] = [];
      for (const a of parsedApp) {
        if (!a || typeof a !== 'object') continue;
        const aid = normalizeReceiptAscii(a.id);
        const aRef = normalizeReceiptAscii(a.referenceId);
        const aTrx = normalizeReceiptAscii(a.transactionId);
        const aRcp = normalizeReceiptAscii(a.receiptNumber || a.generatedReceiptNumber);
        const cat = String(a.category || '').toUpperCase();
        const kindMatch =
          params.kind === 'ANY' ||
          (params.kind === 'MEMBER' && !cat.includes('PARTNER')) ||
          (params.kind === 'PARTNER' && (cat.includes('PARTNER') || cat === 'CAPITAL' || cat === 'PROFIT'));

        const matchesId = Boolean(aid && (reqSet.has(aid) || trxSet.has(aid)));
        const matchesRef = Boolean(aRef && (reqSet.has(aRef) || refSet.has(aRef) || trxSet.has(aRef) || rcpSet.has(aRef)));
        const matchesTrx = Boolean(aTrx && trxSet.has(aTrx));
        const matchesRcp = Boolean(aRcp && rcpSet.has(aRcp) && kindMatch);

        if (matchesId || matchesRef || matchesTrx || matchesRcp) {
          removedApprovalsCount++;
          if (aid) {
            deletedApprovalDocIds.push(sanitizeCloudDocId(aid, 'APP'));
          }
        } else {
          keptApp.push(a);
        }
      }

      if (removedApprovalsCount > 0) {
        if (deletedApprovalDocIds.length > 0) {
          markDocDeletedTombstones('approvals', deletedApprovalDocIds);
        }
        localStorage.setItem('bbl_approvals_v1', JSON.stringify(keptApp));
        if (!params.skipEmit) {
          emitLocalStorageMutation('bbl_approvals_v1');
        }
      }
    }
  } catch {}

  return {
    deletedTransactionDocIds,
    deletedApprovalDocIds,
    removedTransactionsCount,
    removedApprovalsCount,
    removedTransactionIds,
  };
}
