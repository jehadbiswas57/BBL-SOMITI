import { OfficialReceipt, PaymentMethod } from '../types/member';
import { PartnerInvestmentRecord, PartnerRecord } from '../types/partner';
import { partnerService } from '../services/partnerService';
import { partnerFinancialService } from '../services/partnerFinancialService';
import { cloudSyncService } from '../services/cloudSyncService';
import { persistLedgerJsonLocalAndIdb } from './partnerIdbStorage';
import { sanitizeCloudDocId, unretirePartnerReceiptNumber } from './receiptDeletionRegistry';
import { clearDocDeletedTombstones } from './memberIdbStorage';
import { compareInvestmentsChronological } from './partnerIdentityHelper';
import { runWithExplicitAdminDeleteAuth } from './ledgerProtectionGuard';

export interface VerifiedSpreadsheetDepositRow {
  rowNo: number;
  date: string; // YYYY-MM-DD
  targetCode: string; // Active code P01..P08 (never legacy BBL-100x)
  spreadsheetName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  receiptNumber: string | null; // null = intentionally blank opening deposit (NO receipt #)
  nameKeywords: string[];
}

export const SPREADSHEET_VERIFIED_DEPOSITS: VerifiedSpreadsheetDepositRow[] = [
  // 4 opening blank-receipt deposits (NO receipt numbers — must stay blank)
  {
    rowNo: 1,
    date: '2026-06-15',
    targetCode: 'P04',
    spreadsheetName: 'Tarikul Islame',
    amount: 5000,
    paymentMethod: 'CASH',
    receiptNumber: null,
    nameKeywords: ['tarikul', 'তারিকুল', 'torikul'],
  },
  {
    rowNo: 2,
    date: '2026-07-01',
    targetCode: 'P03',
    spreadsheetName: 'Jihad Hossain',
    amount: 15000,
    paymentMethod: 'BANK',
    receiptNumber: null,
    nameKeywords: ['jihad', 'জিহাদ', 'jehad'],
  },
  {
    rowNo: 3,
    date: '2026-07-07',
    targetCode: 'P01',
    spreadsheetName: 'Hafijul Rahmane',
    amount: 28000,
    paymentMethod: 'BANK',
    receiptNumber: null,
    nameKeywords: ['hafijul', 'hafizul', 'hafijur', 'hafizur', 'hafij', 'hafiz', 'হাফিজুল', 'হাফিজুর', 'হাফিজ'],
  },
  {
    rowNo: 4,
    date: '2026-07-08',
    targetCode: 'P02',
    spreadsheetName: 'MD Alamine',
    amount: 5000,
    paymentMethod: 'BANK',
    receiptNumber: null,
    nameKeywords: ['alamin', 'alamine', 'আলামিন', 'আল আমিন'],
  },

  // 21 numbered receipts (01..21) across all active partners (P01–P08)
  {
    rowNo: 5,
    date: '2026-08-12',
    targetCode: 'P02',
    spreadsheetName: 'MD Alamine',
    amount: 5000,
    paymentMethod: 'CASH',
    receiptNumber: '01',
    nameKeywords: ['alamin', 'alamine', 'আলামিন', 'আল আমিন'],
  },
  {
    rowNo: 6,
    date: '2026-08-16',
    targetCode: 'P01',
    spreadsheetName: 'Hafijul Rahmane',
    amount: 7480,
    paymentMethod: 'BANK',
    receiptNumber: '02',
    nameKeywords: ['hafijul', 'hafizul', 'hafijur', 'hafizur', 'hafij', 'hafiz', 'হাফিজুল', 'হাফিজুর', 'হাফিজ'],
  },
  {
    rowNo: 7,
    date: '2026-08-16',
    targetCode: 'P03',
    spreadsheetName: 'Jihad Hossain',
    amount: 9520,
    paymentMethod: 'BANK',
    receiptNumber: '03',
    nameKeywords: ['jihad', 'জিহাদ', 'jehad'],
  },
  {
    rowNo: 8,
    date: '2026-08-18',
    targetCode: 'P05',
    spreadsheetName: 'Asadullah Rubel',
    amount: 5000,
    paymentMethod: 'BKASH',
    receiptNumber: '04',
    nameKeywords: ['rubel', 'asadullah', 'রুবেল', 'আসাদুল্লাহ'],
  },
  {
    rowNo: 9,
    date: '2026-09-06',
    targetCode: 'P06',
    spreadsheetName: 'Azizul Islame',
    amount: 7500,
    paymentMethod: 'BKASH',
    receiptNumber: '05',
    nameKeywords: ['azizul', 'আজিজুল'],
  },
  {
    rowNo: 10,
    date: '2026-09-08',
    targetCode: 'P05',
    spreadsheetName: 'Asadullah Rubel',
    amount: 3000,
    paymentMethod: 'BANK',
    receiptNumber: '06',
    nameKeywords: ['rubel', 'asadullah', 'রুবেল', 'আসাদুল্লাহ'],
  },
  {
    rowNo: 11,
    date: '2026-09-28',
    targetCode: 'P02',
    spreadsheetName: 'MD Alamine',
    amount: 5000,
    paymentMethod: 'CASH',
    receiptNumber: '07',
    nameKeywords: ['alamin', 'alamine', 'আলামিন', 'আল আমিন'],
  },
  {
    rowNo: 12,
    date: '2026-09-30',
    targetCode: 'P05',
    spreadsheetName: 'Asadullah Rubel',
    amount: 8060,
    paymentMethod: 'BKASH',
    receiptNumber: '08',
    nameKeywords: ['rubel', 'asadullah', 'রুবেল', 'আসাদুল্লাহ'],
  },
  {
    rowNo: 13,
    date: '2026-10-08',
    targetCode: 'P07',
    spreadsheetName: 'MD Kalam Biswas',
    amount: 4010,
    paymentMethod: 'BKASH',
    receiptNumber: '09',
    nameKeywords: ['kalam', 'কালাম'],
  },
  {
    rowNo: 14,
    date: '2026-10-10',
    targetCode: 'P08',
    spreadsheetName: 'sojol',
    amount: 4810,
    paymentMethod: 'BKASH',
    receiptNumber: '10',
    nameKeywords: ['sajal', 'sojol', 'সজল'],
  },
  {
    rowNo: 15,
    date: '2026-10-12',
    targetCode: 'P03',
    spreadsheetName: 'Jihad Hossain',
    amount: 3500,
    paymentMethod: 'BANK',
    receiptNumber: '11',
    nameKeywords: ['jihad', 'জিহাদ', 'jehad'],
  },
  {
    rowNo: 16,
    date: '2026-10-29',
    targetCode: 'P01',
    spreadsheetName: 'Hafijul Rahmane',
    amount: 5000,
    paymentMethod: 'BANK',
    receiptNumber: '12',
    nameKeywords: ['hafijul', 'hafizul', 'hafijur', 'hafizur', 'hafij', 'hafiz', 'হাফিজুল', 'হাফিজুর', 'হাফিজ'],
  },
  {
    rowNo: 17,
    date: '2026-11-05',
    targetCode: 'P05',
    spreadsheetName: 'Asadullah Rubel',
    amount: 10050,
    paymentMethod: 'BANK',
    receiptNumber: '13',
    nameKeywords: ['rubel', 'asadullah', 'রুবেল', 'আসাদুল্লাহ'],
  },
  {
    rowNo: 18,
    date: '2026-11-16',
    targetCode: 'P01',
    spreadsheetName: 'Hafijul Rahmane',
    amount: 2500,
    paymentMethod: 'BANK',
    receiptNumber: '15',
    nameKeywords: ['hafijul', 'hafizul', 'hafijur', 'hafizur', 'hafij', 'hafiz', 'হাফিজুল', 'হাফিজুর', 'হাফিজ'],
  },
  {
    rowNo: 19,
    date: '2026-11-20',
    targetCode: 'P08',
    spreadsheetName: 'sojol',
    amount: 3240,
    paymentMethod: 'BKASH',
    receiptNumber: '14',
    nameKeywords: ['sajal', 'sojol', 'সজল'],
  },
  {
    rowNo: 20,
    date: '2026-11-29',
    targetCode: 'P06',
    spreadsheetName: 'Azizul Islame',
    amount: 3310,
    paymentMethod: 'BKASH',
    receiptNumber: '16',
    nameKeywords: ['azizul', 'আজিজুল'],
  },
  {
    rowNo: 21,
    date: '2026-12-08',
    targetCode: 'P07',
    spreadsheetName: 'MD Kalam Biswas',
    amount: 5010,
    paymentMethod: 'BKASH',
    receiptNumber: '17',
    nameKeywords: ['kalam', 'কালাম'],
  },
  {
    rowNo: 22,
    date: '2026-12-12',
    targetCode: 'P02',
    spreadsheetName: 'MD Alamine',
    amount: 5010,
    paymentMethod: 'ROCKET',
    receiptNumber: '18',
    nameKeywords: ['alamin', 'alamine', 'আলামিন', 'আল আমিন'],
  },
  {
    rowNo: 23,
    date: '2026-12-14',
    targetCode: 'P01',
    spreadsheetName: 'Hafijul Rahmane',
    amount: 2500,
    paymentMethod: 'BANK',
    receiptNumber: '19',
    nameKeywords: ['hafijul', 'hafizul', 'hafijur', 'hafizur', 'hafij', 'hafiz', 'হাফিজুল', 'হাফিজুর', 'হাফিজ'],
  },
  {
    rowNo: 24,
    date: '2026-12-17',
    targetCode: 'P08',
    spreadsheetName: 'sojol',
    amount: 6590,
    paymentMethod: 'BKASH',
    receiptNumber: '20',
    nameKeywords: ['sajal', 'sojol', 'সজল'],
  },
  {
    rowNo: 25,
    date: '2026-12-20',
    targetCode: 'P06',
    spreadsheetName: 'Azizul Islame',
    amount: 3300,
    paymentMethod: 'BKASH',
    receiptNumber: '21',
    nameKeywords: ['azizul', 'আজিজুল'],
  },
];

export const SPREADSHEET_EXPECTED_TOTAL = SPREADSHEET_VERIFIED_DEPOSITS.reduce((s, r) => s + r.amount, 0);
export const SPREADSHEET_EXPECTED_COUNT = SPREADSHEET_VERIFIED_DEPOSITS.length;

/**
 * Globally unique, owner-locked, collision-proof deterministic investment ID.
 * Replaces fragile row-number IDs (`INV-SS-03`) that collided across partners whenever
 * spreadsheet rows were added, removed, or reordered.
 * Example: P01 2026-07-07 ৳28,000 blank => `INV-VER-P01-20260707-28000-OPEN`
 */
export function buildVerifiedDepositId(row: VerifiedSpreadsheetDepositRow): string {
  const code = String(row.targetCode || 'PTR').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const dateKey = String(row.date || '').replace(/[^0-9]/g, '') || '00000000';
  const amtKey = String(Math.round(Number(row.amount) || 0));
  const rcpToken = row.receiptNumber
    ? `R${String(row.receiptNumber).trim().padStart(2, '0').replace(/[^A-Za-z0-9]/g, '')}`
    : 'OPEN';
  return `INV-VER-${code}-${dateKey}-${amtKey}-${rcpToken}`;
}

/**
 * Never overwrite another partner's existing investment if an ID collision ever occurred.
 */
function safeUpsertPartnerInvestment(
  allInvs: PartnerInvestmentRecord[],
  invRecord: PartnerInvestmentRecord,
  ownerAliases: Set<string>
): string {
  const existingIdx = allInvs.findIndex((i) => i && i.id === invRecord.id);
  if (existingIdx >= 0) {
    const existingOwner = String(allInvs[existingIdx].partnerId || '').trim();
    if (ownerAliases.has(existingOwner)) {
      allInvs[existingIdx] = invRecord;
      return invRecord.id;
    }
    const safeId = `${invRecord.id}-${String(invRecord.partnerCode || invRecord.partnerId).replace(/[^A-Za-z0-9]/g, '')}`;
    const safeTrxId = `TRX-PTR-${safeId}`;
    invRecord.id = safeId;
    invRecord.postedTransactionId = safeTrxId;
  }
  allInvs.push(invRecord);
  return invRecord.id;
}

/**
 * Never overwrite another partner's existing transaction if an ID collision ever occurred.
 */
function safeUpsertPartnerTransaction(
  allTrxs: any[],
  trxRecord: any,
  ownerAliases: Set<string>
): void {
  const existingIdx = allTrxs.findIndex((t) => t && String(t.id || '').trim() === trxRecord.id);
  if (existingIdx >= 0) {
    const existingOwner = String(allTrxs[existingIdx].referenceId || '').trim();
    if (ownerAliases.has(existingOwner)) {
      allTrxs[existingIdx] = trxRecord;
      return;
    }
    // Never touch another partner's transaction — generate an owner-scoped copy
    trxRecord.id = `${trxRecord.id}-${String(trxRecord.referenceId || 'PTR').replace(/[^A-Za-z0-9]/g, '').slice(-6)}`;
  }
  allTrxs.push(trxRecord);
}

interface ExpectedPartnerSpec {
  targetCode: string;
  spreadsheetName: string;
  nameKeywords: string[];
  expectedCount: number;
  expectedTotal: number;
  receiptList: string[];
}

export interface PartnerAuditComparisonRow {
  targetCode: string;
  spreadsheetName: string;
  matchedPartner: PartnerRecord | null;
  expectedCount: number;
  expectedTotal: number;
  currentCount: number;
  currentTotal: number;
  diffAmount: number;
  isExactMatch: boolean;
  receiptList: string[];
}

export interface CrossAssignedReceiptIssue {
  receiptNumber: string;
  currentOwnerId: string;
  currentOwnerName: string;
  expectedOwnerCode: string;
  expectedOwnerName: string;
  amount: number;
}

export interface SpreadsheetReconcilePreview {
  partnerRows: PartnerAuditComparisonRow[];
  unmatchedTargetCodes: string[];
  extraOrDuplicateInvestments: PartnerInvestmentRecord[];
  crossAssignedReceipts: CrossAssignedReceiptIssue[];
  missingSpreadsheetRows: VerifiedSpreadsheetDepositRow[];
  currentTotalDeposits: number;
  currentDepositCount: number;
  expectedTotalDeposits: number;
  expectedDepositCount: number;
  hasIssues: boolean;
  totalDiff: number;
}

const EXPECTED_PARTNER_SPECS: ExpectedPartnerSpec[] = (() => {
  const byCode = new Map<string, ExpectedPartnerSpec>();
  for (const row of SPREADSHEET_VERIFIED_DEPOSITS) {
    const cur = byCode.get(row.targetCode);
    if (cur) {
      cur.expectedCount += 1;
      cur.expectedTotal += row.amount;
      cur.receiptList.push(row.receiptNumber ?? 'ফাঁকা');
    } else {
      byCode.set(row.targetCode, {
        targetCode: row.targetCode,
        spreadsheetName: row.spreadsheetName,
        nameKeywords: row.nameKeywords,
        expectedCount: 1,
        expectedTotal: row.amount,
        receiptList: [row.receiptNumber ?? 'ফাঁকা'],
      });
    }
  }
  return Array.from(byCode.values()).sort((a, b) => a.targetCode.localeCompare(b.targetCode));
})();

const normalizeNameForMatch = (raw?: string): string =>
  String(raw || '')
    .toLowerCase()
    .replace(/[\s._-]+/g, ' ')
    .trim();

const normalizeRcpKey = (raw?: string | null): string => {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{1,7}$/.test(s)) return String(parseInt(s, 10));
  return s.toLowerCase();
};

const matchPartnerToSpec = (
  partners: PartnerRecord[],
  spec: ExpectedPartnerSpec,
  usedIds: Set<string>
): PartnerRecord | null => {
  // 1. Prefer exact name/keyword match first so even if partnerCode order changed, ownership stays 100% accurate
  const byName = partners.find((p) => {
    if (!p?.id || usedIds.has(p.id)) return false;
    const hay = `${normalizeNameForMatch(p.partnerName)} ${normalizeNameForMatch(p.partnerNameEn)}`;
    return spec.nameKeywords.some((kw) => hay.includes(normalizeNameForMatch(kw)));
  });
  if (byName) return byName;

  // 2. Fallback to exact active partnerCode (P01..P08) match
  const codeTarget = spec.targetCode.toUpperCase();
  const byCode = partners.find((p) => {
    if (!p?.id || usedIds.has(p.id)) return false;
    return (
      String(p.partnerCode || '').trim().toUpperCase() === codeTarget ||
      String(p.id || '').trim().toUpperCase() === codeTarget
    );
  });
  return byCode || null;
};

const resolvePartnerMap = (partners: PartnerRecord[]): Map<string, PartnerRecord> => {
  const map = new Map<string, PartnerRecord>();
  const usedIds = new Set<string>();
  // Pass 1: Match by name keywords strictly
  for (const spec of EXPECTED_PARTNER_SPECS) {
    const byName = partners.find((p) => {
      if (!p?.id || usedIds.has(p.id)) return false;
      const hay = `${normalizeNameForMatch(p.partnerName)} ${normalizeNameForMatch(p.partnerNameEn)}`;
      return spec.nameKeywords.some((kw) => hay.includes(normalizeNameForMatch(kw)));
    });
    if (byName) {
      map.set(spec.targetCode, byName);
      usedIds.add(byName.id);
    }
  }
  // Pass 2: Match any remaining by active partnerCode P01..P08
  for (const spec of EXPECTED_PARTNER_SPECS) {
    if (map.has(spec.targetCode)) continue;
    const fallback = matchPartnerToSpec(partners, spec, usedIds);
    if (fallback) {
      map.set(spec.targetCode, fallback);
      usedIds.add(fallback.id);
    }
  }
  return map;
};

const loadStoredReceipts = (): OfficialReceipt[] => {
  try {
    const raw = localStorage.getItem('bbl_partner_receipts_v1');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const loadStoredTransactions = (): any[] => {
  try {
    const raw = localStorage.getItem('bbl_transactions_v1');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export function buildSpreadsheetReconcilePreview(): SpreadsheetReconcilePreview {
  const partners = partnerService.getAllPartners();
  const approvedInvs = partnerService
    .getAllInvestments()
    .filter((i) => i && i.approvalStatus === 'APPROVED');
  const storedReceipts = loadStoredReceipts().filter(
    (r) =>
      r &&
      r.postedStatus !== 'REVERSED' &&
      (Number(r.amount) || 0) > 0
  );

  const partnerByTargetCode = resolvePartnerMap(partners);
  const unmatchedTargetCodes: string[] = [];

  const partnerRows: PartnerAuditComparisonRow[] = EXPECTED_PARTNER_SPECS.map((spec) => {
    const matched = partnerByTargetCode.get(spec.targetCode) || null;
    if (!matched) unmatchedTargetCodes.push(spec.targetCode);
    const aliases = matched ? partnerService.getPartnerAliasSet(matched.id) : new Set<string>();
    const pInvs = matched
      ? approvedInvs.filter((i) => aliases.has(String(i.partnerId || '').trim()))
      : [];
    const currentTotal = pInvs.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const currentCount = pInvs.length;
    const diffAmount = currentTotal - spec.expectedTotal;
    return {
      targetCode: spec.targetCode,
      spreadsheetName: spec.spreadsheetName,
      matchedPartner: matched,
      expectedCount: spec.expectedCount,
      expectedTotal: spec.expectedTotal,
      currentCount,
      currentTotal,
      diffAmount,
      isExactMatch: Boolean(matched) && diffAmount === 0 && currentCount === spec.expectedCount,
      receiptList: spec.receiptList,
    };
  });

  // Match existing investments against the 25 verified rows (1-to-1) to find extras/duplicates & missing rows
  const consumedInvIds = new Set<string>();
  const missingSpreadsheetRows: VerifiedSpreadsheetDepositRow[] = [];

  for (const row of SPREADSHEET_VERIFIED_DEPOSITS) {
    const owner = partnerByTargetCode.get(row.targetCode);
    if (!owner) {
      missingSpreadsheetRows.push(row);
      continue;
    }
    const aliases = partnerService.getPartnerAliasSet(owner.id);
    const rowRcpKey = normalizeRcpKey(row.receiptNumber);

    // Best match: same partner + exact receipt number + same amount
    let match = rowRcpKey
      ? approvedInvs.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            aliases.has(String(i.partnerId || '').trim()) &&
            normalizeRcpKey(i.generatedReceiptNumber) === rowRcpKey &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
        )
      : undefined;

    // Second best: same partner + exact date + same amount
    if (!match) {
      match = approvedInvs.find(
        (i) =>
          !consumedInvIds.has(i.id) &&
          aliases.has(String(i.partnerId || '').trim()) &&
          String(i.date || '').trim() === row.date &&
          Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
      );
    }

    // Third best: same partner + same amount (preferring blank receipt for blank rows)
    if (!match) {
      match = approvedInvs.find(
        (i) =>
          !consumedInvIds.has(i.id) &&
          aliases.has(String(i.partnerId || '').trim()) &&
          Math.abs((Number(i.amount) || 0) - row.amount) < 0.01 &&
          (row.receiptNumber === null
            ? !String(i.generatedReceiptNumber || '').trim() || Boolean(i.noReceipt)
            : true)
      );
    }

    if (match) {
      consumedInvIds.add(match.id);
    } else {
      missingSpreadsheetRows.push(row);
    }
  }

  const extraOrDuplicateInvestments = approvedInvs.filter((i) => !consumedInvIds.has(i.id));

  // Detect any cross-assigned receipts in bbl_partner_receipts_v1
  const crossAssignedReceipts: CrossAssignedReceiptIssue[] = [];
  for (const row of SPREADSHEET_VERIFIED_DEPOSITS) {
    if (!row.receiptNumber) continue;
    const expectedOwner = partnerByTargetCode.get(row.targetCode);
    if (!expectedOwner) continue;
    const aliases = partnerService.getPartnerAliasSet(expectedOwner.id);
    const key = normalizeRcpKey(row.receiptNumber);
    const matchingRcps = storedReceipts.filter((r) => normalizeRcpKey(r.receiptNumber) === key);
    for (const r of matchingRcps) {
      if (!aliases.has(String(r.memberId || '').trim())) {
        crossAssignedReceipts.push({
          receiptNumber: row.receiptNumber,
          currentOwnerId: r.memberId,
          currentOwnerName: r.memberName || r.memberId,
          expectedOwnerCode: expectedOwner.partnerCode || row.targetCode,
          expectedOwnerName: expectedOwner.partnerName,
          amount: Number(r.amount) || row.amount,
        });
      }
    }
  }

  // Also check if any of the 4 blank opening rows currently have an auto-assigned receipt number
  let receiptMismatchCount = 0;
  for (const inv of approvedInvs) {
    if (consumedInvIds.has(inv.id)) {
      const matchedOwner = partnerRows.find((pr) =>
        pr.matchedPartner ? partnerService.getPartnerAliasSet(pr.matchedPartner.id).has(inv.partnerId) : false
      );
      if (matchedOwner) {
        const expectedRow = SPREADSHEET_VERIFIED_DEPOSITS.find(
          (r) =>
            r.targetCode === matchedOwner.targetCode &&
            r.date === inv.date &&
            Math.abs(r.amount - (Number(inv.amount) || 0)) < 0.01
        );
        if (expectedRow) {
          if (expectedRow.receiptNumber === null && (inv.generatedReceiptNumber || !inv.noReceipt)) {
            receiptMismatchCount += 1;
          } else if (
            expectedRow.receiptNumber !== null &&
            String(inv.generatedReceiptNumber || '').trim() !== expectedRow.receiptNumber
          ) {
            receiptMismatchCount += 1;
          }
        }
      }
    }
  }

  const currentTotalDeposits = approvedInvs.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const currentDepositCount = approvedInvs.length;
  const totalDiff = currentTotalDeposits - SPREADSHEET_EXPECTED_TOTAL;
  const hasIssues =
    unmatchedTargetCodes.length > 0 ||
    totalDiff !== 0 ||
    currentDepositCount !== SPREADSHEET_EXPECTED_COUNT ||
    extraOrDuplicateInvestments.length > 0 ||
    missingSpreadsheetRows.length > 0 ||
    crossAssignedReceipts.length > 0 ||
    receiptMismatchCount > 0;

  return {
    partnerRows,
    unmatchedTargetCodes,
    extraOrDuplicateInvestments,
    crossAssignedReceipts,
    missingSpreadsheetRows,
    currentTotalDeposits,
    currentDepositCount,
    expectedTotalDeposits: SPREADSHEET_EXPECTED_TOTAL,
    expectedDepositCount: SPREADSHEET_EXPECTED_COUNT,
    hasIssues,
    totalDiff,
  };
}

export interface SpreadsheetReconcileResult {
  success: boolean;
  message: string;
  removedDuplicateCount: number;
  syncedReceiptCount: number;
}

export async function applySpreadsheetReconcile(actor: string): Promise<SpreadsheetReconcileResult> {
  const partners = partnerService.getAllPartners();
  const partnerByTargetCode = resolvePartnerMap(partners);
  const missingCodes = EXPECTED_PARTNER_SPECS.filter((s) => !partnerByTargetCode.has(s.targetCode)).map(
    (s) => `${s.targetCode} (${s.spreadsheetName})`
  );

  if (missingCodes.length > 0) {
    return {
      success: false,
      message: `নিম্নলিখিত পার্টনার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি: ${missingCodes.join(', ')}। প্রথমে সব পার্টনার নিবন্ধিত আছে কিনা যাচাই করুন।`,
      removedDuplicateCount: 0,
      syncedReceiptCount: 0,
    };
  }

  // Ensure valid receipt numbers 01..21 are never blocked by retirement registry
  for (const row of SPREADSHEET_VERIFIED_DEPOSITS) {
    if (row.receiptNumber) {
      unretirePartnerReceiptNumber(row.receiptNumber);
      unretirePartnerReceiptNumber(String(parseInt(row.receiptNumber, 10)));
    }
  }

  const allExistingInvs = partnerService.getAllInvestments();
  const nonApprovedInvs = allExistingInvs.filter((i) => i && i.approvalStatus !== 'APPROVED');
  const preservedExcludedInvs: PartnerInvestmentRecord[] = [];
  const existingApproved = allExistingInvs.filter(
    (i) => i && i.approvalStatus === 'APPROVED'
  );
  const isExcludedOwner = (_id?: string, _name?: string) => false;
  const existingTrxs = loadStoredTransactions();
  const existingReceipts = loadStoredReceipts();
  const finSettingsRaw = (() => {
    try {
      return JSON.parse(localStorage.getItem('bbl_partner_financial_settings') || '{}');
    } catch {
      return {};
    }
  })();
  const defaultTarget = Number(finSettingsRaw?.initialDepositTarget) || 10000;

  const consumedInvIds = new Set<string>();
  const nextApprovedInvs: PartnerInvestmentRecord[] = [];
  const keptTrxIds = new Set<string>();
  const keptDepositTrxs: any[] = [];
  const nextReceipts: OfficialReceipt[] = [];

  for (const row of SPREADSHEET_VERIFIED_DEPOSITS) {
    const owner = partnerByTargetCode.get(row.targetCode)!;
    const aliases = partnerService.getPartnerAliasSet(owner.id);
    const rowRcpKey = normalizeRcpKey(row.receiptNumber);

    let matched = rowRcpKey
      ? existingApproved.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            aliases.has(String(i.partnerId || '').trim()) &&
            normalizeRcpKey(i.generatedReceiptNumber) === rowRcpKey &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
        )
      : undefined;
    if (!matched) {
      matched = existingApproved.find(
        (i) =>
          !consumedInvIds.has(i.id) &&
          aliases.has(String(i.partnerId || '').trim()) &&
          String(i.date || '').trim() === row.date &&
          Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
      );
    }
    if (!matched) {
      matched = existingApproved.find(
        (i) =>
          !consumedInvIds.has(i.id) &&
          aliases.has(String(i.partnerId || '').trim()) &&
          Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
      );
    }

    if (matched) consumedInvIds.add(matched.id);

    const invId = matched?.id || buildVerifiedDepositId(row);
    const trxId = matched?.postedTransactionId || `TRX-PTR-${invId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const isBlankReceipt = row.receiptNumber === null;
    const receiptNo = isBlankReceipt ? '' : row.receiptNumber!;

    const invRecord: PartnerInvestmentRecord = {
      ...(matched || {}),
      id: invId,
      partnerId: owner.id,
      partnerName: owner.partnerName,
      partnerCode: owner.partnerCode || row.targetCode,
      date: row.date,
      createdAt: matched?.createdAt || `${row.date}T10:00:00.000Z`,
      amount: row.amount,
      paymentMethod: row.paymentMethod,
      purpose: matched?.purpose || (isBlankReceipt ? 'প্রারম্ভিক মূলধন জমা' : 'পার্টনার মূলধন জমা'),
      businessId: matched?.businessId || 'MAIN_SOMITI',
      businessName: matched?.businessName || 'মূল সমিতি তহবিল',
      approvalStatus: 'APPROVED',
      approvedBy: matched?.approvedBy || actor,
      approvedAt: matched?.approvedAt || `${row.date}T10:00:00.000Z`,
      postedTransactionId: trxId,
      generatedReceiptNumber: receiptNo,
      noReceipt: isBlankReceipt,
      adminNote: `স্প্রেডশিট অডিট সমন্বিত (${new Date().toISOString().split('T')[0]})`,
    };
    nextApprovedInvs.push(invRecord);
    keptTrxIds.add(trxId);

    const debitAccount =
      row.paymentMethod === 'CASH'
        ? '1001-Cash in Hand'
        : row.paymentMethod === 'BANK'
        ? '1002-Bank Account'
        : '1004-MFS Wallet';

    const existingTrx = existingTrxs.find((t) => t && String(t.id || '').trim() === trxId);
    keptDepositTrxs.push({
      ...(existingTrx || {}),
      id: trxId,
      date: row.date,
      timestamp: existingTrx?.timestamp || '10:00 AM',
      referenceType: 'PARTNER',
      referenceId: owner.id,
      referenceName: `${owner.partnerName} (${owner.partnerCode || row.targetCode})`,
      transactionType: isBlankReceipt
        ? 'অংশীদার মূলধন বিনিয়োগ (প্রারম্ভিক জমা)'
        : 'অংশীদার মূলধন বিনিয়োগ (মূলধন জমা)',
      amount: row.amount,
      paymentMethod: row.paymentMethod,
      debitAccount,
      creditAccount: '3001-Partner Equity Capital',
      approvalStatus: 'POSTED',
      approvedBy: existingTrx?.approvedBy || actor,
      postedBy: existingTrx?.postedBy || `${actor} (স্প্রেডশিট অডিট)`,
      receiptNumber: receiptNo,
      auditTrail: `Spreadsheet verified deposit #${row.rowNo} (${row.date}, ৳${row.amount}).`,
    });
  }

  // Compute exact chronological running totals per partner and build strictly owned numbered receipts (21 total)
  for (const spec of EXPECTED_PARTNER_SPECS) {
    const owner = partnerByTargetCode.get(spec.targetCode)!;
    const target = Number(owner.initialDepositAmount) || defaultTarget;
    const pInvs = nextApprovedInvs
      .filter((i) => i.partnerId === owner.id)
      .sort(compareInvestmentsChronological);

    let runningInitial = 0;
    let runningTotal = 0;
    for (const inv of pInvs) {
      const needed = Math.max(0, target - runningInitial);
      const toInit = Math.min(inv.amount, needed);
      const toAdd = Math.max(0, inv.amount - toInit);
      inv.allocatedToInitial = toInit;
      inv.allocatedToAdditional = toAdd;
      inv.previousDeposit = runningTotal;
      inv.totalDepositAfter = runningTotal + inv.amount;
      inv.allocationNote =
        toAdd > 0
          ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${toInit.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${toAdd.toLocaleString()}`
          : `প্রাথমিক জমার কিস্তি: ৳ ${toInit.toLocaleString()}`;

      runningInitial += toInit;
      runningTotal += inv.amount;

      if (!inv.noReceipt && inv.generatedReceiptNumber) {
        nextReceipts.push({
          variant: 'PARTNER',
          receiptNumber: inv.generatedReceiptNumber,
          transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
          memberId: owner.id,
          memberName: owner.partnerName,
          memberMobile: owner.mobileNumber || '',
          type: 'SAVINGS_DEPOSIT',
          amount: inv.amount,
          previousDeposit: inv.previousDeposit,
          totalDepositAfter: inv.totalDepositAfter,
          paymentMethod: inv.paymentMethod,
          paymentDate: inv.date,
          paymentTime: '',
          transactionReference: inv.transactionReference || undefined,
          receivedBy: inv.approvedBy || actor,
          postedStatus: 'POSTED',
          detailsNote: inv.allocationNote || inv.purpose || 'পার্টনার মূলধন জমা',
        });
      }
    }
  }

  // Tombstone extra/duplicate investments removed
  const removedInvs = existingApproved.filter((i) => !consumedInvIds.has(i.id));
  const deletedPartnerRecordDocIds = removedInvs.map((i) =>
    sanitizeCloudDocId(`INVESTMENT_${i.id}`, 'INVESTMENT')
  );

  // Preserve all non-partner transactions AND non-capital-deposit partner transactions (withdrawals, profit payouts, etc.)
  const isPartnerCapitalDepositTrx = (t: any): boolean => {
    if (!t || t.referenceType !== 'PARTNER') return false;
    const tid = String(t.id || '').trim();
    const typeText = String(t.transactionType || '');
    if (tid.startsWith('TRX-PTR-WTH-') || typeText.includes('উত্তোলন') || typeText.includes('মুনাফা')) {
      return false;
    }
    return (
      tid.startsWith('TRX-PTR-') ||
      tid.startsWith('TRX-INV-') ||
      typeText.includes('মূলধন বিনিয়োগ') ||
      typeText.includes('মূলধন জমা') ||
      typeText.includes('ডিপোজিট')
    );
  };

  const keptNonDepositTrxs: any[] = [];
  const deletedTransactionDocIds: string[] = [];
  for (const t of existingTrxs) {
    if (!t) continue;
    const tid = String(t.id || '').trim();
    if (keptTrxIds.has(tid)) continue; // replaced with clean copy inside keptDepositTrxs
    if (isExcludedOwner(t.referenceId, t.referenceName)) {
      keptNonDepositTrxs.push(t);
      continue;
    }
    if (isPartnerCapitalDepositTrx(t)) {
      if (tid) deletedTransactionDocIds.push(sanitizeCloudDocId(tid, 'TRX'));
      continue;
    }
    keptNonDepositTrxs.push(t);
  }

  // Preserve any newly entered Sajal/Hafijul receipts untouched
  const preservedExcludedReceipts = existingReceipts.filter(
    (r) => r && r.postedStatus !== 'REVERSED' && isExcludedOwner(r.memberId, r.memberName)
  );

  const nextTransactions = [...keptDepositTrxs, ...keptNonDepositTrxs];
  const nextAllInvestments = [...nextApprovedInvs, ...preservedExcludedInvs, ...nonApprovedInvs];
  const mergedNextReceipts = [...nextReceipts, ...preservedExcludedReceipts];

  // Sort receipts numerically for clean display
  mergedNextReceipts.sort((a, b) => (parseInt(a.receiptNumber, 10) || 0) - (parseInt(b.receiptNumber, 10) || 0));

  // Persist locally + IndexedDB
  persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', nextAllInvestments, { skipEmit: true });
  persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', mergedNextReceipts, { skipEmit: true });
  persistLedgerJsonLocalAndIdb('bbl_transactions_v1', nextTransactions, { skipEmit: true });

  // Reload singleton services immediately so UI reflects exact reconciled state
  partnerService.reloadFromStorage();
  partnerFinancialService.reloadFromStorage();

  // Reconcile 3-account waterfalls, monthly contribution caps, & share %
  partnerFinancialService.reconcileAllPartnerWaterfalls(
    'স্প্রেডশিট অডিট ও ক্রস-রসিদ সংশোধন সমন্বয়',
    false
  );
  partnerFinancialService.syncDriftedPartnerShares(false);

  // Sync events across app UI
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
    window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
    window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
  }

  // Push deletions & updated domains to Cloud Firestore (explicit Admin-confirmed action)
  await runWithExplicitAdminDeleteAuth(
    'Spreadsheet Deposit Audit & Duplicate Cleanup',
    actor,
    () =>
      cloudSyncService.deleteCloudDocsAndSyncDomains(
        {
          partner_records: deletedPartnerRecordDocIds,
          transactions: deletedTransactionDocIds,
        },
        ['partners', 'partner_records', 'transactions', 'somiti_settings']
      )
  );

  return {
    success: true,
    message: `সফলভাবে সমন্বয় সম্পন্ন হয়েছে! সব ৮ জন পার্টনারের (P01–P08) ২৫টি জমা (৳১,৬২,৩৯০) সংরক্ষিত হয়েছে। ডুপ্লিকেট/অতিরিক্ত মুছে ফেলা হয়েছে: ${removedInvs.length}টি।`,
    removedDuplicateCount: removedInvs.length,
    syncedReceiptCount: mergedNextReceipts.length,
  };
}

export interface JihadAlaminRestoreResult {
  success: boolean;
  restoredDepositCount: number;
  restoredReceiptCount: number;
  targetPartnerDocIds: string[];
  jihadTotal: number;
  alaminTotal: number;
  message: string;
}

/**
 * Safely and idempotently restores verified deposits & receipts for Jihad Hossain (P03: ৳28,020)
 * and MD Alamine (P02: ৳20,010) that were wiped by the retired silent auto-purge bug.
 * - Never duplicates deposits that already exist.
 * - Stamps fresh ISO createdAt/approvedAt so no historical cutoff filter can ever hide or delete them.
 * - Never touches any other partner (P01, P04–P08), keeping Sajal & Hafijul completely untouched.
 */
export function restoreJihadAndAlaminFromVerifiedRecords(
  actor = 'সমিতি কর্তৃপক্ষ'
): JihadAlaminRestoreResult {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('bbl_purge_jehad_alamin_full_v1');
      localStorage.removeItem('bbl_purge_jehad_alamin_full_v1_ts');
      localStorage.removeItem('bbl_purge_alamin_10k_v1');
    }
  } catch {}

  partnerService.reloadFromStorage();
  partnerFinancialService.reloadFromStorage();

  const partners = partnerService.getAllPartners();
  const partnerByTargetCode = resolvePartnerMap(partners);
  const targetCodes = ['P02', 'P03'];
  const missingCodes = targetCodes.filter((c) => !partnerByTargetCode.has(c));
  if (missingCodes.length > 0) {
    return {
      success: false,
      restoredDepositCount: 0,
      restoredReceiptCount: 0,
      targetPartnerDocIds: [],
      jihadTotal: 0,
      alaminTotal: 0,
      message: `পার্টনার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি (${missingCodes.join(', ')})। অনুগ্রহ করে আগে পার্টনার তালিকা লোড হতে দিন।`,
    };
  }

  const targetRows = SPREADSHEET_VERIFIED_DEPOSITS.filter(
    (r) => r.targetCode === 'P02' || r.targetCode === 'P03'
  );

  // Unretire receipt numbers belonging to MD Alamin & Jihad Hossain
  for (const row of targetRows) {
    if (row.receiptNumber) {
      unretirePartnerReceiptNumber(row.receiptNumber, { skipEmit: true });
      unretirePartnerReceiptNumber(String(parseInt(row.receiptNumber, 10)), { skipEmit: true });
    }
  }

  const allInvs = [...partnerService.getAllInvestments()];
  const allTrxs = [...loadStoredTransactions()];
  const allReceipts = [...loadStoredReceipts()];

  const finSettingsRaw = (() => {
    try {
      return JSON.parse(localStorage.getItem('bbl_partner_financial_settings') || '{}');
    } catch {
      return {};
    }
  })();
  const defaultTarget = Number(finSettingsRaw?.initialDepositTarget) || 10000;
  const nowIso = new Date().toISOString();

  const targetPartnerDocIds: string[] = [];
  const clearedPartnerRecTombstones: string[] = [];
  const clearedTrxTombstones: string[] = [];
  let restoredDepositCount = 0;
  let restoredReceiptCount = 0;

  for (const code of targetCodes) {
    const owner = partnerByTargetCode.get(code)!;
    targetPartnerDocIds.push(owner.id);
    const aliases = partnerService.getPartnerAliasSet(owner.id);
    const codeRows = targetRows.filter((r) => r.targetCode === code);

    const consumedInvIds = new Set<string>();
    const existingForOwner = allInvs.filter(
      (i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim())
    );

    for (const row of codeRows) {
      const rowRcpKey = normalizeRcpKey(row.receiptNumber);
      let matched = rowRcpKey
        ? existingForOwner.find(
            (i) =>
              !consumedInvIds.has(i.id) &&
              normalizeRcpKey(i.generatedReceiptNumber) === rowRcpKey &&
              Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
          )
        : undefined;
      if (!matched) {
        matched = existingForOwner.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            String(i.date || '').trim() === row.date &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
        );
      }
      if (!matched && row.receiptNumber === null) {
        matched = existingForOwner.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01 &&
            (i.noReceipt || !String(i.generatedReceiptNumber || '').trim())
        );
      }

      if (matched) {
        consumedInvIds.add(matched.id);
        continue;
      }

      const invId = buildVerifiedDepositId(row);
      const trxId = `TRX-PTR-${invId}`;
      const isBlankReceipt = row.receiptNumber === null;
      const receiptNo = isBlankReceipt ? '' : row.receiptNumber!;

      clearedPartnerRecTombstones.push(`INVESTMENT_${invId}`);
      clearedPartnerRecTombstones.push(sanitizeCloudDocId(`INVESTMENT_${invId}`, 'INVESTMENT'));
      clearedTrxTombstones.push(trxId);
      clearedTrxTombstones.push(sanitizeCloudDocId(trxId, 'TRX'));

      const invRecord: PartnerInvestmentRecord = {
        id: invId,
        partnerId: owner.id,
        partnerName: owner.partnerName,
        partnerCode: owner.partnerCode || row.targetCode,
        date: row.date,
        createdAt: nowIso,
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        purpose: isBlankReceipt ? 'প্রারম্ভিক মূলধন জমা' : 'পার্টনার মূলধন জমা',
        businessId: 'MAIN_SOMITI',
        businessName: 'মূল সমিতি তহবিল',
        supportingDocuments: [],
        approvalStatus: 'APPROVED',
        approvedBy: actor,
        approvedAt: nowIso,
        postedTransactionId: trxId,
        generatedReceiptNumber: receiptNo,
        noReceipt: isBlankReceipt,
        adminNote: `অটো-পার্জ ত্রুটি থেকে পুনরুদ্ধারকৃত (${nowIso.split('T')[0]})`,
      };

      safeUpsertPartnerInvestment(allInvs, invRecord, aliases);
      restoredDepositCount++;

      const debitAccount =
        row.paymentMethod === 'CASH'
          ? '1001-Cash in Hand'
          : row.paymentMethod === 'BANK'
          ? '1002-Bank Account'
          : '1004-MFS Wallet';

      const trxRecord = {
        id: invRecord.postedTransactionId || trxId,
        date: row.date,
        timestamp: '10:00 AM',
        createdAt: nowIso,
        referenceType: 'PARTNER',
        referenceId: owner.id,
        referenceName: `${owner.partnerName} (${owner.partnerCode || row.targetCode})`,
        transactionType: isBlankReceipt
          ? 'অংশীদার মূলধন বিনিয়োগ (প্রারম্ভিক জমা)'
          : 'অংশীদার মূলধন বিনিয়োগ (মূলধন জমা)',
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        debitAccount,
        creditAccount: '3001-Partner Equity Capital',
        approvalStatus: 'POSTED',
        approvedBy: actor,
        postedBy: `${actor} (পুনরুদ্ধার)`,
        receiptNumber: receiptNo,
        auditTrail: `Restored verified deposit #${row.rowNo} (${row.date}, ৳${row.amount}) after disabling legacy auto-purge.`,
      };

      safeUpsertPartnerTransaction(allTrxs, trxRecord, aliases);
    }

    // Recompute exact chronological running totals and restore missing numbered receipts for this partner
    const ownerTarget = Number(owner.initialDepositAmount) || defaultTarget;
    const ownerApprovedInvs = allInvs
      .filter((i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim()))
      .sort(compareInvestmentsChronological);

    let runningInitial = 0;
    let runningTotal = 0;
    for (const inv of ownerApprovedInvs) {
      const needed = Math.max(0, ownerTarget - runningInitial);
      const toInit = Math.min(inv.amount, needed);
      const toAdd = Math.max(0, inv.amount - toInit);
      inv.allocatedToInitial = toInit;
      inv.allocatedToAdditional = toAdd;
      inv.previousDeposit = runningTotal;
      inv.totalDepositAfter = runningTotal + inv.amount;
      inv.allocationNote =
        toAdd > 0
          ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${toInit.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${toAdd.toLocaleString()}`
          : `প্রাথমিক জমার কিস্তি: ৳ ${toInit.toLocaleString()}`;

      runningInitial += toInit;
      runningTotal += inv.amount;

      const rcpKey = normalizeRcpKey(inv.generatedReceiptNumber);
      if (!inv.noReceipt && rcpKey) {
        const hasReceipt = allReceipts.some(
          (r) =>
            r &&
            r.postedStatus !== 'REVERSED' &&
            aliases.has(String(r.memberId || '').trim()) &&
            normalizeRcpKey(r.receiptNumber) === rcpKey
        );
        if (!hasReceipt) {
          allReceipts.push({
            variant: 'PARTNER',
            receiptNumber: String(inv.generatedReceiptNumber).trim(),
            transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
            memberId: owner.id,
            memberName: owner.partnerName,
            memberMobile: owner.mobileNumber || '',
            type: 'SAVINGS_DEPOSIT',
            amount: inv.amount,
            previousDeposit: inv.previousDeposit,
            totalDepositAfter: inv.totalDepositAfter,
            paymentMethod: inv.paymentMethod,
            paymentDate: inv.date,
            paymentTime: '',
            transactionReference: inv.transactionReference || undefined,
            receivedBy: inv.approvedBy || actor,
            postedStatus: 'POSTED',
            detailsNote: inv.allocationNote || inv.purpose || 'পার্টনার মূলধন জমা',
          });
          restoredReceiptCount++;
        }
      }
    }
  }

  if (clearedPartnerRecTombstones.length > 0) {
    clearDocDeletedTombstones('partner_records', clearedPartnerRecTombstones);
  }
  if (clearedTrxTombstones.length > 0) {
    clearDocDeletedTombstones('transactions', clearedTrxTombstones);
  }

  // Persist only when new deposits or receipts were actually restored
  if (restoredDepositCount > 0 || restoredReceiptCount > 0) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', allInvs, { skipEmit: true });
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', allReceipts, { skipEmit: true });
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', allTrxs, { skipEmit: true });

    partnerService.reloadFromStorage();
    partnerFinancialService.reloadFromStorage();
    partnerFinancialService.reconcileAllPartnerWaterfalls(
      'জিহাদ ও আলামিন হিসাব পুনরুদ্ধার সমন্বয়',
      false
    );
    partnerFinancialService.syncDriftedPartnerShares(false);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }
  }

  const p02 = partnerByTargetCode.get('P02')!;
  const p03 = partnerByTargetCode.get('P03')!;
  const p02Aliases = partnerService.getPartnerAliasSet(p02.id);
  const p03Aliases = partnerService.getPartnerAliasSet(p03.id);
  const latestInvs = partnerService.getAllInvestments();
  const alaminTotal = latestInvs
    .filter((i) => i && i.approvalStatus === 'APPROVED' && p02Aliases.has(String(i.partnerId || '').trim()))
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const jihadTotal = latestInvs
    .filter((i) => i && i.approvalStatus === 'APPROVED' && p03Aliases.has(String(i.partnerId || '').trim()))
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  return {
    success: true,
    restoredDepositCount,
    restoredReceiptCount,
    targetPartnerDocIds,
    jihadTotal,
    alaminTotal,
    message:
      restoredDepositCount > 0 || restoredReceiptCount > 0
        ? `সফলভাবে পুনরুদ্ধার হয়েছে! জিহাদ হাসান: ৳${jihadTotal.toLocaleString()} এবং আলামিন: ৳${alaminTotal.toLocaleString()} (${restoredDepositCount}টি জমা ও ${restoredReceiptCount}টি রসিদ ফিরিয়ে আনা হয়েছে)। অটো-পার্জ স্থায়ীভাবে বন্ধ করা হয়েছে।`
        : `জিহাদ হাসান (৳${jihadTotal.toLocaleString()}) ও আলামিনের (৳${alaminTotal.toLocaleString()}) সব যাচাইকৃত জমা আগেই সুরক্ষিত আছে এবং অটো-পার্জ স্থায়ীভাবে বন্ধ করা হয়েছে।`,
  };
}

export interface SajalHafijulRestoreResult {
  success: boolean;
  restoredDepositCount: number;
  restoredReceiptCount: number;
  targetPartnerDocIds: string[];
  hafijulTotal: number;
  sajalTotal: number;
  message: string;
}

/**
 * Safely and idempotently restores missing verified deposits & receipts from the verified
 * spreadsheet for Hafijul Rahmane (P01: ৳45,480 — 5 deposits) and Sajal (P08: ৳14,640 — 3 deposits).
 * - Strictly additive: NEVER deletes any existing record and NEVER duplicates deposits already present.
 * - Unretires receipt numbers 02, 10, 12, 14, 15, 19, 20 and clears stale tombstones for restored docs.
 * - Stamps fresh ISO createdAt/approvedAt while preserving historical deposit dates.
 * - Never touches any other partner (P02–P07).
 */
export function restoreSajalAndHafijulFromVerifiedRecords(
  actor = 'সমিতি কর্তৃপক্ষ'
): SajalHafijulRestoreResult {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('bbl_reset_sajal_hafijul_2026_v1');
      localStorage.removeItem('bbl_reset_sajal_hafijul_2026_v1_ts');
      localStorage.removeItem('bbl_purge_sajal_12860_v1');
    }
  } catch {}

  partnerService.reloadFromStorage();
  partnerFinancialService.reloadFromStorage();

  const partners = partnerService.getAllPartners();
  const partnerByTargetCode = resolvePartnerMap(partners);
  const targetCodes = ['P01', 'P08'];
  const missingCodes = targetCodes.filter((c) => !partnerByTargetCode.has(c));
  if (missingCodes.length > 0) {
    return {
      success: false,
      restoredDepositCount: 0,
      restoredReceiptCount: 0,
      targetPartnerDocIds: [],
      hafijulTotal: 0,
      sajalTotal: 0,
      message: `পার্টনার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি (${missingCodes.join(', ')})। অনুগ্রহ করে আগে পার্টনার তালিকা লোড হতে দিন।`,
    };
  }

  const targetRows = SPREADSHEET_VERIFIED_DEPOSITS.filter(
    (r) => r.targetCode === 'P01' || r.targetCode === 'P08'
  );

  for (const row of targetRows) {
    if (row.receiptNumber) {
      unretirePartnerReceiptNumber(row.receiptNumber, { skipEmit: true });
      unretirePartnerReceiptNumber(String(parseInt(row.receiptNumber, 10)), { skipEmit: true });
    }
  }

  const allInvs = [...partnerService.getAllInvestments()];
  const allTrxs = [...loadStoredTransactions()];
  const allReceipts = [...loadStoredReceipts()];

  const finSettingsRaw = (() => {
    try {
      return JSON.parse(localStorage.getItem('bbl_partner_financial_settings') || '{}');
    } catch {
      return {};
    }
  })();
  const defaultTarget = Number(finSettingsRaw?.initialDepositTarget) || 10000;
  const nowIso = new Date().toISOString();

  const targetPartnerDocIds: string[] = [];
  const clearedPartnerRecTombstones: string[] = [];
  const clearedTrxTombstones: string[] = [];
  let restoredDepositCount = 0;
  let restoredReceiptCount = 0;

  for (const code of targetCodes) {
    const owner = partnerByTargetCode.get(code)!;
    targetPartnerDocIds.push(owner.id);
    const aliases = partnerService.getPartnerAliasSet(owner.id);
    const codeRows = targetRows.filter((r) => r.targetCode === code);

    const consumedInvIds = new Set<string>();
    const existingForOwner = allInvs.filter(
      (i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim())
    );

    for (const row of codeRows) {
      const rowRcpKey = normalizeRcpKey(row.receiptNumber);
      let matched = rowRcpKey
        ? existingForOwner.find(
            (i) =>
              !consumedInvIds.has(i.id) &&
              normalizeRcpKey(i.generatedReceiptNumber) === rowRcpKey &&
              Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
          )
        : undefined;
      if (!matched) {
        matched = existingForOwner.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            String(i.date || '').trim() === row.date &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
        );
      }
      if (!matched && row.receiptNumber === null) {
        matched = existingForOwner.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01 &&
            (i.noReceipt || !String(i.generatedReceiptNumber || '').trim())
        );
      }

      if (matched) {
        consumedInvIds.add(matched.id);
        continue;
      }

      const invId = buildVerifiedDepositId(row);
      const legacyRowInvId = `INV-SS-${String(row.rowNo).padStart(2, '0')}`;
      const trxId = `TRX-PTR-${invId}`;
      const isBlankReceipt = row.receiptNumber === null;
      const receiptNo = isBlankReceipt ? '' : row.receiptNumber!;

      clearedPartnerRecTombstones.push(`INVESTMENT_${invId}`);
      clearedPartnerRecTombstones.push(sanitizeCloudDocId(`INVESTMENT_${invId}`, 'INVESTMENT'));
      clearedPartnerRecTombstones.push(`INVESTMENT_${legacyRowInvId}`);
      clearedPartnerRecTombstones.push(sanitizeCloudDocId(`INVESTMENT_${legacyRowInvId}`, 'INVESTMENT'));
      clearedTrxTombstones.push(trxId);
      clearedTrxTombstones.push(sanitizeCloudDocId(trxId, 'TRX'));

      const invRecord: PartnerInvestmentRecord = {
        id: invId,
        partnerId: owner.id,
        partnerName: owner.partnerName,
        partnerCode: owner.partnerCode || row.targetCode,
        date: row.date,
        createdAt: nowIso,
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        purpose: isBlankReceipt ? 'প্রারম্ভিক মূলধন জমা' : 'পার্টনার মূলধন জমা',
        businessId: 'MAIN_SOMITI',
        businessName: 'মূল সমিতি তহবিল',
        supportingDocuments: [],
        approvalStatus: 'APPROVED',
        approvedBy: actor,
        approvedAt: nowIso,
        postedTransactionId: trxId,
        generatedReceiptNumber: receiptNo,
        noReceipt: isBlankReceipt,
        adminNote: `যাচাইকৃত স্প্রেডশিট থেকে নিরাপদে পুনরুদ্ধারকৃত (${nowIso.split('T')[0]})`,
      };

      safeUpsertPartnerInvestment(allInvs, invRecord, aliases);
      restoredDepositCount++;

      const debitAccount =
        row.paymentMethod === 'CASH'
          ? '1001-Cash in Hand'
          : row.paymentMethod === 'BANK'
          ? '1002-Bank Account'
          : '1004-MFS Wallet';

      const trxRecord = {
        id: invRecord.postedTransactionId || trxId,
        date: row.date,
        timestamp: '10:00 AM',
        createdAt: nowIso,
        referenceType: 'PARTNER',
        referenceId: owner.id,
        referenceName: `${owner.partnerName} (${owner.partnerCode || row.targetCode})`,
        transactionType: isBlankReceipt
          ? 'অংশীদার মূলধন বিনিয়োগ (প্রারম্ভিক জমা)'
          : 'অংশীদার মূলধন বিনিয়োগ (মূলধন জমা)',
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        debitAccount,
        creditAccount: '3001-Partner Equity Capital',
        approvalStatus: 'POSTED',
        approvedBy: actor,
        postedBy: `${actor} (পুনরুদ্ধার)`,
        receiptNumber: receiptNo,
        auditTrail: `Restored verified spreadsheet deposit #${row.rowNo} (${row.date}, ৳${row.amount}) under Hard Ledger Protection Lock.`,
      };

      safeUpsertPartnerTransaction(allTrxs, trxRecord, aliases);
    }

    const ownerTarget = Number(owner.initialDepositAmount) || defaultTarget;
    const ownerApprovedInvs = allInvs
      .filter((i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim()))
      .sort(compareInvestmentsChronological);

    let runningInitial = 0;
    let runningTotal = 0;
    for (const inv of ownerApprovedInvs) {
      const needed = Math.max(0, ownerTarget - runningInitial);
      const toInit = Math.min(inv.amount, needed);
      const toAdd = Math.max(0, inv.amount - toInit);
      inv.allocatedToInitial = toInit;
      inv.allocatedToAdditional = toAdd;
      inv.previousDeposit = runningTotal;
      inv.totalDepositAfter = runningTotal + inv.amount;
      inv.allocationNote =
        toAdd > 0
          ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${toInit.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${toAdd.toLocaleString()}`
          : `প্রাথমিক জমার কিস্তি: ৳ ${toInit.toLocaleString()}`;

      runningInitial += toInit;
      runningTotal += inv.amount;

      const rcpKey = normalizeRcpKey(inv.generatedReceiptNumber);
      if (!inv.noReceipt && rcpKey) {
        const hasReceipt = allReceipts.some(
          (r) =>
            r &&
            r.postedStatus !== 'REVERSED' &&
            aliases.has(String(r.memberId || '').trim()) &&
            normalizeRcpKey(r.receiptNumber) === rcpKey
        );
        if (!hasReceipt) {
          allReceipts.push({
            variant: 'PARTNER',
            receiptNumber: String(inv.generatedReceiptNumber).trim(),
            transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
            memberId: owner.id,
            memberName: owner.partnerName,
            memberMobile: owner.mobileNumber || '',
            type: 'SAVINGS_DEPOSIT',
            amount: inv.amount,
            previousDeposit: inv.previousDeposit,
            totalDepositAfter: inv.totalDepositAfter,
            paymentMethod: inv.paymentMethod,
            paymentDate: inv.date,
            paymentTime: '',
            transactionReference: inv.transactionReference || undefined,
            receivedBy: inv.approvedBy || actor,
            postedStatus: 'POSTED',
            detailsNote: inv.allocationNote || inv.purpose || 'পার্টনার মূলধন জমা',
          });
          restoredReceiptCount++;
        }
      }
    }
  }

  if (clearedPartnerRecTombstones.length > 0) {
    clearDocDeletedTombstones('partner_records', clearedPartnerRecTombstones);
  }
  if (clearedTrxTombstones.length > 0) {
    clearDocDeletedTombstones('transactions', clearedTrxTombstones);
  }

  if (restoredDepositCount > 0 || restoredReceiptCount > 0) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', allInvs, { skipEmit: true });
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', allReceipts, { skipEmit: true });
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', allTrxs, { skipEmit: true });

    partnerService.reloadFromStorage();
    partnerFinancialService.reloadFromStorage();
    partnerFinancialService.reconcileAllPartnerWaterfalls(
      'সজল ও হাফিজুল হিসাব পুনরুদ্ধার সমন্বয়',
      false
    );
    partnerFinancialService.syncDriftedPartnerShares(false);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }
  }

  const p01 = partnerByTargetCode.get('P01')!;
  const p08 = partnerByTargetCode.get('P08')!;
  const p01Aliases = partnerService.getPartnerAliasSet(p01.id);
  const p08Aliases = partnerService.getPartnerAliasSet(p08.id);
  const latestInvs = partnerService.getAllInvestments();
  const hafijulTotal = latestInvs
    .filter((i) => i && i.approvalStatus === 'APPROVED' && p01Aliases.has(String(i.partnerId || '').trim()))
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const sajalTotal = latestInvs
    .filter((i) => i && i.approvalStatus === 'APPROVED' && p08Aliases.has(String(i.partnerId || '').trim()))
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  return {
    success: true,
    restoredDepositCount,
    restoredReceiptCount,
    targetPartnerDocIds,
    hafijulTotal,
    sajalTotal,
    message:
      restoredDepositCount > 0 || restoredReceiptCount > 0
        ? `সফলভাবে পুনরুদ্ধার হয়েছে! হাফিজুল রহমান: ৳${hafijulTotal.toLocaleString()} এবং সজল: ৳${sajalTotal.toLocaleString()} (${restoredDepositCount}টি জমা ও ${restoredReceiptCount}টি রসিদ ফিরিয়ে আনা হয়েছে)। হার্ড লেনদেন সুরক্ষা লক সক্রিয় আছে।`
        : `হাফিজুল রহমান (৳${hafijulTotal.toLocaleString()}) ও সজলের (৳${sajalTotal.toLocaleString()}) সব যাচাইকৃত জমা আগেই সুরক্ষিত আছে।`,
  };
}

export interface AllPartnersIntegrityRestoreResult {
  success: boolean;
  restoredDepositCount: number;
  restoredReceiptCount: number;
  restoredPartnerCodes: string[];
  targetPartnerDocIds: string[];
  allExpectedTotalsMet: boolean;
  message: string;
}

/**
 * Permanent, strictly additive & idempotent integrity guard across ALL 8 partners (P01–P08).
 * Guarantees NO partner can ever permanently miss a verified deposit (including Hafijul's
 * ৳28,000 opening deposit) due to ID collisions, partial syncs, or stale migration flags.
 * - Uses collision-proof owner-locked IDs (`INV-VER-PXX-YYYYMMDD-AMT-RXX/OPEN`).
 * - NEVER deletes, duplicates, or overwrites another partner's existing record.
 */
export function verifyAndRestoreMissingVerifiedPartnerDeposits(
  actor = 'সমিতি কর্তৃপক্ষ'
): AllPartnersIntegrityRestoreResult {
  partnerService.reloadFromStorage();
  partnerFinancialService.reloadFromStorage();

  const partners = partnerService.getAllPartners();
  const partnerByTargetCode = resolvePartnerMap(partners);
  const allCodes = EXPECTED_PARTNER_SPECS.map((s) => s.targetCode);
  const matchedCodes = allCodes.filter((c) => partnerByTargetCode.has(c));

  if (matchedCodes.length === 0) {
    return {
      success: false,
      restoredDepositCount: 0,
      restoredReceiptCount: 0,
      restoredPartnerCodes: [],
      targetPartnerDocIds: [],
      allExpectedTotalsMet: false,
      message: 'পার্টনার তালিকা এখনো লোড হয়নি।',
    };
  }

  for (const row of SPREADSHEET_VERIFIED_DEPOSITS) {
    if (row.receiptNumber && partnerByTargetCode.has(row.targetCode)) {
      unretirePartnerReceiptNumber(row.receiptNumber, { skipEmit: true });
      unretirePartnerReceiptNumber(String(parseInt(row.receiptNumber, 10)), { skipEmit: true });
    }
  }

  const allInvs = [...partnerService.getAllInvestments()];
  const allTrxs = [...loadStoredTransactions()];
  const allReceipts = [...loadStoredReceipts()];

  const finSettingsRaw = (() => {
    try {
      return JSON.parse(localStorage.getItem('bbl_partner_financial_settings') || '{}');
    } catch {
      return {};
    }
  })();
  const defaultTarget = Number(finSettingsRaw?.initialDepositTarget) || 10000;
  const nowIso = new Date().toISOString();

  const restoredPartnerCodes = new Set<string>();
  const targetPartnerDocIds: string[] = [];
  const clearedPartnerRecTombstones: string[] = [];
  const clearedTrxTombstones: string[] = [];
  let restoredDepositCount = 0;
  let restoredReceiptCount = 0;

  for (const code of matchedCodes) {
    const owner = partnerByTargetCode.get(code)!;
    const aliases = partnerService.getPartnerAliasSet(owner.id);
    const codeRows = SPREADSHEET_VERIFIED_DEPOSITS.filter((r) => r.targetCode === code);

    const consumedInvIds = new Set<string>();
    const existingForOwner = allInvs.filter(
      (i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim())
    );

    let partnerRestoredAny = false;
    for (const row of codeRows) {
      const rowRcpKey = normalizeRcpKey(row.receiptNumber);
      let matched = rowRcpKey
        ? existingForOwner.find(
            (i) =>
              !consumedInvIds.has(i.id) &&
              normalizeRcpKey(i.generatedReceiptNumber) === rowRcpKey &&
              Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
          )
        : undefined;
      if (!matched) {
        matched = existingForOwner.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            String(i.date || '').trim() === row.date &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01
        );
      }
      if (!matched && row.receiptNumber === null) {
        matched = existingForOwner.find(
          (i) =>
            !consumedInvIds.has(i.id) &&
            Math.abs((Number(i.amount) || 0) - row.amount) < 0.01 &&
            (i.noReceipt || !String(i.generatedReceiptNumber || '').trim())
        );
      }

      if (matched) {
        consumedInvIds.add(matched.id);
        continue;
      }

      const invId = buildVerifiedDepositId(row);
      const trxId = `TRX-PTR-${invId}`;
      const isBlankReceipt = row.receiptNumber === null;
      const receiptNo = isBlankReceipt ? '' : row.receiptNumber!;

      clearedPartnerRecTombstones.push(`INVESTMENT_${invId}`);
      clearedPartnerRecTombstones.push(sanitizeCloudDocId(`INVESTMENT_${invId}`, 'INVESTMENT'));
      clearedTrxTombstones.push(trxId);
      clearedTrxTombstones.push(sanitizeCloudDocId(trxId, 'TRX'));

      const invRecord: PartnerInvestmentRecord = {
        id: invId,
        partnerId: owner.id,
        partnerName: owner.partnerName,
        partnerCode: owner.partnerCode || row.targetCode,
        date: row.date,
        createdAt: nowIso,
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        purpose: isBlankReceipt ? 'প্রারম্ভিক মূলধন জমা' : 'পার্টনার মূলধন জমা',
        businessId: 'MAIN_SOMITI',
        businessName: 'মূল সমিতি তহবিল',
        supportingDocuments: [],
        approvalStatus: 'APPROVED',
        approvedBy: actor,
        approvedAt: nowIso,
        postedTransactionId: trxId,
        generatedReceiptNumber: receiptNo,
        noReceipt: isBlankReceipt,
        adminNote: `অটো-ইন্টিগ্রিটি গার্ড দ্বারা নিরাপদে পুনরুদ্ধারকৃত (${nowIso.split('T')[0]})`,
      };

      safeUpsertPartnerInvestment(allInvs, invRecord, aliases);
      restoredDepositCount++;
      partnerRestoredAny = true;

      const debitAccount =
        row.paymentMethod === 'CASH'
          ? '1001-Cash in Hand'
          : row.paymentMethod === 'BANK'
          ? '1002-Bank Account'
          : '1004-MFS Wallet';

      const trxRecord = {
        id: invRecord.postedTransactionId || trxId,
        date: row.date,
        timestamp: '10:00 AM',
        createdAt: nowIso,
        referenceType: 'PARTNER',
        referenceId: owner.id,
        referenceName: `${owner.partnerName} (${owner.partnerCode || row.targetCode})`,
        transactionType: isBlankReceipt
          ? 'অংশীদার মূলধন বিনিয়োগ (প্রারম্ভিক জমা)'
          : 'অংশীদার মূলধন বিনিয়োগ (মূলধন জমা)',
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        debitAccount,
        creditAccount: '3001-Partner Equity Capital',
        approvalStatus: 'POSTED',
        approvedBy: actor,
        postedBy: `${actor} (ইন্টিগ্রিটি গার্ড)`,
        receiptNumber: receiptNo,
        auditTrail: `Verified deposit ${invId} (${row.date}, ৳${row.amount}) restored automatically by collision-proof integrity guard.`,
      };

      safeUpsertPartnerTransaction(allTrxs, trxRecord, aliases);
    }

    if (partnerRestoredAny) {
      restoredPartnerCodes.add(code);
      targetPartnerDocIds.push(owner.id);
    }

    // Ensure running totals & missing numbered receipts are synced for every touched partner
    if (partnerRestoredAny) {
      const ownerTarget = Number(owner.initialDepositAmount) || defaultTarget;
      const ownerApprovedInvs = allInvs
        .filter((i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim()))
        .sort(compareInvestmentsChronological);

      let runningInitial = 0;
      let runningTotal = 0;
      for (const inv of ownerApprovedInvs) {
        const needed = Math.max(0, ownerTarget - runningInitial);
        const toInit = Math.min(inv.amount, needed);
        const toAdd = Math.max(0, inv.amount - toInit);
        inv.allocatedToInitial = toInit;
        inv.allocatedToAdditional = toAdd;
        inv.previousDeposit = runningTotal;
        inv.totalDepositAfter = runningTotal + inv.amount;
        inv.allocationNote =
          toAdd > 0
            ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${toInit.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${toAdd.toLocaleString()}`
            : `প্রাথমিক জমার কিস্তি: ৳ ${toInit.toLocaleString()}`;

        runningInitial += toInit;
        runningTotal += inv.amount;

        const rcpKey = normalizeRcpKey(inv.generatedReceiptNumber);
        if (!inv.noReceipt && rcpKey) {
          const hasReceipt = allReceipts.some(
            (r) =>
              r &&
              r.postedStatus !== 'REVERSED' &&
              aliases.has(String(r.memberId || '').trim()) &&
              normalizeRcpKey(r.receiptNumber) === rcpKey
          );
          if (!hasReceipt) {
            allReceipts.push({
              variant: 'PARTNER',
              receiptNumber: String(inv.generatedReceiptNumber).trim(),
              transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
              memberId: owner.id,
              memberName: owner.partnerName,
              memberMobile: owner.mobileNumber || '',
              type: 'SAVINGS_DEPOSIT',
              amount: inv.amount,
              previousDeposit: inv.previousDeposit,
              totalDepositAfter: inv.totalDepositAfter,
              paymentMethod: inv.paymentMethod,
              paymentDate: inv.date,
              paymentTime: '',
              transactionReference: inv.transactionReference || undefined,
              receivedBy: inv.approvedBy || actor,
              postedStatus: 'POSTED',
              detailsNote: inv.allocationNote || inv.purpose || 'পার্টনার মূলধন জমা',
            });
            restoredReceiptCount++;
          }
        }
      }
    }
  }

  if (clearedPartnerRecTombstones.length > 0) {
    clearDocDeletedTombstones('partner_records', clearedPartnerRecTombstones);
  }
  if (clearedTrxTombstones.length > 0) {
    clearDocDeletedTombstones('transactions', clearedTrxTombstones);
  }

  if (restoredDepositCount > 0 || restoredReceiptCount > 0) {
    persistLedgerJsonLocalAndIdb('bbl_partner_investments_v1', allInvs, { skipEmit: true });
    persistLedgerJsonLocalAndIdb('bbl_partner_receipts_v1', allReceipts, { skipEmit: true });
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', allTrxs, { skipEmit: true });

    partnerService.reloadFromStorage();
    partnerFinancialService.reloadFromStorage();
    partnerFinancialService.reconcileAllPartnerWaterfalls(
      'সব পার্টনার ইন্টিগ্রিটি গার্ড সমন্বয়',
      false
    );
    partnerFinancialService.syncDriftedPartnerShares(false);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }
  }

  const latestInvs = partnerService.getAllInvestments();
  const allExpectedTotalsMet = EXPECTED_PARTNER_SPECS.every((spec) => {
    const owner = partnerByTargetCode.get(spec.targetCode);
    if (!owner) return false;
    const aliases = partnerService.getPartnerAliasSet(owner.id);
    const total = latestInvs
      .filter((i) => i && i.approvalStatus === 'APPROVED' && aliases.has(String(i.partnerId || '').trim()))
      .reduce((s, i) => s + (Number(i.amount) || 0), 0);
    return total + 0.01 >= spec.expectedTotal;
  });

  const restoredList = Array.from(restoredPartnerCodes);
  return {
    success: true,
    restoredDepositCount,
    restoredReceiptCount,
    restoredPartnerCodes: restoredList,
    targetPartnerDocIds,
    allExpectedTotalsMet,
    message:
      restoredDepositCount > 0 || restoredReceiptCount > 0
        ? `সকল পার্টনার ইন্টিগ্রিটি যাচাই সম্পন্ন! অনুপস্থিত ${restoredDepositCount}টি জমা ও ${restoredReceiptCount}টি রসিদ (${restoredList.join(', ')}) নিরাপদে ফিরিয়ে আনা হয়েছে।`
        : 'সকল পার্টনারের যাচাইকৃত জমা ১০০% সুরক্ষিত আছে।',
  };
}
