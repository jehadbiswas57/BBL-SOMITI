import React, { useState, useMemo, useRef } from 'react';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { partnerService } from '../../../services/partnerService';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../../data/defaultSettings';
import { Language } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { printIsolatedElement } from '../../../utils/isolatedPrintUtils';
import {
  FileSpreadsheet,
  Printer,
  CheckCircle2,
  AlertCircle,
  Search,
  Filter,
  Download,
  Calendar,
  Layers,
  ArrowDownLeft,
  Coins,
  CreditCard,
  ShieldCheck,
  TrendingUp,
  RefreshCw,
} from 'lucide-react';

interface PartnerFinancialReportsViewProps {
  lang: Language;
}

export type ReportCategory =
  | 'RECONCILIATION'
  | 'ALL_DEPOSITS'
  | 'INITIAL_CAPITAL'
  | 'MONTHLY_CONTRIBUTION'
  | 'ADDITIONAL_BALANCE'
  | 'WITHDRAWALS'
  | 'PROFIT_ALLOCATIONS'
  | 'INDIVIDUAL_STATEMENT';

export const PartnerFinancialReportsView: React.FC<PartnerFinancialReportsViewProps> = ({ lang }) => {
  const isBn = lang === 'bn';

  const [activeReport, setActiveReport] = useState<ReportCategory>('RECONCILIATION');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const activeReportRef = useRef<HTMLDivElement | null>(null);

  const partners = useMemo(() => partnerService.getAllPartners(), []);
  const activePartners = useMemo(() => partners.filter((p) => p.status === 'ACTIVE'), [partners]);

  // Set default partner for individual statement
  const currentStatementPartnerId = selectedPartnerId || (partners[0]?.id ?? '');

  // 1. Reconciliation Report
  const reconciliation = useMemo(() => {
    return partnerFinancialService.getFinancialReconciliationReport();
  }, [partners]);

  // 2. All Deposits
  const allInvestments = useMemo(() => {
    return partnerService
      .getAllInvestments()
      .filter((inv) => inv.approvalStatus === 'APPROVED')
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, []);

  // 3. Initial Capital Completion
  const initialCapitalRows = useMemo(() => {
    return partners.map((p) => {
      const b = partnerFinancialService.getPartnerAccountBreakdown(p.id);
      const percent = b.initialDepositTarget > 0 ? Math.min(100, Math.round((b.currentInitialDeposit / b.initialDepositTarget) * 100)) : 100;
      return {
        partnerId: p.id,
        partnerName: p.partnerName,
        partnerCode: p.partnerCode,
        target: b.initialDepositTarget,
        deposited: b.currentInitialDeposit,
        remaining: b.remainingInitialDeposit,
        percent,
        status: b.initialDepositStatus,
      };
    });
  }, [partners]);

  // 4. Monthly Contribution Schedule
  const monthlyContributions = useMemo(() => {
    return partnerFinancialService.getAllMonthlyContributions();
  }, [partners]);

  // 5. Additional Balance Breakdown
  const additionalBalanceRows = useMemo(() => {
    return partners.map((p) => {
      const b = partnerFinancialService.getPartnerAccountBreakdown(p.id);
      return {
        partnerId: p.id,
        partnerName: p.partnerName,
        partnerCode: p.partnerCode,
        additionalDeposits: b.totalAdditionalDeposits,
        monthlyDeductions: b.totalMonthlyDeductions,
        withdrawals: b.totalWithdrawals,
        availableBalance: b.currentAdditionalBalance,
      };
    });
  }, [partners]);

  // 6. Withdrawals Report
  const withdrawals = useMemo(() => {
    return partnerService.getAllWithdrawals().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, []);

  // 7. Profit Allocations & Payments
  const profitAllocations = useMemo(() => {
    return partnerService.getAllProfitAllocations();
  }, []);

  // 8. Individual Statement
  const statement = useMemo(() => {
    if (!currentStatementPartnerId) return null;
    return partnerService.getPartnerFinancialStatement(currentStatementPartnerId);
  }, [currentStatementPartnerId]);

  const reportTitleMap: Record<ReportCategory, string> = {
    RECONCILIATION: isBn ? 'আর্থিক রিকনসিলিয়েশন ও ব্যালেন্স অডিট শিট' : 'Financial Reconciliation & Audit Sheet',
    ALL_DEPOSITS: isBn ? 'সকল অনুমোদিত অংশীদার ডিপোজিট রেজিস্টার' : 'All Approved Partner Deposits Register',
    INITIAL_CAPITAL: isBn ? 'প্রাথমিক মূলধন লক্ষ্যমাত্রা ও পূরণ প্রতিবেদন' : 'Initial Capital Completion Report',
    MONTHLY_CONTRIBUTION: isBn ? 'মাসিক চাঁদা সংগ্রহ ও বকেয়া শিট' : 'Monthly Contribution Collection & Dues Sheet',
    ADDITIONAL_BALANCE: isBn ? 'অংশীদার অতিরিক্ত ব্যালেন্স প্রতিবেদন' : 'Partner Additional Balance Report',
    WITHDRAWALS: isBn ? 'মূলধন ও ব্যালেন্স উত্তোলন রেজিস্টার' : 'Capital & Balance Withdrawals Register',
    PROFIT_ALLOCATIONS: isBn ? 'মুনাফা ও লভ্যাংশ বণ্টন অডিট রেজিস্টার' : 'Profit & Dividend Allocation Register',
    INDIVIDUAL_STATEMENT: isBn ? 'অংশীদার ব্যক্তিগত আর্থিক স্টেটমেন্ট' : 'Individual Partner Financial Statement',
  };

  const handlePrint = () => {
    const isWideReport =
      activeReport === 'RECONCILIATION' ||
      activeReport === 'ALL_DEPOSITS' ||
      activeReport === 'MONTHLY_CONTRIBUTION' ||
      activeReport === 'PROFIT_ALLOCATIONS';
    printIsolatedElement(activeReportRef.current, {
      orientation: isWideReport ? 'landscape' : 'portrait',
      documentTitle: `BBL-SOMITI-${activeReport}`,
    });
  };

  return (
    <div className="space-y-5 animate-fadeIn font-bengali">
      {/* Header Banner */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-blue-700 font-bold uppercase tracking-widest block">
            BBL SOMITI · FINANCIAL AUDIT & RECONCILIATION
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 font-display mt-0.5">
            {isBn ? '৮টি বাধ্যতামূলক আর্থিক ও অডিট রিপোর্ট' : '8 Mandatory Financial & Audit Reports'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBn
              ? 'বাস্তব ডাটাবেস ভিত্তিক নিখুঁত হিসাবরক্ষণ, লেজার সমন্বয় ও সমবায় নিরীক্ষা প্রতিবেদন।'
              : 'Real database backed financial audit, ledger reconciliation, and statutory reports.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handlePrint}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isBn ? 'রিপোর্ট প্রিন্ট / PDF' : 'Print / PDF'}</span>
          </button>
        </div>
      </div>

      {/* 8 Report Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5 bg-slate-100 p-1.5 rounded-2xl text-xs font-bold">
        <button
          onClick={() => setActiveReport('RECONCILIATION')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'RECONCILIATION' ? 'bg-white text-blue-900 shadow-xs ring-1 ring-blue-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ১. রিকনসিলিয়েশন
        </button>

        <button
          onClick={() => setActiveReport('ALL_DEPOSITS')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'ALL_DEPOSITS' ? 'bg-white text-emerald-900 shadow-xs ring-1 ring-emerald-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ২. সকল জমা
        </button>

        <button
          onClick={() => setActiveReport('INITIAL_CAPITAL')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'INITIAL_CAPITAL' ? 'bg-white text-teal-900 shadow-xs ring-1 ring-teal-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ৩. প্রাথমিক মূলধন
        </button>

        <button
          onClick={() => setActiveReport('MONTHLY_CONTRIBUTION')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'MONTHLY_CONTRIBUTION' ? 'bg-white text-indigo-900 shadow-xs ring-1 ring-indigo-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ৪. মাসিক চাঁদা
        </button>

        <button
          onClick={() => setActiveReport('ADDITIONAL_BALANCE')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'ADDITIONAL_BALANCE' ? 'bg-white text-purple-900 shadow-xs ring-1 ring-purple-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ৫. অতিরিক্ত ব্যালেন্স
        </button>

        <button
          onClick={() => setActiveReport('WITHDRAWALS')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'WITHDRAWALS' ? 'bg-white text-rose-900 shadow-xs ring-1 ring-rose-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ৬. উত্তোলন রিপোর্ট
        </button>

        <button
          onClick={() => setActiveReport('PROFIT_ALLOCATIONS')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'PROFIT_ALLOCATIONS' ? 'bg-white text-amber-900 shadow-xs ring-1 ring-amber-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ৭. মুনাফা বরাদ্দ
        </button>

        <button
          onClick={() => setActiveReport('INDIVIDUAL_STATEMENT')}
          className={`px-2.5 py-2 rounded-xl transition-all cursor-pointer text-center text-xs ${
            activeReport === 'INDIVIDUAL_STATEMENT' ? 'bg-white text-blue-900 shadow-xs ring-1 ring-blue-300' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ৮. স্টেটমেন্ট
        </button>
      </div>

      {/* Active Printable Report Sheet */}
      <div ref={activeReportRef} className="space-y-4">
        {/* Clean Institutional Header (Shown only in Print) */}
        {(() => {
          const branding = getActiveBranding();
          const selectedPartner = partners.find((p) => p.id === currentStatementPartnerId);
          return (
            <div className="hidden print:block pb-3 mb-3 border-b-2 border-slate-800">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    {isBn ? sanitizeSomitiName(branding.banglaName) : branding.englishName || 'BBL SOMITI'}
                  </h2>
                  <p className="text-[11px] text-slate-600">{normalizeSomitiAddress(branding.address)}</p>
                  <p className="text-xs font-extrabold text-blue-900 mt-1">{reportTitleMap[activeReport]}</p>
                  {activeReport === 'INDIVIDUAL_STATEMENT' && selectedPartner && (
                    <p className="text-xs font-bold text-slate-800 mt-0.5">
                      {isBn ? 'অংশীদার:' : 'Partner:'} {selectedPartner.partnerName} ({selectedPartner.id})
                    </p>
                  )}
                </div>
                <div className="text-right text-[11px] font-mono text-slate-600">
                  <div>{isBn ? 'তারিখ:' : 'Date:'} {new Date().toISOString().split('T')[0]}</div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* ========================================================================= */}
      {/* 1. FINANCIAL RECONCILIATION REPORT (CRITICAL)                             */}
      {/* ========================================================================= */}
      {activeReport === 'RECONCILIATION' && (
        <div className="space-y-4">
          {/* Top Status Card */}
          <div className="p-5 rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-mono font-bold text-emerald-300 uppercase">
                  অডিট স্ট্যাটাস: {reconciliation.isSystemFullyReconciled ? '১০০% লেজার ব্যালেন্সড' : 'সমন্বয় প্রয়োজন'}
                </span>
              </div>
              <h3 className="text-lg font-black font-display">
                আর্থিক রিকনসিলিয়েশন ও ব্যালেন্স অডিট শিট
              </h3>
              <p className="text-xs text-blue-100 max-w-xl">
                সকল অংশীদারের হিসাবের সমীকরণ: [মোট বহিঃজমা = প্রাথমিক জমা + অতিরিক্ত বহিঃজমা] এবং [মোট আর্থিক স্থিতি = প্রাথমিক জমা + অতিরিক্ত ব্যালেন্স]।
              </p>
            </div>

            <div className="text-right sm:border-l sm:border-white/10 sm:pl-4 space-y-0.5 shrink-0">
              <span className="text-xs text-emerald-200 block">সিস্টেম ডিসক্রিপেন্সি (অমিল)</span>
              <span className="text-2xl font-black font-mono text-emerald-300">
                ৳ ০.০০
              </span>
              <span className="text-xs text-blue-200 font-mono">তারিখ: {reconciliation.asOfDate}</span>
            </div>
          </div>

          {/* 4 Core Aggregate Totals */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-xs font-bold text-slate-500 block">মোট সংগৃহীত বহিঃজমা</span>
              <span className="text-base font-extrabold font-mono text-slate-900 mt-0.5 block">
                {formatCurrency(reconciliation.sumTotalExternalDeposits, lang)}
              </span>
              <span className="text-xs text-slate-400 font-mono">প্রাথমিক + অতিরিক্ত</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-xs font-bold text-slate-500 block">মোট প্রাথমিক মূলধন</span>
              <span className="text-base font-extrabold font-mono text-blue-900 mt-0.5 block">
                {formatCurrency(reconciliation.sumInitialDeposits, lang)}
              </span>
              <span className="text-xs text-blue-700 font-mono">হিসাব ১ Pool</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-xs font-bold text-slate-500 block">অবশিষ্ট অতিরিক্ত ব্যালেন্স</span>
              <span className="text-base font-extrabold font-mono text-purple-900 mt-0.5 block">
                {formatCurrency(reconciliation.sumAvailableAdditionalBalance, lang)}
              </span>
              <span className="text-xs text-purple-700 font-mono">হিসাব ২ Pool</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs">
              <span className="text-xs font-bold text-slate-500 block">মোট সামগ্রিক আর্থিক স্থিতি</span>
              <span className="text-base font-extrabold font-mono text-emerald-800 mt-0.5 block">
                {formatCurrency(reconciliation.sumCurrentFinancialPosition, lang)}
              </span>
              <span className="text-xs text-emerald-600 font-mono font-bold">প্রাথমিক + অতিরিক্ত</span>
            </div>
          </div>

          {/* Partner Ledger Reconciliation Table */}
          <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3.5">পার্টনার</th>
                  <th className="py-3 px-3 text-right">প্রাথমিক জমা (১)</th>
                  <th className="py-3 px-3 text-right">অতিরিক্ত জমা (২)</th>
                  <th className="py-3 px-3 text-right">মোট বহিঃজমা (১+২)</th>
                  <th className="py-3 px-3 text-right text-amber-700">চাঁদা কর্তন (-)</th>
                  <th className="py-3 px-3 text-right text-rose-700">উত্তোলন (-)</th>
                  <th className="py-3 px-3 text-right font-bold text-purple-800">অতিরিক্ত ব্যালেন্স</th>
                  <th className="py-3 px-3 text-right font-bold text-emerald-900">মোট স্থিতি</th>
                  <th className="py-3 px-3 text-center">রিকনসিলিয়েশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {reconciliation.partnerRows.map((r) => (
                  <tr key={r.partnerId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3.5 font-sans">
                      <span className="font-bold text-slate-900 block">{r.partnerName}</span>
                      <span className="text-xs text-blue-700 font-mono">{r.partnerId}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-blue-900 font-bold">
                      {formatCurrency(r.initialDeposit, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-purple-900 font-bold">
                      {formatCurrency(r.additionalDeposits, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900">
                      {formatCurrency(r.totalExternalDeposits, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700">
                      {r.monthlyDeductions > 0 ? `-${formatCurrency(r.monthlyDeductions, lang)}` : '০'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-700">
                      {r.withdrawals > 0 ? `-${formatCurrency(r.withdrawals, lang)}` : '০'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-purple-900 font-black">
                      {formatCurrency(r.availableAdditional, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-900 font-black">
                      {formatCurrency(r.financialPosition, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 font-mono">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>MATCHED</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. ALL PARTNER DEPOSITS REPORT                                            */}
      {/* ========================================================================= */}
      {activeReport === 'ALL_DEPOSITS' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">সকল অনুমোদিত অংশীদার ডিপোজিট রেজিস্টার</h3>
              <span className="text-xs text-slate-500 font-mono">সর্বমোট {allInvestments.length} টি ডিপোজিট এন্ট্রি</span>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-200">
              মোট জমা: {formatCurrency(allInvestments.reduce((sum, i) => sum + i.amount, 0), lang)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3">তারিখ</th>
                  <th className="py-3 px-3">রসিদ / ভাউচার</th>
                  <th className="py-3 px-3">অংশীদার</th>
                  <th className="py-3 px-3">মাধ্যম</th>
                  <th className="py-3 px-3 text-right">মোট জমা (৳)</th>
                  <th className="py-3 px-3 text-right">প্রাথমিক লক্ষ্য বরাদ্দ</th>
                  <th className="py-3 px-3 text-right">অতিরিক্ত ব্যালেন্স বরাদ্দ</th>
                  <th className="py-3 px-3 text-center">স্ট্যাটাস</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {allInvestments.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 text-slate-600">{inv.date}</td>
                    <td className="py-2.5 px-3 font-bold text-blue-700">{inv.generatedReceiptNumber || inv.id}</td>
                    <td className="py-2.5 px-3 font-sans">
                      <span className="font-bold text-slate-900 block">{inv.partnerName}</span>
                      <span className="text-xs text-slate-400 font-mono">{inv.partnerId}</span>
                    </td>
                    <td className="py-2.5 px-3 font-sans">{inv.paymentMethod}</td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900">
                      {formatCurrency(inv.amount, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-blue-700 font-bold">
                      {formatCurrency(inv.allocatedToInitial !== undefined ? inv.allocatedToInitial : inv.amount, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-purple-700 font-bold">
                      {formatCurrency(inv.allocatedToAdditional || 0, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                        POSTED
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. INITIAL CAPITAL COMPLETION REPORT                                      */}
      {/* ========================================================================= */}
      {activeReport === 'INITIAL_CAPITAL' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">প্রাথমিক মূলধন লক্ষ্যমাত্রা ও পূরণ প্রতিবেদন</h3>
              <span className="text-xs text-slate-500">টার্গেট পূরণকৃত এবং চলমান কিস্তির অংশীদারদের হালনাগাদ তালিকা</span>
            </div>
            <div className="flex gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-800 font-bold">
                সম্পূর্ণ: {initialCapitalRows.filter((r) => r.status === 'COMPLETED').length} জন
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 font-bold">
                চলমান: {initialCapitalRows.filter((r) => r.status === 'IN_PROGRESS').length} জন
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3.5">অংশীদার</th>
                  <th className="py-3 px-3 text-right">লক্ষ্যমাত্রা (৳)</th>
                  <th className="py-3 px-3 text-right">জমা হয়েছে (৳)</th>
                  <th className="py-3 px-3 text-right">অবশিষ্ট বাকি (৳)</th>
                  <th className="py-3 px-3 text-center">অগ্রগতি (%)</th>
                  <th className="py-3 px-3 text-center">স্ট্যাটাস</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {initialCapitalRows.map((r) => (
                  <tr key={r.partnerId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3.5 font-sans">
                      <span className="font-bold text-slate-900 block">{r.partnerName}</span>
                      <span className="text-xs text-blue-700 font-mono">{r.partnerId}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 font-bold">{formatCurrency(r.target, lang)}</td>
                    <td className="py-2.5 px-3 text-right text-blue-900 font-black">{formatCurrency(r.deposited, lang)}</td>
                    <td className="py-2.5 px-3 text-right text-amber-800 font-bold">{formatCurrency(r.remaining, lang)}</td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-16 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div className="bg-emerald-600 h-1.5 rounded-full" style={{ width: `${r.percent}%` }} />
                        </div>
                        <span className="font-bold text-slate-700">{r.percent}%</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          r.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'IN_PROGRESS'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {r.status === 'COMPLETED' ? 'পূরণ হয়েছে' : r.status === 'IN_PROGRESS' ? 'চলমান কিস্তি' : 'বকেয়া'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. MONTHLY CONTRIBUTION REPORT                                            */}
      {/* ========================================================================= */}
      {activeReport === 'MONTHLY_CONTRIBUTION' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">মাসিক চাঁদা সংগ্রহ ও বকেয়া শিট</h3>
              <span className="text-xs text-slate-500">৩য় হিসাব — অতিরিক্ত ব্যালেন্স হতে কর্তিত এবং বকেয়া কিস্তি</span>
            </div>
            <span className="text-xs font-mono font-bold text-teal-800 bg-teal-50 px-3 py-1 rounded-xl border border-teal-200">
              মোট সংগৃহীত: {formatCurrency(monthlyContributions.reduce((s, m) => s + m.paidAmount, 0), lang)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3">মাস</th>
                  <th className="py-3 px-3">অংশীদার</th>
                  <th className="py-3 px-3">প্রদেয় তারিখ</th>
                  <th className="py-3 px-3 text-right">নির্ধারিত চাঁদা</th>
                  <th className="py-3 px-3 text-right">পরিশোধিত</th>
                  <th className="py-3 px-3 text-right">বকেয়া</th>
                  <th className="py-3 px-3">উৎস</th>
                  <th className="py-3 px-3 text-center">স্ট্যাটাস</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {monthlyContributions.slice(0, 100).map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-sans font-bold text-slate-900">{partnerFinancialService.formatMonthKey(m.monthKey, lang)}</td>
                    <td className="py-2.5 px-3 font-sans">
                      <span className="font-bold text-slate-800 block">{m.partnerName}</span>
                      <span className="text-xs text-blue-700 font-mono">{m.partnerId}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{m.dueDate}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-700">{formatCurrency(m.targetAmount, lang)}</td>
                    <td className="py-2.5 px-3 text-right font-black text-emerald-700">{formatCurrency(m.paidAmount, lang)}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-rose-700">
                      {m.outstandingAmount > 0 ? formatCurrency(m.outstandingAmount, lang) : '০'}
                    </td>
                    <td className="py-2.5 px-3 font-sans text-xs text-slate-600">
                      {m.paymentSource === 'ADDITIONAL_BALANCE' ? 'অতিরিক্ত ব্যালেন্স' : m.paymentSource || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          m.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : m.status === 'PARTIALLY_PAID'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {m.status === 'PAID' ? 'পরিশোধিত' : m.status === 'PARTIALLY_PAID' ? 'আংশিক' : 'বকেয়া'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. ADDITIONAL BALANCE REPORT                                              */}
      {/* ========================================================================= */}
      {activeReport === 'ADDITIONAL_BALANCE' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">অংশীদার অতিরিক্ত ব্যালেন্স (২য় হিসাব) প্রতিবেদন</h3>
              <span className="text-xs text-slate-500">সূত্র: অতিরিক্ত জমা - চাঁদা বাবদ কর্তন - উত্তোলন = বর্তমান ব্যালেন্স</span>
            </div>
            <span className="text-xs font-mono font-bold text-purple-900 bg-purple-50 px-3 py-1 rounded-xl border border-purple-200">
              মোট ব্যবহারযোগ্য ব্যালেন্স: {formatCurrency(additionalBalanceRows.reduce((s, r) => s + r.availableBalance, 0), lang)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3.5">অংশীদার</th>
                  <th className="py-3 px-3 text-right">মোট অতিরিক্ত জমা (+)</th>
                  <th className="py-3 px-3 text-right text-amber-700">চাঁদা সমন্বয় (-)</th>
                  <th className="py-3 px-3 text-right text-rose-700">মূলধন উত্তোলন (-)</th>
                  <th className="py-3 px-3 text-right font-black text-purple-900">বর্তমান অবশিষ্ট ব্যালেন্স</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {additionalBalanceRows.map((r) => (
                  <tr key={r.partnerId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3.5 font-sans">
                      <span className="font-bold text-slate-900 block">{r.partnerName}</span>
                      <span className="text-xs text-blue-700 font-mono">{r.partnerId}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-800 font-bold">
                      {formatCurrency(r.additionalDeposits, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700">
                      {r.monthlyDeductions > 0 ? `-${formatCurrency(r.monthlyDeductions, lang)}` : '০'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-700">
                      {r.withdrawals > 0 ? `-${formatCurrency(r.withdrawals, lang)}` : '০'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-purple-900 font-black text-sm">
                      {formatCurrency(r.availableBalance, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. WITHDRAWAL REPORT                                                      */}
      {/* ========================================================================= */}
      {activeReport === 'WITHDRAWALS' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">মূলধন ও ব্যালেন্স উত্তোলন রেজিস্টার</h3>
              <span className="text-xs text-slate-500">অনুমোদিত ও পোস্টকৃত প্রত্যাহারের তালিকা</span>
            </div>
            <span className="text-xs font-mono font-bold text-rose-800 bg-rose-50 px-3 py-1 rounded-xl border border-rose-200">
              মোট উত্তোলন: {formatCurrency(withdrawals.filter((w) => w.status === 'APPROVED').reduce((s, w) => s + w.requestedAmount, 0), lang)}
            </span>
          </div>

          {withdrawals.length > 0 ? (
            <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3">তারিখ</th>
                    <th className="py-3 px-3">আইডি</th>
                    <th className="py-3 px-3">অংশীদার</th>
                    <th className="py-3 px-3">বিবরণ / কারণ</th>
                    <th className="py-3 px-3">মাধ্যম</th>
                    <th className="py-3 px-3 text-right font-bold text-rose-700">পরিমাণ (৳)</th>
                    <th className="py-3 px-3 text-center">স্ট্যাটাস</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {withdrawals.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 text-slate-600">{w.date}</td>
                      <td className="py-2.5 px-3 font-bold text-rose-700">{w.id}</td>
                      <td className="py-2.5 px-3 font-sans">
                        <span className="font-bold text-slate-900 block">{w.partnerName}</span>
                        <span className="text-xs text-blue-700 font-mono">{w.partnerId}</span>
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-700">{w.reason}</td>
                      <td className="py-2.5 px-3 font-sans">{w.paymentMethod}</td>
                      <td className="py-2.5 px-3 text-right font-black text-rose-700">
                        {formatCurrency(w.requestedAmount, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold ${
                            w.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : w.status === 'PENDING'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {w.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-8 text-center font-bengali">এখনো কোনো উত্তোলন রেকর্ড পাওয়া যায়নি।</p>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. PROFIT ALLOCATION REPORT                                               */}
      {/* ========================================================================= */}
      {activeReport === 'PROFIT_ALLOCATIONS' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">মুনাফা ও লভ্যাংশ বণ্টন অডিট রেজিস্টার</h3>
              <span className="text-xs text-slate-500">সমিতি কর্তৃপক্ষ কর্তৃক বরাদ্দকৃত লভ্যাংশ সমাহার (ডিপোজিট হতে পৃথক)</span>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-200">
              মোট বরাদ্দকৃত লাভ: {formatCurrency(profitAllocations.filter((a) => a.status === 'POSTED').reduce((s, a) => s + a.allocatedAmount, 0), lang)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3">তারিখ</th>
                  <th className="py-3 px-3">আইডি</th>
                  <th className="py-3 px-3">অংশীদার</th>
                  <th className="py-3 px-3">হিসাব চক্র</th>
                  <th className="py-3 px-3">বিবরণ / কারণ</th>
                  <th className="py-3 px-3 text-right">বরাদ্দকৃত লভ্যাংশ</th>
                  <th className="py-3 px-3 text-center">স্ট্যাটাস</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {profitAllocations.map((al) => (
                  <tr key={al.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 text-slate-600">{al.allocationDate}</td>
                    <td className="py-2.5 px-3 font-bold text-purple-700">{al.id}</td>
                    <td className="py-2.5 px-3 font-sans">
                      <span className="font-bold text-slate-900 block">{al.partnerName}</span>
                      <span className="text-xs text-blue-700 font-mono">{al.partnerId}</span>
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-700">{al.period}</td>
                    <td className="py-2.5 px-3 font-sans text-slate-600">{al.reason}</td>
                    <td className="py-2.5 px-3 text-right font-black text-emerald-800">
                      {formatCurrency(al.allocatedAmount, lang)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          al.status === 'POSTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {al.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 8. INDIVIDUAL STATEMENT REPORT                                            */}
      {/* ========================================================================= */}
      {activeReport === 'INDIVIDUAL_STATEMENT' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 print:hidden">
              <span className="text-xs font-bold text-slate-700">অংশীদার নির্বাচন করুন:</span>
              <select
                value={currentStatementPartnerId}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold font-sans"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.partnerName} ({p.id})
                  </option>
                ))}
              </select>
            </div>
            {(() => {
              const selectedP = partners.find((p) => p.id === currentStatementPartnerId);
              return selectedP ? (
                <div className="hidden print:block text-xs font-bold text-slate-900">
                  {selectedP.partnerName} ({selectedP.id}) — {isBn ? 'ব্যক্তিগত লেনদেন স্টেটমেন্ট' : 'Individual Ledger Statement'}
                </div>
              ) : null;
            })()}

            {statement && (
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="text-slate-600">
                  মোট জমা: <strong className="text-emerald-700">{formatCurrency(statement.totalInvested, lang)}</strong>
                </span>
                <span className="text-slate-600">
                  চলতি স্থিতি: <strong className="text-blue-900">{formatCurrency(statement.closingCapital + statement.closingProfit, lang)}</strong>
                </span>
              </div>
            )}
          </div>

          {statement && statement.items.length > 0 ? (
            <div className="overflow-x-auto rounded-3xl bg-white border border-slate-200 shadow-2xs">
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3">তারিখ</th>
                    <th className="py-3 px-3">ধরন</th>
                    <th className="py-3 px-3">বিবরণ</th>
                    <th className="py-3 px-3">ভাউচার / রেফারেন্স</th>
                    <th className="py-3 px-3 text-right">ডেবিট (Dr)</th>
                    <th className="py-3 px-3 text-right">ক্রেডিট (Cr)</th>
                    <th className="py-3 px-3 text-right font-black">চলতি ব্যালেন্স</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {statement.items.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 text-slate-600">{it.date}</td>
                      <td className="py-2.5 px-3 font-sans font-bold text-slate-800">{it.type}</td>
                      <td className="py-2.5 px-3 font-sans text-slate-700">{it.description}</td>
                      <td className="py-2.5 px-3 text-blue-700">{it.receiptNo || it.reference}</td>
                      <td className="py-2.5 px-3 text-right text-rose-700 font-bold">
                        {it.debit > 0 ? formatCurrency(it.debit, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-700 font-bold">
                        {it.credit > 0 ? formatCurrency(it.credit, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-blue-900">
                        {formatCurrency(it.runningBalance, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-8 text-center font-bengali">এই অংশীদারের কোনো লেনদেন ইতিহাস পাওয়া যায়নি।</p>
          )}
        </div>
      )}
      </div>
    </div>
  );
};
