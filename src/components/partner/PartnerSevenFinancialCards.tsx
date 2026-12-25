import React, { useMemo } from 'react';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { Language } from '../../types';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { SegmentedProgressBar } from '../common/SegmentedProgressBar';
import {
  CreditCard,
  Calendar,
  Wallet,
  ArrowDownLeft,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
} from 'lucide-react';

interface PartnerSevenFinancialCardsProps {
  partnerId: string;
  lang: Language;
  className?: string;
}

export const PartnerSevenFinancialCards: React.FC<PartnerSevenFinancialCardsProps> = ({
  partnerId,
  lang,
  className = '',
}) => {
  const isBn = lang === 'bn';

  const cardsData = useMemo(() => {
    return partnerFinancialService.getPartnerSevenFinancialCards(partnerId, lang);
  }, [partnerId, lang]);

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#064e34]" />
          <h3 className="text-xs font-extrabold tracking-wide text-[#043b27]">
            {isBn
              ? 'অংশীদার মেইন ক্যাশ ও অভ্যন্তরীণ খাত বিবরণী'
              : 'Partner Main Cash & Internal Sector Breakdown'}
          </h3>
        </div>
        <span className="text-xs text-[#064e34] font-bold flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {isBn
            ? 'টোটাল ডিপোজিটের ওপর শেয়ার হার নির্ধারিত'
            : 'Share % calculated strictly from Total Deposit'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {/* CARD 1: TOTAL DEPOSIT (MAIN CASH) */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white border border-[#0b6847] shadow-[0_10px_26px_-10px_rgba(4,59,39,0.45)] space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black tracking-wide text-[#b9f7d7]">
              {isBn ? '১. টোটাল ডিপোজিট (মেইন ক্যাশ)' : '1. Total Deposit (Main Cash)'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-white/15 text-[#a7f3cd] flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div>
            <span className="text-xs text-emerald-100/90 block font-semibold">
              {isBn
                ? 'সর্বমোট প্রকৃত জমা · মেইন ক্যাশ (এই টাকার ওপর ভিত্তি করে শেয়ার হার নির্ধারিত হয়)'
                : 'Total actual capital deposited · Main Cash (basis for Share %)'}
            </span>
            <div className="text-xl sm:text-2xl font-black font-mono text-white mt-0.5 tabular-nums">
              {formatCurrency(cardsData.totalDeposit, lang)}
            </div>
          </div>
          <div className="pt-1.5 border-t border-white/15 text-xs text-emerald-100/85">
            {isBn
              ? 'নিচের খাতগুলো এই মেইন ক্যাশের ভেতরের হিসাব বিভাজন মাত্র'
              : 'Sectors below are internal visual subdivisions of this Main Cash'}
          </div>
        </div>

        {/* CARD 2: INITIAL CAPITAL */}
        <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-[#064e34]">
              {isBn ? '২. প্রাথমিক মূলধন জমা' : '2. Initial Capital'}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                cardsData.initialStatus === 'COMPLETED'
                  ? 'bg-[#e2f3ea] text-[#064e34] border border-[#b7dfca]'
                  : cardsData.initialStatus === 'IN_PROGRESS'
                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                  : 'bg-rose-100 text-rose-800 border border-rose-300'
              }`}
            >
              {isBn
                ? cardsData.initialStatus === 'COMPLETED'
                  ? 'পূরণ হয়েছে'
                  : cardsData.initialStatus === 'IN_PROGRESS'
                  ? 'চলমান'
                  : 'শুরু হয়নি'
                : cardsData.initialStatus === 'COMPLETED'
                ? 'Completed'
                : cardsData.initialStatus === 'IN_PROGRESS'
                ? 'In Progress'
                : 'Pending'}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xl font-black font-mono text-[#043b27] tabular-nums">
                {formatCurrency(cardsData.initialDeposited, lang)}
              </span>
              <span className="text-xs font-mono text-[#5d806f] tabular-nums">
                / {formatCurrency(cardsData.initialTarget, lang)}
              </span>
            </div>
            <SegmentedProgressBar percent={cardsData.initialPercent} segments={3} />
          </div>

          <div className="pt-1.5 border-t border-[#e8f3ed] flex items-center justify-between text-xs tabular-nums">
            <span className="text-[#4a6f5d]">
              {isBn ? 'বাকি:' : 'Remaining:'}{' '}
              <strong className="text-amber-700 font-mono">
                {formatCurrency(cardsData.initialRemaining, lang)}
              </strong>
            </span>
            <span className="text-[#064e34] font-bold">
              {isBn
                ? `${formatNumber(cardsData.initialPercent, lang)}% সম্পূর্ণ`
                : `${cardsData.initialPercent}% Complete`}
            </span>
          </div>
        </div>

        {/* CARD 3: MONTHLY CONTRIBUTION */}
        <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-[#064e34]">
              {isBn ? '৩. মাসিক চাঁদা সমন্বয়' : '3. Monthly Contribution'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
          </div>

          <div>
            <span className="text-xs text-[#5d806f] block">
              {isBn ? 'অতিরিক্ত ব্যালেন্স হতে সমন্বিত চাঁদা' : 'Settled from Additional Balance'}
            </span>
            <div className="text-xl font-black font-mono text-[#043b27] mt-0.5 tabular-nums">
              {formatCurrency(cardsData.monthlyCollected, lang)}
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#e8f3ed] grid grid-cols-3 gap-1.5 text-xs text-center tabular-nums">
            <div className="bg-[#f4fbf7] border border-[#dceee4] p-1.5 rounded-xl">
              <span className="text-[#5d806f] block text-[11px]">
                {isBn ? 'পরিশোধিত' : 'Paid'}
              </span>
              <strong className="text-[#064e34]">
                {isBn
                  ? `${formatNumber(cardsData.monthlyPaidMonths, lang)} মাস`
                  : `${cardsData.monthlyPaidMonths} mo`}
              </strong>
            </div>
            <div className="bg-[#f4fbf7] border border-[#dceee4] p-1.5 rounded-xl">
              <span className="text-[#5d806f] block text-[11px]">
                {isBn ? 'বকেয়া' : 'Due'}
              </span>
              <strong className={cardsData.monthlyDueMonths > 0 ? 'text-rose-700' : 'text-[#4a6f5d]'}>
                {isBn
                  ? `${formatNumber(cardsData.monthlyDueMonths, lang)} মাস`
                  : `${cardsData.monthlyDueMonths} mo`}
              </strong>
            </div>
            <div className="bg-[#f4fbf7] border border-[#dceee4] p-1.5 rounded-xl">
              <span className="text-[#5d806f] block text-[11px]">
                {isBn ? 'বকেয়া টাকা' : 'Due Amount'}
              </span>
              <strong className="text-rose-700 font-mono">
                {formatCurrency(cardsData.monthlyOutstanding, lang)}
              </strong>
            </div>
          </div>
        </div>

        {/* CARD 4: ADDITIONAL BALANCE */}
        <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-[#064e34]">
              {isBn ? '৪. অতিরিক্ত ব্যালেন্স' : '4. Additional Balance'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>

          <div>
            <span className="text-xs text-[#5d806f] block">
              {isBn ? 'অবশিষ্ট ব্যবহারের যোগ্য ব্যালেন্স' : 'Remaining Usable Balance'}
            </span>
            <div className="text-xl font-black font-mono text-[#043b27] mt-0.5 tabular-nums">
              {formatCurrency(cardsData.additionalAvailable, lang)}
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#e8f3ed] flex items-center justify-between text-xs text-[#4a6f5d] tabular-nums gap-2">
            <span>
              {isBn ? 'মোট অতিরিক্ত:' : 'Total Surplus:'}{' '}
              <strong className="text-[#043b27] font-mono">
                {formatCurrency(cardsData.additionalTotalDeposits, lang)}
              </strong>
            </span>
            <span>
              {isBn ? 'চাঁদায় সমন্বয়:' : 'Monthly Used:'}{' '}
              <strong className="text-amber-700 font-mono">
                -{formatCurrency(cardsData.additionalMonthlyAllocated, lang)}
              </strong>
            </span>
          </div>
        </div>

        {/* CARD 5: TOTAL WITHDRAWAL */}
        <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-rose-300 transition-all space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-rose-800">
              {isBn ? '৫. মোট মূলধন উত্তোলন' : '5. Total Withdrawal'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>

          <div>
            <span className="text-xs text-[#5d806f] block">
              {isBn ? 'মোট অনুমোদিত মূলধন উত্তোলন' : 'Total Approved Capital Withdrawals'}
            </span>
            <div className="text-xl font-black font-mono text-rose-700 mt-0.5 tabular-nums">
              {formatCurrency(cardsData.totalApprovedWithdrawal, lang)}
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#e8f3ed] flex items-center justify-between text-xs text-[#4a6f5d] tabular-nums">
            <span>
              {isBn ? 'অনুমোদিত আবেদন:' : 'Approved Requests:'}{' '}
              <strong className="text-[#043b27]">
                {isBn
                  ? `${formatNumber(cardsData.withdrawalCount, lang)} টি`
                  : `${cardsData.withdrawalCount}`}
              </strong>
            </span>
            <span className="text-[#064e34] font-bold">
              {isBn ? 'লেজারে ডেবিটকৃত' : 'Debited in Ledger'}
            </span>
          </div>
        </div>

        {/* CARD 6: CURRENT FINANCIAL POSITION */}
        <div className="p-4 sm:p-5 rounded-3xl bg-[#e9f5ef] border border-[#b7dfca] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-[#043b27]">
            <span className="text-xs font-extrabold tracking-wide">
              {isBn ? '৬. বর্তমান আর্থিক অবস্থান' : '6. Current Financial Position'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-white text-[#064e34] flex items-center justify-center shadow-2xs shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>

          <div>
            <span className="text-xs text-[#285440] block">
              {isBn
                ? 'বর্তমান প্রাথমিক মূলধন + অবশিষ্ট অতিরিক্ত ব্যালেন্স'
                : 'Current Initial Capital + Remaining Additional Balance'}
            </span>
            <div className="text-2xl font-black font-mono text-[#043b27] mt-0.5 tabular-nums">
              {formatCurrency(cardsData.currentFinancialPosition, lang)}
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#cde6d8] flex items-center justify-between text-xs text-[#285440] tabular-nums gap-2">
            <span>
              {isBn ? 'প্রাথমিক:' : 'Initial:'}{' '}
              <span className="font-mono font-bold">{formatCurrency(cardsData.initialDeposited, lang)}</span>
            </span>
            <span>
              {isBn ? '+ অতিরিক্ত:' : '+ Additional:'}{' '}
              <span className="font-mono font-bold">{formatCurrency(cardsData.additionalAvailable, lang)}</span>
            </span>
          </div>
        </div>

        {/* CARD 7: ASSIGNED PROFIT & DIVIDEND */}
        <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2.5 flex flex-col justify-between sm:col-span-2 lg:col-span-1 xl:col-span-2">
          <div className="flex items-center justify-between text-[#043b27] gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold tracking-wide">
                {isBn ? '৭. মুনাফা ও লভ্যাংশ হিসাব' : '7. Profit & Dividend'}
              </span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#e2f3ea] text-[#064e34] border border-[#b7dfca]">
                {cardsData.profitMode === 'FIXED'
                  ? isBn
                    ? 'নির্ধারিত পরিমাণ'
                    : 'Fixed Mode'
                  : isBn
                  ? `${formatNumber(cardsData.profitAssignedPercent, lang)}% শতাংশ ভিত্তিক`
                  : `${cardsData.profitAssignedPercent}% Share Mode`}
              </span>
            </div>
            <div className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
              <span className="text-xs text-[#285440] block">
                {isBn ? 'বকেয়া / প্রাপ্য মুনাফা:' : 'Payable / Accrued Profit:'}
              </span>
              <div className="text-xl font-black font-mono text-[#043b27] mt-0.5 tabular-nums">
                {formatCurrency(cardsData.profitPending, lang)}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
              <span className="text-xs text-[#5d806f] block">
                {isBn ? 'পরিশোধিত মুনাফা:' : 'Paid Profit:'}
              </span>
              <div className="text-xl font-black font-mono text-[#123828] mt-0.5 tabular-nums">
                {formatCurrency(cardsData.profitPaid, lang)}
              </div>
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#e8f3ed] flex items-center justify-between text-xs text-[#4a6f5d] gap-2">
            <span>
              {isBn ? 'হিসাব চক্র:' : 'Period:'} {cardsData.profitPeriod}
            </span>
            <span className="text-[#5d806f]">
              {isBn
                ? '* মূলধন বা ডিপোজিট হতে সম্পূর্ণ পৃথক'
                : '* Strictly isolated from capital & deposits'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
