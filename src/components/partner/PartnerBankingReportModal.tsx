import React, { useMemo, useRef, useState } from 'react';
import { partnerService } from '../../services/partnerService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../data/defaultSettings';
import { Language } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { printIsolatedElement } from '../../utils/isolatedPrintUtils';
import { ModalPortal } from '../common/ModalPortal';
import {
  Printer,
  X,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Building2,
  PieChart,
  CreditCard,
  Receipt,
} from 'lucide-react';

interface PartnerBankingReportModalProps {
  partnerId: string;
  lang: Language;
  onClose: () => void;
  onViewReceipt?: (receiptNumber: string) => void;
}

export const PartnerBankingReportModal: React.FC<PartnerBankingReportModalProps> = ({
  partnerId,
  lang,
  onClose,
  onViewReceipt,
}) => {
  const isBn = lang === 'bn';
  const [imgFailed, setImgFailed] = useState(false);
  const reportSheetRef = useRef<HTMLDivElement | null>(null);

  const reportData = useMemo(() => {
    const partner = partnerService.getPartnerById(partnerId);
    const branding = getActiveBranding();
    if (!partner) {
      return { partner: undefined, branding };
    }
    const breakdown = partnerFinancialService.getPartnerAccountBreakdown(partner.id);
    const shareCalcs = partnerFinancialService.calculateAutomaticSharePercentages();
    const shareCalc = shareCalcs.find((s) => s.partnerId === partner.id);
    const monthlySchedule = partnerFinancialService.getMonthlyContributions(partner.id);
    const approvedDeposits = partnerService
      .getInvestmentsByPartner(partner.id)
      .filter((i) => i.approvalStatus === 'APPROVED')
      .slice()
      .sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        if (d !== 0) return d;
        const tsA = a.createdAt || a.approvedAt || '';
        const tsB = b.createdAt || b.approvedAt || '';
        return tsA.localeCompare(tsB);
      });
    const withdrawals = partnerService
      .getWithdrawalsByPartner(partner.id)
      .filter((w) => w.status === 'APPROVED')
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    const dueMonths = monthlySchedule.filter(
      (m) => m.status !== 'PAID' && (Number(m.outstandingAmount) || 0) > 0
    );
    const totalDueAmount = dueMonths.reduce((s, m) => s + (Number(m.outstandingAmount) || 0), 0);
    const totalDepositsSum = approvedDeposits.reduce((s, d) => s + (Number(d.amount) || 0), 0);

    return {
      partner,
      branding,
      breakdown,
      sharePercent: Number(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? 0),
      designation: shareCalc?.designationTitle || partner.designationTitle || partner.designation,
      monthlySchedule,
      dueMonths,
      totalDueAmount,
      approvedDeposits,
      totalDepositsSum,
      withdrawals,
    };
  }, [partnerId]);

  if (!reportData.partner || !reportData.breakdown) {
    return null;
  }

  const {
    partner,
    branding,
    breakdown,
    sharePercent,
    designation,
    monthlySchedule,
    dueMonths,
    totalDueAmount,
    approvedDeposits,
    totalDepositsSum,
    withdrawals,
  } = reportData;

  const todayStr = new Date().toISOString().split('T')[0];
  const isClear = dueMonths.length === 0;
  const initials = (partner.partnerName || 'P').trim().slice(0, 2);

  const statusLabel =
    partner.status === 'ACTIVE'
      ? isBn
        ? 'সক্রিয় অংশীদার'
        : 'Active Partner'
      : partner.status === 'SUSPENDED'
      ? isBn
        ? 'সাময়িক স্থগিত'
        : 'Suspended'
      : isBn
      ? 'নিষ্ক্রিয়'
      : 'Inactive';

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:static print:bg-white print:p-0 font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94dvh] print:max-h-none print:shadow-none print:border-none print:rounded-none">
          {/* Top Non-Printable Control Bar */}
          <div className="px-4 sm:px-6 py-3 bg-[#043b27] text-white flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <Building2 className="w-4 h-4 text-emerald-300" />
              <span>
                {isBn
                  ? `ব্যাংকিং প্রোফাইল ও পূর্ণাঙ্গ আর্থিক স্টেটমেন্ট — ${partner.partnerName} (${partner.id})`
                  : `Partner Banking Profile & Full Statement — ${partner.partnerNameEn || partner.partnerName} (${partner.id})`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  printIsolatedElement(reportSheetRef.current, {
                    orientation: 'portrait',
                    documentTitle: `${partner.id}-${partner.partnerName}-Partner-Report`,
                  })
                }
                className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isBn ? 'প্রিন্ট / সংরক্ষণ করুন' : 'Print / Save PDF'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Statement Sheet */}
          <div ref={reportSheetRef} className="p-4 sm:p-7 overflow-y-auto space-y-5 text-xs text-slate-900 print:overflow-visible print:p-0">
            {/* 1. Colorful Institutional Banking Letterhead */}
            <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-r from-[#043b27] via-[#065f46] to-[#0f766e] text-white p-5 sm:p-6 shadow-md print:shadow-none">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  {branding.logoUrl ? (
                    <img
                      src={branding.logoUrl}
                      alt={branding.englishName || 'Somiti'}
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover bg-white/95 p-1 border border-white/30 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center font-black text-lg shrink-0">
                      BBL
                    </div>
                  )}
                  <div className="space-y-0.5">
                    <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                      {isBn
                        ? sanitizeSomitiName(branding.banglaName)
                        : branding.englishName || 'BBL SOMITI'}
                    </h2>
                    <p className="text-[11px] text-emerald-100 font-semibold">
                      {isBn
                        ? normalizeSomitiAddress(branding.address)
                        : `${branding.englishName || 'BBL SOMITI'} · ${normalizeSomitiAddress(branding.address)}`}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right space-y-1">
                  <span className="inline-block px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-bold text-emerald-50">
                    {isBn ? 'অংশীদার ব্যাংকিং প্রোফাইল ও স্টেটমেন্ট' : 'Partner Banking Profile & Statement'}
                  </span>
                  <div className="text-[11px] font-mono text-emerald-100">
                    {isBn
                      ? `তারিখ: ${todayStr} · রেফ: STMT-${partner.id}`
                      : `Date: ${todayStr} · Ref: STMT-${partner.id}`}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Hero Partner Identity + Photo + Share % Band */}
            <div className="rounded-2xl sm:rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 print:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-9 print:col-span-9 flex flex-col sm:flex-row items-center sm:items-start gap-4">
                {partner.photoUrl && !imgFailed ? (
                  <img
                    src={partner.photoUrl}
                    alt={partner.partnerName}
                    onError={() => setImgFailed(true)}
                    className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-emerald-500 shadow-md shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-black text-2xl flex items-center justify-center shadow-md shrink-0">
                    {initials}
                  </div>
                )}

                <div className="flex-1 text-center sm:text-left space-y-2 w-full">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900">
                      {isBn ? partner.partnerName : partner.partnerNameEn || partner.partnerName}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 font-mono text-xs font-bold">
                      {partner.id}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        partner.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 text-xs text-slate-700 pt-1">
                    <div>
                      <span className="text-slate-500">{isBn ? 'পদবি: ' : 'Designation: '}</span>
                      <strong className="text-slate-900">
                        {designation || (isBn ? 'অংশীদার' : 'Partner')}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">{isBn ? 'মোবাইল: ' : 'Mobile: '}</span>
                      <strong className="font-mono text-slate-900">{partner.mobileNumber || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">{isBn ? 'যোগদান: ' : 'Joined: '}</span>
                      <strong className="font-mono text-slate-900">{partner.joinedDate || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">{isBn ? 'জাতীয় পরিচয়পত্র: ' : 'NID: '}</span>
                      <strong className="font-mono text-slate-900">{partner.nid || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">{isBn ? 'ব্যাংক / মোবাইল ব্যাংকিং: ' : 'Bank / MFS: '}</span>
                      <strong className="text-slate-900">
                        {partner.bankName ? `${partner.bankName} (${partner.accountNumber || '—'})` : partner.bkashNumber || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">{isBn ? 'নমিনি: ' : 'Nominee: '}</span>
                      <strong className="text-slate-900">
                        {partner.nominee || '—'} {partner.nomineeRelation ? `(${partner.nomineeRelation})` : ''}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Share Percentage Highlight Box */}
              <div className="lg:col-span-3 print:col-span-3 rounded-2xl bg-gradient-to-br from-indigo-700 to-blue-800 text-white p-4 text-center shadow-sm">
                <div className="flex items-center justify-center gap-1.5 text-indigo-100 text-[11px] font-bold">
                  <PieChart className="w-3.5 h-3.5" />
                  <span>{isBn ? 'অংশীদারিত্ব শেয়ার হার' : 'Ownership Share Ratio'}</span>
                </div>
                <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums mt-1">
                  {sharePercent.toFixed(2)}%
                </div>
                <div className="text-[10px] text-indigo-200 mt-0.5">
                  {isBn ? 'মূলধনভিত্তিক লাইভ ইকুইটি অংশ' : 'Capital-Weighted Live Equity'}
                </div>
              </div>
            </div>

            {/* 3. Colorful Financial KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="text-[11px] font-bold text-emerald-700 block">
                  {isBn ? 'মোট প্রকৃত জমা' : 'Total Deposits'}
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-emerald-950 tabular-nums mt-0.5 block">
                  {formatCurrency(breakdown.totalExternalDeposits, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200">
                <span className="text-[11px] font-bold text-sky-700 block">
                  {isBn ? 'প্রাথমিক মূলধন' : 'Initial Capital'}
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-sky-950 tabular-nums mt-0.5 block">
                  {formatCurrency(breakdown.currentInitialDeposit, lang)}
                </span>
                <span className="text-[10px] text-sky-700 font-mono">
                  {isBn ? 'লক্ষ্য: ' : 'Target: '}
                  {formatCurrency(breakdown.initialDepositTarget, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200">
                <span className="text-[11px] font-bold text-indigo-700 block">
                  {isBn ? 'অতিরিক্ত ব্যালেন্স' : 'Additional Balance'}
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-indigo-950 tabular-nums mt-0.5 block">
                  {formatCurrency(breakdown.currentAdditionalBalance, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
                <span className="text-[11px] font-bold text-rose-700 block">
                  {isBn ? 'মোট উত্তোলন' : 'Total Withdrawals'}
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-rose-900 tabular-nums mt-0.5 block">
                  {formatCurrency(breakdown.totalWithdrawals, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-800 text-white">
                <span className="text-[11px] font-bold text-emerald-100 block">
                  {isBn ? 'বর্তমান মোট মূলধন স্থিতি' : 'Current Capital Balance'}
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-white tabular-nums mt-0.5 block">
                  {formatCurrency(breakdown.currentTotalFinancialBalance, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-[11px] font-bold text-amber-800 block">
                  {isBn ? 'সঞ্চিত মুনাফা স্থিতি' : 'Profit Balance'}
                </span>
                <span className="text-sm sm:text-base font-black font-mono text-amber-950 tabular-nums mt-0.5 block">
                  {formatCurrency(partner.currentProfitBalance || 0, lang)}
                </span>
              </div>
            </div>

            {/* 4. Monthly Contribution Status Indicator */}
            <div
              className={`rounded-2xl sm:rounded-3xl p-4 sm:p-5 border space-y-3 ${
                isClear ? 'bg-emerald-50/90 border-emerald-300' : 'bg-rose-50/85 border-rose-300'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      isClear ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {isClear ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-black text-sm text-slate-900">
                        {isBn ? 'মাসিক চাঁদার স্ট্যাটাস' : 'Monthly Contribution Status'}
                      </h4>
                      <span
                        className={`px-3 py-0.5 rounded-full text-xs font-black ${
                          isClear ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {isClear ? (isBn ? 'ক্লিয়ার' : 'Clear') : isBn ? 'বকেয়া আছে' : 'Due'}
                      </span>
                    </div>
                    <p className={`text-xs font-bold mt-1 ${isClear ? 'text-emerald-900' : 'text-rose-900'}`}>
                      {isClear
                        ? isBn
                          ? `সকল মাসিক চাঁদা সম্পূর্ণ পরিশোধিত (মোট ${monthlySchedule.length} মাস যাচাইকৃত · কোনো বকেয়া নেই)`
                          : `All monthly contributions are fully paid (${monthlySchedule.length} months verified · no dues)`
                        : isBn
                        ? `মোট ${dueMonths.length} মাসের চাঁদা বকেয়া রয়েছে — সর্বমোট বকেয়া: ${formatCurrency(totalDueAmount, lang)}`
                        : `${dueMonths.length} months of contributions pending — total due: ${formatCurrency(totalDueAmount, lang)}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs bg-white/80 px-3.5 py-2 rounded-2xl border border-slate-200/80 shrink-0">
                  <div>
                    <span className="text-slate-500 block text-[10px]">
                      {isBn ? 'আদায়কৃত চাঁদা' : 'Paid Contributions'}
                    </span>
                    <strong className="font-mono font-black text-emerald-700 tabular-nums">
                      {formatCurrency(breakdown.totalMonthlyContributionsPaid, lang)}
                    </strong>
                  </div>
                  <div className="h-6 w-px bg-slate-200" />
                  <div>
                    <span className="text-slate-500 block text-[10px]">
                      {isBn ? 'বকেয়া চাঁদা' : 'Total Due'}
                    </span>
                    <strong className="font-mono font-black text-rose-700 tabular-nums">
                      {formatCurrency(totalDueAmount, lang)}
                    </strong>
                  </div>
                </div>
              </div>

              {!isClear && (
                <div className="pt-2 border-t border-rose-200/80">
                  <span className="text-[11px] font-bold text-rose-900 block mb-1.5">
                    {isBn ? 'বকেয়া থাকা মাসসমূহের তালিকা:' : 'Pending Months:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {dueMonths.map((m) => (
                      <span
                        key={m.id}
                        className="px-2.5 py-1 rounded-xl bg-white border border-rose-200 text-rose-900 text-xs font-bold flex items-center gap-1.5 shadow-2xs"
                      >
                        <Calendar className="w-3 h-3 text-rose-600" />
                        <span>{partnerFinancialService.formatMonthKey(m.monthKey, lang)}</span>
                        <span className="font-mono text-rose-700 tabular-nums">
                          ({formatCurrency(m.outstandingAmount, lang)})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 5. Date-wise Approved Deposit Ledger Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-700" />
                  <span>
                    {isBn
                      ? `তারিখভিত্তিক জমাকৃত টাকার সম্পূর্ণ বিবরণ (${approvedDeposits.length}টি লেনদেন)`
                      : `Date-wise Approved Deposit Statement (${approvedDeposits.length} Transactions)`}
                  </span>
                </h4>
                <span className="text-xs font-mono font-bold text-emerald-800 tabular-nums">
                  {isBn ? 'মোট জমা: ' : 'Total Deposited: '}
                  {formatCurrency(totalDepositsSum, lang)}
                </span>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-xs">
                  <thead className="bg-slate-900 text-white font-bold">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-12">{isBn ? 'ক্রমিক' : '#'}</th>
                      <th className="py-2.5 px-3 text-left">{isBn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2.5 px-3 text-left">{isBn ? 'রসিদ নং' : 'Receipt No'}</th>
                      <th className="py-2.5 px-3 text-left">{isBn ? 'বিবরণ / খাত' : 'Particulars'}</th>
                      <th className="py-2.5 px-3 text-left">{isBn ? 'মাধ্যম' : 'Method'}</th>
                      <th className="py-2.5 px-3 text-right">{isBn ? 'পরিমাণ (৳)' : 'Amount (BDT)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {approvedDeposits.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400 font-bold">
                          {isBn
                            ? 'এখনও কোনো অনুমোদিত ডিপোজিট লেনদেন রেকর্ড করা হয়নি।'
                            : 'No approved deposit transactions recorded yet.'}
                        </td>
                      </tr>
                    ) : (
                      approvedDeposits.map((inv, idx) => (
                        <tr key={inv.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          <td className="py-2 px-3 text-center font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">{inv.date}</td>
                          <td className="py-2 px-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                            {inv.generatedReceiptNumber && onViewReceipt ? (
                              <button
                                type="button"
                                onClick={() => onViewReceipt(inv.generatedReceiptNumber!)}
                                className="underline hover:text-blue-900 cursor-pointer print:no-underline"
                              >
                                {inv.generatedReceiptNumber}
                              </button>
                            ) : (
                              inv.generatedReceiptNumber || inv.id
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-800">{inv.allocationNote || inv.purpose}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{inv.paymentMethod}</td>
                          <td className="py-2 px-3 text-right font-mono font-black text-emerald-800 tabular-nums whitespace-nowrap">
                            {formatCurrency(inv.amount, lang)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {approvedDeposits.length > 0 && (
                    <tfoot className="bg-emerald-50 border-t-2 border-emerald-300 font-black text-emerald-950">
                      <tr>
                        <td colSpan={5} className="py-2.5 px-3 text-right">
                          {isBn ? 'সর্বমোট অনুমোদিত জমা:' : 'Grand Total Approved Deposits:'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sm">
                          {formatCurrency(totalDepositsSum, lang)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* 6. Monthly Contribution Complete Audit Table */}
            {monthlySchedule.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-teal-700" />
                  <span>
                    {isBn
                      ? `মাসভিত্তিক চাঁদা আদায় ও বকেয়ার হিসাব (${monthlySchedule.length} মাস)`
                      : `Monthly Contribution Audit Schedule (${monthlySchedule.length} Months)`}
                  </span>
                </h4>
                <div className="border border-slate-200 rounded-2xl overflow-x-auto print:overflow-visible">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-teal-900 text-white font-bold">
                      <tr>
                        <th className="py-2 px-3 text-left">{isBn ? 'মাস' : 'Month'}</th>
                        <th className="py-2 px-3 text-right">{isBn ? 'নির্ধারিত' : 'Target'}</th>
                        <th className="py-2 px-3 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                        <th className="py-2 px-3 text-right">{isBn ? 'বকেয়া' : 'Due'}</th>
                        <th className="py-2 px-3 text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {monthlySchedule.map((m, idx) => (
                        <tr key={m.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                          <td className="py-2 px-3 font-bold text-slate-900">
                            {partnerFinancialService.formatMonthKey(m.monthKey, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(m.targetAmount, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                            {formatCurrency(m.paidAmount, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-rose-700 tabular-nums">
                            {formatCurrency(m.outstandingAmount, lang)}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                m.status === 'PAID'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : m.status === 'PARTIALLY_PAID'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {m.status === 'PAID'
                                ? isBn
                                  ? 'পরিশোধিত'
                                  : 'Paid'
                                : m.status === 'PARTIALLY_PAID'
                                ? isBn
                                  ? 'আংশিক পরিশোধ'
                                  : 'Partially Paid'
                                : isBn
                                ? 'বকেয়া'
                                : 'Due'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. Capital Withdrawals Summary (if any) */}
            {withdrawals.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-rose-700" />
                  <span>
                    {isBn
                      ? `অনুমোদিত মূলধন উত্তোলন বিবরণী (${withdrawals.length}টি)`
                      : `Approved Capital Withdrawals (${withdrawals.length})`}
                  </span>
                </h4>
                <div className="border border-slate-200 rounded-2xl overflow-x-auto print:overflow-visible">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-rose-900 text-white font-bold">
                      <tr>
                        <th className="py-2 px-3 text-left">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2 px-3 text-left">{isBn ? 'রসিদ / আইডি' : 'Receipt / ID'}</th>
                        <th className="py-2 px-3 text-left">{isBn ? 'কারণ ও মাধ্যম' : 'Reason & Method'}</th>
                        <th className="py-2 px-3 text-right">{isBn ? 'পরিমাণ (৳)' : 'Amount (BDT)'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {withdrawals.map((w) => (
                        <tr key={w.id}>
                          <td className="py-2 px-3 font-mono">{w.date}</td>
                          <td className="py-2 px-3 font-mono font-bold">{w.generatedReceiptNumber || w.id}</td>
                          <td className="py-2 px-3">
                            {w.reason} ({w.paymentMethod})
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-rose-700 tabular-nums">
                            {formatCurrency(w.requestedAmount, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 8. Institutional Signatures Footer */}
            <div className="pt-8 grid grid-cols-2 gap-8 sm:gap-16 text-center text-xs font-bold text-slate-800">
              <div className="space-y-1">
                <div className="border-t border-dashed border-slate-400 pt-2">
                  {isBn ? 'পার্টনারের স্বাক্ষর' : 'Partner Signature'}
                </div>
                <span className="text-[10px] font-normal text-slate-500">
                  {isBn ? partner.partnerName : partner.partnerNameEn || partner.partnerName}
                </span>
              </div>
              <div className="space-y-1">
                <div className="border-t border-dashed border-slate-400 pt-2">
                  {isBn ? 'সমিতি কর্তৃপক্ষ / কোষাধ্যক্ষের স্বাক্ষর' : 'Managing Authority / Treasurer Signature'}
                </div>
                <span className="text-[10px] font-normal text-slate-500">
                  {isBn
                    ? sanitizeSomitiName(branding.banglaName)
                    : branding.englishName || 'BBL SOMITI'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
