import { LoanDueDayRule, LoanScheduleInstallment, RepaymentFrequency } from '../types/member';

export type LoanCalculationMethod = 'FLAT' | 'REDUCING';

export interface LoanCalculationParams {
  principal: number;
  profitRatePercent: number; // e.g. 10%
  installmentCount: number; // e.g. 6, 12, 26, 52, 11.5, 12.5
  calculationMethod: LoanCalculationMethod;
  firstInstallmentDate: string; // YYYY-MM-DD
  repaymentFrequency?: RepaymentFrequency; // 'MONTHLY' | 'WEEKLY'
  durationMonths?: number; // e.g. 6 or 12
  dueDayRule?: LoanDueDayRule;
  customDueDay?: number;
}

export interface LoanCalculationResult {
  principal: number;
  profitRatePercent: number;
  installmentCount: number;
  calculationMethod: LoanCalculationMethod;
  repaymentFrequency: RepaymentFrequency;
  durationMonths: number;
  firstInstallmentDate: string;
  totalProfitAmount: number;
  totalPayableAmount: number;
  regularInstallmentAmount: number;
  lastInstallmentAmount: number;
  totalPaymentCount: number;
  isFractional: boolean;
  schedule: LoanScheduleInstallment[];
}

/**
 * Formats a JS Date in local calendar YYYY-MM-DD without UTC timezone shifting.
 */
export function formatLocalDateISO(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns today's local calendar date in YYYY-MM-DD format.
 */
export function getLocalTodayDateISO(): string {
  return formatLocalDateISO(new Date());
}

/**
 * Adds N days to a YYYY-MM-DD date string safely in local calendar time.
 */
export function addDays(dateStr: string, daysToAdd: number): string {
  try {
    const clean = (dateStr || '').trim().split('T')[0];
    const parts = clean.split('-');
    if (parts.length !== 3) {
      const now = new Date();
      now.setDate(now.getDate() + daysToAdd);
      return formatLocalDateISO(now);
    }
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    if (isNaN(year) || isNaN(month) || isNaN(day)) {
      const now = new Date();
      now.setDate(now.getDate() + daysToAdd);
      return formatLocalDateISO(now);
    }
    const target = new Date(year, month, day + daysToAdd);
    return formatLocalDateISO(target);
  } catch {
    const d = new Date();
    d.setDate(d.getDate() + daysToAdd);
    return formatLocalDateISO(d);
  }
}

/**
 * Helper to add N months to a date string (YYYY-MM-DD) safely in local calendar time.
 * Optionally preserves a target day-of-month anchor (clamped to month's last day).
 */
export function addMonths(dateStr: string, monthsToAdd: number, anchorDay?: number): string {
  try {
    const clean = (dateStr || '').trim().split('T')[0];
    const parts = clean.split('-');
    if (parts.length !== 3) {
      const now = new Date();
      now.setMonth(now.getMonth() + monthsToAdd);
      return formatLocalDateISO(now);
    }
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1; // 0-based
    const day = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : parseInt(parts[2], 10);
    if (isNaN(year) || isNaN(month) || isNaN(day)) {
      const now = new Date();
      now.setMonth(now.getMonth() + monthsToAdd);
      return formatLocalDateISO(now);
    }

    const targetDate = new Date(year, month + monthsToAdd, day);
    // Adjust if month rolled over (e.g. Jan 31 -> Mar 3 => clamp to Feb 28/29)
    if (targetDate.getDate() !== day) {
      targetDate.setDate(0);
    }
    return formatLocalDateISO(targetDate);
  } catch {
    const d = new Date();
    d.setMonth(d.getMonth() + monthsToAdd);
    return formatLocalDateISO(d);
  }
}

/**
 * Resolves the target monthly day-of-month for a given dueDayRule.
 */
export function getRuleTargetDay(
  disbursementDate: string,
  dueDayRule: LoanDueDayRule = 'DISBURSEMENT_DAY',
  customDueDay?: number
): number | undefined {
  if (dueDayRule === 'RANGE_1_TO_7') {
    const d = Number(customDueDay);
    return d >= 1 && d <= 7 ? d : 7;
  }
  if (dueDayRule === 'RANGE_1_TO_10') {
    const d = Number(customDueDay);
    return d >= 1 && d <= 10 ? d : 10;
  }
  if (dueDayRule === 'CUSTOM_DAY') {
    const d = Number(customDueDay);
    return d >= 1 && d <= 31 ? d : 10;
  }
  const clean = (disbursementDate || '').trim().split('T')[0];
  const parts = clean.split('-');
  if (parts.length === 3) {
    const parsedDay = parseInt(parts[2], 10);
    if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
      return parsedDay;
    }
  }
  return undefined;
}

/**
 * Computes the first installment due date from the disbursement date, frequency, and due-day rule.
 */
export function computeFirstInstallmentDateFromDisbursement(params: {
  disbursementDate: string;
  repaymentFrequency?: RepaymentFrequency;
  dueDayRule?: LoanDueDayRule;
  customDueDay?: number;
}): string {
  const {
    disbursementDate,
    repaymentFrequency = 'MONTHLY',
    dueDayRule = 'DISBURSEMENT_DAY',
    customDueDay,
  } = params;

  const baseDate = disbursementDate?.trim() || getLocalTodayDateISO();
  if (repaymentFrequency === 'WEEKLY') {
    return addDays(baseDate, 7);
  }

  const targetDay = getRuleTargetDay(baseDate, dueDayRule, customDueDay);
  return addMonths(baseDate, 1, targetDay);
}

/**
 * Computes installment due date for 1-indexed installment step.
 */
export function getInstallmentDueDateForStep(
  firstInstallmentDate: string,
  installmentNumber: number,
  repaymentFrequency: RepaymentFrequency = 'MONTHLY',
  anchorDay?: number
): string {
  const offset = Math.max(0, installmentNumber - 1);
  if (repaymentFrequency === 'WEEKLY') {
    return addDays(firstInstallmentDate, offset * 7);
  }
  return addMonths(firstInstallmentDate, offset, anchorDay);
}

/**
 * Calculates the monthly installment due date based on the actual loan disbursement date.
 * Optionally applies a due-day rule (1-7 window, 10th / 1-10, custom day, or disbursement day).
 */
export function getMonthlyPaymentDueDate(
  referenceDateStr: string,
  monthOffset: number = 1,
  dueDayRule: LoanDueDayRule = 'DISBURSEMENT_DAY',
  customDueDay?: number
): string {
  const targetDay = getRuleTargetDay(referenceDateStr, dueDayRule, customDueDay);
  return addMonths(referenceDateStr, monthOffset, targetDay);
}

/**
 * Formats a concise human-readable Bengali label for the loan's due-date rule.
 */
export function getDueWindowLabelBn(params: {
  repaymentFrequency?: RepaymentFrequency;
  dueDayRule?: LoanDueDayRule;
  customDueDay?: number;
  disbursementDate?: string;
  firstInstallmentDate?: string;
}): string {
  const freq = params.repaymentFrequency || 'MONTHLY';
  if (freq === 'WEEKLY') {
    return 'প্রতি ৭ দিন পরপর (সাপ্তাহিক কিস্তি)';
  }
  const rule = params.dueDayRule || 'DISBURSEMENT_DAY';
  if (rule === 'RANGE_1_TO_7') {
    return 'প্রতি মাসের ১ থেকে ৭ তারিখের মধ্যে';
  }
  if (rule === 'RANGE_1_TO_10') {
    return 'প্রতি মাসের ১০ তারিখ (১ থেকে ১০ তারিখ)';
  }
  if (rule === 'CUSTOM_DAY') {
    const day = Math.min(31, Math.max(1, Number(params.customDueDay) || 10));
    return `প্রতি মাসের ${toBnNumber(day)} তারিখ`;
  }
  const ref = params.disbursementDate || params.firstInstallmentDate || '';
  const dayPart = ref ? ref.split('-')[2] : '';
  return dayPart ? `প্রতি মাসের ${toBnNumber(parseInt(dayPart, 10))} তারিখ` : 'বিতরণ তারিখ অনুযায়ী';
}

/**
 * Returns default installment count when Admin chooses frequency (MONTHLY/WEEKLY) + duration (6m/12m/etc).
 */
export function getRecommendedInstallmentCount(
  frequency: RepaymentFrequency,
  durationMonths: number
): number {
  if (frequency === 'WEEKLY') {
    if (durationMonths === 6) return 26;
    if (durationMonths === 12) return 52;
    if (durationMonths === 3) return 13;
    return Math.max(4, Math.round((durationMonths * 52) / 12));
  }
  return Math.max(1, durationMonths);
}

/**
 * Formats a clean Bengali duration summary (e.g. "৬ মাসে শেষ" or "১ বছরে শেষ (১২ মাস)").
 */
export function formatLoanDurationLabelBn(durationMonths?: number): string {
  const m = Number(durationMonths) || 12;
  if (m === 6) return '৬ মাসে শেষ (৬ মাস)';
  if (m === 12) return '১ বছরে শেষ (১২ মাস)';
  if (m === 24) return '২ বছরে শেষ (২৪ মাস)';
  return `${toBnNumber(m)} মাসে শেষ`;
}

/**
 * Formats numbers in Bengali digits
 */
export function toBnNumber(num: number | string): string {
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(num).replace(/\d/g, (d) => bnDigits[parseInt(d, 10)]);
}

/**
 * Calculates loan repayments with support for weekly/monthly frequency, flexible due-day rules,
 * fractional installments (e.g. 11.5, 12.5), and exact rounding adjustment on the final installment.
 */
export function calculateLoan(params: LoanCalculationParams): LoanCalculationResult {
  const {
    principal = 50000,
    profitRatePercent = 10,
    installmentCount = 12,
    calculationMethod = 'FLAT',
    firstInstallmentDate = getLocalTodayDateISO(),
    repaymentFrequency = 'MONTHLY',
    durationMonths,
    dueDayRule = 'DISBURSEMENT_DAY',
    customDueDay,
  } = params;

  const validPrincipal = Math.max(1000, Number(principal) || 0);
  const validRate = Math.max(0, Number(profitRatePercent) || 0);
  const validInstallmentCount = Math.max(1, Number(installmentCount) || 12);
  const resolvedDurationMonths =
    durationMonths && durationMonths > 0
      ? durationMonths
      : repaymentFrequency === 'WEEKLY'
      ? Math.max(1, Math.round((validInstallmentCount * 12) / 52))
      : Math.ceil(validInstallmentCount);

  // Check if fractional installment count (e.g., 11.5, 12.5)
  const isFractional = validInstallmentCount % 1 !== 0;
  const fullInstallmentsCount = Math.floor(validInstallmentCount);

  let totalProfitAmount = 0;
  let totalPayableAmount = 0;

  if (calculationMethod === 'FLAT') {
    totalProfitAmount = Math.round(validPrincipal * (validRate / 100));
    totalPayableAmount = validPrincipal + totalProfitAmount;
  } else {
    const periodsPerYear = repaymentFrequency === 'WEEKLY' ? 52 : 12;
    const periodRate = (validRate / 100) / periodsPerYear;
    if (periodRate > 0) {
      const emi =
        (validPrincipal * periodRate * Math.pow(1 + periodRate, validInstallmentCount)) /
        (Math.pow(1 + periodRate, validInstallmentCount) - 1);
      totalPayableAmount = Math.round(emi * validInstallmentCount);
      totalProfitAmount = Math.max(0, totalPayableAmount - validPrincipal);
    } else {
      totalPayableAmount = validPrincipal;
      totalProfitAmount = 0;
    }
  }

  let regularInstallmentAmount = 0;
  let lastInstallmentAmount = 0;
  let totalPaymentCount = 0;

  if (isFractional) {
    totalPaymentCount = fullInstallmentsCount + 1;
    regularInstallmentAmount = Math.round(totalPayableAmount / validInstallmentCount);
    lastInstallmentAmount = Math.max(
      0,
      totalPayableAmount - regularInstallmentAmount * fullInstallmentsCount
    );
  } else {
    totalPaymentCount = fullInstallmentsCount;
    regularInstallmentAmount = Math.round(totalPayableAmount / validInstallmentCount);
    lastInstallmentAmount = Math.max(
      0,
      totalPayableAmount - regularInstallmentAmount * (totalPaymentCount - 1)
    );
  }

  const anchorDay =
    repaymentFrequency === 'MONTHLY'
      ? getRuleTargetDay(firstInstallmentDate, dueDayRule, customDueDay)
      : undefined;

  // Generate schedule installments
  const schedule: LoanScheduleInstallment[] = [];
  let remainingPayable = totalPayableAmount;
  let remainingPrincipal = validPrincipal;

  for (let i = 1; i <= totalPaymentCount; i++) {
    const isLast = i === totalPaymentCount;
    const isHalfInstallment = isFractional && isLast;
    const installmentAmount = isLast ? lastInstallmentAmount : regularInstallmentAmount;

    let principalPart = 0;
    let profitPart = 0;

    if (isLast) {
      principalPart = remainingPrincipal;
      profitPart = Math.max(0, installmentAmount - principalPart);
    } else {
      const ratio = validPrincipal / totalPayableAmount;
      principalPart = Math.min(remainingPrincipal, Math.round(installmentAmount * ratio));
      profitPart = Math.max(0, installmentAmount - principalPart);
    }

    remainingPayable = Math.max(0, remainingPayable - installmentAmount);
    remainingPrincipal = Math.max(0, remainingPrincipal - principalPart);

    const dueDate = getInstallmentDueDateForStep(
      firstInstallmentDate,
      i,
      repaymentFrequency,
      anchorDay
    );

    const freqPrefix = repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'কিস্তি নং';
    let label = `${freqPrefix} ${toBnNumber(i)}`;
    if (isHalfInstallment) {
      label = `শেষ কিস্তি (${toBnNumber(i)}ম - অর্ধেক কিস্তি)`;
    } else if (isLast) {
      label = `শেষ কিস্তি (${toBnNumber(i)}ম কিস্তি)`;
    }

    schedule.push({
      installmentNumber: i,
      label,
      dueDate,
      isFractional: isHalfInstallment,
      fractionWeight: isHalfInstallment ? 0.5 : 1,
      principalAmount: principalPart,
      profitAmount: profitPart,
      totalAmount: installmentAmount,
      paidAmount: 0,
      status: 'PENDING',
    });
  }

  return {
    principal: validPrincipal,
    profitRatePercent: validRate,
    installmentCount: validInstallmentCount,
    calculationMethod,
    repaymentFrequency,
    durationMonths: resolvedDurationMonths,
    firstInstallmentDate,
    totalProfitAmount,
    totalPayableAmount,
    regularInstallmentAmount,
    lastInstallmentAmount,
    totalPaymentCount,
    isFractional,
    schedule,
  };
}

export interface PublicLoanEstimateParams {
  principal: number;
  interestRatePercent: number;
  interestType: 'MONTHLY' | 'YEARLY';
  durationMonths: number;
  method: 'FLAT' | 'REDUCING';
  additionalFeeType?: 'FIXED' | 'PERCENT';
  additionalFeeValue?: number;
}

export interface PublicLoanScheduleRow {
  installmentNumber: number;
  principalPortion: number;
  interestPortion: number;
  totalInstallment: number;
  remainingBalance: number;
}

export interface PublicLoanEstimateResult {
  principal: number;
  interestRatePercent: number;
  interestType: 'MONTHLY' | 'YEARLY';
  monthlyRatePercent: number;
  durationMonths: number;
  method: 'FLAT' | 'REDUCING';
  totalInterest: number;
  totalAdditionalCharges: number;
  totalRepayment: number;
  monthlyInstallment: number;
  firstInstallment: number;
  finalInstallment: number;
  schedule: PublicLoanScheduleRow[];
}

/**
 * Exact mathematical calculator for the public Loan & Installment Estimator.
 * Distinguishes monthly vs. annual interest rates, handles Flat Rate and Reducing Balance EMI,
 * accounts for optional additional fees/charges, and reconciles final installment rounding to exact 0 balance.
 */
export function calculatePublicLoanEstimate(params: PublicLoanEstimateParams): PublicLoanEstimateResult {
  const principal = Math.max(0, Math.round(Number(params.principal) || 0));
  const rate = Math.max(0, Number(params.interestRatePercent) || 0);
  const months = Math.max(1, Math.min(240, Math.round(Number(params.durationMonths) || 12)));
  const monthlyRate = params.interestType === 'MONTHLY' ? rate / 100 : rate / 100 / 12;
  const feeVal = Math.max(0, Number(params.additionalFeeValue) || 0);
  const totalAdditionalCharges =
    params.additionalFeeType === 'PERCENT'
      ? Math.round(principal * (feeVal / 100))
      : Math.round(feeVal);

  const schedule: PublicLoanScheduleRow[] = [];
  let totalInterest = 0;

  if (principal === 0) {
    return {
      principal: 0,
      interestRatePercent: rate,
      interestType: params.interestType,
      monthlyRatePercent: monthlyRate * 100,
      durationMonths: months,
      method: params.method,
      totalInterest: 0,
      totalAdditionalCharges,
      totalRepayment: totalAdditionalCharges,
      monthlyInstallment: 0,
      firstInstallment: 0,
      finalInstallment: 0,
      schedule: [],
    };
  }

  if (params.method === 'FLAT') {
    totalInterest = Math.round(principal * monthlyRate * months);
    const regularPrincipal = Math.round(principal / months);
    const regularInterest = Math.round(totalInterest / months);
    let remainingPrincipal = principal;
    let allocatedInterest = 0;

    for (let i = 1; i <= months; i++) {
      const isLast = i === months;
      const principalPortion = isLast ? remainingPrincipal : Math.min(remainingPrincipal, regularPrincipal);
      const interestPortion = isLast
        ? Math.max(0, totalInterest - allocatedInterest)
        : regularInterest;
      remainingPrincipal = Math.max(0, remainingPrincipal - principalPortion);
      allocatedInterest += interestPortion;
      schedule.push({
        installmentNumber: i,
        principalPortion,
        interestPortion,
        totalInstallment: principalPortion + interestPortion,
        remainingBalance: remainingPrincipal,
      });
    }
  } else {
    // Reducing Balance (Standard Compound Amortization EMI)
    let emi = principal / months;
    if (monthlyRate > 0) {
      const factor = Math.pow(1 + monthlyRate, months);
      emi = (principal * monthlyRate * factor) / (factor - 1);
    }

    let remainingBalance = principal;
    let sumInterest = 0;
    for (let i = 1; i <= months; i++) {
      const isLast = i === months;
      const interestPortion = monthlyRate > 0 ? Math.round(remainingBalance * monthlyRate) : 0;
      const principalPortion = isLast
        ? remainingBalance
        : Math.max(0, Math.min(remainingBalance, Math.round(emi - interestPortion)));
      remainingBalance = Math.max(0, remainingBalance - principalPortion);
      sumInterest += interestPortion;
      schedule.push({
        installmentNumber: i,
        principalPortion,
        interestPortion,
        totalInstallment: principalPortion + interestPortion,
        remainingBalance,
      });
    }
    totalInterest = sumInterest;
  }

  const totalRepayment = principal + totalInterest + totalAdditionalCharges;
  const firstInstallment = schedule[0]?.totalInstallment || 0;
  const finalInstallment = schedule[schedule.length - 1]?.totalInstallment || 0;

  return {
    principal,
    interestRatePercent: rate,
    interestType: params.interestType,
    monthlyRatePercent: Number((monthlyRate * 100).toFixed(4)),
    durationMonths: months,
    method: params.method,
    totalInterest,
    totalAdditionalCharges,
    totalRepayment,
    monthlyInstallment: firstInstallment,
    firstInstallment,
    finalInstallment,
    schedule,
  };
}

