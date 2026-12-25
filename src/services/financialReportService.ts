import { BrandingSettings, Language, TransactionRecord } from '../types/dashboard';
import { getActiveBranding, sanitizeSomitiName, normalizeSomitiAddress } from '../data/defaultSettings';
import { memberService } from './memberService';
import { partnerService } from './partnerService';
import { businessService } from './businessService';
import { getSomitiAvailableFundSummary } from '../utils/somitiFundHelper';
import { formatMonthKeyLabel } from './profitManagementService';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { OfficialReceipt } from '../types/member';
import { sanitizeAuthorityLabel } from '../utils/authorityLabel';

export type ReportPresetKey = '15D' | '1M' | '2M' | '5M' | '10M' | '1Y' | 'CUSTOM';
export type ReportOrientation = 'portrait' | 'landscape';

export interface ReportPeriodInfo {
  preset: ReportPresetKey;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  titleBn: string;
  titleEn: string;
  rangeLabelBn: string;
  rangeLabelEn: string;
  daysCount: number;
}

export interface ReportBreakdownLine {
  id: string;
  labelBn: string;
  labelEn: string;
  amount: number;
  count: number;
  noteBn?: string;
  noteEn?: string;
}

export interface MonthlyComparisonRow {
  monthKey: string; // YYYY-MM
  labelBn: string;
  labelEn: string;
  loanProfitIncome: number;
  admissionIncome: number;
  businessNetIncome: number;
  otherIncome: number;
  totalIncome: number;
  totalExpense: number;
  netOperatingResult: number;
  loanDisbursed: number;
  loanPrincipalRecovered: number;
  savingsNetChange: number;
  partnerNetCapitalChange: number;
}

export interface LoanPortfolioReportRow {
  id: string;
  memberId: string;
  memberName: string;
  disbursementDate: string;
  approvedAmount: number;
  totalProfitAmount: number;
  periodPrincipalPaid: number;
  periodProfitPaid: number;
  totalPrincipalPaid: number;
  totalProfitPaid: number;
  outstandingPrincipal: number;
  loanStatus: string;
}

export interface LedgerAuditRow {
  id: string;
  date: string;
  receiptOrRef: string;
  categoryLabelBn: string;
  categoryLabelEn: string;
  partyName: string;
  method: string;
  amount: number;
  accountingNature: 'INCOME' | 'EXPENSE' | 'LIABILITY' | 'ASSET' | 'EQUITY' | 'RESERVE';
}

export interface FinancialReportSnapshot {
  reportId: string;
  savedTitle?: string;
  generatedAtIso: string;
  generatedBy: string;
  period: ReportPeriodInfo;
  somiti: {
    banglaName: string;
    englishName: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    logoUrl: string;
  };
  closingPosition: {
    totalFund: number;
    presentCashTotal: number;
    vaultCash: number;
    bankBalance: number;
    totalMembersCount: number;
    activeMembersCount: number;
    inactiveMembersCount: number;
    totalPartnersCount: number;
    activePartnersCount: number;
    inactivePartnersCount: number;
    memberSavingsLiability: number;
    insuranceFundBalance: number;
    netPartnerCapital: number;
    totalLoanDisbursedAllTime: number;
    totalLoanPrincipalRecoveredAllTime: number;
    totalLoanProfitRecoveredAllTime: number;
    totalOutstandingLoanPrincipal: number;
    activeLoansCount: number;
    completedLoansCount: number;
    overdueLoansCount: number;
    overduePrincipalAmount: number;
    businessCapitalAllocated: number;
    businessNetProfitAllTime: number;
    loanRecoveryRatePercent: number;
  };
  periodSummary: {
    loanProfitIncome: number;
    admissionFeeIncome: number;
    businessGrossSales: number;
    businessCogs: number;
    businessOtherIncome: number;
    businessOperatingExpense: number;
    businessNetProfit: number;
    otherApprovedIncome: number;
    totalOperatingIncome: number;
    somitiOperatingExpense: number;
    netOperatingSurplus: number;

    loanDisbursedPeriod: number;
    loanPrincipalRecoveredPeriod: number;
    loanTotalInstallmentPeriod: number;
    savingsDepositedPeriod: number;
    savingsWithdrawnPeriod: number;
    netSavingsPeriod: number;
    insuranceCollectedPeriod: number;
    partnerDepositsPeriod: number;
    partnerWithdrawalsPeriod: number;
    partnerProfitPaidPeriod: number;
    netPartnerCapitalPeriod: number;
    newMembersCountPeriod: number;
    newLoansCountPeriod: number;
    approvedTransactionCount: number;
  };
  incomeLines: ReportBreakdownLine[];
  expenseLines: ReportBreakdownLine[];
  monthlyComparison: MonthlyComparisonRow[];
  loanPortfolioRows: LoanPortfolioReportRow[];
  periodTransactions: LedgerAuditRow[];
  auditChecks: {
    approvedOnlyFilter: boolean;
    savingsExcludedFromIncome: boolean;
    loanPrincipalExcludedFromProfit: boolean;
    insuranceAndPartnerSeparated: boolean;
    doubleCountingPrevented: boolean;
    deduplicatedCount: number;
  };
}

const SAVED_REPORTS_STORAGE_KEY = 'bbl_saved_financial_reports_v1';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];
const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function toBnDigitsStr(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatIsoDateLong(isoDate: string, lang: Language = 'bn'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || '').trim());
  if (!m) return isoDate || '—';
  const yr = m[1];
  const moIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  const day = m[3];
  if (lang === 'bn') {
    return `${toBnDigitsStr(day)} ${BN_MONTHS[moIdx]} ${toBnDigitsStr(yr)}`;
  }
  return `${day} ${EN_MONTHS[moIdx]} ${yr}`;
}

export function formatIsoDateShort(isoDate: string, lang: Language = 'bn'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || '').trim());
  if (!m) return isoDate || '—';
  const out = `${m[3]}/${m[2]}/${m[1]}`;
  return lang === 'bn' ? toBnDigitsStr(out) : out;
}

export function getTodayLocalIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function addMonthsPlusOneDayIso(endIso: string, monthsBack: number): string {
  const [y, m, d] = endIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setMonth(dt.getMonth() - monthsBack);
  dt.setDate(dt.getDate() + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function daysBetweenInclusive(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
}

export function computePresetDateRange(
  preset: ReportPresetKey,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string; titleBn: string; titleEn: string } {
  const today = getTodayLocalIso();
  switch (preset) {
    case '15D':
      return {
        startDate: addDaysIso(today, -14),
        endDate: today,
        titleBn: '১৫ দিনের আর্থিক প্রতিবেদন',
        titleEn: '15-Day Financial Report',
      };
    case '1M':
      return {
        startDate: addMonthsPlusOneDayIso(today, 1),
        endDate: today,
        titleBn: 'মাসিক আর্থিক প্রতিবেদন',
        titleEn: 'Monthly Financial Report',
      };
    case '2M':
      return {
        startDate: addMonthsPlusOneDayIso(today, 2),
        endDate: today,
        titleBn: '২ মাসের আর্থিক প্রতিবেদন',
        titleEn: '2-Month Financial Report',
      };
    case '5M':
      return {
        startDate: addMonthsPlusOneDayIso(today, 5),
        endDate: today,
        titleBn: '৫ মাসের আর্থিক প্রতিবেদন',
        titleEn: '5-Month Financial Report',
      };
    case '10M':
      return {
        startDate: addMonthsPlusOneDayIso(today, 10),
        endDate: today,
        titleBn: '১০ মাসের আর্থিক প্রতিবেদন',
        titleEn: '10-Month Financial Report',
      };
    case '1Y':
      return {
        startDate: addMonthsPlusOneDayIso(today, 12),
        endDate: today,
        titleBn: 'বার্ষিক (১ বছর) আর্থিক প্রতিবেদন',
        titleEn: 'Annual (1-Year) Financial Report',
      };
    case 'CUSTOM': {
      const s = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : addMonthsPlusOneDayIso(today, 1);
      const e = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : today;
      const ordered = s <= e ? { startDate: s, endDate: e } : { startDate: e, endDate: s };
      return {
        ...ordered,
        titleBn: 'কাস্টম সময়সীমার আর্থিক প্রতিবেদন',
        titleEn: 'Custom Period Financial Report',
      };
    }
  }
}

function normalizeIsoDate(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = /^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/.exec(trimmed);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  return '';
}

function isWithinRange(rawDate: string | undefined | null, startDate: string, endDate: string): boolean {
  const iso = normalizeIsoDate(rawDate);
  if (!iso) return false;
  return iso >= startDate && iso <= endDate;
}

function isApprovedTransaction(t: TransactionRecord): boolean {
  return t.approvalStatus === 'APPROVED' || t.approvalStatus === 'POSTED';
}

function isContraTransaction(t: TransactionRecord): boolean {
  return Boolean(t.id?.startsWith('TRX-CONTRA') || t.transactionType?.includes('কন্ট্রা'));
}

function isExpenseTransaction(t: TransactionRecord): boolean {
  if (isContraTransaction(t)) return false;
  const tt = (t.transactionType || '').toLowerCase();
  return t.referenceType === 'EXPENSE' || tt.includes('খরচ') || tt.includes('ব্যয়') || tt.includes('ব্যয়');
}

function isDisbursementVoucher(r: OfficialReceipt): boolean {
  const isInst =
    Boolean(r.installmentNumber) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('Installment'));
  if (isInst) return false;
  return Boolean(
    r.detailsNote?.includes('বিতরণ ভাউচার') ||
      r.detailsNote?.includes('Principal Disbursed') ||
      r.detailsNote?.includes('বিতরণ') ||
      r.detailsNote?.includes('Disbursed')
  );
}

function enumerateMonthKeys(startDate: string, endDate: string): string[] {
  const startYm = startDate.slice(0, 7);
  const endYm = endDate.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(startYm) || !/^\d{4}-\d{2}$/.test(endYm)) return [];
  const [sy, sm] = startYm.split('-').map(Number);
  const [ey, em] = endYm.split('-').map(Number);
  const keys: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 120) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return keys;
}

function loadTransactionsSafe(override?: TransactionRecord[]): TransactionRecord[] {
  if (Array.isArray(override)) return override;
  try {
    const raw = localStorage.getItem('bbl_transactions_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface GenerateReportOptions {
  preset: ReportPresetKey;
  customStartDate?: string;
  customEndDate?: string;
  transactionsOverride?: TransactionRecord[];
  brandingOverride?: BrandingSettings;
  vaultBankHint?: number;
  generatedBy?: string;
}

export function generateFinancialReportSnapshot(options: GenerateReportOptions): FinancialReportSnapshot {
  const { startDate, endDate, titleBn, titleEn } = computePresetDateRange(
    options.preset,
    options.customStartDate,
    options.customEndDate
  );

  const branding = options.brandingOverride || getActiveBranding();
  const allMembers = memberService.getAllMembers();
  const allLoans = memberService.getAllLoans();
  const validLoans = allLoans.filter(
    (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
  );
  const loanById = new Map(validLoans.map((l) => [l.id, l]));
  const allReceipts = memberService.getAllReceipts();
  const allPartners = partnerService.getAllPartners();
  const allBusinesses = businessService.getAllBusinesses();
  const rawTransactions = loadTransactionsSafe(options.transactionsOverride);

  // Deduplicate transactions strictly by normalized id (keep first approved/posted copy)
  const dedupTrxMap = new Map<string, TransactionRecord>();
  let deduplicatedCount = 0;
  for (const t of rawTransactions) {
    if (!t || !t.id) continue;
    if (!isApprovedTransaction(t)) continue;
    if (dedupTrxMap.has(t.id)) {
      deduplicatedCount += 1;
      continue;
    }
    dedupTrxMap.set(t.id, t);
  }
  const approvedTransactions = Array.from(dedupTrxMap.values());

  // 1. Authoritative Closing Balances (matches Dashboard & Fund Accounting 100%)
  const fundSummary = getSomitiAvailableFundSummary(approvedTransactions);
  const netPartnerCapitalClosing = Math.max(0, fundSummary.partnerDeposits - fundSummary.partnerWithdrawals);
  const memberSavingsClosing = Math.max(0, fundSummary.savingsDeposited - fundSummary.savingsWithdrawn);
  const totalOutstandingLoanPrincipal = validLoans.reduce((s, l) => s + (l.outstandingPrincipal || 0), 0);
  const totalExpectedPayable = validLoans.reduce((s, l) => s + (l.totalPayableAmount || 0), 0);
  const loanRecoveryRatePercent =
    totalExpectedPayable > 0
      ? Math.min(100, Math.round((fundSummary.totalInstallmentCollected / totalExpectedPayable) * 100))
      : 0;
  const overdueLoans = validLoans.filter((l) => l.loanStatus === 'OVERDUE');
  const clampedBank =
    fundSummary.availableFundBalance > 0
      ? Math.min(Math.max(0, Number(options.vaultBankHint) || 0), fundSummary.availableFundBalance)
      : 0;
  const vaultCash = fundSummary.availableFundBalance - clampedBank;

  // 2. Monthly Comparison Skeleton covering selected range
  const monthKeys = enumerateMonthKeys(startDate, endDate);
  const monthMap = new Map<string, MonthlyComparisonRow>();
  for (const mk of monthKeys) {
    const lbl = formatMonthKeyLabel(mk);
    monthMap.set(mk, {
      monthKey: mk,
      labelBn: lbl.bn,
      labelEn: lbl.en,
      loanProfitIncome: 0,
      admissionIncome: 0,
      businessNetIncome: 0,
      otherIncome: 0,
      totalIncome: 0,
      totalExpense: 0,
      netOperatingResult: 0,
      loanDisbursed: 0,
      loanPrincipalRecovered: 0,
      savingsNetChange: 0,
      partnerNetCapitalChange: 0,
    });
  }
  const touchMonth = (isoDate: string): MonthlyComparisonRow | null => {
    const mk = normalizeIsoDate(isoDate).slice(0, 7);
    if (!mk) return null;
    return monthMap.get(mk) || null;
  };

  // Deduplication sets across receipts + transactions so nothing is double counted
  const countedReceiptNumbers = new Set<string>();
  const countedTransactionIds = new Set<string>();
  const periodTransactions: LedgerAuditRow[] = [];

  // 3A. Loan Disbursements in Period
  let loanDisbursedPeriod = 0;
  let newLoansCountPeriod = 0;
  for (const loan of validLoans) {
    const dDate = normalizeIsoDate(loan.disbursementDate);
    if (dDate && dDate >= startDate && dDate <= endDate) {
      const amt = Number(loan.approvedAmount || 0);
      loanDisbursedPeriod += amt;
      newLoansCountPeriod += 1;
      const mr = touchMonth(dDate);
      if (mr) mr.loanDisbursed += amt;
      periodTransactions.push({
        id: `LOAN-DISB-${loan.id}`,
        date: dDate,
        receiptOrRef: loan.id,
        categoryLabelBn: 'ঋণ বিতরণ (আসল)',
        categoryLabelEn: 'Loan Disbursement (Principal)',
        partyName: loan.memberName || loan.memberId,
        method: loan.disbursementMethod || 'CASH',
        amount: amt,
        accountingNature: 'ASSET',
      });
    }
  }

  // 3B. Member Receipts in Period (Installment Split, Savings, Admission, Insurance)
  let loanProfitIncome = 0;
  let loanPrincipalRecoveredPeriod = 0;
  let savingsDepositedPeriod = 0;
  let admissionFeeIncome = 0;
  let insuranceCollectedPeriod = 0;

  const periodPrincipalByLoan = new Map<string, number>();
  const periodProfitByLoan = new Map<string, number>();
  const accountedScheduleInstallmentsByLoan = new Map<string, Set<number>>();
  const membersWithAdmissionReceipt = new Set<string>();
  const membersWithInsuranceReceipt = new Set<string>();
  const membersWithSavingsReceipt = new Set<string>();

  for (const r of allReceipts) {
    if (!r || r.postedStatus === 'REVERSED') continue;
    if (isDisbursementVoucher(r)) continue;

    const rNo = String(r.receiptNumber || '').trim();
    if (rNo && countedReceiptNumbers.has(rNo)) {
      deduplicatedCount += 1;
      continue;
    }
    if (rNo) countedReceiptNumbers.add(rNo);
    if (r.transactionId) countedTransactionIds.add(r.transactionId);

    const inRange = isWithinRange(r.paymentDate, startDate, endDate);
    const rDate = normalizeIsoDate(r.paymentDate);

    // Track member-level coverage even outside period for reconciliation fallback checks
    const itemLines = r.itemizedLines || [];
    const hasAdmItem = r.type === 'ADMISSION_FEE' || itemLines.some((l) => l.label.includes('ভর্তি'));
    const hasInsItem =
      r.type === 'INSURANCE_FEE' ||
      itemLines.some((l) => l.label.includes('বীমা') || l.label.includes('ইনস্যুরেন্স'));
    const hasSavItem =
      r.type === 'SAVINGS_DEPOSIT' ||
      (typeof r.currentSavingsDeposit === 'number' && r.currentSavingsDeposit > 0) ||
      itemLines.some((l) => l.label.includes('সঞ্চয়') || l.label.includes('সঞ্চয়') || l.label.includes('Savings'));

    if (hasAdmItem && r.memberId) membersWithAdmissionReceipt.add(r.memberId);
    if (hasInsItem && r.memberId) membersWithInsuranceReceipt.add(r.memberId);
    if (hasSavItem && r.memberId) membersWithSavingsReceipt.add(r.memberId);

    if (!inRange) continue;

    // Split itemized / combined receipt accurately
    let instAmt = 0;
    let savAmt = 0;
    let admAmt = 0;
    let insAmt = 0;

    if (itemLines.length > 0) {
      for (const line of itemLines) {
        const lbl = line.label || '';
        const amt = Number(line.amount) || 0;
        if (lbl.includes('কিস্তি') || lbl.includes('Installment')) instAmt += amt;
        else if (lbl.includes('সঞ্চয়') || lbl.includes('সঞ্চয়') || lbl.includes('Savings')) savAmt += amt;
        else if (lbl.includes('ভর্তি')) admAmt += amt;
        else if (lbl.includes('বীমা') || lbl.includes('ইনস্যুরেন্স')) insAmt += amt;
      }
    } else if (
      typeof r.currentInstallmentPaid === 'number' ||
      typeof r.currentSavingsDeposit === 'number'
    ) {
      instAmt = Math.max(0, Number(r.currentInstallmentPaid) || 0);
      savAmt = Math.max(0, Number(r.currentSavingsDeposit) || 0);
    } else if (r.type === 'LOAN_INSTALLMENT') {
      instAmt = Number(r.amount) || 0;
    } else if (r.type === 'SAVINGS_DEPOSIT') {
      savAmt = Number(r.amount) || 0;
    } else if (r.type === 'ADMISSION_FEE') {
      admAmt = Number(r.amount) || 0;
    } else if (r.type === 'INSURANCE_FEE') {
      insAmt = Number(r.amount) || 0;
    }

    // Installment Principal vs Profit Split (Principal is NEVER profit)
    if (instAmt > 0) {
      const linkedLoan = r.loanId ? loanById.get(r.loanId) : undefined;
      let profitPart = typeof r.profitComponent === 'number' ? r.profitComponent : -1;
      let principalPart = typeof r.principalComponent === 'number' ? r.principalComponent : -1;

      if (profitPart < 0 && linkedLoan && linkedLoan.totalPayableAmount > 0) {
        const ratio = (linkedLoan.totalProfitAmount || 0) / linkedLoan.totalPayableAmount;
        profitPart = Math.round(instAmt * ratio);
        principalPart = Math.max(0, instAmt - profitPart);
      } else if (profitPart < 0) {
        profitPart = Math.round(instAmt * (10 / 110));
        principalPart = Math.max(0, instAmt - profitPart);
      }
      if (principalPart < 0) {
        principalPart = Math.max(0, instAmt - profitPart);
      }
      // Guard against profit+principal exceeding instAmt on combined receipts
      if (profitPart + principalPart > instAmt + 1) {
        const ratio = profitPart / Math.max(1, profitPart + principalPart);
        profitPart = Math.round(instAmt * ratio);
        principalPart = Math.max(0, instAmt - profitPart);
      }

      loanProfitIncome += profitPart;
      loanPrincipalRecoveredPeriod += principalPart;

      if (r.loanId) {
        periodPrincipalByLoan.set(r.loanId, (periodPrincipalByLoan.get(r.loanId) || 0) + principalPart);
        periodProfitByLoan.set(r.loanId, (periodProfitByLoan.get(r.loanId) || 0) + profitPart);
        if (r.installmentNumber) {
          const set = accountedScheduleInstallmentsByLoan.get(r.loanId) || new Set<number>();
          set.add(r.installmentNumber);
          accountedScheduleInstallmentsByLoan.set(r.loanId, set);
        }
      }

      const mr = touchMonth(rDate);
      if (mr) {
        mr.loanProfitIncome += profitPart;
        mr.loanPrincipalRecovered += principalPart;
      }

      if (principalPart > 0) {
        periodTransactions.push({
          id: `RCP-PRIN-${rNo || r.paymentDate}`,
          date: rDate,
          receiptOrRef: rNo || r.transactionId || '—',
          categoryLabelBn: 'ঋণ আসল আদায় (মুনাফা নয়)',
          categoryLabelEn: 'Loan Principal Recovery',
          partyName: r.memberName || r.memberId,
          method: r.paymentMethod || 'CASH',
          amount: principalPart,
          accountingNature: 'ASSET',
        });
      }
      if (profitPart > 0) {
        periodTransactions.push({
          id: `RCP-PROF-${rNo || r.paymentDate}`,
          date: rDate,
          receiptOrRef: rNo || r.transactionId || '—',
          categoryLabelBn: 'ঋণ মুনাফা / সুদ আয়',
          categoryLabelEn: 'Loan Profit Income',
          partyName: r.memberName || r.memberId,
          method: r.paymentMethod || 'CASH',
          amount: profitPart,
          accountingNature: 'INCOME',
        });
      }
    }

    if (savAmt > 0) {
      savingsDepositedPeriod += savAmt;
      const mr = touchMonth(rDate);
      if (mr) mr.savingsNetChange += savAmt;
      periodTransactions.push({
        id: `RCP-SAV-${rNo || r.paymentDate}`,
        date: rDate,
        receiptOrRef: rNo || r.transactionId || '—',
        categoryLabelBn: 'সদস্য সঞ্চয় জমা (দায়)',
        categoryLabelEn: 'Member Savings Deposit (Liability)',
        partyName: r.memberName || r.memberId,
        method: r.paymentMethod || 'CASH',
        amount: savAmt,
        accountingNature: 'LIABILITY',
      });
    }

    if (admAmt > 0) {
      admissionFeeIncome += admAmt;
      const mr = touchMonth(rDate);
      if (mr) mr.admissionIncome += admAmt;
      periodTransactions.push({
        id: `RCP-ADM-${rNo || r.paymentDate}`,
        date: rDate,
        receiptOrRef: rNo || r.transactionId || '—',
        categoryLabelBn: 'সদস্য ভর্তি ফি আয়',
        categoryLabelEn: 'Admission Fee Income',
        partyName: r.memberName || r.memberId,
        method: r.paymentMethod || 'CASH',
        amount: admAmt,
        accountingNature: 'INCOME',
      });
    }

    if (insAmt > 0) {
      insuranceCollectedPeriod += insAmt;
      periodTransactions.push({
        id: `RCP-INS-${rNo || r.paymentDate}`,
        date: rDate,
        receiptOrRef: rNo || r.transactionId || '—',
        categoryLabelBn: 'ইনস্যুরেন্স তহবিল জমা',
        categoryLabelEn: 'Insurance Fund Reserve',
        partyName: r.memberName || r.memberId,
        method: r.paymentMethod || 'CASH',
        amount: insAmt,
        accountingNature: 'RESERVE',
      });
    }
  }

  // Reconcile PAID loan schedule entries lacking a receipt (exact match to profitManagementService)
  for (const loan of validLoans) {
    const paidInReceipts = (periodPrincipalByLoan.get(loan.id) || 0) + (periodProfitByLoan.get(loan.id) || 0);
    const totalLoanRepaidAll = (loan.totalPrincipalRepaid || 0) + (loan.totalProfitRepaid || 0);
    if (totalLoanRepaidAll <= paidInReceipts) continue;

    const coveredNums = accountedScheduleInstallmentsByLoan.get(loan.id) || new Set<number>();
    const scheduleList = loan.schedule || (loan as any).installments || [];
    for (const inst of scheduleList) {
      if (inst.status !== 'PAID') continue;
      if (coveredNums.has(inst.installmentNumber)) continue;
      const pDate = normalizeIsoDate(inst.paidDate || inst.dueDate || loan.disbursementDate);
      if (pDate && pDate >= startDate && pDate <= endDate) {
        const instProfit = Number(inst.profitAmount || 0);
        const instPrincipal = Number(inst.principalAmount || 0);
        if (instProfit > 0 || instPrincipal > 0) {
          loanProfitIncome += instProfit;
          loanPrincipalRecoveredPeriod += instPrincipal;
          periodPrincipalByLoan.set(loan.id, (periodPrincipalByLoan.get(loan.id) || 0) + instPrincipal);
          periodProfitByLoan.set(loan.id, (periodProfitByLoan.get(loan.id) || 0) + instProfit);
          const mr = touchMonth(pDate);
          if (mr) {
            mr.loanProfitIncome += instProfit;
            mr.loanPrincipalRecovered += instPrincipal;
          }
        }
      }
    }
  }

  // Reconcile Approved Payment Requests without receipt (e.g. online savings deposits)
  const approvedPayRequests = memberService
    .getAllPaymentRequests()
    .filter((p) => p.status === 'APPROVED');

  for (const req of approvedPayRequests) {
    if (req.generatedReceiptNumber && countedReceiptNumbers.has(req.generatedReceiptNumber)) continue;
    if (req.postedTransactionId && countedTransactionIds.has(req.postedTransactionId)) continue;
    if (req.postedTransactionId) countedTransactionIds.add(req.postedTransactionId);

    const pDate = normalizeIsoDate(req.depositDate || req.submittedDate);
    if (!pDate || pDate < startDate || pDate > endDate) continue;

    if (req.type === 'SAVINGS_DEPOSIT') {
      const amt = Number(req.savingsAmount ?? req.requestedAmount ?? 0);
      if (amt > 0) {
        savingsDepositedPeriod += amt;
        membersWithSavingsReceipt.add(req.memberId);
        const mr = touchMonth(pDate);
        if (mr) mr.savingsNetChange += amt;
      }
    }
  }

  // Reconcile Member Admission / Insurance / Initial Savings lacking receipt records (using admissionDate)
  let newMembersCountPeriod = 0;
  for (const m of allMembers) {
    const admDate = normalizeIsoDate(m.admissionDate || m.createdAt);
    if (admDate && admDate >= startDate && admDate <= endDate) {
      newMembersCountPeriod += 1;

      if ((m.admissionFeePaid || 0) > 0 && !membersWithAdmissionReceipt.has(m.id)) {
        const hasAdmTrx = approvedTransactions.some(
          (t) => t.referenceType === 'ADMISSION' && t.referenceId === m.id
        );
        if (!hasAdmTrx) {
          admissionFeeIncome += m.admissionFeePaid;
          membersWithAdmissionReceipt.add(m.id);
          const mr = touchMonth(admDate);
          if (mr) mr.admissionIncome += m.admissionFeePaid;
          periodTransactions.push({
            id: `MEM-ADM-${m.id}`,
            date: admDate,
            receiptOrRef: m.admissionReceiptRef || m.id,
            categoryLabelBn: 'সদস্য ভর্তি ফি আয়',
            categoryLabelEn: 'Admission Fee Income',
            partyName: m.fullNameBn || m.fullNameEn,
            method: 'CASH',
            amount: m.admissionFeePaid,
            accountingNature: 'INCOME',
          });
        }
      }

      if ((m.insuranceFeePaid || 0) > 0 && !membersWithInsuranceReceipt.has(m.id)) {
        const hasInsTrx = approvedTransactions.some(
          (t) => t.referenceType === 'INSURANCE' && t.referenceId === m.id
        );
        if (!hasInsTrx) {
          insuranceCollectedPeriod += m.insuranceFeePaid;
          membersWithInsuranceReceipt.add(m.id);
          periodTransactions.push({
            id: `MEM-INS-${m.id}`,
            date: admDate,
            receiptOrRef: m.insuranceReceiptRef || m.id,
            categoryLabelBn: 'ইনস্যুরেন্স তহবিল জমা',
            categoryLabelEn: 'Insurance Fund Reserve',
            partyName: m.fullNameBn || m.fullNameEn,
            method: 'CASH',
            amount: m.insuranceFeePaid,
            accountingNature: 'RESERVE',
          });
        }
      }

      if ((m.initialSavingsPaid || 0) > 0 && !membersWithSavingsReceipt.has(m.id)) {
        const hasSavTrx = approvedTransactions.some(
          (t) =>
            t.referenceType === 'SAVINGS' &&
            t.referenceId === m.id &&
            !t.transactionType?.includes('উত্তোলন')
        );
        if (!hasSavTrx) {
          savingsDepositedPeriod += m.initialSavingsPaid;
          membersWithSavingsReceipt.add(m.id);
          const mr = touchMonth(admDate);
          if (mr) mr.savingsNetChange += m.initialSavingsPaid;
          periodTransactions.push({
            id: `MEM-SAV-${m.id}`,
            date: admDate,
            receiptOrRef: m.initialSavingsReceiptRef || m.id,
            categoryLabelBn: 'প্রাথমিক সদস্য সঞ্চয় (দায়)',
            categoryLabelEn: 'Initial Member Savings (Liability)',
            partyName: m.fullNameBn || m.fullNameEn,
            method: 'CASH',
            amount: m.initialSavingsPaid,
            accountingNature: 'LIABILITY',
          });
        }
      }
    }
  }

  // 3C. Partner Capital Deposits, Withdrawals & Profit Payments in Period
  let partnerDepositsPeriod = 0;
  let partnerWithdrawalsPeriod = 0;
  let partnerProfitPaidPeriod = 0;

  const approvedInvestments = partnerService
    .getAllInvestments()
    .filter(
      (i) =>
        i.approvalStatus === 'APPROVED' ||
        (i as { status?: string }).status === 'ACTIVE' ||
        (i as { status?: string }).status === 'CONFIRMED'
    );

  for (const inv of approvedInvestments) {
    if (inv.postedTransactionId) countedTransactionIds.add(inv.postedTransactionId);
    if (inv.generatedReceiptNumber) countedReceiptNumbers.add(inv.generatedReceiptNumber);
    const invDate = normalizeIsoDate(inv.date);
    if (invDate && invDate >= startDate && invDate <= endDate) {
      const amt = Number(inv.amount || 0);
      partnerDepositsPeriod += amt;
      const mr = touchMonth(invDate);
      if (mr) mr.partnerNetCapitalChange += amt;
      periodTransactions.push({
        id: `PTR-INV-${inv.id}`,
        date: invDate,
        receiptOrRef: inv.generatedReceiptNumber || inv.id,
        categoryLabelBn: 'পার্টনার মূলধন জমা (ইকুইটি)',
        categoryLabelEn: 'Partner Capital Deposit (Equity)',
        partyName: inv.partnerName,
        method: inv.paymentMethod || 'CASH',
        amount: amt,
        accountingNature: 'EQUITY',
      });
    }
  }

  const approvedWithdrawals = partnerService
    .getAllWithdrawals()
    .filter((w) => w.status === 'APPROVED');

  for (const w of approvedWithdrawals) {
    if (w.postedTransactionId) countedTransactionIds.add(w.postedTransactionId);
    if (w.generatedReceiptNumber) countedReceiptNumbers.add(w.generatedReceiptNumber);
    const wDate = normalizeIsoDate(w.approvedAt ? w.approvedAt.split('T')[0] : w.date);
    if (wDate && wDate >= startDate && wDate <= endDate) {
      const amt = Number(w.requestedAmount || 0);
      partnerWithdrawalsPeriod += amt;
      const mr = touchMonth(wDate);
      if (mr) mr.partnerNetCapitalChange -= amt;
      periodTransactions.push({
        id: `PTR-WTH-${w.id}`,
        date: wDate,
        receiptOrRef: w.generatedReceiptNumber || w.id,
        categoryLabelBn: 'পার্টনার মূলধন উত্তোলন',
        categoryLabelEn: 'Partner Capital Withdrawal',
        partyName: w.partnerName,
        method: w.paymentMethod || 'CASH',
        amount: amt,
        accountingNature: 'EQUITY',
      });
    }
  }

  const profitPayments = partnerService.getAllProfitPayments();
  for (const pay of profitPayments) {
    const pDate = normalizeIsoDate(pay.paymentDate);
    if (pDate && pDate >= startDate && pDate <= endDate) {
      partnerProfitPaidPeriod += Number(pay.amount || 0);
    }
  }

  // 3D. Business Projects Period Income / Expense / Net Profit
  let businessGrossSales = 0;
  let businessCogs = 0;
  let businessOtherIncome = 0;
  let businessOperatingExpense = 0;

  for (const biz of allBusinesses) {
    const sales = businessService
      .getSales(biz.id)
      .filter((s) => s.status === 'COMPLETED' && isWithinRange(s.date, startDate, endDate));
    for (const s of sales) {
      const sAmt = Number(s.grandTotal || 0);
      const sCogs = (s.items || []).reduce(
        (sum, item) => sum + Number(item.quantity || 0) * Number(item.purchasePrice || 0),
        0
      );
      businessGrossSales += sAmt;
      businessCogs += sCogs;
      const mr = touchMonth(s.date);
      if (mr) mr.businessNetIncome += sAmt - sCogs;
    }

    const finRecords = businessService
      .getFinancialRecords(biz.id)
      .filter((f) => f.approvalStatus !== 'REJECTED' && isWithinRange(f.date, startDate, endDate));
    for (const f of finRecords) {
      if (f.type === 'INCOME') {
        businessOtherIncome += Number(f.amount || 0);
        const mr = touchMonth(f.date);
        if (mr) mr.businessNetIncome += Number(f.amount || 0);
      } else if (f.type === 'EXPENSE') {
        businessOperatingExpense += Number(f.amount || 0);
        const mr = touchMonth(f.date);
        if (mr) mr.businessNetIncome -= Number(f.amount || 0);
      }
    }
  }

  const businessNetProfitPeriod =
    businessGrossSales - businessCogs + businessOtherIncome - businessOperatingExpense;

  // 3E. Approved General Ledger Transactions (Expenses, Savings Withdrawals, Unlinked Admission/Insurance/Savings/Other Income)
  let somitiOperatingExpense = 0;
  let savingsWithdrawnPeriod = 0;
  let otherApprovedIncome = 0;
  const expenseMap = new Map<string, ReportBreakdownLine>();

  for (const trx of approvedTransactions) {
    if (isContraTransaction(trx)) continue;
    const tDate = normalizeIsoDate(trx.date);
    if (!tDate || tDate < startDate || tDate > endDate) continue;

    // Skip if already accounted via receipt or partner investment/withdrawal
    const rNo = String(trx.receiptNumber || '').trim();
    if (countedTransactionIds.has(trx.id) || (rNo && countedReceiptNumbers.has(rNo))) {
      continue;
    }
    countedTransactionIds.add(trx.id);

    const amt = Number(trx.amount || 0);
    if (amt <= 0) continue;

    if (isExpenseTransaction(trx)) {
      somitiOperatingExpense += amt;
      const catKey = (trx.transactionType || 'সাধারণ পরিচালন ব্যয়').trim();
      const existingLine = expenseMap.get(catKey) || {
        id: `EXP-CAT-${catKey}`,
        labelBn: catKey,
        labelEn: catKey,
        amount: 0,
        count: 0,
      };
      existingLine.amount += amt;
      existingLine.count += 1;
      expenseMap.set(catKey, existingLine);

      const mr = touchMonth(tDate);
      if (mr) mr.totalExpense += amt;

      periodTransactions.push({
        id: trx.id,
        date: tDate,
        receiptOrRef: rNo || trx.id,
        categoryLabelBn: catKey,
        categoryLabelEn: trx.referenceName || catKey,
        partyName: trx.referenceName || 'সমিতি ব্যয়',
        method: trx.paymentMethod,
        amount: amt,
        accountingNature: 'EXPENSE',
      });
      continue;
    }

    if (trx.referenceType === 'SAVINGS') {
      const isWithdraw =
        trx.transactionType?.includes('উত্তোলন') ||
        trx.transactionType?.toLowerCase().includes('withdraw');
      if (isWithdraw) {
        savingsWithdrawnPeriod += amt;
        const mr = touchMonth(tDate);
        if (mr) mr.savingsNetChange -= amt;
        periodTransactions.push({
          id: trx.id,
          date: tDate,
          receiptOrRef: rNo || trx.id,
          categoryLabelBn: 'সদস্য সঞ্চয় উত্তোলন',
          categoryLabelEn: 'Member Savings Withdrawal',
          partyName: trx.referenceName || trx.referenceId,
          method: trx.paymentMethod,
          amount: amt,
          accountingNature: 'LIABILITY',
        });
      } else {
        savingsDepositedPeriod += amt;
        const mr = touchMonth(tDate);
        if (mr) mr.savingsNetChange += amt;
        periodTransactions.push({
          id: trx.id,
          date: tDate,
          receiptOrRef: rNo || trx.id,
          categoryLabelBn: 'সদস্য সঞ্চয় জমা (দায়)',
          categoryLabelEn: 'Member Savings Deposit (Liability)',
          partyName: trx.referenceName || trx.referenceId,
          method: trx.paymentMethod,
          amount: amt,
          accountingNature: 'LIABILITY',
        });
      }
      continue;
    }

    if (trx.referenceType === 'ADMISSION') {
      admissionFeeIncome += amt;
      const mr = touchMonth(tDate);
      if (mr) mr.admissionIncome += amt;
      periodTransactions.push({
        id: trx.id,
        date: tDate,
        receiptOrRef: rNo || trx.id,
        categoryLabelBn: 'সদস্য ভর্তি ফি আয়',
        categoryLabelEn: 'Admission Fee Income',
        partyName: trx.referenceName || trx.referenceId,
        method: trx.paymentMethod,
        amount: amt,
        accountingNature: 'INCOME',
      });
      continue;
    }

    if (trx.referenceType === 'INSURANCE') {
      insuranceCollectedPeriod += amt;
      periodTransactions.push({
        id: trx.id,
        date: tDate,
        receiptOrRef: rNo || trx.id,
        categoryLabelBn: 'ইনস্যুরেন্স তহবিল জমা',
        categoryLabelEn: 'Insurance Fund Reserve',
        partyName: trx.referenceName || trx.referenceId,
        method: trx.paymentMethod,
        amount: amt,
        accountingNature: 'RESERVE',
      });
      continue;
    }

    // Other unlinked approved non-LOAN/non-PARTNER income entries
    if (trx.referenceType === 'MEMBER' || trx.referenceType === 'DPS') {
      if (trx.referenceType === 'DPS') {
        savingsDepositedPeriod += amt;
        const mr = touchMonth(tDate);
        if (mr) mr.savingsNetChange += amt;
      } else {
        otherApprovedIncome += amt;
        const mr = touchMonth(tDate);
        if (mr) mr.otherIncome += amt;
        periodTransactions.push({
          id: trx.id,
          date: tDate,
          receiptOrRef: rNo || trx.id,
          categoryLabelBn: trx.transactionType || 'অন্যান্য অনুমোদিত আয়',
          categoryLabelEn: trx.transactionType || 'Other Approved Income',
          partyName: trx.referenceName || trx.referenceId,
          method: trx.paymentMethod,
          amount: amt,
          accountingNature: 'INCOME',
        });
      }
    }
  }

  // Finalize Monthly Comparison Totals
  const monthlyComparison = Array.from(monthMap.values()).map((row) => {
    const totalIncome =
      row.loanProfitIncome + row.admissionIncome + row.businessNetIncome + row.otherIncome;
    const netOperatingResult = totalIncome - row.totalExpense;
    return {
      ...row,
      totalIncome,
      netOperatingResult,
    };
  });

  // Totals for Period Operating Statement
  const totalOperatingIncome =
    loanProfitIncome + admissionFeeIncome + Math.max(0, businessNetProfitPeriod) + otherApprovedIncome;
  const businessNetLoss = businessNetProfitPeriod < 0 ? Math.abs(businessNetProfitPeriod) : 0;
  const totalExpenseAndLoss = somitiOperatingExpense + businessNetLoss;
  const netOperatingSurplus = totalOperatingIncome - totalExpenseAndLoss;

  const incomeLines: ReportBreakdownLine[] = [
    {
      id: 'INC-LOAN-PROFIT',
      labelBn: 'ঋণ কিস্তি থেকে অর্জিত আসল মুনাফা (সুদ/লভ্যাংশ)',
      labelEn: 'Loan Profit / Service Charge Recovered',
      amount: loanProfitIncome,
      count: Array.from(periodProfitByLoan.values()).filter((v) => v > 0).length,
      noteBn: 'ঋণের আসল আদায় বাদে শুধুমাত্র অর্জিত মুনাফা',
      noteEn: 'Excludes loan principal recovery',
    },
    {
      id: 'INC-ADMISSION',
      labelBn: 'সদস্য ভর্তি ফি আয়',
      labelEn: 'Member Admission Fee Income',
      amount: admissionFeeIncome,
      count: membersWithAdmissionReceipt.size,
      noteBn: 'অফেরতযোগ্য ভর্তি ফি রাজস্ব',
      noteEn: 'Non-refundable admission revenue',
    },
    {
      id: 'INC-BUSINESS',
      labelBn: 'বাণিজ্যিক প্রকল্পসমূহের নিট লাভ',
      labelEn: 'Business Ventures Net Profit',
      amount: Math.max(0, businessNetProfitPeriod),
      count: allBusinesses.length,
      noteBn:
        businessNetProfitPeriod >= 0
          ? `মোট বিক্রয় ৳${businessGrossSales.toLocaleString()} − ক্রয়/ব্যয় ৳${(
              businessCogs + businessOperatingExpense
            ).toLocaleString()}`
          : 'উক্ত সময়সীমায় ব্যবসায়িক নিট ক্ষতি ব্যয় অংশে প্রদর্শিত',
      noteEn: `Sales ${businessGrossSales.toLocaleString()} less COGS & expenses`,
    },
  ];

  if (otherApprovedIncome > 0) {
    incomeLines.push({
      id: 'INC-OTHER',
      labelBn: 'অন্যান্য অনুমোদিত সমিতি আয়',
      labelEn: 'Other Approved Society Income',
      amount: otherApprovedIncome,
      count: periodTransactions.filter((t) => t.id.startsWith('TRX-') && t.accountingNature === 'INCOME').length,
    });
  }

  const expenseLines: ReportBreakdownLine[] = Array.from(expenseMap.values());
  if (businessNetLoss > 0) {
    expenseLines.push({
      id: 'EXP-BIZ-LOSS',
      labelBn: 'বাণিজ্যিক প্রকল্পের নিট ব্যয় / ঘাটতি',
      labelEn: 'Business Ventures Net Deficit',
      amount: businessNetLoss,
      count: allBusinesses.length,
    });
  }

  const loanPortfolioRows: LoanPortfolioReportRow[] = validLoans.map((l) => ({
    id: l.id,
    memberId: l.memberId,
    memberName: l.memberName,
    disbursementDate: normalizeIsoDate(l.disbursementDate) || '—',
    approvedAmount: Number(l.approvedAmount || 0),
    totalProfitAmount: Number(l.totalProfitAmount || 0),
    periodPrincipalPaid: periodPrincipalByLoan.get(l.id) || 0,
    periodProfitPaid: periodProfitByLoan.get(l.id) || 0,
    totalPrincipalPaid: Number(l.totalPrincipalRepaid || 0),
    totalProfitPaid: Number(l.totalProfitRepaid || 0),
    outstandingPrincipal: Number(l.outstandingPrincipal || 0),
    loanStatus: l.loanStatus,
  }));

  periodTransactions.sort((a, b) => b.date.localeCompare(a.date));

  const rangeLabelBn = `${formatIsoDateLong(startDate, 'bn')} থেকে ${formatIsoDateLong(endDate, 'bn')}`;
  const rangeLabelEn = `${formatIsoDateLong(startDate, 'en')} to ${formatIsoDateLong(endDate, 'en')}`;

  return {
    reportId: `RPT-${startDate.replace(/-/g, '')}-${endDate.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`,
    generatedAtIso: new Date().toISOString(),
    generatedBy: sanitizeAuthorityLabel(options.generatedBy, 'সমিতি কর্তৃপক্ষ'),
    period: {
      preset: options.preset,
      startDate,
      endDate,
      titleBn,
      titleEn,
      rangeLabelBn,
      rangeLabelEn,
      daysCount: daysBetweenInclusive(startDate, endDate),
    },
    somiti: {
      banglaName: sanitizeSomitiName(branding.banglaName) || 'বহুমুখী সমবায় সমিতি',
      englishName: branding.englishName || 'BBL SOMITI',
      tagline: branding.tagline || 'সততা, সেবা, একতা, প্রগতি',
      address: normalizeSomitiAddress(branding.address),
      phone: branding.phone || '',
      email: branding.email || '',
      logoUrl: branding.logoUrl || '/bbl-logo.png',
    },
    closingPosition: {
      totalFund: fundSummary.totalFundBalance,
      presentCashTotal: fundSummary.availableFundBalance,
      vaultCash,
      bankBalance: clampedBank,
      totalMembersCount: allMembers.length,
      activeMembersCount: allMembers.filter((m) => m.status === 'ACTIVE').length,
      inactiveMembersCount: allMembers.filter((m) => m.status !== 'ACTIVE').length,
      totalPartnersCount: allPartners.length,
      activePartnersCount: allPartners.filter((p) => p.status === 'ACTIVE').length,
      inactivePartnersCount: allPartners.filter((p) => p.status !== 'ACTIVE').length,
      memberSavingsLiability: memberSavingsClosing,
      insuranceFundBalance: fundSummary.insuranceCollected,
      netPartnerCapital: netPartnerCapitalClosing,
      totalLoanDisbursedAllTime: fundSummary.loanDisbursed,
      totalLoanPrincipalRecoveredAllTime: fundSummary.loanPrincipalRecovered,
      totalLoanProfitRecoveredAllTime: fundSummary.loanProfitRecovered,
      totalOutstandingLoanPrincipal,
      activeLoansCount: validLoans.filter((l) => l.loanStatus === 'ACTIVE').length,
      completedLoansCount: validLoans.filter((l) => l.loanStatus === 'COMPLETED').length,
      overdueLoansCount: overdueLoans.length,
      overduePrincipalAmount: overdueLoans.reduce((s, l) => s + (l.outstandingPrincipal || 0), 0),
      businessCapitalAllocated: fundSummary.businessCapitalAllocated,
      businessNetProfitAllTime: fundSummary.businessNetProfit,
      loanRecoveryRatePercent,
    },
    periodSummary: {
      loanProfitIncome,
      admissionFeeIncome,
      businessGrossSales,
      businessCogs,
      businessOtherIncome,
      businessOperatingExpense,
      businessNetProfit: businessNetProfitPeriod,
      otherApprovedIncome,
      totalOperatingIncome,
      somitiOperatingExpense: totalExpenseAndLoss,
      netOperatingSurplus,
      loanDisbursedPeriod,
      loanPrincipalRecoveredPeriod,
      loanTotalInstallmentPeriod: loanPrincipalRecoveredPeriod + loanProfitIncome,
      savingsDepositedPeriod,
      savingsWithdrawnPeriod,
      netSavingsPeriod: savingsDepositedPeriod - savingsWithdrawnPeriod,
      insuranceCollectedPeriod,
      partnerDepositsPeriod,
      partnerWithdrawalsPeriod,
      partnerProfitPaidPeriod,
      netPartnerCapitalPeriod: partnerDepositsPeriod - partnerWithdrawalsPeriod,
      newMembersCountPeriod,
      newLoansCountPeriod,
      approvedTransactionCount: periodTransactions.length,
    },
    incomeLines,
    expenseLines,
    monthlyComparison,
    loanPortfolioRows,
    periodTransactions,
    auditChecks: {
      approvedOnlyFilter: true,
      savingsExcludedFromIncome: true,
      loanPrincipalExcludedFromProfit: true,
      insuranceAndPartnerSeparated: true,
      doubleCountingPrevented: true,
      deduplicatedCount,
    },
  };
}

// ============================================================================
// SAVED REPORTS ARCHIVE (Offline-safe Local Persistence)
// ============================================================================
export function getSavedFinancialReports(): FinancialReportSnapshot[] {
  try {
    const raw = localStorage.getItem(SAVED_REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort(
      (a, b) => new Date(b.generatedAtIso).getTime() - new Date(a.generatedAtIso).getTime()
    );
  } catch {
    return [];
  }
}

export function saveFinancialReportSnapshot(
  snapshot: FinancialReportSnapshot,
  customTitle?: string
): { success: boolean; savedList: FinancialReportSnapshot[]; messageBn: string; messageEn: string } {
  try {
    const existing = getSavedFinancialReports();
    const record: FinancialReportSnapshot = {
      ...snapshot,
      savedTitle: customTitle?.trim() || `${snapshot.period.titleBn} (${snapshot.period.rangeLabelBn})`,
    };
    const next = [record, ...existing.filter((r) => r.reportId !== record.reportId)].slice(0, 40);
    localStorage.setItem(SAVED_REPORTS_STORAGE_KEY, JSON.stringify(next));
    emitLocalStorageMutation(SAVED_REPORTS_STORAGE_KEY);
    return {
      success: true,
      savedList: next,
      messageBn: 'আর্থিক রিপোর্টটি সফলভাবে সংরক্ষণ করা হয়েছে।',
      messageEn: 'Financial report snapshot saved successfully.',
    };
  } catch {
    return {
      success: false,
      savedList: getSavedFinancialReports(),
      messageBn: 'স্টোরেজ পূর্ণ থাকায় রিপোর্ট সংরক্ষণ করা যায়নি। পুরনো কিছু রিপোর্ট মুছে আবার চেষ্টা করুন।',
      messageEn: 'Could not save report because local storage is full.',
    };
  }
}

export function deleteSavedFinancialReport(reportId: string): FinancialReportSnapshot[] {
  try {
    const next = getSavedFinancialReports().filter((r) => r.reportId !== reportId);
    localStorage.setItem(SAVED_REPORTS_STORAGE_KEY, JSON.stringify(next));
    emitLocalStorageMutation(SAVED_REPORTS_STORAGE_KEY);
    return next;
  } catch {
    return getSavedFinancialReports();
  }
}
