import React from 'react';
import {
  FinancialReportSnapshot,
  ReportOrientation,
  formatIsoDateLong,
  formatIsoDateShort,
  toBnDigitsStr,
} from '../../../services/financialReportService';
import { Language } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import { sanitizeAuthorityLabel } from '../../../utils/authorityLabel';

interface BankStatementReportSheetProps {
  report: FinancialReportSnapshot;
  lang: Language;
  orientation: ReportOrientation;
  includeLoanDetails?: boolean;
  includeLedgerAppendix?: boolean;
  forPdfOrPrint?: boolean;
  sheetRef?: React.RefObject<HTMLDivElement | null>;
}

const LOAN_STATUS_LABEL_BN: Record<string, string> = {
  ACTIVE: 'চলমান',
  COMPLETED: 'পরিশোধিত',
  OVERDUE: 'বকেয়া/মেয়াদোত্তীর্ণ',
};

const NATURE_LABEL_BN: Record<string, string> = {
  INCOME: 'আয়',
  EXPENSE: 'ব্যয়',
  LIABILITY: 'দায়/সঞ্চয়',
  ASSET: 'ঋণ/সম্পদ',
  EQUITY: 'পার্টনার মূলধন',
  RESERVE: 'রিজার্ভ/বীমা',
};

function formatCompactAxis(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(0)}K`;
  return `${sign}${Math.round(abs)}`;
}

export const BankStatementReportSheet: React.FC<BankStatementReportSheetProps> = ({
  report,
  lang,
  orientation,
  includeLoanDetails = true,
  includeLedgerAppendix = false,
  forPdfOrPrint = false,
  sheetRef,
}) => {
  const isBn = lang === 'bn';
  const { somiti, period, closingPosition, periodSummary, incomeLines, expenseLines, monthlyComparison } = report;

  const fmt = (n: number) => formatCurrency(Math.round(n || 0), lang);
  const fmtNum = (n: number) => (isBn ? toBnDigitsStr(n.toLocaleString('en-US')) : n.toLocaleString('en-US'));
  const genDateStr = formatIsoDateLong(report.generatedAtIso.slice(0, 10), lang);
  const genTimeStr = new Date(report.generatedAtIso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Prepare Chart Data (Monthly Income vs Expense vs Net)
  const chartRows = monthlyComparison.slice(-12);
  const maxChartVal = Math.max(
    1000,
    ...chartRows.flatMap((r) => [Math.max(0, r.totalIncome), Math.max(0, r.totalExpense), Math.max(0, r.netOperatingResult)])
  );

  // Fund Composition Mix for Horizontal Distribution Chart
  const cashPart = Math.max(0, closingPosition.presentCashTotal);
  const loanPart = Math.max(0, closingPosition.totalOutstandingLoanPrincipal);
  const bizPart = Math.max(0, closingPosition.businessCapitalAllocated);
  const assetTotal = Math.max(1, cashPart + loanPart + bizPart);

  const savingsPart = Math.max(0, closingPosition.memberSavingsLiability);
  const partnerPart = Math.max(0, closingPosition.netPartnerCapital);
  const insurancePart = Math.max(0, closingPosition.insuranceFundBalance);
  const capitalTotal = Math.max(1, savingsPart + partnerPart + insurancePart);

  // Responsive classes adapt cleanly on small phones when not in forced A4 print/PDF layout
  const grid4Cls = forPdfOrPrint
    ? 'grid grid-cols-4 gap-2.5'
    : 'grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3';
  const grid3Cls = forPdfOrPrint
    ? 'grid grid-cols-3 gap-2.5'
    : 'grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3';
  const grid2Cls = forPdfOrPrint
    ? 'grid grid-cols-2 gap-3'
    : 'grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4';
  const sigGridCls = forPdfOrPrint
    ? 'grid grid-cols-3 gap-8 pt-6'
    : 'grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 pt-6';

  return (
    <div
      ref={sheetRef}
      style={{
        backgroundColor: '#ffffff',
        color: '#0f172a',
        fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif",
      }}
      className={`w-full bg-white text-slate-900 ${
        forPdfOrPrint ? 'space-y-3 text-[11px]' : 'p-4 sm:p-6 lg:p-8 rounded-2xl border border-slate-200 space-y-5 text-xs sm:text-[13px]'
      }`}
    >
      {/* 1. INSTITUTIONAL BANKING LETTERHEAD */}
      <div
        data-pdf-block="header"
        className="pdf-avoid-break border-b-2 pb-3"
        style={{ borderColor: '#0f2942' }}
      >
        <div
          className={`flex ${
            forPdfOrPrint ? 'flex-row items-center' : 'flex-col sm:flex-row sm:items-center'
          } justify-between gap-3`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-14 h-14 rounded-full p-1 shrink-0 flex items-center justify-center overflow-hidden border-2"
              style={{ borderColor: '#065f46', backgroundColor: '#ffffff' }}
            >
              <img
                src={somiti.logoUrl || '/bbl-logo.png'}
                alt="BBL SOMITI"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h1
                  className="text-lg sm:text-xl font-extrabold tracking-tight uppercase"
                  style={{ color: '#0f2942' }}
                >
                  {somiti.englishName}
                </h1>
                <span className="text-xs sm:text-sm font-bold" style={{ color: '#065f46' }}>
                  — {somiti.banglaName}
                </span>
              </div>
              <p className="text-[11px] font-semibold" style={{ color: '#475569' }}>
                “{somiti.tagline}” · {somiti.address}
              </p>
              {(somiti.phone || somiti.email) && (
                <p className="text-[10px] font-mono mt-0.5" style={{ color: '#64748b' }}>
                  {[somiti.phone, somiti.email].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div
            className={`${forPdfOrPrint ? 'text-right' : 'sm:text-right'} px-3 py-2 rounded-lg border shrink-0`}
            style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1' }}
          >
            <div className="text-[10px] font-mono uppercase tracking-wider font-bold" style={{ color: '#065f46' }}>
              {isBn ? 'নিরীক্ষিত আর্থিক বিবরণী' : 'AUDITED FINANCIAL STATEMENT'}
            </div>
            <div className="text-sm font-extrabold mt-0.5" style={{ color: '#0f2942' }}>
              {isBn ? period.titleBn : period.titleEn}
            </div>
            <div className="text-[11px] font-semibold mt-0.5" style={{ color: '#334155' }}>
              {isBn ? period.rangeLabelBn : period.rangeLabelEn}
            </div>
            <div className="text-[10px] font-mono mt-0.5" style={{ color: '#64748b' }}>
              ID: {report.reportId} · A4 {orientation === 'portrait' ? 'Portrait' : 'Landscape'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. EXECUTIVE FINANCIAL POSITION + PERIOD SUMMARY STRIP */}
      <div data-pdf-block="summary-kpis" className="pdf-avoid-break space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide" style={{ color: '#0f2942' }}>
            {isBn ? '১. আর্থিক সারসংক্ষেপ ও বর্তমান স্থিতি (Executive Summary)' : '1. Financial Summary & Live Position'}
          </h2>
          <span className="text-[10px] font-mono" style={{ color: '#64748b' }}>
            {isBn
              ? `সময়কাল: ${toBnDigitsStr(period.daysCount)} দিন · অনুমোদিত লেনদেন: ${fmtNum(periodSummary.approvedTransactionCount)}`
              : `Span: ${period.daysCount} days · Approved Entries: ${periodSummary.approvedTransactionCount}`}
          </span>
        </div>

        {/* 4 Core Fund & Operating Cards */}
        <div className={grid4Cls}>
          <div className="p-3 rounded-lg border" style={{ backgroundColor: '#f0f9ff', borderColor: '#bae6fd' }}>
            <div className="text-[10px] font-bold" style={{ color: '#0369a1' }}>
              {isBn ? 'মোট তহবিল (Total Fund)' : 'Total Society Fund'}
            </div>
            <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums mt-0.5" style={{ color: '#0c4a6e' }}>
              {fmt(closingPosition.totalFund)}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: '#475569' }}>
              {isBn ? 'সর্বমোট সমবায় মূলধন ও সংরক্ষিত তহবিল' : 'Total cumulative society fund'}
            </div>
          </div>

          <div className="p-3 rounded-lg border" style={{ backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }}>
            <div className="text-[10px] font-bold" style={{ color: '#047857' }}>
              {isBn ? 'বর্তমান নগদ অর্থ (Present Cash)' : 'Present Cash & Bank'}
            </div>
            <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums mt-0.5" style={{ color: '#064e3b' }}>
              {fmt(closingPosition.presentCashTotal)}
            </div>
            <div className="text-[10px] mt-0.5 font-mono tabular-nums" style={{ color: '#475569' }}>
              {isBn
                ? `নগদ ${fmt(closingPosition.vaultCash)} · ব্যাংক ${fmt(closingPosition.bankBalance)}`
                : `Cash ${fmt(closingPosition.vaultCash)} · Bank ${fmt(closingPosition.bankBalance)}`}
            </div>
          </div>

          <div className="p-3 rounded-lg border" style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1' }}>
            <div className="text-[10px] font-bold" style={{ color: '#334155' }}>
              {isBn ? 'সময়সীমার প্রকৃত আয় বনাম ব্যয়' : 'Period Real Income vs Expense'}
            </div>
            <div
              className="text-base sm:text-lg font-extrabold font-mono tabular-nums mt-0.5"
              style={{ color: periodSummary.netOperatingSurplus >= 0 ? '#065f46' : '#b91c1c' }}
            >
              {periodSummary.netOperatingSurplus >= 0 ? '+' : ''}
              {fmt(periodSummary.netOperatingSurplus)}
            </div>
            <div className="text-[10px] mt-0.5 font-mono tabular-nums" style={{ color: '#475569' }}>
              {isBn
                ? `আয় ${fmt(periodSummary.totalOperatingIncome)} · ব্যয় ${fmt(periodSummary.somitiOperatingExpense)}`
                : `Inc ${fmt(periodSummary.totalOperatingIncome)} · Exp ${fmt(periodSummary.somitiOperatingExpense)}`}
            </div>
          </div>

          <div className="p-3 rounded-lg border" style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1' }}>
            <div className="text-[10px] font-bold" style={{ color: '#334155' }}>
              {isBn ? 'সদস্য ও পার্টনার সংখ্যা' : 'Members & Partners'}
            </div>
            <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums mt-0.5" style={{ color: '#0f2942' }}>
              {isBn
                ? `${fmtNum(closingPosition.totalMembersCount)} সদস্য · ${fmtNum(closingPosition.totalPartnersCount)} পার্টনার`
                : `${closingPosition.totalMembersCount} Mem · ${closingPosition.totalPartnersCount} Ptr`}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: '#475569' }}>
              {isBn
                ? `সক্রিয়: ${fmtNum(closingPosition.activeMembersCount)} সদস্য, ${fmtNum(closingPosition.activePartnersCount)} পার্টনার`
                : `Active: ${closingPosition.activeMembersCount} members, ${closingPosition.activePartnersCount} partners`}
            </div>
          </div>
        </div>

        {/* 3 Fund Separation Strips (Savings Liability / Insurance Reserve / Partner Capital) */}
        <div className={grid3Cls}>
          <div className="px-3 py-2 rounded-lg border flex items-center justify-between gap-2" style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a' }}>
            <div>
              <div className="text-[10px] font-bold" style={{ color: '#92400e' }}>
                {isBn ? 'সদস্য সঞ্চয় তহবিল (দায় — আয় নয়)' : 'Member Savings (Liability)'}
              </div>
              <div className="text-[10px]" style={{ color: '#78350f' }}>
                {isBn
                  ? `উক্ত সময়ে জমা: ${fmt(periodSummary.savingsDepositedPeriod)} · উত্তোলন: ${fmt(periodSummary.savingsWithdrawnPeriod)}`
                  : `In: ${fmt(periodSummary.savingsDepositedPeriod)} · Out: ${fmt(periodSummary.savingsWithdrawnPeriod)}`}
              </div>
            </div>
            <div className="text-sm font-extrabold font-mono tabular-nums shrink-0" style={{ color: '#78350f' }}>
              {fmt(closingPosition.memberSavingsLiability)}
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg border flex items-center justify-between gap-2" style={{ backgroundColor: '#f0fdfa', borderColor: '#99f6e4' }}>
            <div>
              <div className="text-[10px] font-bold" style={{ color: '#115e59' }}>
                {isBn ? 'ইনস্যুরেন্স তহবিল (পৃথক রিজার্ভ)' : 'Insurance Fund (Reserve)'}
              </div>
              <div className="text-[10px]" style={{ color: '#134e4a' }}>
                {isBn
                  ? `উক্ত সময়ে সংগ্রহ: ${fmt(periodSummary.insuranceCollectedPeriod)}`
                  : `Period collected: ${fmt(periodSummary.insuranceCollectedPeriod)}`}
              </div>
            </div>
            <div className="text-sm font-extrabold font-mono tabular-nums shrink-0" style={{ color: '#134e4a' }}>
              {fmt(closingPosition.insuranceFundBalance)}
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg border flex items-center justify-between gap-2" style={{ backgroundColor: '#eef2ff', borderColor: '#c7d2fe' }}>
            <div>
              <div className="text-[10px] font-bold" style={{ color: '#3730a3' }}>
                {isBn ? 'পার্টনার মূলধন তহবিল (ইকুইটি)' : 'Partner Capital (Equity)'}
              </div>
              <div className="text-[10px]" style={{ color: '#312e81' }}>
                {isBn
                  ? `জমা: ${fmt(periodSummary.partnerDepositsPeriod)} · উত্তোলন: ${fmt(periodSummary.partnerWithdrawalsPeriod)}`
                  : `In: ${fmt(periodSummary.partnerDepositsPeriod)} · Out: ${fmt(periodSummary.partnerWithdrawalsPeriod)}`}
              </div>
            </div>
            <div className="text-sm font-extrabold font-mono tabular-nums shrink-0" style={{ color: '#312e81' }}>
              {fmt(closingPosition.netPartnerCapital)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. INCOME & EXPENSE DETAILED ACCOUNT */}
      <div data-pdf-block="income-expense" className="pdf-avoid-break space-y-2">
        <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: '#cbd5e1' }}>
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide" style={{ color: '#0f2942' }}>
            {isBn ? '২. আয় ও ব্যয়ের বিস্তারিত হিসাব (নির্বাচিত সময়সীমা)' : '2. Detailed Income & Expense Statement (Selected Period)'}
          </h2>
          <span className="text-[10px] font-semibold" style={{ color: '#475569' }}>
            {isBn ? 'সদস্য সঞ্চয়, পার্টনার মূলধন ও ঋণ আসল আয় থেকে বাদ' : 'Excludes savings, partner equity & loan principal'}
          </span>
        </div>

        <div className={grid2Cls}>
          {/* Income Breakdown Table */}
          <div className="border rounded-lg overflow-hidden" style={{ borderColor: '#cbd5e1' }}>
            <div className="px-3 py-2 border-b font-bold text-xs flex justify-between" style={{ backgroundColor: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}>
              <span>{isBn ? 'প্রকৃত আয়ের খাতসমূহ (Operating Income)' : 'Operating Income Heads'}</span>
              <span className="font-mono tabular-nums">{fmt(periodSummary.totalOperatingIncome)}</span>
            </div>
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="border-b" style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0', color: '#475569' }}>
                  <th className="py-1.5 px-2.5 font-semibold">{isBn ? 'খাতের বিবরণ' : 'Description'}</th>
                  <th className="py-1.5 px-2.5 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody>
                {incomeLines.map((line) => (
                  <tr key={line.id} className="border-b last:border-b-0" style={{ borderColor: '#f1f5f9' }}>
                    <td className="py-1.5 px-2.5">
                      <div className="font-semibold text-slate-900">{isBn ? line.labelBn : line.labelEn}</div>
                      {(line.noteBn || line.noteEn) && (
                        <div className="text-[10px] text-slate-500">{isBn ? line.noteBn : line.noteEn}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold" style={{ color: '#065f46' }}>
                      {fmt(line.amount)}
                    </td>
                  </tr>
                ))}
                <tr style={{ backgroundColor: '#f0fdf4', borderTop: '1px solid #86efac' }}>
                  <td className="py-2 px-2.5 font-extrabold text-slate-900">
                    {isBn ? 'মোট প্রকৃত আয় (Total Income)' : 'Total Real Income'}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono tabular-nums font-extrabold" style={{ color: '#064e3b' }}>
                    {fmt(periodSummary.totalOperatingIncome)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Expense Breakdown Table */}
          <div className="border rounded-lg overflow-hidden flex flex-col justify-between" style={{ borderColor: '#cbd5e1' }}>
            <div>
              <div className="px-3 py-2 border-b font-bold text-xs flex justify-between" style={{ backgroundColor: '#fff1f2', borderColor: '#fecdd3', color: '#9f1239' }}>
                <span>{isBn ? 'অনুমোদিত ব্যয়ের খাতসমূহ (Operating Expenses)' : 'Approved Operating Expenses'}</span>
                <span className="font-mono tabular-nums">{fmt(periodSummary.somitiOperatingExpense)}</span>
              </div>
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b" style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0', color: '#475569' }}>
                    <th className="py-1.5 px-2.5 font-semibold">{isBn ? 'খরচের খাত' : 'Expense Category'}</th>
                    <th className="py-1.5 px-2.5 font-semibold text-right">{isBn ? 'সংখ্যা' : 'Qty'}</th>
                    <th className="py-1.5 px-2.5 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                  </tr>
                </thead>
                <tbody>
                  {expenseLines.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-4 px-3 text-center text-slate-500">
                        {isBn ? 'নির্বাচিত সময়সীমায় কোনো অনুমোদিত ব্যয় নেই।' : 'No approved operating expenses in this period.'}
                      </td>
                    </tr>
                  ) : (
                    expenseLines.map((line) => (
                      <tr key={line.id} className="border-b last:border-b-0" style={{ borderColor: '#f1f5f9' }}>
                        <td className="py-1.5 px-2.5 font-semibold text-slate-800">{isBn ? line.labelBn : line.labelEn}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-600">{fmtNum(line.count)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold" style={{ color: '#be123c' }}>
                          {fmt(line.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div
              className="px-3 py-2 border-t flex items-center justify-between font-extrabold text-xs"
              style={{
                backgroundColor: periodSummary.netOperatingSurplus >= 0 ? '#f0fdf4' : '#fff1f2',
                borderColor: '#cbd5e1',
                color: periodSummary.netOperatingSurplus >= 0 ? '#064e3b' : '#9f1239',
              }}
            >
              <span>{isBn ? 'নিট পরিচালন উদ্বৃত্ত / মুনাফা (আয় − ব্যয়)' : 'Net Operating Surplus (Income − Expense)'}</span>
              <span className="font-mono tabular-nums">
                {periodSummary.netOperatingSurplus >= 0 ? '+' : ''}
                {fmt(periodSummary.netOperatingSurplus)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. LOAN DISBURSEMENT, RECOVERY & OUTSTANDING SUMMARY */}
      <div data-pdf-block="loan-summary" className="pdf-avoid-break space-y-2">
        <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: '#cbd5e1' }}>
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide" style={{ color: '#0f2942' }}>
            {isBn ? '৩. ঋণ বিতরণ, আসল ও মুনাফা আদায় এবং বকেয়া বিবরণী' : '3. Loan Disbursement, Recovery & Outstanding Summary'}
          </h2>
          <span className="text-[10px] font-mono font-bold" style={{ color: '#1d4ed8' }}>
            {isBn ? `আদায়ের হার: ${fmtNum(closingPosition.loanRecoveryRatePercent)}%` : `Recovery Rate: ${closingPosition.loanRecoveryRatePercent}%`}
          </span>
        </div>

        <div className="border rounded-lg overflow-hidden" style={{ borderColor: '#cbd5e1' }}>
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b" style={{ backgroundColor: '#f1f5f9', borderColor: '#cbd5e1', color: '#1e293b' }}>
                <th className="py-2 px-3 font-bold">{isBn ? 'ঋণ পোর্টফোলিও মেট্রিক' : 'Loan Portfolio Metric'}</th>
                <th className="py-2 px-3 font-bold text-right">{isBn ? 'নির্বাচিত সময়সীমা' : 'Selected Period'}</th>
                <th className="py-2 px-3 font-bold text-right">{isBn ? 'সর্বমোট / বর্তমান স্থিতি' : 'Cumulative / Closing'}</th>
                <th className="py-2 px-3 font-bold">{isBn ? 'হিসাববিজ্ঞান প্রকৃতি' : 'Accounting Treatment'}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b" style={{ borderColor: '#e2e8f0' }}>
                <td className="py-1.5 px-3 font-semibold">{isBn ? 'অনুমোদিত ঋণ বিতরণ (আসল)' : 'Loan Principal Disbursed'}</td>
                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold">{fmt(periodSummary.loanDisbursedPeriod)}</td>
                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold">{fmt(closingPosition.totalLoanDisbursedAllTime)}</td>
                <td className="py-1.5 px-3 text-[10px] text-slate-600">{isBn ? 'সম্পদ (নগদ কমে ঋণ প্রাপ্য বাড়ে)' : 'Asset (Cash -> Receivable)'}</td>
              </tr>
              <tr className="border-b" style={{ borderColor: '#e2e8f0' }}>
                <td className="py-1.5 px-3 font-semibold">{isBn ? 'ঋণের আসল আদায় (Principal Recovery)' : 'Loan Principal Recovered'}</td>
                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold" style={{ color: '#0f766e' }}>
                  {fmt(periodSummary.loanPrincipalRecoveredPeriod)}
                </td>
                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold" style={{ color: '#0f766e' }}>
                  {fmt(closingPosition.totalLoanPrincipalRecoveredAllTime)}
                </td>
                <td className="py-1.5 px-3 text-[10px] font-semibold" style={{ color: '#0f766e' }}>
                  {isBn ? 'মুনাফা নয় — বিতরণকৃত আসল ফেরত' : 'Not Profit — Principal Return'}
                </td>
              </tr>
              <tr className="border-b" style={{ borderColor: '#e2e8f0' }}>
                <td className="py-1.5 px-3 font-semibold">{isBn ? 'ঋণ থেকে অর্জিত আসল মুনাফা (সুদ)' : 'Actual Loan Profit Recovered'}</td>
                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold" style={{ color: '#065f46' }}>
                  {fmt(periodSummary.loanProfitIncome)}
                </td>
                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold" style={{ color: '#065f46' }}>
                  {fmt(closingPosition.totalLoanProfitRecoveredAllTime)}
                </td>
                <td className="py-1.5 px-3 text-[10px] font-semibold" style={{ color: '#065f46' }}>
                  {isBn ? 'প্রকৃত পরিচালন আয় হিসেবে গণ্য' : 'Recognized Real Income'}
                </td>
              </tr>
              <tr style={{ backgroundColor: '#f8fafc' }}>
                <td className="py-2 px-3 font-extrabold text-slate-900">{isBn ? 'বর্তমান বকেয়া ঋণ আসল (Outstanding)' : 'Current Outstanding Principal'}</td>
                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">—</td>
                <td className="py-2 px-3 text-right font-mono tabular-nums font-extrabold" style={{ color: '#b91c1c' }}>
                  {fmt(closingPosition.totalOutstandingLoanPrincipal)}
                </td>
                <td className="py-2 px-3 text-[10px] text-slate-700">
                  {isBn
                    ? `চলমান: ${fmtNum(closingPosition.activeLoansCount)} · পরিশোধিত: ${fmtNum(closingPosition.completedLoansCount)} · মেয়াদোত্তীর্ণ: ${fmtNum(closingPosition.overdueLoansCount)}`
                    : `Active: ${closingPosition.activeLoansCount} · Paid: ${closingPosition.completedLoansCount} · Overdue: ${closingPosition.overdueLoansCount}`}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. CHARTS & VISUAL ANALYTICS (SVG - PRINT & PDF SAFE) */}
      <div data-pdf-block="charts" className="pdf-avoid-break space-y-2">
        <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: '#cbd5e1' }}>
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide" style={{ color: '#0f2942' }}>
            {isBn ? '৪. আয়-ব্যয় ও তহবিল বণ্টন গ্রাফ (Visual Financial Analytics)' : '4. Income-Expense & Fund Composition Charts'}
          </h2>
          <div className="flex items-center gap-3 text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block rounded-xs" style={{ backgroundColor: '#059669' }} />
              {isBn ? 'আয়' : 'Income'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block rounded-xs" style={{ backgroundColor: '#e11d48' }} />
              {isBn ? 'ব্যয়' : 'Expense'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block rounded-xs" style={{ backgroundColor: '#1d4ed8' }} />
              {isBn ? 'নিট উদ্বৃত্ত' : 'Net'}
            </span>
          </div>
        </div>

        <div className={grid2Cls}>
          {/* Monthly Income vs Expense Grouped SVG Chart */}
          <div className="p-3 rounded-lg border" style={{ backgroundColor: '#fcfcfd', borderColor: '#cbd5e1' }}>
            <div className="text-[11px] font-bold text-slate-800 mb-2">
              {isBn ? 'মাসভিত্তিক আয়, ব্যয় ও নিট ফলাফল তুলনা' : 'Monthly Income, Expense & Net Comparison'}
            </div>
            {chartRows.length === 0 ? (
              <div className="h-36 flex items-center justify-center text-xs text-slate-500">
                {isBn ? 'নির্বাচিত সময়ে মাসভিত্তিক ডাটা নেই' : 'No monthly chart data'}
              </div>
            ) : (
              <svg viewBox="0 0 460 155" className="w-full h-36 sm:h-40 overflow-visible" role="img" aria-label="Monthly Financial Chart">
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                  const y = 122 - ratio * 102;
                  const tickVal = Math.round(maxChartVal * ratio);
                  return (
                    <g key={idx}>
                      <line x1={38} y1={y} x2={452} y2={y} stroke="#e2e8f0" strokeWidth="1" strokeDasharray={ratio === 0 ? undefined : '2 2'} />
                      <text x={34} y={y + 3} textAnchor="end" fontSize="8.5" fill="#64748b" fontFamily="monospace">
                        {formatCompactAxis(tickVal)}
                      </text>
                    </g>
                  );
                })}

                {chartRows.map((row, idx) => {
                  const slotW = (452 - 44) / Math.max(1, chartRows.length);
                  const cx = 44 + idx * slotW + slotW / 2;
                  const barW = Math.min(11, Math.max(4, slotW * 0.22));
                  const hInc = Math.max(2, (Math.max(0, row.totalIncome) / maxChartVal) * 102);
                  const hExp = Math.max(2, (Math.max(0, row.totalExpense) / maxChartVal) * 102);
                  const hNet = Math.max(2, (Math.max(0, row.netOperatingResult) / maxChartVal) * 102);
                  const shortLabel = isBn ? row.labelBn.split(' ')[0].slice(0, 5) : row.labelEn.slice(0, 3);

                  return (
                    <g key={row.monthKey}>
                      <rect x={cx - barW * 1.5 - 1.5} y={122 - hInc} width={barW} height={hInc} rx="1.5" fill="#059669" />
                      <rect x={cx - barW * 0.5} y={122 - hExp} width={barW} height={hExp} rx="1.5" fill="#e11d48" />
                      <rect x={cx + barW * 0.5 + 1.5} y={122 - hNet} width={barW} height={hNet} rx="1.5" fill="#1d4ed8" />
                      <text x={cx} y={136} textAnchor="middle" fontSize="8.5" fill="#334155" fontWeight="600">
                        {shortLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          {/* Fund & Liability Composition Bars */}
          <div className="p-3 rounded-lg border flex flex-col justify-between space-y-3" style={{ backgroundColor: '#fcfcfd', borderColor: '#cbd5e1' }}>
            <div>
              <div className="text-[11px] font-bold text-slate-800 mb-1.5">
                {isBn ? 'তহবিল ব্যবহার ও সম্পদ কাঠামো (Assets Mix)' : 'Society Asset Deployment Mix'}
              </div>
              <div className="w-full h-4 rounded-sm overflow-hidden flex border" style={{ borderColor: '#cbd5e1', backgroundColor: '#f1f5f9' }}>
                <div style={{ width: `${Math.round((cashPart / assetTotal) * 100)}%`, backgroundColor: '#059669' }} />
                <div style={{ width: `${Math.round((loanPart / assetTotal) * 100)}%`, backgroundColor: '#2563eb' }} />
                <div style={{ width: `${Math.max(0, 100 - Math.round((cashPart / assetTotal) * 100) - Math.round((loanPart / assetTotal) * 100))}%`, backgroundColor: '#6366f1' }} />
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[10px]">
                <div>
                  <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: '#059669' }} />
                  <span className="text-slate-600">{isBn ? 'নগদ ও ব্যাংক' : 'Cash'}</span>
                  <div className="font-mono font-bold text-slate-900">{fmt(cashPart)}</div>
                </div>
                <div>
                  <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: '#2563eb' }} />
                  <span className="text-slate-600">{isBn ? 'বকেয়া ঋণ' : 'Loans'}</span>
                  <div className="font-mono font-bold text-slate-900">{fmt(loanPart)}</div>
                </div>
                <div>
                  <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: '#6366f1' }} />
                  <span className="text-slate-600">{isBn ? 'ব্যবসা মূলধন' : 'Business'}</span>
                  <div className="font-mono font-bold text-slate-900">{fmt(bizPart)}</div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t" style={{ borderColor: '#e2e8f0' }}>
              <div className="text-[11px] font-bold text-slate-800 mb-1.5">
                {isBn ? 'মূলধন, সঞ্চয় ও বীমা তহবিল কাঠামো (Capital & Reserves)' : 'Savings, Insurance & Partner Equity Mix'}
              </div>
              <div className="w-full h-4 rounded-sm overflow-hidden flex border" style={{ borderColor: '#cbd5e1', backgroundColor: '#f1f5f9' }}>
                <div style={{ width: `${Math.round((partnerPart / capitalTotal) * 100)}%`, backgroundColor: '#4f46e5' }} />
                <div style={{ width: `${Math.round((savingsPart / capitalTotal) * 100)}%`, backgroundColor: '#d97706' }} />
                <div style={{ width: `${Math.max(0, 100 - Math.round((partnerPart / capitalTotal) * 100) - Math.round((savingsPart / capitalTotal) * 100))}%`, backgroundColor: '#0d9488' }} />
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[10px]">
                <div>
                  <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: '#4f46e5' }} />
                  <span className="text-slate-600">{isBn ? 'পার্টনার মূলধন' : 'Partner Eq.'}</span>
                  <div className="font-mono font-bold text-slate-900">{fmt(partnerPart)}</div>
                </div>
                <div>
                  <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: '#d97706' }} />
                  <span className="text-slate-600">{isBn ? 'সদস্য সঞ্চয়' : 'Savings'}</span>
                  <div className="font-mono font-bold text-slate-900">{fmt(savingsPart)}</div>
                </div>
                <div>
                  <span className="inline-block w-2 h-2 rounded-xs mr-1" style={{ backgroundColor: '#0d9488' }} />
                  <span className="text-slate-600">{isBn ? 'বীমা রিজার্ভ' : 'Insurance'}</span>
                  <div className="font-mono font-bold text-slate-900">{fmt(insurancePart)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6. MONTH-BY-MONTH COMPARISON TABLE (SPLITTABLE ACROSS PAGES AUTOMATICALLY) */}
      <div data-pdf-block="monthly-table" className="border rounded-lg overflow-hidden" style={{ borderColor: '#cbd5e1' }}>
        <div
          data-pdf-table-title="true"
          className="px-3 py-2 border-b font-extrabold text-xs flex items-center justify-between"
          style={{ backgroundColor: '#f1f5f9', borderColor: '#cbd5e1', color: '#0f2942' }}
        >
          <span>{isBn ? '৫. মাসভিত্তিক তুলনামূলক আর্থিক বিবরণী (Month-by-Month Comparison)' : '5. Month-by-Month Financial Comparison'}</span>
          <span className="text-[10px] font-mono text-slate-600">
            {isBn ? `${fmtNum(monthlyComparison.length)} মাস` : `${monthlyComparison.length} Months`}
          </span>
        </div>
        <div className={forPdfOrPrint ? '' : 'overflow-x-auto'}>
          <table data-pdf-splittable-table="true" className="w-full text-left border-collapse text-[10.5px]">
            <thead>
              <tr className="border-b" style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1', color: '#334155' }}>
                <th className="py-1.5 px-2 font-bold">{isBn ? 'মাস' : 'Month'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'ঋণ মুনাফা' : 'Loan Profit'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'ভর্তি ও ব্যবসা' : 'Adm + Biz'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'মোট আয়' : 'Total Inc'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'ব্যয়' : 'Expense'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'নিট উদ্বৃত্ত' : 'Net'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'ঋণ বিতরণ' : 'Disbursed'}</th>
                <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'আসল আদায়' : 'Prin. Rec'}</th>
              </tr>
            </thead>
            <tbody>
              {monthlyComparison.map((row) => (
                <tr key={row.monthKey} className="border-b last:border-b-0" style={{ borderColor: '#e2e8f0' }}>
                  <td className="py-1.5 px-2 font-semibold whitespace-nowrap text-slate-800">
                    {isBn ? row.labelBn : row.labelEn}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{fmt(row.loanProfitIncome)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {fmt(row.admissionIncome + row.businessNetIncome + row.otherIncome)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold" style={{ color: '#065f46' }}>
                    {fmt(row.totalIncome)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums" style={{ color: '#be123c' }}>
                    {fmt(row.totalExpense)}
                  </td>
                  <td
                    className="py-1.5 px-2 text-right font-mono tabular-nums font-bold"
                    style={{ color: row.netOperatingResult >= 0 ? '#0f2942' : '#be123c' }}
                  >
                    {fmt(row.netOperatingResult)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{fmt(row.loanDisbursed)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{fmt(row.loanPrincipalRecovered)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. OPTIONAL LOAN PORTFOLIO SCHEDULE */}
      {includeLoanDetails && report.loanPortfolioRows.length > 0 && (
        <div data-pdf-block="loan-portfolio-table" className="border rounded-lg overflow-hidden" style={{ borderColor: '#cbd5e1' }}>
          <div
            data-pdf-table-title="true"
            className="px-3 py-2 border-b font-extrabold text-xs flex items-center justify-between"
            style={{ backgroundColor: '#f1f5f9', borderColor: '#cbd5e1', color: '#0f2942' }}
          >
            <span>{isBn ? '৬. ঋণগ্রহীতা ও কিস্তি আদায় বিবরণী (Loan Schedule Status)' : '6. Member Loan Portfolio Status'}</span>
            <span className="text-[10px] font-mono text-slate-600">
              {isBn ? `মোট ঋণ: ${fmtNum(report.loanPortfolioRows.length)}` : `Loans: ${report.loanPortfolioRows.length}`}
            </span>
          </div>
          <div className={forPdfOrPrint ? '' : 'overflow-x-auto'}>
            <table data-pdf-splittable-table="true" className="w-full text-left border-collapse text-[10.5px]">
              <thead>
                <tr className="border-b" style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1', color: '#334155' }}>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'ঋণ আইডি ও সদস্য' : 'Loan & Member'}</th>
                  <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'আসল ঋণ' : 'Principal'}</th>
                  <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'সময়সীমায় আদায়' : 'Period Paid'}</th>
                  <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'মোট আসল আদায়' : 'Total Prin.'}</th>
                  <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'মোট মুনাফা আদায়' : 'Total Profit'}</th>
                  <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'বকেয়া আসল' : 'Outstanding'}</th>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'অবস্থা' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {report.loanPortfolioRows.map((l) => (
                  <tr key={l.id} className="border-b last:border-b-0" style={{ borderColor: '#e2e8f0' }}>
                    <td className="py-1.5 px-2">
                      <span className="font-mono font-bold text-blue-900">{l.id}</span> ·{' '}
                      <span className="font-semibold text-slate-900">{l.memberName}</span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{fmt(l.approvedAmount)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-emerald-800">
                      {fmt(l.periodPrincipalPaid + l.periodProfitPaid)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{fmt(l.totalPrincipalPaid)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">{fmt(l.totalProfitPaid)}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold" style={{ color: l.outstandingPrincipal > 0 ? '#b91c1c' : '#065f46' }}>
                      {fmt(l.outstandingPrincipal)}
                    </td>
                    <td className="py-1.5 px-2 font-semibold text-[10px]">
                      {isBn ? LOAN_STATUS_LABEL_BN[l.loanStatus] || l.loanStatus : l.loanStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. OPTIONAL APPROVED PERIOD TRANSACTIONS LEDGER */}
      {includeLedgerAppendix && report.periodTransactions.length > 0 && (
        <div data-pdf-block="ledger-appendix" className="border rounded-lg overflow-hidden" style={{ borderColor: '#cbd5e1' }}>
          <div
            data-pdf-table-title="true"
            className="px-3 py-2 border-b font-extrabold text-xs flex items-center justify-between"
            style={{ backgroundColor: '#f1f5f9', borderColor: '#cbd5e1', color: '#0f2942' }}
          >
            <span>{isBn ? '৭. নির্বাচিত সময়সীমার অনুমোদিত লেনদেন নিরীক্ষা তালিকা' : '7. Approved Period Transactions Ledger'}</span>
            <span className="text-[10px] font-mono text-slate-600">
              {isBn ? `${fmtNum(report.periodTransactions.length)}টি এন্ট্রি` : `${report.periodTransactions.length} entries`}
            </span>
          </div>
          <div className={forPdfOrPrint ? '' : 'overflow-x-auto'}>
            <table data-pdf-splittable-table="true" className="w-full text-left border-collapse text-[10px]">
              <thead>
                <tr className="border-b" style={{ backgroundColor: '#f8fafc', borderColor: '#cbd5e1', color: '#334155' }}>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'রশিদ / সূত্র' : 'Ref / Receipt'}</th>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'খাত ও বিবরণ' : 'Category'}</th>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'সদস্য / পার্টনার' : 'Party'}</th>
                  <th className="py-1.5 px-2 font-bold">{isBn ? 'প্রকৃতি' : 'Type'}</th>
                  <th className="py-1.5 px-2 font-bold text-right">{isBn ? 'টাকা' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody>
                {report.periodTransactions.map((t) => (
                  <tr key={t.id} className="border-b last:border-b-0" style={{ borderColor: '#e2e8f0' }}>
                    <td className="py-1.5 px-2 font-mono whitespace-nowrap">{formatIsoDateShort(t.date, lang)}</td>
                    <td className="py-1.5 px-2 font-mono whitespace-nowrap">{t.receiptOrRef}</td>
                    <td className="py-1.5 px-2 font-semibold">{isBn ? t.categoryLabelBn : t.categoryLabelEn}</td>
                    <td className="py-1.5 px-2">{t.partyName}</td>
                    <td className="py-1.5 px-2 text-[9.5px] font-semibold text-slate-600">
                      {isBn ? NATURE_LABEL_BN[t.accountingNature] || t.accountingNature : t.accountingNature}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold">{fmt(t.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 9. AUDIT VERIFICATION & AUTHORIZED SIGNATURE BLOCK */}
      <div
        data-pdf-block="signature"
        data-pdf-signature="true"
        className="pdf-avoid-break pt-3 border-t space-y-4"
        style={{ borderColor: '#cbd5e1' }}
      >
        <div
          className="px-3 py-2 rounded-lg border text-[10.5px] flex flex-wrap items-center justify-between gap-2"
          style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0', color: '#334155' }}
        >
          <div>
            <span className="font-bold text-slate-900">{isBn ? 'নিরীক্ষা নিশ্চয়তা:' : 'Audit Integrity:'}</span>{' '}
            {isBn
              ? 'শুধুমাত্র অনুমোদিত ও পোস্টিং-কৃত লেনদেন অন্তর্ভুক্ত · সদস্য সঞ্চয়, ঋণ আসল, বীমা ও পার্টনার মূলধন আয় থেকে পৃথকীকৃত।'
              : 'Approved & posted entries only · Savings, loan principal, insurance & partner equity strictly separated from income.'}
          </div>
          <div className="font-mono text-[10px]" style={{ color: '#475569' }}>
            {isBn ? `প্রস্তুতির তারিখ: ${genDateStr} (${genTimeStr})` : `Generated: ${genDateStr} (${genTimeStr})`}
          </div>
        </div>

        <div className={sigGridCls}>
          <div className="text-center">
            <div className="h-8" />
            <div className="border-t pt-1.5 text-[11px] font-bold" style={{ borderColor: '#334155', color: '#0f172a' }}>
              {isBn ? 'প্রস্তুতকারী / হিসাবরক্ষক' : 'Prepared By / Accountant'}
            </div>
            <div className="text-[10px]" style={{ color: '#64748b' }}>
              {sanitizeAuthorityLabel(report.generatedBy)}
            </div>
          </div>

          <div className="text-center">
            <div className="h-8" />
            <div className="border-t pt-1.5 text-[11px] font-bold" style={{ borderColor: '#334155', color: '#0f172a' }}>
              {isBn ? 'নিরীক্ষা ও যাচাইকারী' : 'Verified By / Audit'}
            </div>
            <div className="text-[10px]" style={{ color: '#64748b' }}>
              {isBn ? 'অর্থ ও অডিট কমিটি' : 'Finance & Audit Committee'}
            </div>
          </div>

          <div className="text-center">
            <div className="h-8" />
            <div className="border-t pt-1.5 text-[11px] font-bold" style={{ borderColor: '#334155', color: '#0f172a' }}>
              {isBn ? 'অনুমোদিত স্বাক্ষর ও সীল' : 'Authorized Signature & Seal'}
            </div>
            <div className="text-[10px]" style={{ color: '#64748b' }}>
              {somiti.englishName} · {isBn ? 'সভাপতি / পরিচালনা পর্ষদ' : 'President / Managing Board'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
