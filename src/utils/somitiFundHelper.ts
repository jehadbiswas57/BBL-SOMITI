import { FinancialState, TransactionRecord } from '../types/dashboard';
import {
  memberService,
  registerSomitiFundProvider,
  SomitiFundCheckSnapshot,
} from '../services/memberService';
import { partnerService } from '../services/partnerService';
import { partnerFinancialService } from '../services/partnerFinancialService';
import { businessService } from '../services/businessService';
import { deduplicatePartnerList } from './partnerIdentityHelper';

export interface SomitiAvailableFundReport extends SomitiFundCheckSnapshot {
  admissionFeesCollected: number;
  insuranceCollected: number;
  loanPrincipalRecovered: number;
  loanProfitRecovered: number;
  totalInstallmentCollected: number;
  savingsDeposited: number;
  savingsWithdrawn: number;
  businessCapitalAllocated: number;
  businessNetProfit: number;
  somitiGeneralExpenses: number;
}

function loadTransactionsFromStorage(): TransactionRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem('bbl_transactions_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface SomitiFundCalcOptions {
  generalExpensesFallback?: number;
  preferGeneralExpensesFallback?: boolean;
}

/**
 * Single authoritative calculation of BBL Somiti's live liquid fund ("বর্তমান ব্যালেন্স / ফান্ড")
 * and main fund ("মেইন ফান্ড"). Matches DashboardMainView KPI Cards 14 & 15 100%.
 */
export function getSomitiAvailableFundSummary(
  transactionsOverride?: TransactionRecord[],
  options?: SomitiFundCalcOptions
): SomitiAvailableFundReport {
  const allMembers = memberService.getAllMembers();
  const allLoans = memberService.getAllLoans();
  const approvedLoans = allLoans.filter(
    (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
  );

  const admissionFeesCollected = allMembers.reduce((sum, m) => sum + (m.admissionFeePaid || 0), 0);
  const insuranceCollected = allMembers.reduce((sum, m) => sum + (m.insuranceFeePaid || 0), 0);
  const savingsDeposited = allMembers.reduce((sum, m) => sum + (m.totalSavingsDeposits || 0), 0);
  const savingsWithdrawn = allMembers.reduce((sum, m) => sum + (m.totalSavingsWithdrawals || 0), 0);

  const loanDisbursed = approvedLoans.reduce((sum, l) => sum + (l.approvedAmount || 0), 0);
  const loanPrincipalRecovered = approvedLoans.reduce((sum, l) => sum + (l.totalPrincipalRepaid || 0), 0);
  const loanProfitRecovered = approvedLoans.reduce((sum, l) => sum + (l.totalProfitRepaid || 0), 0);
  const totalInstallmentCollected = loanPrincipalRecovered + loanProfitRecovered;

  const rawPartners = partnerService.getAllPartners();
  const allInvestments = partnerService.getAllInvestments();
  const allPartners = deduplicatePartnerList(rawPartners, allInvestments).partners;
  const partnerBreakdowns = allPartners.map((p) =>
    partnerFinancialService.getPartnerAccountBreakdown(p.id)
  );
  const totalApprovedInvFallback = allInvestments
    .filter(
      (i) =>
        i.approvalStatus === 'APPROVED' ||
        (i as { status?: string }).status === 'ACTIVE' ||
        (i as { status?: string }).status === 'CONFIRMED'
    )
    .reduce((sum, i) => sum + (i.amount || 0), 0);

  const partnerDeposits =
    allPartners.length > 0
      ? partnerBreakdowns.reduce((sum, b) => sum + (b.totalExternalDeposits || 0), 0)
      : totalApprovedInvFallback;

  const partnerWithdrawals =
    allPartners.length > 0
      ? partnerBreakdowns.reduce((sum, b) => sum + (b.totalWithdrawals || 0), 0)
      : partnerService
          .getAllWithdrawals()
          .filter((w) => w.status === 'APPROVED')
          .reduce((sum, w) => sum + (w.requestedAmount || 0), 0);

  const allBusinesses = businessService.getAllBusinesses();
  let businessCapitalAllocated = 0;
  let businessNetProfit = 0;
  allBusinesses.forEach((b) => {
    businessCapitalAllocated += b.initialCapital || 0;
    const m = businessService.getBusinessDashboardMetrics(b.id);
    businessNetProfit += m.netProfit || 0;
  });

  const transactions = transactionsOverride ?? loadTransactionsFromStorage();
  const expenseTransactions = transactions.filter(
    (t) =>
      !t.id?.startsWith('TRX-CONTRA') &&
      !t.transactionType?.includes('কন্ট্রা') &&
      (t.referenceType === 'EXPENSE' ||
        t.transactionType?.toLowerCase().includes('খরচ') ||
        t.transactionType?.toLowerCase().includes('ব্যয়'))
  );
  const hasSyncedExpenseRows = expenseTransactions.length > 0;
  const computedGeneralExpenses = expenseTransactions.reduce(
    (sum, t) => sum + (t.amount || 0),
    0
  );

  const hasValidExpenseFallback =
    typeof options?.generalExpensesFallback === 'number' &&
    !Number.isNaN(options.generalExpensesFallback);

  const somitiGeneralExpenses =
    hasValidExpenseFallback &&
    (options?.preferGeneralExpensesFallback ||
      (!hasSyncedExpenseRows && (options?.generalExpensesFallback || 0) > 0))
      ? Math.max(0, options!.generalExpensesFallback!)
      : computedGeneralExpenses;

  const memberInflows =
    admissionFeesCollected + insuranceCollected + totalInstallmentCollected + savingsDeposited;
  const businessNetImpact = businessNetProfit - businessCapitalAllocated;

  const availableFundBalance =
    partnerDeposits -
    partnerWithdrawals +
    admissionFeesCollected +
    insuranceCollected +
    totalInstallmentCollected +
    savingsDeposited -
    loanDisbursed -
    somitiGeneralExpenses -
    savingsWithdrawn +
    businessNetProfit -
    businessCapitalAllocated;

  const totalFundBalance =
    partnerDeposits -
    partnerWithdrawals +
    savingsDeposited +
    insuranceCollected +
    admissionFeesCollected +
    businessNetProfit -
    businessCapitalAllocated -
    savingsWithdrawn;

  return {
    availableFundBalance,
    totalFundBalance,
    partnerDeposits,
    partnerWithdrawals,
    memberInflows,
    loanDisbursed,
    generalExpenses: somitiGeneralExpenses,
    businessNetImpact,
    admissionFeesCollected,
    insuranceCollected,
    loanPrincipalRecovered,
    loanProfitRecovered,
    totalInstallmentCollected,
    savingsDeposited,
    savingsWithdrawn,
    businessCapitalAllocated,
    businessNetProfit,
    somitiGeneralExpenses,
  };
}

/**
 * Builds a complete live FinancialState synchronized with all Somiti modules
 * so Dashboard, Fund Accounting, Reports, Chart of Accounts, Calculator, and AI
 * always display identical Present Balance (Formula 1) and Main Fund / Total Balance (Formula 2).
 */
export function buildLiveFinancialState(
  baseState: FinancialState,
  transactionsOverride?: TransactionRecord[],
  options?: SomitiFundCalcOptions
): FinancialState {
  const summary = getSomitiAvailableFundSummary(transactionsOverride, options);

  const allMembers = memberService.getAllMembers();
  const allLoans = memberService.getAllLoans();
  const allReceipts = memberService.getAllReceipts();
  const allPartners = deduplicatePartnerList(
    partnerService.getAllPartners(),
    partnerService.getAllInvestments()
  ).partners;
  const allBusinesses = businessService.getAllBusinesses();

  const approvedLoans = allLoans.filter(
    (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
  );
  const activeLoans = allLoans.filter((l) => l.loanStatus === 'ACTIVE');
  const completedLoans = allLoans.filter((l) => l.loanStatus === 'COMPLETED');
  const overdueLoans = allLoans.filter((l) => l.loanStatus === 'OVERDUE');
  const pendingLoans = allLoans.filter((l) => l.loanStatus === 'PENDING_APPROVAL');
  const approvedUndisbursed = allLoans.filter((l) => l.loanStatus === 'APPROVED');

  const nowDate = new Date();
  const todayISO = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(
    nowDate.getDate()
  ).padStart(2, '0')}`;
  const monthPrefix = todayISO.slice(0, 7);

  const isDisbursementVoucher = (r: (typeof allReceipts)[0]) => {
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
  };

  const getReceiptSplit = (r: (typeof allReceipts)[0]) => {
    let instAmt = 0;
    let savAmt = 0;
    if (r.itemizedLines && r.itemizedLines.length > 0) {
      r.itemizedLines.forEach((line) => {
        const lbl = line.label || '';
        const amt = Number(line.amount) || 0;
        if (lbl.includes('কিস্তি') || lbl.includes('Installment')) instAmt += amt;
        else if (lbl.includes('সঞ্চয়') || lbl.includes('সঞ্চয়') || lbl.includes('Savings')) savAmt += amt;
      });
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
    }
    return { instAmt, savAmt };
  };

  const postedReceipts = allReceipts.filter((r) => r.postedStatus !== 'REVERSED' && !isDisbursementVoucher(r));
  const todayLoanCollection = postedReceipts
    .filter((r) => r.paymentDate === todayISO)
    .reduce((s, r) => s + getReceiptSplit(r).instAmt, 0);
  const thisMonthLoanCollection = postedReceipts
    .filter((r) => (r.paymentDate || '').startsWith(monthPrefix))
    .reduce((s, r) => s + getReceiptSplit(r).instAmt, 0);

  // Savings deposits: include savings portions from combined receipts + legacy SAVINGS_DEPOSIT receipts + no-receipt approved SAVINGS_DEPOSIT requests + unlinked journal savings deposits
  const receiptSavingsToday = postedReceipts
    .filter((r) => r.paymentDate === todayISO)
    .reduce((s, r) => s + getReceiptSplit(r).savAmt, 0);
  const receiptSavingsMonth = postedReceipts
    .filter((r) => (r.paymentDate || '').startsWith(monthPrefix))
    .reduce((s, r) => s + getReceiptSplit(r).savAmt, 0);

  const countedTrxIds = new Set(
    postedReceipts.map((r) => r.transactionId).filter(Boolean) as string[]
  );
  const noReceiptSavingsRequests = memberService
    .getAllPaymentRequests()
    .filter(
      (p) =>
        p.status === 'APPROVED' &&
        p.type === 'SAVINGS_DEPOSIT' &&
        !p.generatedReceiptNumber &&
        !(p.postedTransactionId && countedTrxIds.has(p.postedTransactionId))
    );
  noReceiptSavingsRequests.forEach((p) => {
    if (p.postedTransactionId) countedTrxIds.add(p.postedTransactionId);
  });

  const reqSavingsToday = noReceiptSavingsRequests
    .filter((p) => (p.depositDate || p.submittedDate) === todayISO)
    .reduce((s, p) => s + (p.savingsAmount ?? p.requestedAmount ?? 0), 0);
  const reqSavingsMonth = noReceiptSavingsRequests
    .filter((p) => ((p.depositDate || p.submittedDate) || '').startsWith(monthPrefix))
    .reduce((s, p) => s + (p.savingsAmount ?? p.requestedAmount ?? 0), 0);

  const directSavTrxs = (transactionsOverride ?? loadTransactionsFromStorage()).filter(
    (t) =>
      t.approvalStatus === 'POSTED' &&
      t.referenceType === 'SAVINGS' &&
      !t.receiptNumber &&
      !countedTrxIds.has(t.id) &&
      !t.transactionType?.includes('উত্তোলন') &&
      !t.transactionType?.toLowerCase().includes('withdraw')
  );
  const trxSavingsToday = directSavTrxs
    .filter((t) => t.date === todayISO)
    .reduce((s, t) => s + (t.amount || 0), 0);
  const trxSavingsMonth = directSavTrxs
    .filter((t) => (t.date || '').startsWith(monthPrefix))
    .reduce((s, t) => s + (t.amount || 0), 0);

  const todaySavingsCollection = receiptSavingsToday + reqSavingsToday + trxSavingsToday;
  const thisMonthSavingsCollection = receiptSavingsMonth + reqSavingsMonth + trxSavingsMonth;

  let businessIncome = 0;
  let businessExpense = 0;
  allBusinesses.forEach((b) => {
    const m = businessService.getBusinessDashboardMetrics(b.id);
    businessIncome += m.totalSales || 0;
    businessExpense += m.totalExpenses || 0;
  });

  // Preserve bank channel split strictly bounded inside total liquid fund (Formula 1)
  const clampedBankBalance =
    summary.availableFundBalance > 0
      ? Math.min(Math.max(0, Number(baseState.bankBalance) || 0), summary.availableFundBalance)
      : 0;
  const vaultCash = summary.availableFundBalance - clampedBankBalance;

  const netPartnerCapital = Math.max(0, summary.partnerDeposits - summary.partnerWithdrawals);
  const memberSavingsLiability = Math.max(0, summary.savingsDeposited - summary.savingsWithdrawn);
  const somitiTotalIncome =
    summary.admissionFeesCollected + summary.loanProfitRecovered + summary.businessNetProfit;
  const somitiTotalExpense = summary.somitiGeneralExpenses;
  const somitiNetProfit = somitiTotalIncome - somitiTotalExpense;

  const pendingLoanRequestsCount =
    pendingLoans.length +
    memberService.getAllLoanRequests().filter((r) => r.status === 'PENDING').length;
  const pendingPartnerRequestsCount =
    partnerService.getAllPartnerPaymentRequests().filter((r) => r.status === 'PENDING').length +
    partnerService.getAllWithdrawals().filter((w) => w.status === 'PENDING').length;

  return {
    ...baseState,
    presentCash: vaultCash,
    bankBalance: clampedBankBalance,
    availableCashAndBank: summary.availableFundBalance,
    totalFund: summary.totalFundBalance,
    totalInvestmentCapital: summary.partnerDeposits,
    totalPartnerDeposits: summary.partnerDeposits,
    totalMemberSavingsDeposits: summary.savingsDeposited,
    totalAdmissionFeesCollected: summary.admissionFeesCollected,
    totalInsuranceCollected: summary.insuranceCollected,
    otherCollections: baseState.otherCollections || 0,
    totalApprovedExpenses: summary.somitiGeneralExpenses,
    totalBusinessInvestment: summary.businessCapitalAllocated,
    businessIncome,
    businessExpense,
    businessNetProfit: summary.businessNetProfit,
    somitiTotalIncome,
    somitiTotalExpense,
    somitiNetProfit,

    totalLoanDisbursed: summary.loanDisbursed,
    totalLoanPrincipalRecovered: summary.loanPrincipalRecovered,
    totalLoanProfitRecovered: summary.loanProfitRecovered,
    totalOutstandingLoanPrincipal: approvedLoans.reduce(
      (sum, l) => sum + (l.outstandingPrincipal || 0),
      0
    ),
    pendingLoanApplicationsCount: pendingLoanRequestsCount,
    approvedUndisbursedLoansCount: approvedUndisbursed.length,
    activeLoansCount: activeLoans.length,
    fullyPaidLoansCount: completedLoans.length,
    overdueLoansCount: overdueLoans.length,
    overdueInstallmentsAmount: overdueLoans.reduce(
      (sum, l) => sum + (l.outstandingPrincipal || 0),
      0
    ),
    todayLoanCollection,
    thisMonthLoanCollection,

    totalSavingsDeposits: summary.savingsDeposited,
    totalSavingsWithdrawals: summary.savingsWithdrawn,
    memberSavingsLiability,
    todaySavingsCollection,
    thisMonthSavingsCollection,
    pendingSavingsWithdrawalsCount: baseState.pendingSavingsWithdrawalsCount || 0,

    insuranceFundBalance: summary.insuranceCollected,
    activeInsuranceMembersCount: allMembers.filter(
      (m) => m.status === 'ACTIVE' && (m.insuranceFeePaid || 0) > 0
    ).length,
    inactiveInsuranceMembersCount: allMembers.filter(
      (m) => m.status !== 'ACTIVE' || (m.insuranceFeePaid || 0) <= 0
    ).length,
    admissionFeesPending: allMembers.reduce(
      (sum, m) => sum + Math.max(0, (m.admissionFeeRequired || 0) - (m.admissionFeePaid || 0)),
      0
    ),

    totalMembersCount: allMembers.length,
    activeMembersCount: allMembers.filter((m) => m.status === 'ACTIVE').length,
    inactiveMembersCount: allMembers.filter((m) => m.status !== 'ACTIVE').length,
    newMemberApplicationsCount: baseState.newMemberApplicationsCount || 0,
    totalPartnersCount: allPartners.length,
    activePartnersCount: allPartners.filter((p) => p.status === 'ACTIVE').length,
    totalPartnerCapital: netPartnerCapital,
    totalPartnerWithdrawals: summary.partnerWithdrawals,
    pendingPartnerRequestsCount,
  };
}

export function checkLoanDisbursementFund(
  requiredPrincipal: number,
  transactionsOverride?: TransactionRecord[]
): {
  hasEnoughFunds: boolean;
  requiredAmount: number;
  availableFundBalance: number;
  totalFundBalance: number;
  shortfallAmount: number;
  remainingAfterDisbursement: number;
  summary: SomitiAvailableFundReport;
} {
  const summary = getSomitiAvailableFundSummary(transactionsOverride);
  const req = Math.max(0, Number(requiredPrincipal) || 0);
  const hasEnoughFunds = summary.availableFundBalance >= req;
  const shortfallAmount = hasEnoughFunds ? 0 : Math.max(0, req - summary.availableFundBalance);
  const remainingAfterDisbursement = summary.availableFundBalance - req;

  return {
    hasEnoughFunds,
    requiredAmount: req,
    availableFundBalance: summary.availableFundBalance,
    totalFundBalance: summary.totalFundBalance,
    shortfallAmount,
    remainingAfterDisbursement,
    summary,
  };
}

// Register live Somiti fund provider inside memberService without circular imports
registerSomitiFundProvider(() => getSomitiAvailableFundSummary());
