import React, { useState, useMemo } from 'react';
import {
  PartnerRecord,
  PartnerInvestmentRecord,
  PartnerCapitalWithdrawalRecord,
  PartnerProfitAllocationRecord,
  PartnerProfitPaymentRecord,
} from '../../../../types/partner';
import { Language } from '../../../../types';
import { formatCurrency } from '../../../../utils/formatters';
import { partnerFinancialService } from '../../../../services/partnerFinancialService';
import {
  DollarSign,
  TrendingUp,
  Coins,
  ArrowDownLeft,
  ArrowUpRight,
  PlusCircle,
  FileSpreadsheet,
  Calendar,
  Layers,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';

interface PartnerFinancialOverviewTabProps {
  lang: Language;
  partners: PartnerRecord[];
  investments: PartnerInvestmentRecord[];
  withdrawals: PartnerCapitalWithdrawalRecord[];
  profitAllocations: PartnerProfitAllocationRecord[];
  profitPayments: PartnerProfitPaymentRecord[];
  onOpenAddInvestment: () => void;
  onOpenPayout: () => void;
  onOpenDistribution: () => void;
  onOpenAllocationModal: (partner: PartnerRecord) => void;
  onOpenProfileFinancialModal: (partnerId: string) => void;
  onViewReceipt?: (receiptNumber: string) => void;
  onRefresh: () => void;
}

export const PartnerFinancialOverviewTab: React.FC<PartnerFinancialOverviewTabProps> = ({
  lang,
  partners,
  investments,
  withdrawals,
  profitAllocations,
  profitPayments,
  onOpenAddInvestment,
  onOpenPayout,
  onOpenDistribution,
  onOpenAllocationModal,
  onOpenProfileFinancialModal,
  onViewReceipt,
  onRefresh,
}) => {
  const isBn = lang === 'bn';

  const [activeSubTab, setActiveSubTab] = useState<'4_ACCOUNTS' | 'LEDGER' | 'ALLOCATIONS'>('4_ACCOUNTS');
  const [partnerFilter, setPartnerFilter] = useState<string>('ALL');

  const stats = useMemo(() => {
    return partnerFinancialService.getDashboardStatistics();
  }, [partners, investments, withdrawals]);

  const shareCalcMap = useMemo(() => {
    const calcs = partnerFinancialService.getAllPartnersShareCalculations();
    return new Map(calcs.map((sc) => [sc.partnerId, sc]));
  }, [partners, investments, withdrawals]);

  // Filtered partners
  const displayPartners = useMemo(() => {
    if (partnerFilter === 'ALL') return partners;
    return partners.filter((p) => p.id === partnerFilter);
  }, [partners, partnerFilter]);

  return (
    <div className="space-y-5 font-bengali">
      {/* 3-Account Core Summary Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Summary: Total Deposit / Main Cash */}
        <div className="p-5 bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 rounded-3xl text-white shadow-md relative overflow-hidden space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-200">মোট ডিপোজিট (মেইন ক্যাশ)</span>
            <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center">
              <DollarSign className="w-4 h-4 text-blue-100" />
            </div>
          </div>
          <h3 className="text-2xl font-black font-mono tabular-nums">
            {formatCurrency(stats.totalActualDeposits, lang)}
          </h3>
          <p className="text-xs text-blue-200 font-sans">
            মেইন ক্যাশের ওপর ভিত্তি করেই অংশীদারদের শেয়ার % নির্ধারিত হয় (নিচের সেক্টরগুলো ভেতরের বিভাজন)
          </p>
        </div>

        {/* Account 1: Initial Capital */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">হিসাব ১: প্রাথমিক মূলধন</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-extrabold text-slate-900 font-mono">
            {formatCurrency(stats.totalInitialDeposits, lang)}
          </h3>
          <div className="flex items-center justify-between text-xs text-slate-500 font-sans">
            <span>লক্ষ্যমাত্রা: ৳ ১০,০০০/জন</span>
            <span className="text-amber-700 font-bold">{stats.totalPartners} জন অংশীদার</span>
          </div>
        </div>

        {/* Account 2: Additional Balance & Withdrawals */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">হিসাব ২: অতিরিক্ত ব্যালেন্স</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-extrabold text-purple-900 font-mono">
            {formatCurrency(stats.totalAdditionalBalances, lang)}
          </h3>
          <div className="flex items-center justify-between text-xs text-slate-500 font-sans">
            <span>মোট উত্তোলন:</span>
            <span className="font-mono font-bold text-rose-700">
              {formatCurrency(stats.totalApprovedWithdrawals, lang)}
            </span>
          </div>
        </div>

        {/* Account 3: Monthly Contribution */}
        <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">হিসাব ৩: মাসিক চাঁদা (অতিরিক্ত থেকে কর্তন)</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-extrabold text-emerald-800 font-mono tabular-nums">
            {formatCurrency(stats.totalMonthlyContributions, lang)}
          </h3>
          <div className="flex items-center justify-between text-xs text-slate-500 font-sans">
            <span>মোট বকেয়া:</span>
            <span className="text-rose-700 font-mono font-bold">
              {formatCurrency(stats.totalOutstandingMonthlyDue, lang)}
            </span>
          </div>
        </div>
      </div>

      {/* Action Bar & Sub-Tab Toggles */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold font-sans">
          <button
            onClick={() => setActiveSubTab('4_ACCOUNTS')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
              activeSubTab === '4_ACCOUNTS' ? 'bg-white shadow-xs text-blue-800 font-extrabold' : 'text-slate-600'
            }`}
          >
            পার্টনার ভিত্তিক ৩-হিসাব তালিকা
          </button>
          <button
            onClick={() => setActiveSubTab('LEDGER')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
              activeSubTab === 'LEDGER' ? 'bg-white shadow-xs text-blue-800 font-extrabold' : 'text-slate-600'
            }`}
          >
            বিনিয়োগ ও আমানত ভাউচার লেজার ({investments.length})
          </button>
          <button
            onClick={() => setActiveSubTab('ALLOCATIONS')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
              activeSubTab === 'ALLOCATIONS' ? 'bg-white shadow-xs text-blue-800 font-extrabold' : 'text-slate-600'
            }`}
          >
            মুনাফা বণ্টন ও পরিশোধ ({profitAllocations.length + profitPayments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAddInvestment}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>+ বিনিয়োগ ভাউচার</span>
          </button>

          <button
            type="button"
            onClick={onOpenPayout}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>লভ্যাংশ উত্তোলন</span>
          </button>

          <button
            type="button"
            onClick={onOpenDistribution}
            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>মুনাফা ব্যবস্থাপনায় যান</span>
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: 3-Accounts Breakdown per Partner */}
      {activeSubTab === '4_ACCOUNTS' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs font-sans">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between font-bengali">
            <div>
              <h4 className="font-bold text-sm text-slate-900">
                পার্টনার ভিত্তিক ৩-হিসাব ও মূলধন বিবরণী
              </h4>
              <p className="text-xs text-slate-500">
                ১. প্রাথমিক মূলধন, ২. অতিরিক্ত ব্যালেন্স, ৩. মাসিক চাঁদা এবং বর্তমান মোট মূলধন (১+২)
              </p>
            </div>

            <select
              value={partnerFilter}
              onChange={(e) => setPartnerFilter(e.target.value)}
              className="p-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
            >
              <option value="ALL">সকল পার্টনার ({partners.length})</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} — {p.partnerName}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
                <tr>
                  <th className="p-3">পার্টনার</th>
                  <th className="p-3 font-bengali">১. প্রাথমিক (সেক্টর)</th>
                  <th className="p-3 font-bengali">২. অতিরিক্ত ব্যালেন্স</th>
                  <th className="p-3 font-bengali">৩. মাসিক চাঁদা (কর্তন)</th>
                  <th className="p-3 font-bengali">টোটাল ডিপোজিট (মেইন ক্যাশ)</th>
                  <th className="p-3 font-bengali">মালিকানা শেয়ার %</th>
                  <th className="p-3 font-bengali">প্রাপ্য মুনাফা</th>
                  <th className="p-3 text-right font-bengali">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {displayPartners.map((p) => {
                  const mAccounts = partnerFinancialService.getPartnerAccountBreakdown(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-3">
                        <span className="font-mono font-black text-blue-700 block">{p.id}</span>
                        <span className="font-bold text-slate-800 font-bengali block">{p.partnerName}</span>
                      </td>

                      {/* Account 1: Initial Capital */}
                      <td className="p-3">
                        <span className="font-mono font-bold text-slate-900 block">
                          {formatCurrency(mAccounts?.currentInitialDeposit || 0, lang)}
                        </span>
                        <span
                          className={`text-xs font-bold px-1.5 py-0.2 rounded font-bengali ${
                            mAccounts?.initialDepositStatus === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {mAccounts?.initialDepositStatus === 'COMPLETED' ? 'পূর্ণ' : 'চলমান'}
                        </span>
                      </td>

                      {/* Account 2: Additional Balance */}
                      <td className="p-3">
                        <span className="font-mono font-bold text-purple-700 block">
                          {formatCurrency(mAccounts?.currentAdditionalBalance || 0, lang)}
                        </span>
                      </td>

                      {/* Account 3: Monthly Contributions */}
                      <td className="p-3">
                        <span className="font-mono font-bold text-emerald-700 block">
                          {formatCurrency(mAccounts?.totalMonthlyContributionsPaid || 0, lang)}
                        </span>
                        <span className="text-xs text-slate-400 font-bengali">
                          {mAccounts?.paidMonthsCount || 0} কিস্তি জমা
                        </span>
                      </td>

                      {/* Total Deposit / Main Cash */}
                      <td className="p-3">
                        <span className="font-mono font-extrabold text-blue-950 block tabular-nums">
                          {formatCurrency(
                            mAccounts
                              ? Math.max(0, mAccounts.totalExternalDeposits - mAccounts.totalWithdrawals)
                              : p.equityCapital ?? 0,
                            lang
                          )}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          স্থিতি: {formatCurrency(mAccounts?.currentTotalFinancialBalance || 0, lang)}
                        </span>
                      </td>

                      {/* Share % */}
                      <td className="p-3 font-mono font-extrabold text-blue-700">
                        {Number(
                          (
                            shareCalcMap.get(p.id)?.calculatedSharePercent ??
                            p.sharePercent ??
                            p.agreedProfitSharePercent ??
                            0
                          ).toFixed(2)
                        )}%
                      </td>

                      {/* Profit Balance */}
                      <td className="p-3 font-mono font-bold text-emerald-700">
                        {formatCurrency(p.currentProfitBalance || 0, lang)}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5 font-bengali">
                          <button
                            type="button"
                            onClick={() => onOpenAllocationModal(p)}
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold cursor-pointer"
                            title="স্বয়ংক্রিয় ৩-হিসাবে টাকা বণ্টন"
                          >
                            টাকা জমা
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenProfileFinancialModal(p.id)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                            title="পূর্ণাঙ্গ লেজার"
                          >
                            লেজার
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: Investments & Vouchers Ledger */}
      {activeSubTab === 'LEDGER' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs font-sans">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between font-bengali">
            <div>
              <h4 className="font-bold text-sm text-slate-900">
                পার্টনার বিনিয়োগ ও জমা রেজিস্টার (Investments Journal)
              </h4>
              <p className="text-xs text-slate-500">অনুমোদিত ও যাচাইকৃত সকল জমার ভাউচার ও ট্রানজেকশন</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
                <tr>
                  <th className="p-3">রসিদ / ভাউচার</th>
                  <th className="p-3">তারিখ</th>
                  <th className="p-3 font-bengali">পার্টনার নাম ও আইডি</th>
                  <th className="p-3 font-bengali">উদ্দেশ্য / বিবরণ</th>
                  <th className="p-3 font-bengali">পেমেন্ট মাধ্যম</th>
                  <th className="p-3 font-bengali">টাকার পরিমাণ</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right font-bengali">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {investments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400 font-bengali">
                      এখনো কোনো বিনিয়োগ জমা রেকর্ড নেই।
                    </td>
                  </tr>
                ) : (
                  investments.map((inv) => (
                    <tr key={inv.id} className={`hover:bg-slate-50/70 ${inv.approvalStatus === 'REJECTED' ? 'opacity-65 bg-rose-50/30' : ''}`}>
                      <td className="p-3 font-mono font-bold text-blue-700">
                        <div>{inv.generatedReceiptNumber || inv.id}</div>
                        {inv.transactionReference && (
                          <span className="text-[11px] font-normal text-slate-500">Ref: {inv.transactionReference}</span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-600">{inv.date}</td>
                      <td className="p-3">
                        <span className="font-mono font-black text-slate-700">{inv.partnerId}</span>
                        <span className="block text-xs text-slate-500 font-bengali">{inv.partnerName}</span>
                      </td>
                      <td className="p-3 text-slate-700 font-bengali">{inv.purpose}</td>
                      <td className="p-3 font-mono text-slate-600">{inv.paymentMethod}</td>
                      <td className="p-3 font-mono font-extrabold text-slate-900 tabular-nums">
                        {formatCurrency(inv.amount, lang)}
                      </td>
                      <td className="p-3 font-mono">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            inv.approvalStatus === 'REJECTED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {inv.approvalStatus === 'REJECTED' ? 'বাতিল / REVERSED' : inv.approvalStatus}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5 font-bengali">
                          {onViewReceipt && (
                            <button
                              type="button"
                              onClick={() => onViewReceipt(inv.generatedReceiptNumber || inv.id)}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              রসিদ ও সংশোধন
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenProfileFinancialModal(inv.partnerId)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            লেজার
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: Allocations & Payments */}
      {activeSubTab === 'ALLOCATIONS' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs font-sans">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between font-bengali">
            <div>
              <h4 className="font-bold text-sm text-slate-900">মুনাফা বণ্টন ও লভ্যাংশ পরিশোধ খতিয়ান</h4>
              <p className="text-xs text-slate-500">অনুমোদিত লভ্যাংশ ক্রেডিট ও ব্যাংক/নগদ উত্তোলন রেকর্ড</p>
            </div>
          </div>

          <div className="p-4 space-y-4">
            {/* Profit Allocations */}
            <div>
              <h5 className="font-bold text-xs text-purple-900 font-bengali mb-2 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                <span>অনুমোদিত লভ্যাংশ বণ্টন রেকর্ডসমূহ ({profitAllocations.length})</span>
              </h5>
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs">
                    <tr>
                      <th className="p-2.5">আইডি</th>
                      <th className="p-2.5">তারিখ</th>
                      <th className="p-2.5 font-bengali">পার্টনার</th>
                      <th className="p-2.5 font-bengali">বরাদ্দকৃত লভ্যাংশ</th>
                      <th className="p-2.5 font-bengali">মেয়াদকাল / বিবরণ</th>
                      <th className="p-2.5">পোস্টিং</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profitAllocations.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/60">
                        <td className="p-2.5 font-mono font-bold text-purple-700">{a.id}</td>
                        <td className="p-2.5 font-mono text-slate-500">{a.allocationDate}</td>
                        <td className="p-2.5 font-bold font-bengali">
                          {a.partnerName} ({a.partnerId})
                        </td>
                        <td className="p-2.5 font-mono font-bold text-purple-800">
                          {formatCurrency(a.allocatedAmount, lang)}
                        </td>
                        <td className="p-2.5 text-slate-600 font-bengali">{a.period || a.description}</td>
                        <td className="p-2.5 font-mono text-xs text-emerald-700 font-bold">{a.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Profit Payments */}
            <div>
              <h5 className="font-bold text-xs text-emerald-900 font-bengali mb-2 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-emerald-600" />
                <span>উত্তোলিত লভ্যাংশ পরিশোধ রেকর্ডসমূহ ({profitPayments.length})</span>
              </h5>
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs">
                    <tr>
                      <th className="p-2.5">ভাউচার</th>
                      <th className="p-2.5">তারিখ</th>
                      <th className="p-2.5 font-bengali">পার্টনার</th>
                      <th className="p-2.5 font-bengali">উত্তোলিত লভ্যাংশ</th>
                      <th className="p-2.5">পদ্ধতি</th>
                      <th className="p-2.5">পোস্টিং</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profitPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="p-2.5 font-mono font-bold text-emerald-700">{p.receiptNumber || p.id}</td>
                        <td className="p-2.5 font-mono text-slate-500">{p.paymentDate}</td>
                        <td className="p-2.5 font-bold font-bengali">
                          {p.partnerName} ({p.partnerId})
                        </td>
                        <td className="p-2.5 font-mono font-bold text-emerald-800">
                          {formatCurrency(p.amount, lang)}
                        </td>
                        <td className="p-2.5 font-mono text-slate-600">{p.paymentMethod}</td>
                        <td className="p-2.5 font-mono text-xs text-emerald-700 font-bold">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
