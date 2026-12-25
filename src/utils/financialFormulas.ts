import { FinancialState } from '../types/dashboard';

export interface FormulaCalculationResult {
  formulaAValue: number;
  formulaBValue: number;
  ledgerCashValue: number;
  formulaAVsLedgerDiff: number;
  formulaBVsLedgerDiff: number;
  reconciliationItems: {
    labelBn: string;
    labelEn: string;
    amount: number;
    impact: 'INCREASE' | 'DECREASE' | 'NEUTRAL';
    noteBn: string;
    noteEn: string;
  }[];
}

/**
 * Calculates Canonical Formula 1 (বর্তমান ব্যালেন্স), Formula 2 (মেইন ফান্ড / টোটাল ব্যালেন্স),
 * and System Verified Ledger Cash (হাতে নগদ + ব্যাংক)।
 *
 * সূত্র ১ (বর্তমান ব্যালেন্স):
 * পার্টনার ডিপোজিট − পার্টনার মূলধন উত্তোলন + ভর্তি ফি + বীমা ফি + কিস্তি জমা + সঞ্চয় জমা
 *   − লোন বিতরণ − ইত্যাদি খরচ − সঞ্চয় উত্তোলন + ব্যবসায় লাভ জমা − ব্যবসার ডিপোজিট
 *
 * সূত্র ২ (মেইন ফান্ড / টোটাল ব্যালেন্স):
 * পার্টনার ডিপোজিট − পার্টনার মূলধন উত্তোলন + সঞ্চয় জমা + বীমা জমা + ভর্তি ফি + ব্যবসায়িক লাভ
 *   − ব্যবসার ডিপোজিট − সঞ্চয় উত্তোলন
 */
export function calculateFinancialFormulas(state: FinancialState): FormulaCalculationResult {
  const totalLoanRecovery =
    (state.totalLoanPrincipalRecovered || 0) + (state.totalLoanProfitRecovered || 0);
  const partnerDeposits = state.totalInvestmentCapital || state.totalPartnerDeposits || 0;
  const partnerWithdrawals = state.totalPartnerWithdrawals || 0;
  const businessProfit = state.businessNetProfit || 0;
  const businessDeposit = state.totalBusinessInvestment || 0;

  // 1. Canonical Formula 1 (বর্তমান ব্যালেন্স / Present Liquid Balance)
  const formulaAValue =
    partnerDeposits -
    partnerWithdrawals +
    (state.totalAdmissionFeesCollected || 0) +
    (state.totalInsuranceCollected || 0) +
    totalLoanRecovery +
    (state.totalSavingsDeposits || 0) -
    (state.totalLoanDisbursed || 0) -
    (state.totalApprovedExpenses || 0) -
    (state.totalSavingsWithdrawals || 0) +
    businessProfit -
    businessDeposit;

  // 2. Canonical Formula 2 (মেইন ফান্ড / টোটাল ব্যালেন্স)
  const formulaBValue =
    partnerDeposits -
    partnerWithdrawals +
    (state.totalSavingsDeposits || 0) +
    (state.totalInsuranceCollected || 0) +
    (state.totalAdmissionFeesCollected || 0) +
    businessProfit -
    businessDeposit -
    (state.totalSavingsWithdrawals || 0);

  // 3. System Verified Ledger Cash & Bank (Vault Cash 1001 + Bank A/C 1002/1003)
  const ledgerCashValue = (state.presentCash || 0) + (state.bankBalance || 0);

  // 4. Reconciliation Bridge
  const formulaAVsLedgerDiff = formulaAValue - ledgerCashValue;
  const formulaBVsLedgerDiff = formulaBValue - ledgerCashValue;

  const reconciliationItems = [
    {
      labelBn: 'পার্টনার মূলধন উত্তোলন (অনুমোদিত)',
      labelEn: 'Approved Partner Capital Withdrawals',
      amount: partnerWithdrawals,
      impact: 'DECREASE' as const,
      noteBn: 'পার্টনারদের অনুমোদিত মূলধন উত্তোলন সূত্র ১ ও সূত্র ২ উভয় থেকেই সরাসরি বিয়োগ করা হয়েছে।',
      noteEn: 'Approved partner capital withdrawals are deducted from both Formula 1 and Formula 2.',
    },
    {
      labelBn: 'মোট অনুমোদিত পরিচালন খরচ (ইত্যাদি খরচ)',
      labelEn: 'Total Approved Operating Expenses',
      amount: state.totalApprovedExpenses || 0,
      impact: 'DECREASE' as const,
      noteBn: 'বর্তমান ব্যালেন্স (সূত্র ১) থেকে অফিস ও পরিচালন ব্যয় বিয়োগ হয়; মেইন ফান্ড (সূত্র ২)-এ মূল পুঁজির হিসাব অপরিবর্তিত থাকে।',
      noteEn: 'Operating expenses reduce liquid Present Balance (Formula 1) while gross fund structure stays intact in Formula 2.',
    },
    {
      labelBn: 'মাঠে বিতরণকৃত ও অনাদায়ী ঋণ মূলধন',
      labelEn: 'Net Outstanding Loan Principal in Field',
      amount: Math.max(0, (state.totalLoanDisbursed || 0) - (state.totalLoanPrincipalRecovered || 0)),
      impact: 'DECREASE' as const,
      noteBn: 'বিতরণকৃত ঋণ (−) ও কিস্তি আদায় (+) সূত্র ১-এ যুক্ত হওয়ায় মেইন ফান্ডের তুলনায় নগদ তারল্য কম বা বেশি হয়।',
      noteEn: 'Difference between Main Fund and Present Balance primarily reflects loans currently deployed with members.',
    },
    {
      labelBn: 'ব্যবসায়িক প্রকল্প নিট প্রভাব (লাভ − ডিপোজিট)',
      labelEn: 'Business Net Impact (Profit − Deposit)',
      amount: businessProfit - businessDeposit,
      impact: (businessProfit - businessDeposit >= 0 ? 'INCREASE' : 'DECREASE') as 'INCREASE' | 'DECREASE',
      noteBn: 'ব্যবসায় বরাদ্দকৃত মূলধন (−) এবং অর্জিত নিট মুনাফা (+) উভয় সূত্রেই সমন্বিত হয়েছে।',
      noteEn: 'Allocated business capital and net business profit are included identically across Formula 1 and Formula 2.',
    },
  ];

  return {
    formulaAValue,
    formulaBValue,
    ledgerCashValue,
    formulaAVsLedgerDiff,
    formulaBVsLedgerDiff,
    reconciliationItems,
  };
}
