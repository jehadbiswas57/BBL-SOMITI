import React, { useState, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Globe,
  Calculator,
  Download,
  Printer,
  Info,
  Loader2,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { Language } from '../../types';
import {
  PublicPortalConfig,
  LoanCalcInterestType,
  LoanCalcMethodOption,
  AdditionalFeeType,
} from '../../types/publicPortal';
import { calculatePublicLoanEstimate, toBnNumber } from '../../services/loanCalculator';
import { CooperativeLogoMark } from '../common/CooperativeLogoMark';

interface LoanCalculatorPageProps {
  lang: Language;
  config: PublicPortalConfig;
  fallbackLogoUrl?: string | null;
  onToggleLang: () => void;
  onBack: () => void;
}

export const LoanCalculatorPage: React.FC<LoanCalculatorPageProps> = ({
  lang,
  config,
  fallbackLogoUrl,
  onToggleLang,
  onBack,
}) => {
  const isBn = lang === 'bn';
  const orgName = config.englishName || 'BBL SOMITI';
  const logoUrl = config.logoUrl?.trim() || fallbackLogoUrl || '';
  const lc = config.loanCalcConfig;

  const allowedMethods: LoanCalcMethodOption[] =
    lc.allowedMethods && lc.allowedMethods.length > 0 ? lc.allowedMethods : ['FLAT', 'REDUCING'];

  const [loanAmount, setLoanAmount] = useState<number>(50000);
  const [interestRate, setInterestRate] = useState<number>(lc.defaultInterestRate);
  const [interestType, setInterestType] = useState<LoanCalcInterestType>(lc.defaultInterestType);
  const [durationMonths, setDurationMonths] = useState<number>(
    Math.max(lc.minDurationMonths, Math.min(lc.maxDurationMonths, lc.defaultDurationMonths))
  );
  const [method, setMethod] = useState<LoanCalcMethodOption>(
    allowedMethods.includes(lc.defaultMethod) ? lc.defaultMethod : allowedMethods[0]
  );
  const [feeType, setFeeType] = useState<AdditionalFeeType>(lc.additionalFeeType || 'FIXED');
  const [feeValue, setFeeValue] = useState<number>(lc.defaultAdditionalFee || 0);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const printableRef = useRef<HTMLDivElement>(null);

  const result = useMemo(
    () =>
      calculatePublicLoanEstimate({
        principal: loanAmount,
        interestRatePercent: interestRate,
        interestType,
        durationMonths,
        method,
        additionalFeeType: feeType,
        additionalFeeValue: feeValue,
      }),
    [loanAmount, interestRate, interestType, durationMonths, method, feeType, feeValue]
  );

  const fmtMoney = (n: number) =>
    isBn
      ? `৳ ${toBnNumber(Math.round(n).toLocaleString('en-US'))}`
      : `BDT ${Math.round(n).toLocaleString('en-US')}`;

  const fmtNum = (n: number | string) => (isBn ? toBnNumber(n) : String(n));

  const handleDownloadPdf = async () => {
    if (!printableRef.current || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const canvas = await html2canvas(printableRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth - 16;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 8;
      pdf.addImage(imgData, 'PNG', 8, position, imgWidth, imgHeight);
      heightLeft -= pageHeight - 16;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight + 8;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 8, position, imgWidth, imgHeight);
        heightLeft -= pageHeight - 16;
      }
      pdf.save(`BBL-SOMITI-Loan-Estimate-${result.principal}.pdf`);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const inputClass =
    'w-full h-11 px-3.5 rounded-xl bg-white border border-[#cce0d1] text-sm font-semibold text-slate-900 tabular-nums focus:border-[#0c6e2c] focus:ring-2 focus:ring-[#0c6e2c]/15';

  return (
    <div className="min-h-screen w-full bg-[#eef7e8] flex flex-col font-bengali">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#084d20] text-white px-3.5 sm:px-6 flex items-center justify-between gap-2 shadow-sm print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-xl hover:bg-white/10 text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>{isBn ? 'লগইন' : 'Login'}</span>
        </button>

        <h1 className="text-[14.5px] sm:text-base font-bold truncate">
          {isBn ? 'ঋণ কিস্তির হিসাব' : 'Loan & Installment Calculator'}
        </h1>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span>{isBn ? 'EN' : 'বাংলা'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-4">
        {/* Estimate Disclaimer Banner */}
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-[13px] flex items-start gap-2.5 print:hidden">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            {isBn
              ? 'এটি শুধুমাত্র একটি সম্ভাব্য হিসাব। এটি ঋণের অনুমোদন বা কোনো চূড়ান্ত আর্থিক প্রস্তাব নয়।'
              : 'These results are estimates only and do not constitute loan approval or a binding financial offer.'}
          </span>
        </div>

        {/* Input Form Card */}
        <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-[#d4e6d8] space-y-4 print:hidden">
          <div className="flex items-center gap-3 pb-3 border-b border-[#e5efe7]">
            <div className="w-10 h-10 rounded-xl bg-[#eaf6ec] text-[#0b6829] flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#07481d]">
                {isBn ? 'হিসাবের তথ্য দিন' : 'Enter Loan Parameters'}
              </h2>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'মান পরিবর্তন করলেই কিস্তি তাৎক্ষণিকভাবে হিসাব হবে'
                  : 'Results recalculate immediately as you update values'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Desired Loan Amount */}
            <div>
              <label className="block text-xs font-bold text-[#0b4b21] mb-1">
                {isBn ? 'কাঙ্ক্ষিত ঋণের পরিমাণ (৳)' : 'Desired Loan Amount (BDT)'}
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={loanAmount}
                onChange={(e) => setLoanAmount(Math.max(0, Number(e.target.value) || 0))}
                className={inputClass}
              />
            </div>

            {/* Repayment Duration */}
            <div>
              <label className="block text-xs font-bold text-[#0b4b21] mb-1">
                {isBn
                  ? `পরিশোধের মেয়াদ (${fmtNum(lc.minDurationMonths)}–${fmtNum(lc.maxDurationMonths)} মাস)`
                  : `Repayment Duration (${lc.minDurationMonths}–${lc.maxDurationMonths} months)`}
              </label>
              <input
                type="number"
                min={lc.minDurationMonths}
                max={lc.maxDurationMonths}
                value={durationMonths}
                onChange={(e) =>
                  setDurationMonths(
                    Math.max(
                      lc.minDurationMonths,
                      Math.min(lc.maxDurationMonths, Math.round(Number(e.target.value) || lc.minDurationMonths))
                    )
                  )
                }
                className={inputClass}
              />
            </div>

            {/* Interest Rate & Type */}
            <div>
              <label className="block text-xs font-bold text-[#0b4b21] mb-1">
                {isBn ? 'সুদ / মুনাফার হার (%)' : 'Interest Rate (%)'}
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.25}
                  value={interestRate}
                  onChange={(e) => setInterestRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className={`${inputClass} flex-1`}
                />
                <div className="inline-flex rounded-xl border border-[#cce0d1] bg-[#f4faf5] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setInterestType('YEARLY')}
                    className={`px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      interestType === 'YEARLY'
                        ? 'bg-[#0b6829] text-white'
                        : 'text-[#0a5422] hover:bg-white'
                    }`}
                  >
                    {isBn ? 'বার্ষিক' : 'Yearly'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInterestType('MONTHLY')}
                    className={`px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      interestType === 'MONTHLY'
                        ? 'bg-[#0b6829] text-white'
                        : 'text-[#0a5422] hover:bg-white'
                    }`}
                  >
                    {isBn ? 'মাসিক' : 'Monthly'}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {isBn
                  ? `কার্যকর মাসিক হার: ${toBnNumber(result.monthlyRatePercent.toFixed(2))}%`
                  : `Effective monthly rate: ${result.monthlyRatePercent.toFixed(2)}%`}
              </p>
            </div>

            {/* Calculation Method */}
            <div>
              <label className="block text-xs font-bold text-[#0b4b21] mb-1">
                {isBn ? 'হিসাবের পদ্ধতি' : 'Calculation Method'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {allowedMethods.includes('FLAT') && (
                  <button
                    type="button"
                    onClick={() => setMethod('FLAT')}
                    className={`h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      method === 'FLAT'
                        ? 'bg-[#0b6829] border-[#0b6829] text-white'
                        : 'bg-white border-[#cce0d1] text-[#094e20] hover:bg-[#f2faf3]'
                    }`}
                  >
                    {isBn ? 'ফ্ল্যাট রেট (Flat)' : 'Flat Rate'}
                  </button>
                )}
                {allowedMethods.includes('REDUCING') && (
                  <button
                    type="button"
                    onClick={() => setMethod('REDUCING')}
                    className={`h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      method === 'REDUCING'
                        ? 'bg-[#0b6829] border-[#0b6829] text-white'
                        : 'bg-white border-[#cce0d1] text-[#094e20] hover:bg-[#f2faf3]'
                    }`}
                  >
                    {isBn ? 'হ্রাসমান ব্যালেন্স' : 'Reducing Balance'}
                  </button>
                )}
              </div>
            </div>

            {/* Additional Fees / Charges */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#0b4b21] mb-1">
                {isBn ? 'অতিরিক্ত ফি বা চার্জ (প্রযোজ্য হলে)' : 'Additional Fees or Charges (optional)'}
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  step={feeType === 'PERCENT' ? 0.5 : 50}
                  value={feeValue}
                  onChange={(e) => setFeeValue(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputClass} flex-1`}
                />
                <div className="inline-flex rounded-xl border border-[#cce0d1] bg-[#f4faf5] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFeeType('FIXED')}
                    className={`px-3 rounded-lg text-xs font-bold cursor-pointer ${
                      feeType === 'FIXED' ? 'bg-[#0b6829] text-white' : 'text-[#0a5422]'
                    }`}
                  >
                    {isBn ? '৳ নির্দিষ্ট' : 'BDT'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeeType('PERCENT')}
                    className={`px-3 rounded-lg text-xs font-bold cursor-pointer ${
                      feeType === 'PERCENT' ? 'bg-[#0b6829] text-white' : 'text-[#0a5422]'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Actions: Download PDF & Print */}
          <div className="pt-2 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={isExportingPdf || result.schedule.length === 0}
              className="h-11 px-5 rounded-full bg-[#0b6829] hover:bg-[#08511f] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{isBn ? 'পিডিএফ ডাউনলোড করুন' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={result.schedule.length === 0}
              className="h-11 px-5 rounded-full border border-[#b6d4be] bg-white hover:bg-[#f1faf2] text-[#084d20] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Printer className="w-4 h-4" />
              <span>{isBn ? 'প্রিন্ট করুন' : 'Print'}</span>
            </button>
          </div>
        </div>

        {/* Printable Results & Schedule */}
        <div
          ref={printableRef}
          className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-[#d4e6d8] space-y-5"
        >
          {/* Printable Header */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#e5efe7]">
            <div className="flex items-center gap-3">
              <CooperativeLogoMark logoUrl={logoUrl} alt={orgName} size="sm" />
              <div>
                <h3 className="text-base font-extrabold text-[#07481d] font-display">{orgName}</h3>
                <p className="text-xs text-slate-600">
                  {isBn
                    ? `ঋণ কিস্তির সম্ভাব্য বিবরণী (${method === 'FLAT' ? 'ফ্ল্যাট রেট' : 'হ্রাসমান ব্যালেন্স'})`
                    : `Loan Repayment Estimate (${method === 'FLAT' ? 'Flat Rate' : 'Reducing Balance'})`}
                </p>
              </div>
            </div>
            <div className="text-right text-[11px] text-slate-500">
              <p>{isBn ? 'সম্ভাব্য হিসাব' : 'Estimate Only'}</p>
              <p className="tabular-nums">
                {fmtNum(interestRate)}% ({interestType === 'YEARLY' ? (isBn ? 'বার্ষিক' : 'Yearly') : (isBn ? 'মাসিক' : 'Monthly')})
              </p>
            </div>
          </div>

          {/* 8 Summary Result Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {[
              { label: isBn ? 'মূল ঋণের পরিমাণ' : 'Principal Loan', val: fmtMoney(result.principal) },
              { label: isBn ? 'মোট সুদ / মুনাফা' : 'Total Interest', val: fmtMoney(result.totalInterest) },
              { label: isBn ? 'অতিরিক্ত চার্জ / ফি' : 'Additional Charges', val: fmtMoney(result.totalAdditionalCharges) },
              { label: isBn ? 'মোট পরিশোধযোগ্য' : 'Total Repayment', val: fmtMoney(result.totalRepayment), highlight: true },
              { label: isBn ? 'মাসিক কিস্তি' : 'Monthly Installment', val: fmtMoney(result.monthlyInstallment), highlight: true },
              { label: isBn ? 'কিস্তির সংখ্যা' : 'Installments', val: isBn ? `${fmtNum(result.durationMonths)} টি` : `${result.durationMonths}` },
              { label: isBn ? 'প্রথম কিস্তি' : 'First Installment', val: fmtMoney(result.firstInstallment) },
              { label: isBn ? 'শেষ কিস্তি' : 'Final Installment', val: fmtMoney(result.finalInstallment) },
            ].map((item) => (
              <div
                key={item.label}
                className={`p-3 rounded-2xl border ${
                  item.highlight
                    ? 'bg-[#eef9f0] border-[#a9d5b2]'
                    : 'bg-[#f8fbf8] border-[#e0ece2]'
                }`}
              >
                <p className="text-[11px] text-slate-600">{item.label}</p>
                <p className={`text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${item.highlight ? 'text-[#06481d]' : 'text-slate-900'}`}>
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          {/* Detailed Monthly Breakdown Table */}
          <div className="space-y-2">
            <h4 className="text-sm font-extrabold text-[#07481d]">
              {isBn ? 'মাসিক কিস্তির বিস্তারিত তালিকা' : 'Monthly Installment Schedule'}
            </h4>
            <div className="overflow-x-auto rounded-2xl border border-[#dceade]">
              <table className="w-full text-xs sm:text-[13px] border-collapse">
                <thead className="bg-[#f0f9f1] text-[#084d20]">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      {isBn ? 'কিস্তি নং' : 'No.'}
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                      {isBn ? 'আসল অংশ' : 'Principal'}
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                      {isBn ? 'সুদ অংশ' : 'Interest'}
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                      {isBn ? 'মোট কিস্তি' : 'Installment'}
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                      {isBn ? 'অবশিষ্ট ঋণ' : 'Remaining'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eaf3ec] tabular-nums">
                  {result.schedule.map((row) => (
                    <tr key={row.installmentNumber} className="hover:bg-[#f8fcf8]">
                      <td className="py-2 px-3 font-bold text-[#094d20]">
                        {fmtNum(row.installmentNumber)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-800">
                        {fmtMoney(row.principalPortion)}
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-800">
                        {fmtMoney(row.interestPortion)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-slate-900">
                        {fmtMoney(row.totalInstallment)}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600">
                        {fmtMoney(row.remainingBalance)}
                      </td>
                    </tr>
                  ))}
                  {result.schedule.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        {isBn ? 'ঋণের পরিমাণ লিখুন' : 'Enter a valid loan amount'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 text-center pt-1">
            {isBn
              ? 'দ্রষ্টব্য: এই হিসাবটি কেবল প্রাথমিক ধারণার জন্য। চূড়ান্ত কিস্তি ও শর্তাবলী কর্তৃপক্ষের অনুমোদনের ওপর নির্ভরশীল।'
              : 'Disclaimer: Figures shown are estimates for guidance only and are not a loan approval or binding offer.'}
          </p>
        </div>
      </main>

      <footer className="bg-[#06411b] text-emerald-100 text-center py-3 px-4 text-[11.5px] print:hidden">
        {isBn ? `© ২০২৬ ${orgName}। সর্বস্বত্ব সংরক্ষিত।` : `© 2026 ${orgName}. All Rights Reserved.`}
      </footer>
    </div>
  );
};
