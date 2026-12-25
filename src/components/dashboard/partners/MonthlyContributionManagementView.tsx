import React, { useState, useMemo, useEffect } from 'react';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { partnerService } from '../../../services/partnerService';
import { MonthlyContributionRecord } from '../../../types/partnerFinancial';
import { Language } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { OfficialReceipt } from '../../../types/member';
import {
  Calendar,
  Search,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Check,
} from 'lucide-react';

interface MonthlyContributionManagementViewProps {
  lang: Language;
  onViewReceipt?: (receipt: OfficialReceipt) => void;
  onRefreshPartners?: () => void;
}

export const MonthlyContributionManagementView: React.FC<MonthlyContributionManagementViewProps> = ({
  lang,
  onRefreshPartners,
}) => {
  const isBn = lang === 'bn';

  const [records, setRecords] = useState<MonthlyContributionRecord[]>(() =>
    partnerFinancialService.getAllMonthlyContributions()
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isProcessingAll, setIsProcessingAll] = useState<boolean>(false);

  const refreshData = () => {
    setRecords(partnerFinancialService.getAllMonthlyContributions());
    if (onRefreshPartners) onRefreshPartners();
  };

  useEffect(() => {
    const syncList = () => {
      setRecords(partnerFinancialService.getAllMonthlyContributions());
    };
    const handleStorageMutated = (ev: Event) => {
      const key = (ev as CustomEvent<{ key?: string }>).detail?.key;
      if (
        key === 'bbl_partners_v3' ||
        key === 'bbl_partner_monthly_contributions' ||
        key === 'bbl_partner_investments_v1'
      ) {
        syncList();
      }
    };
    window.addEventListener('bbl_cloud_sync_updated', syncList);
    window.addEventListener('bbl_partners_wiped', syncList);
    window.addEventListener('bbl_local_storage_mutated', handleStorageMutated);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', syncList);
      window.removeEventListener('bbl_partners_wiped', syncList);
      window.removeEventListener('bbl_local_storage_mutated', handleStorageMutated);
    };
  }, []);

  const distinctMonths = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => set.add(r.monthKey));
    return Array.from(set).sort().reverse();
  }, [records]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const matchSearch =
        !searchTerm ||
        r.partnerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.partnerId.toLowerCase().includes(searchTerm.toLowerCase());

      const matchMonth = selectedMonth === 'ALL' || r.monthKey === selectedMonth;
      const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;

      return matchSearch && matchMonth && matchStatus;
    });
  }, [records, searchTerm, selectedMonth, statusFilter]);

  const metrics = useMemo(() => {
    const list = selectedMonth === 'ALL' ? records : records.filter((r) => r.monthKey === selectedMonth);
    const totalDue = list.reduce((sum, r) => sum + r.targetAmount, 0);
    const totalPaid = list.reduce((sum, r) => sum + r.paidAmount, 0);
    const totalOutstanding = list.reduce((sum, r) => sum + r.outstandingAmount, 0);
    const paidPartners = list.filter((r) => r.status === 'PAID').length;
    const unpaidPartners = list.filter((r) => r.status === 'UNPAID' || r.status === 'PARTIALLY_PAID').length;

    return {
      totalDue,
      totalPaid,
      totalOutstanding,
      paidPartners,
      unpaidPartners,
      totalRecords: list.length,
    };
  }, [records, selectedMonth]);

  const handleProcessAllDue = () => {
    setIsProcessingAll(true);
    setActionMessage(null);

    try {
      const res = partnerFinancialService.processAllDueMonthlyContributions(
        isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
      );
      refreshData();
      setActionMessage({
        type: 'success',
        text: isBn
          ? `চাঁদা সমন্বয় সফল! মোট প্রক্রিয়াকৃত: ${res.totalProcessed}টি, পরিশোধিত: ${res.paidCount}টি, আংশিক: ${res.partiallyPaidCount}টি, কর্তনকৃত মোট টাকা: ৳ ${res.totalAmountDeducted.toLocaleString()}।`
          : `Settlement completed! Processed: ${res.totalProcessed}, Paid: ${res.paidCount}, Partial: ${res.partiallyPaidCount}, Total Deducted: BDT ${res.totalAmountDeducted.toLocaleString()}.`,
      });
    } catch {
      setActionMessage({
        type: 'error',
        text: isBn ? 'স্বয়ংক্রিয় চাঁদা সমন্বয়ে ত্রুটি হয়েছে।' : 'Failed to process automatic settlement.',
      });
    } finally {
      setIsProcessingAll(false);
      setTimeout(() => setActionMessage(null), 6000);
    }
  };

  const handleSingleDeduct = (record: MonthlyContributionRecord) => {
    const res = partnerFinancialService.processMonthlyContributionDeduction(
      record.partnerId,
      record.monthKey,
      isBn ? 'হিসাব শাখা' : 'Accounts Office'
    );

    if (res.success) {
      setActionMessage({ type: 'success', text: res.message });
      refreshData();
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
    setTimeout(() => setActionMessage(null), 5000);
  };

  return (
    <div className="space-y-5 font-sans animate-fadeIn">
      {/* Top Banner & 1-Click Deduction Action */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-extrabold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
              {isBn ? 'হিসাব ৩ · মাসিক চাঁদা' : 'ACCOUNT 3 · MONTHLY CONTRIBUTION'}
            </span>
            <span className="text-xs text-emerald-200">
              {isBn ? '· অতিরিক্ত ব্যালেন্স হতে সমন্বয়' : '· Settled from Additional Balance'}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black font-display tracking-tight">
            {isBn ? 'অংশীদার মাসিক চাঁদা ব্যবস্থাপনা ও সমন্বয় কেন্দ্র' : 'Partner Monthly Contribution Management'}
          </h2>
          <p className="text-xs text-emerald-100/80 mt-1 max-w-2xl font-bengali leading-relaxed">
            {isBn
              ? 'মাসিক চাঁদার জন্য কোনো আলাদা রসিদ তৈরি হয় না—পার্টনারের প্রাথমিক জমা পূর্ণ হওয়ার পর অতিরিক্ত ব্যালেন্স থেকেই বকেয়া মাসিক চাঁদা স্বয়ংক্রিয়ভাবে সমন্বয় হয়।'
              : 'Monthly contributions do not generate separate receipts—once a partner completes 100% Initial Deposit, pending dues are settled exclusively from their Additional Balance.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleProcessAllDue}
            disabled={isProcessingAll}
            className="px-5 py-3 rounded-2xl bg-white text-emerald-900 hover:bg-emerald-50 font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all shrink-0 cursor-pointer disabled:opacity-50 font-bengali"
          >
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>
              {isProcessingAll
                ? isBn
                  ? 'প্রসেসিং হচ্ছে...'
                  : 'Processing...'
                : isBn
                ? 'অতিরিক্ত ব্যালেন্স থেকে স্বয়ংক্রিয় কর্তন'
                : 'Auto-Settle Eligible Dues'}
            </span>
          </button>
        </div>
      </div>

      {/* Action Message */}
      {actionMessage && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bengali font-bold flex items-center justify-between ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-xs'
              : 'bg-rose-50 text-rose-800 border border-rose-200 shadow-xs'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </div>
          <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* 5 KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-slate-500 block">
            {isBn ? 'মোট প্রদেয় চাঁদা' : 'Total Scheduled Due'}
          </span>
          <span className="text-lg font-extrabold font-mono text-slate-900 mt-1 block">
            {formatCurrency(metrics.totalDue, lang)}
          </span>
          <span className="text-xs text-slate-400">
            {isBn ? 'নির্ধারিত মোট দায়িত্ব' : 'Total scheduled target'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-slate-500 block">
            {isBn ? 'মোট আদায়কৃত চাঁদা' : 'Total Collected'}
          </span>
          <span className="text-lg font-extrabold font-mono text-emerald-700 mt-1 block">
            {formatCurrency(metrics.totalPaid, lang)}
          </span>
          <span className="text-xs text-emerald-600 font-bold">
            {isBn ? 'সফলভাবে কর্তিত/পরিশোধিত' : 'Settled & paid'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-slate-500 block">
            {isBn ? 'মোট বকেয়া চাঁদা' : 'Total Outstanding'}
          </span>
          <span className="text-lg font-extrabold font-mono text-rose-700 mt-1 block">
            {formatCurrency(metrics.totalOutstanding, lang)}
          </span>
          <span className="text-xs text-rose-500 font-bold">
            {isBn ? 'অপরিশোধিত বকেয়া ঘাটতি' : 'Unpaid balance deficit'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-slate-500 block">
            {isBn ? 'পরিশোধিত এন্ট্রি' : 'Paid Entries'}
          </span>
          <span className="text-lg font-extrabold font-mono text-blue-800 mt-1 block">
            {isBn ? `${metrics.paidPartners} টি` : metrics.paidPartners}
          </span>
          <span className="text-xs text-blue-600">
            {isBn ? 'সম্পূর্ণ পরিশোধ' : 'Fully settled'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-slate-500 block">
            {isBn ? 'বকেয়া এন্ট্রি' : 'Pending Entries'}
          </span>
          <span className="text-lg font-extrabold font-mono text-amber-800 mt-1 block">
            {isBn ? `${metrics.unpaidPartners} টি` : metrics.unpaidPartners}
          </span>
          <span className="text-xs text-amber-600">
            {isBn ? 'ব্যালেন্স ঘাটতি বা বাকি' : 'Due or awaiting balance'}
          </span>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 w-full md:max-w-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isBn ? 'নাম বা পার্টনার আইডি দিয়ে খুঁজুন...' : 'Search by name or partner ID...'}
            className="w-full bg-transparent text-xs outline-none font-sans"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-bold text-xs font-bengali">
              {isBn ? 'মাস:' : 'Month:'}
            </span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
            >
              <option value="ALL">{isBn ? 'সকল মাস' : 'All Months'}</option>
              {distinctMonths.map((m) => (
                <option key={m} value={m}>
                  {partnerFinancialService.formatMonthKey(m, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-bold text-xs font-bengali">
              {isBn ? 'স্ট্যাটাস:' : 'Status:'}
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
            >
              <option value="ALL">{isBn ? 'সকল স্ট্যাটাস' : 'All Statuses'}</option>
              <option value="PAID">{isBn ? 'পরিশোধিত' : 'Paid'}</option>
              <option value="UNPAID">{isBn ? 'বকেয়া' : 'Unpaid'}</option>
              <option value="PARTIALLY_PAID">{isBn ? 'আংশিক পরিশোধ' : 'Partially Paid'}</option>
              <option value="NOT_DUE">{isBn ? 'সময় হয়নি' : 'Not Due'}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Table / Mobile Cards */}
      <div className="p-4 sm:p-6 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="font-extrabold text-sm text-slate-900 font-display">
            {isBn
              ? `মাসিক চাঁদা ট্র্যাকিং রেজিস্টার (${filteredRecords.length})`
              : `Monthly Contribution Register (${filteredRecords.length})`}
          </h3>
          <span className="text-xs text-slate-400 font-mono">
            {isBn ? 'হিসাব ৩ · সংরক্ষিত খতিয়ান' : 'Account 3 · Protected Ledger'}
          </span>
        </div>

        {filteredRecords.length > 0 ? (
          <>
            {/* Mobile Card Layout (< md) */}
            <div className="md:hidden space-y-3">
              {filteredRecords.map((r) => {
                const partner = partnerService.getPartnerById(r.partnerId);
                const breakdown = partner
                  ? partnerFinancialService.getPartnerAccountBreakdown(partner.id)
                  : null;
                const displayName = partner
                  ? isBn
                    ? partner.partnerName
                    : partner.partnerNameEn || partner.partnerName
                  : r.partnerName;
                const canDeduct =
                  breakdown !== null &&
                  breakdown.remainingInitialDeposit <= 0 &&
                  breakdown.currentAdditionalBalance > 0;

                return (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 font-bengali text-sm block truncate">
                          {displayName}
                        </span>
                        <span className="text-xs text-blue-700 font-mono font-bold">
                          {r.partnerId} · {partnerFinancialService.formatMonthKey(r.monthKey, lang)}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                          r.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : r.status === 'PARTIALLY_PAID'
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : r.status === 'UNPAID'
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {r.status === 'PAID'
                          ? isBn
                            ? 'পরিশোধিত'
                            : 'Paid'
                          : r.status === 'PARTIALLY_PAID'
                          ? isBn
                            ? 'আংশিক'
                            : 'Partial'
                          : r.status === 'UNPAID'
                          ? isBn
                            ? 'বকেয়া'
                            : 'Due'
                          : isBn
                          ? 'সময় হয়নি'
                          : 'Not Due'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-200/80 font-mono text-xs">
                      <div>
                        <span className="text-slate-500 block font-bengali">{isBn ? 'প্রদেয়' : 'Target'}</span>
                        <span className="font-bold text-slate-800">{formatCurrency(r.targetAmount, lang)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block font-bengali">{isBn ? 'পরিশোধিত' : 'Paid'}</span>
                        <span className="font-bold text-emerald-700">{formatCurrency(r.paidAmount, lang)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block font-bengali">{isBn ? 'বকেয়া' : 'Due'}</span>
                        <span className="font-bold text-rose-700">
                          {r.outstandingAmount > 0 ? formatCurrency(r.outstandingAmount, lang) : isBn ? '০' : '0'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                      <span className="font-mono">
                        {isBn ? 'প্রদেয় তারিখ: ' : 'Due Date: '}
                        {r.dueDate}
                      </span>
                      {r.status !== 'PAID' && (
                        <button
                          type="button"
                          disabled={!canDeduct}
                          onClick={() => handleSingleDeduct(r)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                            canDeduct
                              ? 'bg-blue-100 hover:bg-blue-200 text-blue-800 border-blue-200 cursor-pointer'
                              : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          }`}
                          title={
                            !breakdown
                              ? ''
                              : breakdown.remainingInitialDeposit > 0
                              ? isBn
                                ? 'প্রাথমিক জমা পূর্ণ না হওয়া পর্যন্ত সমন্বয় বন্ধ'
                                : 'Locked until Initial Deposit is 100% completed'
                              : isBn
                              ? `উপলব্ধ অতিরিক্ত ব্যালেন্স: ৳ ${breakdown.currentAdditionalBalance.toLocaleString()}`
                              : `Available Additional Balance: BDT ${breakdown.currentAdditionalBalance.toLocaleString()}`
                          }
                        >
                          {isBn ? 'অতিরিক্ত ব্যালেন্স সমন্বয়' : 'Settle from Additional'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table Layout (>= md) */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3.5">{isBn ? 'পার্টনার তথ্য' : 'Partner Info'}</th>
                    <th className="py-3 px-3.5">{isBn ? 'মাস ও সময়কাল' : 'Month & Due Date'}</th>
                    <th className="py-3 px-3.5 text-right">{isBn ? 'প্রদেয় চাঁদা' : 'Target Fee'}</th>
                    <th className="py-3 px-3.5 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                    <th className="py-3 px-3.5 text-right">{isBn ? 'বকেয়া' : 'Outstanding'}</th>
                    <th className="py-3 px-3.5">{isBn ? 'পরিশোধের উৎস' : 'Payment Source'}</th>
                    <th className="py-3 px-3.5 text-center">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                    <th className="py-3 px-3.5 text-center">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {filteredRecords.map((r) => {
                    const partner = partnerService.getPartnerById(r.partnerId);
                    const breakdown = partner
                      ? partnerFinancialService.getPartnerAccountBreakdown(partner.id)
                      : null;
                    const displayName = partner
                      ? isBn
                        ? partner.partnerName
                        : partner.partnerNameEn || partner.partnerName
                      : r.partnerName;
                    const canDeduct =
                      breakdown !== null &&
                      breakdown.remainingInitialDeposit <= 0 &&
                      breakdown.currentAdditionalBalance > 0;

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3.5">
                          <span className="font-bold text-slate-900 font-sans block">{displayName}</span>
                          <span className="text-xs text-blue-700 font-mono font-bold">{r.partnerId}</span>
                        </td>
                        <td className="py-3 px-3.5">
                          <span className="font-bold text-slate-800 font-sans block">
                            {partnerFinancialService.formatMonthKey(r.monthKey, lang)}
                          </span>
                          <span className="text-xs text-slate-400">
                            {isBn ? 'প্রদেয়: ' : 'Due: '}
                            {r.dueDate}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right font-bold text-slate-800">
                          {formatCurrency(r.targetAmount, lang)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-bold text-emerald-700">
                          {formatCurrency(r.paidAmount, lang)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-bold text-rose-700">
                          {r.outstandingAmount > 0 ? formatCurrency(r.outstandingAmount, lang) : isBn ? '০' : '0'}
                        </td>
                        <td className="py-3 px-3.5 font-sans">
                          {r.paymentSource === 'ADDITIONAL_BALANCE' ? (
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
                              {isBn ? 'অতিরিক্ত ব্যালেন্স' : 'Additional Balance'}
                            </span>
                          ) : r.paymentSource === 'DIRECT_DEPOSIT' ? (
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              {isBn ? 'সরাসরি জমা' : 'Direct Deposit'}
                            </span>
                          ) : r.status === 'PAID' ? (
                            <span className="text-xs text-slate-600">{isBn ? 'পরিশোধিত' : 'Paid'}</span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                          {r.receiptNumber &&
                            !r.receiptNumber.startsWith('ADJ-') &&
                            !r.receiptNumber.startsWith('BAL-ADJ-') && (
                              <span className="text-xs text-slate-400 block font-mono mt-0.5">
                                {r.receiptNumber}
                              </span>
                            )}
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold font-mono inline-block ${
                              r.status === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : r.status === 'PARTIALLY_PAID'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : r.status === 'UNPAID'
                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {r.status === 'PAID'
                              ? isBn
                                ? 'পরিশোধিত'
                                : 'Paid'
                              : r.status === 'PARTIALLY_PAID'
                              ? isBn
                                ? 'আংশিক পরিশোধ'
                                : 'Partial'
                              : r.status === 'UNPAID'
                              ? isBn
                                ? 'বকেয়া'
                                : 'Due'
                              : isBn
                              ? 'সময় হয়নি'
                              : 'Not Due'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          {r.status !== 'PAID' ? (
                            <div className="flex items-center justify-center gap-1.5 font-bengali">
                              <button
                                onClick={() => handleSingleDeduct(r)}
                                disabled={!canDeduct}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all border ${
                                  canDeduct
                                    ? 'bg-blue-100 hover:bg-blue-200 text-blue-800 border-blue-200 cursor-pointer'
                                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                }`}
                                title={
                                  !breakdown
                                    ? ''
                                    : breakdown.remainingInitialDeposit > 0
                                    ? isBn
                                      ? 'প্রাথমিক জমা পূর্ণ না হওয়া পর্যন্ত সমন্বয় বন্ধ'
                                      : 'Locked until Initial Deposit is 100% completed'
                                    : isBn
                                    ? `উপলব্ধ অতিরিক্ত ব্যালেন্স: ৳ ${breakdown.currentAdditionalBalance.toLocaleString()}`
                                    : `Available Additional Balance: BDT ${breakdown.currentAdditionalBalance.toLocaleString()}`
                                }
                              >
                                {isBn ? 'অতিরিক্ত ব্যালেন্স সমন্বয়' : 'Settle from Additional'}
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1 text-emerald-700 text-xs font-bold font-bengali">
                              <Check className="w-3.5 h-3.5" />
                              <span>{isBn ? 'পরিশোধিত' : 'Paid'}</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-slate-400 font-bengali space-y-2">
            <Calendar className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-xs">
              {isBn ? 'কোনো মাসিক চাঁদার রেকর্ড পাওয়া যায়নি।' : 'No monthly contribution records found.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
