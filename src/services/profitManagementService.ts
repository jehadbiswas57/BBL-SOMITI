import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { memberService } from './memberService';
import { businessService } from './businessService';

export type ProfitPeriodType = 'MONTHLY' | 'YEARLY' | 'CUSTOM';

export interface ManualSocietyProfitEntry {
  id: string;
  periodType: ProfitPeriodType;
  periodKey: string; // e.g. '2026-11' or '2026' or custom key
  periodLabel: string; // e.g. 'নভেম্বর ২০২৬'
  memberLoanProfit: number;
  admissionAndFeeIncome: number;
  businessProfit: number;
  otherIncome: number;
  operatingExpenses: number;
  calculatedNetProfit: number;
  manualOverrideNetProfit?: number | null;
  finalSocietyProfit: number; // Either manualOverrideNetProfit or calculatedNetProfit
  notes: string;
  entryDate: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberProfitPeriodRow {
  periodKey: string;
  labelBn: string;
  labelEn: string;
  profitCollected: number;
  principalCollected: number;
  totalCollected: number;
  installmentCount: number;
}

export interface MemberProfitAnalyticsSummary {
  totalLoanProfitCollected: number;
  totalPrincipalRecovered: number;
  totalExpectedLoanProfit: number;
  totalRemainingLoanProfit: number;
  totalAdmissionFees: number;
  totalInsuranceFees: number;
  validLoansCount: number;
  installmentReceiptsCount: number;
  monthlyRows: MemberProfitPeriodRow[];
  yearlyRows: MemberProfitPeriodRow[];
  monthlyMap: Record<string, MemberProfitPeriodRow>;
  yearlyMap: Record<string, MemberProfitPeriodRow>;
}

const MANUAL_PROFIT_STORAGE_KEY = 'bbl_somiti_manual_profit_v1';

const MONTH_NAMES_BN: Record<string, string> = {
  '01': 'জানুয়ারি',
  '02': 'ফেব্রুয়ারি',
  '03': 'মার্চ',
  '04': 'এপ্রিল',
  '05': 'মে',
  '06': 'জুন',
  '07': 'জুলাই',
  '08': 'আগস্ট',
  '09': 'সেপ্টেম্বর',
  '10': 'অক্টোবর',
  '11': 'নভেম্বর',
  '12': 'ডিসেম্বর',
};

const MONTH_NAMES_EN: Record<string, string> = {
  '01': 'January',
  '02': 'February',
  '03': 'March',
  '04': 'April',
  '05': 'May',
  '06': 'June',
  '07': 'July',
  '08': 'August',
  '09': 'September',
  '10': 'October',
  '11': 'November',
  '12': 'December',
};

function toBnDigits(input: string): string {
  const map: Record<string, string> = {
    '0': '০',
    '1': '১',
    '2': '২',
    '3': '৩',
    '4': '৪',
    '5': '৫',
    '6': '৬',
    '7': '৭',
    '8': '৮',
    '9': '৯',
  };
  return input.replace(/[0-9]/g, (d) => map[d] || d);
}

export function formatMonthKeyLabel(monthKey: string): { bn: string; en: string } {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return { bn: 'পূর্ববর্তী / অনির্ধারিত মাস', en: 'Earlier / Unspecified' };
  }
  const [yr, mo] = monthKey.split('-');
  return {
    bn: `${MONTH_NAMES_BN[mo] || mo} ${toBnDigits(yr)}`,
    en: `${MONTH_NAMES_EN[mo] || mo} ${yr}`,
  };
}

export function formatYearKeyLabel(yearKey: string): { bn: string; en: string } {
  if (!/^\d{4}$/.test(yearKey)) {
    return { bn: 'অনির্ধারিত বছর', en: 'Unspecified Year' };
  }
  return {
    bn: `${toBnDigits(yearKey)} সাল`,
    en: `Year ${yearKey}`,
  };
}

class ProfitManagementService {
  private entries: ManualSocietyProfitEntry[] = [];

  constructor() {
    this.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.load();
      });
    }
  }

  private load() {
    try {
      const raw = localStorage.getItem(MANUAL_PROFIT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.entries = Array.isArray(parsed) ? parsed : [];
      } else {
        this.entries = [];
      }
    } catch {
      this.entries = [];
    }
  }

  private save() {
    localStorage.setItem(MANUAL_PROFIT_STORAGE_KEY, JSON.stringify(this.entries));
    emitLocalStorageMutation(MANUAL_PROFIT_STORAGE_KEY);
  }

  public getAllManualEntries(): ManualSocietyProfitEntry[] {
    this.load();
    return [...this.entries].sort(
      (a, b) => new Date(b.updatedAt || b.entryDate).getTime() - new Date(a.updatedAt || a.entryDate).getTime()
    );
  }

  public saveManualEntry(input: {
    id?: string;
    periodType: ProfitPeriodType;
    periodKey: string;
    periodLabel: string;
    memberLoanProfit: number;
    admissionAndFeeIncome: number;
    businessProfit: number;
    otherIncome: number;
    operatingExpenses: number;
    manualOverrideNetProfit?: number | null;
    notes: string;
    entryDate: string;
    actor: string;
  }): { success: boolean; message: string; entry?: ManualSocietyProfitEntry } {
    this.load();
    const nowIso = new Date().toISOString();
    const calculatedNetProfit =
      Number(input.memberLoanProfit || 0) +
      Number(input.admissionAndFeeIncome || 0) +
      Number(input.businessProfit || 0) +
      Number(input.otherIncome || 0) -
      Number(input.operatingExpenses || 0);

    const hasOverride =
      typeof input.manualOverrideNetProfit === 'number' && !Number.isNaN(input.manualOverrideNetProfit);
    const finalSocietyProfit = hasOverride ? Number(input.manualOverrideNetProfit) : calculatedNetProfit;

    if (input.id) {
      const idx = this.entries.findIndex((e) => e.id === input.id);
      if (idx !== -1) {
        const updated: ManualSocietyProfitEntry = {
          ...this.entries[idx],
          periodType: input.periodType,
          periodKey: input.periodKey,
          periodLabel: input.periodLabel.trim() || input.periodKey,
          memberLoanProfit: Number(input.memberLoanProfit || 0),
          admissionAndFeeIncome: Number(input.admissionAndFeeIncome || 0),
          businessProfit: Number(input.businessProfit || 0),
          otherIncome: Number(input.otherIncome || 0),
          operatingExpenses: Number(input.operatingExpenses || 0),
          calculatedNetProfit,
          manualOverrideNetProfit: hasOverride ? Number(input.manualOverrideNetProfit) : null,
          finalSocietyProfit,
          notes: input.notes.trim(),
          entryDate: input.entryDate || nowIso.split('T')[0],
          updatedAt: nowIso,
        };
        this.entries[idx] = updated;
        this.save();
        return {
          success: true,
          message: `সমিতির মুনাফার হিসাব (${updated.periodLabel}) হালনাগাদ ও সংরক্ষিত হয়েছে।`,
          entry: updated,
        };
      }
    }

    const newEntry: ManualSocietyProfitEntry = {
      id: `PRF-${Date.now().toString().slice(-6)}`,
      periodType: input.periodType,
      periodKey: input.periodKey,
      periodLabel: input.periodLabel.trim() || input.periodKey,
      memberLoanProfit: Number(input.memberLoanProfit || 0),
      admissionAndFeeIncome: Number(input.admissionAndFeeIncome || 0),
      businessProfit: Number(input.businessProfit || 0),
      otherIncome: Number(input.otherIncome || 0),
      operatingExpenses: Number(input.operatingExpenses || 0),
      calculatedNetProfit,
      manualOverrideNetProfit: hasOverride ? Number(input.manualOverrideNetProfit) : null,
      finalSocietyProfit,
      notes: input.notes.trim(),
      entryDate: input.entryDate || nowIso.split('T')[0],
      createdBy: input.actor,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.entries.unshift(newEntry);
    this.save();
    return {
      success: true,
      message: `সমিতির ম্যানুয়াল মুনাফা ৳ ${finalSocietyProfit.toLocaleString()} (${newEntry.periodLabel}) সেভ করা হয়েছে। পার্টনারদের একাউন্টে কোনো টাকা অটোমেটিক যোগ হয়নি।`,
      entry: newEntry,
    };
  }

  public deleteManualEntry(id: string): { success: boolean; message: string } {
    this.load();
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length === before) {
      return { success: false, message: 'রেকর্ডটি পাওয়া যায়নি।' };
    }
    this.save();
    return { success: true, message: 'সমিতির মুনাফা রেকর্ডটি মুছে ফেলা হয়েছে।' };
  }

  public getMemberProfitAnalytics(): MemberProfitAnalyticsSummary {
    const allLoans = memberService.getAllLoans();
    const allReceipts = memberService.getAllReceipts();
    const allMembers = memberService.getAllMembers();

    const validLoans = allLoans.filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
    );

    let totalExpectedLoanProfit = 0;
    let totalRecoveredProfitFromLoans = 0;
    let totalRecoveredPrincipalFromLoans = 0;

    for (const loan of validLoans) {
      totalExpectedLoanProfit += Number(loan.totalProfitAmount || 0);
      totalRecoveredProfitFromLoans += Number(loan.totalProfitRepaid || 0);
      totalRecoveredPrincipalFromLoans += Number(loan.totalPrincipalRepaid || 0);
    }

    const totalAdmissionFees = allMembers.reduce((s, m) => s + Number(m.admissionFeePaid || 0), 0);
    const totalInsuranceFees = allMembers.reduce((s, m) => s + Number(m.insuranceFeePaid || 0), 0);

    const monthBucket = new Map<string, MemberProfitPeriodRow>();
    const addToMonth = (mKey: string, profit: number, principal: number, total: number, countDelta: number) => {
      const labels = formatMonthKeyLabel(mKey);
      const existing = monthBucket.get(mKey) || {
        periodKey: mKey,
        labelBn: labels.bn,
        labelEn: labels.en,
        profitCollected: 0,
        principalCollected: 0,
        totalCollected: 0,
        installmentCount: 0,
      };
      existing.profitCollected += profit;
      existing.principalCollected += principal;
      existing.totalCollected += total;
      existing.installmentCount += countDelta;
      monthBucket.set(mKey, existing);
    };

    const loanById = new Map(validLoans.map((l) => [l.id, l]));
    const accountedProfitByLoan = new Map<string, number>();

    const installmentReceipts = allReceipts.filter(
      (r) => r.type === 'LOAN_INSTALLMENT' && r.postedStatus !== 'REVERSED'
    );

    let receiptProfitTotal = 0;
    for (const rcp of installmentReceipts) {
      const mKey = (rcp.paymentDate || '').slice(0, 7);
      const bucketKey = /^\d{4}-\d{2}$/.test(mKey) ? mKey : 'UNSPECIFIED';
      const linkedLoan = rcp.loanId ? loanById.get(rcp.loanId) : undefined;

      let profitPart = typeof rcp.profitComponent === 'number' ? rcp.profitComponent : -1;
      let principalPart = typeof rcp.principalComponent === 'number' ? rcp.principalComponent : -1;

      if (profitPart < 0 && linkedLoan && linkedLoan.totalPayableAmount > 0) {
        const profitRatio = (linkedLoan.totalProfitAmount || 0) / linkedLoan.totalPayableAmount;
        profitPart = Math.round((rcp.amount || 0) * profitRatio);
        principalPart = Math.max(0, (rcp.amount || 0) - profitPart);
      } else if (profitPart < 0) {
        profitPart = Math.round((rcp.amount || 0) * (10 / 110));
        principalPart = Math.max(0, (rcp.amount || 0) - profitPart);
      }
      if (principalPart < 0) {
        principalPart = Math.max(0, (rcp.amount || 0) - profitPart);
      }

      addToMonth(bucketKey, profitPart, principalPart, Number(rcp.amount || 0), 1);
      receiptProfitTotal += profitPart;

      if (rcp.loanId) {
        accountedProfitByLoan.set(rcp.loanId, (accountedProfitByLoan.get(rcp.loanId) || 0) + profitPart);
      }
    }

    // Reconcile paid schedules if loan.totalProfitRepaid exceeds recorded receipts
    for (const loan of validLoans) {
      const alreadyTracked = accountedProfitByLoan.get(loan.id) || 0;
      const loanRecovered = Number(loan.totalProfitRepaid || 0);
      if (alreadyTracked < loanRecovered) {
        const scheduleList = loan.schedule || (loan as any).installments || [];
        const paidInsts = scheduleList.filter((s: any) => s.status === 'PAID');
        let scheduleAdded = 0;
        for (const inst of paidInsts) {
          if (alreadyTracked + scheduleAdded >= loanRecovered) break;
          const pDate = (inst.paidDate || inst.dueDate || loan.disbursementDate || '').slice(0, 7);
          const bucketKey = /^\d{4}-\d{2}$/.test(pDate) ? pDate : 'UNSPECIFIED';
          const instProfit = Math.min(
            loanRecovered - (alreadyTracked + scheduleAdded),
            Number(inst.profitAmount || 0)
          );
          if (instProfit > 0) {
            const instPrincipal = Number(inst.principalAmount || 0);
            addToMonth(
              bucketKey,
              instProfit,
              instPrincipal,
              Number(inst.paidAmount || inst.totalAmount || instProfit + instPrincipal),
              1
            );
            scheduleAdded += instProfit;
          }
        }
        const leftover = loanRecovered - (alreadyTracked + scheduleAdded);
        if (leftover > 0) {
          const fallbackKey = /^\d{4}-\d{2}$/.test((loan.disbursementDate || '').slice(0, 7))
            ? (loan.disbursementDate || '').slice(0, 7)
            : 'UNSPECIFIED';
          addToMonth(fallbackKey, leftover, 0, leftover, 0);
        }
      }
    }

    const monthlyRows = Array.from(monthBucket.values()).sort((a, b) =>
      b.periodKey.localeCompare(a.periodKey)
    );

    const yearBucket = new Map<string, MemberProfitPeriodRow>();
    for (const row of monthlyRows) {
      const yKey = /^\d{4}-\d{2}$/.test(row.periodKey) ? row.periodKey.slice(0, 4) : 'UNSPECIFIED';
      const labels = formatYearKeyLabel(yKey);
      const existing = yearBucket.get(yKey) || {
        periodKey: yKey,
        labelBn: labels.bn,
        labelEn: labels.en,
        profitCollected: 0,
        principalCollected: 0,
        totalCollected: 0,
        installmentCount: 0,
      };
      existing.profitCollected += row.profitCollected;
      existing.principalCollected += row.principalCollected;
      existing.totalCollected += row.totalCollected;
      existing.installmentCount += row.installmentCount;
      yearBucket.set(yKey, existing);
    }

    const yearlyRows = Array.from(yearBucket.values()).sort((a, b) =>
      b.periodKey.localeCompare(a.periodKey)
    );

    const totalLoanProfitCollected = Math.max(totalRecoveredProfitFromLoans, receiptProfitTotal);
    const totalRemainingLoanProfit = Math.max(0, totalExpectedLoanProfit - totalLoanProfitCollected);

    const monthlyMap: Record<string, MemberProfitPeriodRow> = {};
    monthlyRows.forEach((r) => {
      monthlyMap[r.periodKey] = r;
    });
    const yearlyMap: Record<string, MemberProfitPeriodRow> = {};
    yearlyRows.forEach((r) => {
      yearlyMap[r.periodKey] = r;
    });

    return {
      totalLoanProfitCollected,
      totalPrincipalRecovered: totalRecoveredPrincipalFromLoans,
      totalExpectedLoanProfit,
      totalRemainingLoanProfit,
      totalAdmissionFees,
      totalInsuranceFees,
      validLoansCount: validLoans.length,
      installmentReceiptsCount: installmentReceipts.length,
      monthlyRows,
      yearlyRows,
      monthlyMap,
      yearlyMap,
    };
  }

  public getTotalBusinessNetProfit(): number {
    return businessService
      .getAllBusinesses()
      .reduce((sum, b) => sum + Number(businessService.getBusinessDashboardMetrics(b.id).netProfit || 0), 0);
  }
}

export const profitManagementService = new ProfitManagementService();
