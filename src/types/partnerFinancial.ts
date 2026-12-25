import { PaymentMethod } from './member';

export type MonthlyContributionStatus = 'PAID' | 'UNPAID' | 'PARTIALLY_PAID' | 'NOT_DUE' | 'EXEMPTED';

export interface PartnerFinancialSettings {
  initialDepositTarget: number; // default: 10000
  initialDepositEffectiveDate: string; // e.g. "2026-01-01"
  monthlyContributionAmount: number; // default: 2500
  monthlyContributionDueDay: number; // default: 10 (10th of every month)
  monthlyContributionStartPolicy: 'NEXT_MONTH' | 'CURRENT_MONTH'; // default: 'NEXT_MONTH' (month following admission)
  autoDeductFromAdditionalBalance: boolean; // default: true
  allowPartialContribution: boolean; // default: true
  monthlyContributionShareEligible: boolean; // default: false (monthly contribution excluded from equity share)
  additionalCapitalShareEligible: boolean; // default: true (additional balance counts towards share)
  updatedAt: string;
  updatedBy: string;
}

export interface PartnerFinancialSettingsHistory {
  id: string;
  effectiveDate: string;
  initialDepositTarget: number;
  monthlyContributionAmount: number;
  monthlyContributionDueDay: number;
  changedBy: string;
  reason: string;
  timestamp: string;
}

export interface PartnerShareCalculation {
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  designationTitle?: string;
  shareEligibleCapital: number;
  initialCapitalComponent: number;
  additionalBalanceComponent: number;
  monthlyContributionComponent: number;
  monthlyContributionIncluded: boolean;
  totalSocietyEligibleCapital: number;
  calculatedSharePercent: number; // e.g. 15.75
  formulaTextBn: string; // e.g. "(৳ ৫০,০০০ ÷ ৳ ৩,০০,০০০) × ১০০ = ১৬.৬৭%"
  rank: number;
  totalActivePartnersWithCapital: number;
  asOfDate: string;
}

export interface SharePercentageHistorySnapshot {
  id: string;
  partnerId: string;
  effectiveDate: string;
  sharePercent: number;
  eligibleCapital: number;
  transactionAmount?: number;
  totalCapital: number;
  triggerEvent: 'DEPOSIT' | 'WITHDRAWAL' | 'NEW_PARTNER' | 'POLICY_UPDATE' | 'MANUAL_RECALC';
  reasonBn: string;
  timestamp: string;
}

export interface PartnerAgreementClause {
  id: string;
  clauseNumber: number;
  titleBn: string;
  contentBn: string;
  isMandatory: boolean;
}

export interface PartnerAgreementTemplate {
  id: string;
  titleBn: string;
  version: string;
  effectiveDate: string;
  somitiAddress?: string;
  regNumber?: string;
  footerNoteBn?: string;
  clauses: PartnerAgreementClause[];
  status: 'PUBLISHED' | 'DRAFT';
  updatedAt: string;
  updatedBy: string;
}

export interface MonthlyContributionRecord {
  id: string; // e.g. "MC-BBL1001-2026-07"
  partnerId: string;
  partnerName: string;
  monthKey: string; // "2026-07"
  monthLabelBn: string; // "জুলাই ২০২৬"
  dueDate: string; // "2026-07-10"
  targetAmount: number; // 2500
  paidAmount: number; // 0 or partial or full
  outstandingAmount: number; // targetAmount - paidAmount
  status: MonthlyContributionStatus;
  paidDate?: string;
  paymentSource?: 'ADDITIONAL_BALANCE' | 'DIRECT_DEPOSIT' | 'EXEMPTION';
  receiptNumber?: string;
  transactionId?: string;
  notes?: string;
}

export interface DepositAllocationResult {
  totalDepositAmount: number;
  allocatedToInitial: number;
  allocatedToAdditional: number;
  newInitialBalance: number;
  newAdditionalBalance: number;
  isInitialTargetCompleted: boolean;
  remainingInitialTarget: number;
  receiptNumber: string;
  transactionId: string;
  breakdownNote: string;
  monthlyDeductedAmount?: number;
  monthlyDeductedMonths?: string[];
}

export interface PartnerAccountBreakdown {
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  admissionDate: string;

  // Account 1: Initial Deposit Target
  initialDepositTarget: number;
  currentInitialDeposit: number;
  remainingInitialDeposit: number;
  initialDepositStatus: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING';

  // Account 2: Additional Balance
  totalAdditionalDeposits: number;
  currentAdditionalBalance: number; // Never negative
  totalMonthlyDeductions: number;
  totalWithdrawals: number;

  // Account 3: Monthly Contribution
  totalMonthlyContributionsDue: number;
  totalMonthlyContributionsPaid: number;
  totalMonthlyContributionsOutstanding: number;
  directMonthlyDeposits: number;
  unpaidMonthsCount: number;
  paidMonthsCount: number;

  // Strictly Enforced Calculation Rules:
  // Total External Deposits = Actual Initial Deposits + New Additional Deposits (excludes monthly contributions)
  totalExternalDeposits: number;
  // Current Total Financial Balance = Current Initial Deposit + Current Additional Balance
  currentTotalFinancialBalance: number;
}

export interface CustomDesignation {
  id: string;
  titleBn: string;
  titleEn?: string;
  description?: string;
  isDefault?: boolean;
  createdAt: string;
}

export interface PartnerDesignationHistory {
  id: string;
  partnerId: string;
  oldDesignation: string;
  newDesignation: string;
  changedBy: string;
  changedAt: string;
  reason?: string;
}

export interface PartnerFinancialDashboardStats {
  totalPartners: number;
  activePartners: number;
  inactivePartners: number;
  pendingApplications: number;
  totalActualDeposits: number; // Initial + Additional external deposits
  totalInitialDeposits: number;
  totalAdditionalBalances: number;
  totalMonthlyContributions: number;
  totalOutstandingMonthlyDue: number;
  totalApprovedWithdrawals: number;
  totalOutstandingInitialDeposits: number;
  partnersWithUnpaidMonthly: number;
}

export interface PartnerSevenFinancialCardsData {
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  // 1. TOTAL DEPOSIT (Initial + Additional)
  totalDeposit: number;
  totalDepositNote: string;
  // 2. INITIAL CAPITAL
  initialTarget: number;
  initialDeposited: number;
  initialRemaining: number;
  initialStatus: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING';
  initialPercent: number;
  // 3. MONTHLY CONTRIBUTION
  monthlyCollected: number;
  monthlyPaidMonths: number;
  monthlyDueMonths: number;
  monthlyOutstanding: number;
  // 4. ADDITIONAL BALANCE
  additionalTotalDeposits: number;
  additionalMonthlyAllocated: number;
  additionalAvailable: number;
  // 5. TOTAL WITHDRAWAL
  totalApprovedWithdrawal: number;
  withdrawalCount: number;
  // 6. CURRENT FINANCIAL POSITION (= Initial Deposited + Remaining Additional)
  currentFinancialPosition: number;
  // 7. ADMIN-ASSIGNED PROFIT
  profitMode: 'FIXED' | 'PERCENTAGE';
  profitAssignedAmount: number;
  profitAssignedPercent: number;
  profitPeriod: string;
  profitPaid: number;
  profitPending: number;
}

