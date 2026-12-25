import React, { useMemo, useState } from 'react';
import { Language } from '../../../types';
import { MemberLoan, OfficialReceipt } from '../../../types/member';
import { formatCurrency, formatNumber } from '../../../utils/formatters';
import { calculateLoan, getLocalTodayDateISO, toBnNumber } from '../../../services/loanCalculator';
import {
  TrendingUp,
  Calculator,
  Calendar,
  Eye,
  Info,
  Coins,
  ChevronDown,
  ChevronUp,
  Sparkles,
  FileSpreadsheet,
} from 'lucide-react';

interface MemberProfitInsightCardProps {
  loans: MemberLoan[];
  receipts: OfficialReceipt[];
  lang: Language;
  compact?: boolean;
}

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
  '01': 'Jan',
  '02': 'Feb',
  '03': 'Mar',
  '04': 'Apr',
  '05': 'May',
  '06': 'Jun',
  '07': 'Jul',
  '08': 'Aug',
  '09': 'Sep',
  '10': 'Oct',
  '11': 'Nov',
  '12': 'Dec',
};

function formatMonthLabel(monthKey: string, isBn: boolean): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return isBn ? 'পূর্ববর্তী / অনির্ধারিত মাস' : 'Earlier / Unspecified';
  }
  const [yr, mo] = monthKey.split('-');
  if (isBn) {
    return `${MONTH_NAMES_BN[mo] || mo} ${toBnNumber(yr)}`;
  }
  return `${MONTH_NAMES_EN[mo] || mo} ${yr}`;
}

export const MemberProfitInsightCard: React.FC<MemberProfitInsightCardProps> = ({
  loans,
  receipts,
  lang,
}) => {
  const isBn = lang === 'bn';
  const [activeView, setActiveView] = useState<'INSTALLMENT_PROFIT' | 'MONTHLY' | 'PER_LOAN' | 'CALCULATOR'>('INSTALLMENT_PROFIT');
  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  // Interactive preview calculator state (defaults to user's example: 50,000 | 11.5 | 10%)
  const [calcPrincipal, setCalcPrincipal] = useState<number>(50000);
  const [calcInstallments, setCalcInstallments] = useState<number>(11.5);
  const [calcProfitRate, setCalcProfitRate] = useState<number>(10);
  const [calcMethod, setCalcMethod] = useState<'FLAT' | 'REDUCING'>('FLAT');

  const analytics = useMemo(() => {
    const validLoans = loans.filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
    );

    const todayIso = getLocalTodayDateISO();
    const currentMonthKey = todayIso.slice(0, 7);

    let totalDisbursed = 0;
    let totalExpectedProfit = 0;
    let totalRecoveredProfit = 0;
    let totalRecoveredPrincipal = 0;

    for (const loan of validLoans) {
      totalDisbursed += Number(loan.approvedAmount || 0);
      totalExpectedProfit += Number(loan.totalProfitAmount || 0);
      totalRecoveredProfit += Number(loan.totalProfitRepaid || 0);
      totalRecoveredPrincipal += Number(loan.totalPrincipalRepaid || 0);
    }

    const remainingProfit = Math.max(0, totalExpectedProfit - totalRecoveredProfit);

    // Build monthly breakdown strictly for display using receipts + schedule fallback
    const monthlyMap = new Map<
      string,
      { monthKey: string; profit: number; principal: number; totalCollected: number; count: number }
    >();

    const loanById = new Map(validLoans.map((l) => [l.id, l]));
    const accountedProfitByLoan = new Map<string, number>();

    const installmentReceipts = receipts.filter(
      (r) => r.type === 'LOAN_INSTALLMENT' && r.postedStatus !== 'REVERSED'
    );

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

      const existing = monthlyMap.get(bucketKey) || {
        monthKey: bucketKey,
        profit: 0,
        principal: 0,
        totalCollected: 0,
        count: 0,
      };
      existing.profit += profitPart;
      existing.principal += principalPart;
      existing.totalCollected += Number(rcp.amount || 0);
      existing.count += 1;
      monthlyMap.set(bucketKey, existing);

      if (rcp.loanId) {
        accountedProfitByLoan.set(rcp.loanId, (accountedProfitByLoan.get(rcp.loanId) || 0) + profitPart);
      }
    }

    // Check paid schedule items for loans where receipt tracking wasn't present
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
            const existing = monthlyMap.get(bucketKey) || {
              monthKey: bucketKey,
              profit: 0,
              principal: 0,
              totalCollected: 0,
              count: 0,
            };
            existing.profit += instProfit;
            existing.principal += instPrincipal;
            existing.totalCollected += Number(inst.paidAmount || inst.totalAmount || instProfit + instPrincipal);
            existing.count += 1;
            monthlyMap.set(bucketKey, existing);
            scheduleAdded += instProfit;
          }
        }

        const leftover = loanRecovered - (alreadyTracked + scheduleAdded);
        if (leftover > 0) {
          const fallbackKey = /^\d{4}-\d{2}$/.test((loan.disbursementDate || '').slice(0, 7))
            ? (loan.disbursementDate || '').slice(0, 7)
            : 'UNSPECIFIED';
          const existing = monthlyMap.get(fallbackKey) || {
            monthKey: fallbackKey,
            profit: 0,
            principal: 0,
            totalCollected: 0,
            count: 0,
          };
          existing.profit += leftover;
          existing.totalCollected += leftover;
          monthlyMap.set(fallbackKey, existing);
        }
      }
    }

    const monthlyRows = Array.from(monthlyMap.values()).sort((a, b) =>
      b.monthKey.localeCompare(a.monthKey)
    );
    const currentMonthProfit = monthlyMap.get(currentMonthKey)?.profit || 0;
    const maxMonthlyProfit = monthlyRows.reduce((max, r) => Math.max(max, r.profit), 0);

    // Per-loan & expected monthly installment profit breakdown
    let expectedMonthlyInstallmentTotal = 0;
    let expectedMonthlyPrincipalTotal = 0;
    let expectedMonthlyProfitTotal = 0;

    const perLoanRows = validLoans.map((l) => {
      const instCount = Number(l.installmentCount || l.totalInstallments || 1);
      const scheduleList = l.schedule || (l as any).installments || [];
      const nextRegularSchedule =
        scheduleList.find((s: any) => s.status !== 'PAID' && !s.isFractional) ||
        scheduleList.find((s: any) => s.status !== 'PAID') ||
        scheduleList[0];

      const installmentAmt =
        Number(l.monthlyInstallmentAmount || l.regularInstallmentAmount || 0) > 0
          ? Number(l.monthlyInstallmentAmount || l.regularInstallmentAmount)
          : Number(nextRegularSchedule?.totalAmount || 0) > 0
          ? Number(nextRegularSchedule.totalAmount)
          : Math.round((l.totalPayableAmount || 0) / Math.max(1, instCount));

      const exactProfitPerInstallment =
        instCount > 0
          ? (l.totalProfitAmount || 0) / instCount
          : Number(nextRegularSchedule?.profitAmount || 0);

      const profitPerInstallment =
        Number(nextRegularSchedule?.profitAmount || 0) > 0 && !nextRegularSchedule?.isFractional
          ? Number(nextRegularSchedule.profitAmount)
          : Math.round(exactProfitPerInstallment);

      const principalPerInstallment = Math.max(0, installmentAmt - profitPerInstallment);
      const isWeekly = l.repaymentFrequency === 'WEEKLY';
      const monthlyMultiplier = isWeekly ? 4 : 1;
      const monthlyInstallmentEquivalent = installmentAmt * monthlyMultiplier;
      const monthlyProfitEquivalent = Math.round(exactProfitPerInstallment * monthlyMultiplier);
      const monthlyPrincipalEquivalent = Math.max(0, monthlyInstallmentEquivalent - monthlyProfitEquivalent);

      const isCurrentlyActive = l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE';
      if (isCurrentlyActive) {
        expectedMonthlyInstallmentTotal += monthlyInstallmentEquivalent;
        expectedMonthlyPrincipalTotal += monthlyPrincipalEquivalent;
        expectedMonthlyProfitTotal += monthlyProfitEquivalent;
      }

      return {
        id: l.id,
        memberId: l.memberId,
        memberName: l.memberName,
        approvedAmount: Number(l.approvedAmount || 0),
        profitRatePercent: Number(l.profitRatePercent || 0),
        totalInstallments: instCount,
        repaymentFrequency: l.repaymentFrequency || 'MONTHLY',
        isWeekly,
        installmentAmount: installmentAmt,
        principalPerInstallment,
        profitPerInstallment,
        monthlyInstallmentEquivalent,
        monthlyPrincipalEquivalent,
        monthlyProfitEquivalent,
        totalProfitAmount: Number(l.totalProfitAmount || 0),
        totalProfitRepaid: Number(l.totalProfitRepaid || 0),
        remainingProfit: Math.max(0, Number(l.totalProfitAmount || 0) - Number(l.totalProfitRepaid || 0)),
        status: l.loanStatus,
        isCurrentlyActive,
      };
    });

    const activeInstallmentRows = perLoanRows.filter((r) => r.isCurrentlyActive);

    return {
      currentMonthKey,
      currentMonthProfit,
      totalDisbursed,
      totalExpectedProfit,
      totalRecoveredProfit,
      totalRecoveredPrincipal,
      remainingProfit,
      monthlyRows,
      maxMonthlyProfit,
      perLoanRows,
      activeInstallmentRows,
      expectedMonthlyInstallmentTotal,
      expectedMonthlyPrincipalTotal,
      expectedMonthlyProfitTotal,
      activeAndCompletedCount: validLoans.length,
    };
  }, [loans, receipts]);

  const calcPreview = useMemo(() => {
    const safePrincipal = Math.max(1000, Number(calcPrincipal) || 0);
    const safeInst = Math.max(1, Number(calcInstallments) || 1);
    const safeRate = Math.max(0, Number(calcProfitRate) || 0);
    const result = calculateLoan({
      principal: safePrincipal,
      profitRatePercent: safeRate,
      installmentCount: safeInst,
      calculationMethod: calcMethod,
      firstInstallmentDate: getLocalTodayDateISO(),
      repaymentFrequency: 'MONTHLY',
    });

    const exactInstallment = result.totalPayableAmount / safeInst;
    const exactProfitPerInst = result.totalProfitAmount / safeInst;
    const exactPrincipalPerInst = result.principal / safeInst;

    return {
      result,
      exactInstallment,
      exactProfitPerInst,
      exactPrincipalPerInst,
    };
  }, [calcPrincipal, calcInstallments, calcProfitRate, calcMethod]);

  return (
    <div className="rounded-3xl bg-white border border-indigo-200/90 shadow-xs overflow-hidden font-bengali">
      {/* Header Banner with Strict Display-Only Notice */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-indigo-50/90 via-blue-50/70 to-emerald-50/70 border-b border-indigo-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-700 text-white flex items-center justify-center shadow-xs shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                {isBn
                  ? 'সদস্য ঋণ থেকে মাসিক ও মোট লাভের হিসাব (পর্যবেক্ষণ চার্ট)'
                  : 'Member Loan Profit Insight (Display Only)'}
              </h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                <Eye className="w-3 h-3 text-amber-700" />
                <span>{isBn ? 'শুধুমাত্র দেখার জন্য' : 'View Only'}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>
                {isBn
                  ? 'এটি কেবল তথ্য দেখার জন্য — এই হিসাব কোনো মূল ফান্ড, ক্যাশ ব্যালেন্স বা লাভ-ক্ষতির খতিয়ানে যুক্ত হবে না।'
                  : 'Strictly informational preview — never modifies main fund, cash balances, or ledger entries.'}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="self-start md:self-center px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
        >
          <span>{isExpanded ? (isBn ? 'সংক্ষিপ্ত করুন' : 'Collapse') : isBn ? 'বিস্তারিত দেখুন' : 'Expand Details'}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* 5 Summary Stat Tiles (Always Visible) */}
      <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 bg-slate-50/40">
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-sm sm:col-span-2 lg:col-span-1">
          <span className="text-[11px] font-bold text-emerald-100 block">
            {isBn ? 'প্রতি মাসে কিস্তি থেকে লাভ আসবে' : 'Monthly Installment Profit'}
          </span>
          <span className="text-lg sm:text-xl font-black font-mono text-white mt-0.5 block">
            {formatCurrency(analytics.expectedMonthlyProfitTotal, lang)}
          </span>
          <span className="text-[11px] text-emerald-100 block mt-0.5 font-mono">
            {isBn
              ? `${formatNumber(analytics.activeInstallmentRows.length, lang)}টি ঋণ · কিস্তি ${formatCurrency(analytics.expectedMonthlyInstallmentTotal, lang)}/মাস`
              : `${analytics.activeInstallmentRows.length} active · Inst ${formatCurrency(analytics.expectedMonthlyInstallmentTotal, lang)}/mo`}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-indigo-200 shadow-2xs">
          <span className="text-[11px] font-bold text-indigo-700 block">
            {isBn ? 'চলতি মাসে আদায়কৃত লাভ' : 'This Month Collected'}
          </span>
          <span className="text-lg sm:text-xl font-black font-mono text-indigo-950 mt-0.5 block">
            {formatCurrency(analytics.currentMonthProfit, lang)}
          </span>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {formatMonthLabel(analytics.currentMonthKey, isBn)}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 shadow-2xs">
          <span className="text-[11px] font-bold text-emerald-800 block">
            {isBn ? 'এ পর্যন্ত মোট আদায়কৃত লাভ' : 'Total Profit Collected'}
          </span>
          <span className="text-lg sm:text-xl font-black font-mono text-emerald-950 mt-0.5 block">
            {formatCurrency(analytics.totalRecoveredProfit, lang)}
          </span>
          <span className="text-[11px] text-emerald-700 block mt-0.5">
            {isBn
              ? `${formatNumber(analytics.activeAndCompletedCount, lang)}টি ঋণ থেকে প্রাপ্ত`
              : `From ${analytics.activeAndCompletedCount} loans`}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-blue-200 shadow-2xs">
          <span className="text-[11px] font-bold text-blue-800 block">
            {isBn ? 'সকল লোনের মোট নির্ধারিত লাভ' : 'Total Expected Loan Profit'}
          </span>
          <span className="text-lg sm:text-xl font-black font-mono text-blue-950 mt-0.5 block">
            {formatCurrency(analytics.totalExpectedProfit, lang)}
          </span>
          <span className="text-[11px] text-slate-500 block mt-0.5 font-mono">
            আসল: {formatCurrency(analytics.totalDisbursed, lang)}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 shadow-2xs">
          <span className="text-[11px] font-bold text-amber-800 block">
            {isBn ? 'কিস্তিতে আদায় বাকি লাভ' : 'Remaining Profit Receivable'}
          </span>
          <span className="text-lg sm:text-xl font-black font-mono text-amber-950 mt-0.5 block">
            {formatCurrency(analytics.remainingProfit, lang)}
          </span>
          <span className="text-[11px] text-amber-800 block mt-0.5">
            {isBn ? 'ভবিষ্যৎ কিস্তি থেকে আসবে' : 'Upcoming installments'}
          </span>
        </div>
      </div>

      {/* Expandable Breakdown Tabs */}
      {isExpanded && (
        <div className="p-4 sm:p-5 border-t border-slate-100 space-y-4">
          {/* Sub-Tab Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveView('INSTALLMENT_PROFIT')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeView === 'INSTALLMENT_PROFIT'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              <span>
                {isBn
                  ? `প্রতি মাসে কিস্তি থেকে লাভ (${formatNumber(analytics.activeInstallmentRows.length, lang)})`
                  : `Monthly Installment Profit (${analytics.activeInstallmentRows.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('MONTHLY')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeView === 'MONTHLY'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{isBn ? 'মাসভিত্তিক আদায়কৃত লাভ' : 'Monthly Collected Profit'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('PER_LOAN')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeView === 'PER_LOAN'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>
                {isBn
                  ? `সকল লোনের লাভ (${formatNumber(analytics.perLoanRows.length, lang)})`
                  : `All Loans Breakdown (${analytics.perLoanRows.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('CALCULATOR')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeView === 'CALCULATOR'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{isBn ? 'কিস্তি ও লাভ প্রিভিউ ক্যালকুলেটর (উদাহরণসহ)' : 'Loan Profit Calculator'}</span>
            </button>
          </div>

          {/* VIEW 0: EXPECTED MONTHLY INSTALLMENT PROFIT BREAKDOWN */}
          {activeView === 'INSTALLMENT_PROFIT' && (
            <div className="space-y-3">
              {/* Formula Bar */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-indigo-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="font-bold text-slate-800">
                  {isBn
                    ? `চলমান ${formatNumber(analytics.activeInstallmentRows.length, lang)}টি ঋণ থেকে প্রতি মাসে যে কিস্তি আসবে তার লাভ ও আসল বিভাজন:`
                    : `Monthly installment profit & principal split across ${analytics.activeInstallmentRows.length} active loans:`}
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 font-bold">
                    মাসিক কিস্তি: {formatCurrency(analytics.expectedMonthlyInstallmentTotal, lang)}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-900 font-bold">
                    আসল: {formatCurrency(analytics.expectedMonthlyPrincipalTotal, lang)}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-black shadow-2xs">
                    মাসিক লাভ আসবে: {formatCurrency(analytics.expectedMonthlyProfitTotal, lang)}
                  </span>
                </div>
              </div>

              {analytics.activeInstallmentRows.length === 0 ? (
                <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2.5 text-xs text-slate-600">
                  <p>
                    {isBn
                      ? 'বর্তমানে কোনো চলমান ঋণ নেই। চলমান ঋণ থাকলে প্রতি মাসে কিস্তি থেকে কত টাকা লাভ আসবে তা এখানে দেখা যাবে।'
                      : 'No active loans currently running.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveView('CALCULATOR')}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>{isBn ? 'উদাহরণ ক্যালকুলেটর দেখুন (৳৫০,০০০ · ১১.৫ কিস্তি · ১০%)' : 'Open Example Calculator'}</span>
                  </button>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="py-2.5 px-3">সদস্য ও ঋণ আইডি</th>
                        <th className="py-2.5 px-3">আসল ঋণ ও শর্ত</th>
                        <th className="py-2.5 px-3">প্রতি কিস্তি / মাসে কিস্তি</th>
                        <th className="py-2.5 px-3">কিস্তি থেকে আসল</th>
                        <th className="py-2.5 px-3">প্রতি কিস্তি / মাসে লাভ আসবে</th>
                        <th className="py-2.5 px-3">মোট লাভ ও বাকি</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {analytics.activeInstallmentRows.map((row) => (
                        <tr key={row.id} className="hover:bg-emerald-50/30">
                          <td className="py-2.5 px-3 font-bengali">
                            <span className="font-bold text-slate-900 block">{row.memberName}</span>
                            <span className="text-[11px] font-mono text-blue-700">
                              {row.id} · {row.memberId}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-900 block">
                              {formatCurrency(row.approvedAmount, lang)}
                            </span>
                            <span className="text-[11px] text-slate-600 font-bengali">
                              {formatNumber(row.totalInstallments, lang)} কিস্তি · {formatNumber(row.profitRatePercent, lang)}% লাভ
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-black text-slate-900 block">
                              {formatCurrency(row.installmentAmount, lang)} / {row.isWeekly ? 'সপ্তাহ' : 'মাস'}
                            </span>
                            {row.isWeekly && (
                              <span className="text-[10px] text-slate-500">
                                মাসে (~৪ কিস্তি): {formatCurrency(row.monthlyInstallmentEquivalent, lang)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-blue-900 font-bold">
                            ~{formatCurrency(row.monthlyPrincipalEquivalent, lang)}
                            <span className="text-[10px] text-slate-500 block font-bengali">মাসিক আসল ফেরত</span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-black">
                              +{formatCurrency(row.monthlyProfitEquivalent, lang)} / মাস
                            </span>
                            {row.isWeekly && (
                              <span className="text-[10px] text-emerald-700 block mt-0.5">
                                প্রতি সাপ্তাহিক কিস্তিতে ~{formatCurrency(row.profitPerInstallment, lang)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-800 block">
                              মোট: {formatCurrency(row.totalProfitAmount, lang)}
                            </span>
                            <span className="text-[10px] text-amber-700">
                              বাকি: {formatCurrency(row.remainingProfit, lang)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* VIEW 1: MONTHLY PROFIT BREAKDOWN */}
          {activeView === 'MONTHLY' && (
            <div className="space-y-3">
              {analytics.monthlyRows.length === 0 ? (
                <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  {isBn
                    ? 'এখনো কোনো ঋণের কিস্তি আদায় হয়নি। কিস্তি আদায় হলে মাস অনুযায়ী লাভ এখানে দেখা যাবে।'
                    : 'No loan installment profits collected yet.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {analytics.monthlyRows.map((row) => {
                    const barWidth =
                      analytics.maxMonthlyProfit > 0
                        ? Math.max(6, Math.round((row.profit / analytics.maxMonthlyProfit) * 100))
                        : 0;
                    const isCurrent = row.monthKey === analytics.currentMonthKey;
                    return (
                      <div
                        key={row.monthKey}
                        className={`p-3.5 rounded-2xl border ${
                          isCurrent
                            ? 'bg-indigo-50/50 border-indigo-200'
                            : 'bg-slate-50/70 border-slate-200/80'
                        } space-y-2`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {formatMonthLabel(row.monthKey, isBn)}
                            </span>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                                চলতি মাস
                              </span>
                            )}
                            {row.count > 0 && (
                              <span className="text-[11px] text-slate-500 font-mono">
                                ({formatNumber(row.count, lang)} কিস্তি)
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 font-mono">
                            <span className="text-[11px] text-slate-500">
                              মোট কিস্তি আদায়: <strong className="text-slate-800">{formatCurrency(row.totalCollected, lang)}</strong>
                            </span>
                            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 font-black">
                              লাভ: {formatCurrency(row.profit, lang)}
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-2.5 bg-slate-200/80 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: PER-LOAN PROFIT BREAKDOWN */}
          {activeView === 'PER_LOAN' && (
            <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
              {analytics.perLoanRows.length === 0 ? (
                <div className="p-6 text-center text-slate-500">
                  {isBn ? 'এখনো কোনো বিতরণকৃত ঋণ নেই।' : 'No disbursed loans yet.'}
                </div>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold">
                    <tr>
                      <th className="py-2.5 px-3">সদস্য ও ঋণ আইডি</th>
                      <th className="py-2.5 px-3">আসল ঋণ</th>
                      <th className="py-2.5 px-3">কিস্তি ও লাভ %</th>
                      <th className="py-2.5 px-3">প্রতি কিস্তি (মোট / লাভ)</th>
                      <th className="py-2.5 px-3">সমিতির মোট লাভ</th>
                      <th className="py-2.5 px-3">এ পর্যন্ত আদায়কৃত লাভ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {analytics.perLoanRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-bengali">
                          <span className="font-bold text-slate-900 block">{row.memberName}</span>
                          <span className="text-[11px] font-mono text-blue-700">
                            {row.id} · {row.memberId}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {formatCurrency(row.approvedAmount, lang)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-800 block">
                            {formatNumber(row.totalInstallments, lang)} কিস্তি
                          </span>
                          <span className="text-[11px] text-indigo-700 font-bold">
                            {formatNumber(row.profitRatePercent, lang)}% লাভ
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">
                            {formatCurrency(row.installmentAmount, lang)}
                          </span>
                          <span className="text-[11px] text-emerald-700 font-bold">
                            প্রতি কিস্তিতে লাভ: ~{formatCurrency(row.profitPerInstallment, lang)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-black text-blue-900">
                          {formatCurrency(row.totalProfitAmount, lang)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-black text-emerald-800 block">
                            {formatCurrency(row.totalProfitRepaid, lang)}
                          </span>
                          <span className="text-[10px] text-amber-700">
                            বাকি: {formatCurrency(row.remainingProfit, lang)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* VIEW 3: INTERACTIVE LOAN PROFIT CALCULATOR (STRICTLY DISPLAY ONLY) */}
          {activeView === 'CALCULATOR' && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-emerald-50/40 border border-emerald-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h4 className="text-xs sm:text-sm font-black text-slate-900">
                    কিস্তি ও সমিতির লাভ হিসাব ক্যালকুলেটর (কেবল দেখার জন্য — কোনো হিসাবে সেভ হবে না)
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCalcPrincipal(50000);
                    setCalcInstallments(11.5);
                    setCalcProfitRate(10);
                    setCalcMethod('FLAT');
                  }}
                  className="self-start px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold cursor-pointer"
                >
                  উদাহরণ: ৳৫০,০০০ · ১১.৫ কিস্তি · ১০%
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ঋণের আসল টাকা (৳)</label>
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={calcPrincipal}
                    onChange={(e) => setCalcPrincipal(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-mono font-bold text-slate-900 focus:outline-hidden focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মোট কিস্তি সংখ্যা (যেমন: ১১.৫)</label>
                  <input
                    type="number"
                    min={1}
                    step={0.5}
                    value={calcInstallments}
                    onChange={(e) => setCalcInstallments(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-mono font-bold text-slate-900 focus:outline-hidden focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লাভের হার (%)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={calcProfitRate}
                    onChange={(e) => setCalcProfitRate(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-mono font-bold text-slate-900 focus:outline-hidden focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লাভের ধরন</label>
                  <select
                    value={calcMethod}
                    onChange={(e) => setCalcMethod(e.target.value as 'FLAT' | 'REDUCING')}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-bold text-slate-900 focus:outline-hidden focus:border-indigo-600"
                  >
                    <option value="FLAT">ফ্ল্যাট রেট (যেমন ১০% মোট)</option>
                    <option value="REDUCING">ক্রমহ্রাসমান (Reducing EMI)</option>
                  </select>
                </div>
              </div>

              {/* Calculation Result Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">মোট পরিশোধযোগ্য (আসল + লাভ)</span>
                  <span className="text-base font-black font-mono text-slate-900">
                    {formatCurrency(calcPreview.result.totalPayableAmount, lang)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-100/80 border border-emerald-300">
                  <span className="text-[11px] text-emerald-900 font-bold block">সমিতির মোট লাভ</span>
                  <span className="text-base font-black font-mono text-emerald-950">
                    {formatCurrency(calcPreview.result.totalProfitAmount, lang)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                  <span className="text-[11px] text-blue-800 font-bold block">প্রতি মাসের কিস্তি</span>
                  <span className="text-base font-black font-mono text-blue-950">
                    {formatCurrency(Math.floor(calcPreview.exactInstallment), lang)} –{' '}
                    {formatCurrency(calcPreview.result.regularInstallmentAmount, lang)}
                  </span>
                  <span className="text-[10px] text-blue-700 font-mono block">
                    সঠিক ভাগ: ৳ {calcPreview.exactInstallment.toFixed(2)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-[11px] text-indigo-800 font-bold block">প্রতি কিস্তিতে সমিতির লাভ</span>
                  <span className="text-base font-black font-mono text-indigo-950">
                    ~{formatCurrency(Math.round(calcPreview.exactProfitPerInst), lang)}
                  </span>
                  <span className="text-[10px] text-indigo-700 font-mono block">
                    আসল: ~{formatCurrency(Math.round(calcPreview.exactPrincipalPerInst), lang)} / কিস্তি
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-emerald-200 text-xs text-slate-700 flex items-start gap-2">
                <Coins className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <strong>হিসাবের ব্যাখ্যা:</strong> আসল{' '}
                  <span className="font-mono font-bold">{formatCurrency(calcPreview.result.principal, lang)}</span> টাকার{' '}
                  <span className="font-mono font-bold">{formatNumber(calcProfitRate, lang)}%</span> হারে মোট পরিশোধযোগ্য{' '}
                  <span className="font-mono font-bold">{formatCurrency(calcPreview.result.totalPayableAmount, lang)}</span>{' '}
                  টাকা, যার মধ্যে সমিতির <strong>মোট লাভ {formatCurrency(calcPreview.result.totalProfitAmount, lang)}</strong>।{' '}
                  {formatNumber(calcInstallments, lang)} কিস্তিতে ভাগ করলে প্রতি পূর্ণ কিস্তি{' '}
                  <span className="font-mono font-bold">
                    {formatCurrency(calcPreview.result.regularInstallmentAmount, lang)}
                  </span>{' '}
                  (দশমিক মান ৳ {calcPreview.exactInstallment.toFixed(2)})
                  {calcPreview.result.isFractional && (
                    <>
                      {' '}
                      এবং শেষ অর্ধেক কিস্তি{' '}
                      <span className="font-mono font-bold">
                        {formatCurrency(calcPreview.result.lastInstallmentAmount, lang)}
                      </span>
                    </>
                  )}{' '}
                  আসে।
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
