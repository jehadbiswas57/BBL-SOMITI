import React, { useEffect, useMemo, useState } from 'react';
import {
  FinancialState,
  Language,
  SidebarSection,
  TransactionRecord,
} from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import { getSomitiAvailableFundSummary } from '../../../utils/somitiFundHelper';
import {
  Scale,
  ArrowLeftRight,
  BookOpen,
  PieChart,
  Printer,
  Search,
} from 'lucide-react';

interface FundAccountingViewProps {
  financialState: FinancialState;
  transactions: TransactionRecord[];
  lang: Language;
  onAddTransaction: (trx: TransactionRecord) => void;
  initialSection?: SidebarSection;
}

export const FundAccountingView: React.FC<FundAccountingViewProps> = ({
  financialState,
  transactions,
  lang,
  onAddTransaction,
  initialSection,
}) => {
  const isBn = lang === 'bn';
  const resolveTabFromSection = (
    sec?: SidebarSection
  ): 'funds' | 'transfer' | 'ledger' | 'statements' => {
    if (sec === 'general_ledger' || sec === 'cashbook') return 'ledger';
    if (sec === 'income_expense') return 'statements';
    return 'funds';
  };
  const [activeTab, setActiveTab] = useState<'funds' | 'transfer' | 'ledger' | 'statements'>(() =>
    resolveTabFromSection(initialSection)
  );
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<string>('ALL');

  useEffect(() => {
    if (initialSection) {
      setActiveTab(resolveTabFromSection(initialSection));
    }
  }, [initialSection]);

  const filteredLedgerTransactions = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (ledgerTypeFilter !== 'ALL' && t.referenceType !== ledgerTypeFilter) return false;
      if (!q) return true;
      return (
        (t.id || '').toLowerCase().includes(q) ||
        (t.referenceName || '').toLowerCase().includes(q) ||
        (t.transactionType || '').toLowerCase().includes(q) ||
        (t.debitAccount || '').toLowerCase().includes(q) ||
        (t.creditAccount || '').toLowerCase().includes(q) ||
        (t.receiptNumber || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, ledgerSearch, ledgerTypeFilter]);

  // Contra transfer modal state
  const [fromAccount, setFromAccount] = useState<'CASH' | 'BANK' | 'BKASH' | 'NAGAD'>('CASH');
  const [toAccount, setToAccount] = useState<'CASH' | 'BANK' | 'BKASH' | 'NAGAD'>('BANK');
  const [transferAmount, setTransferAmount] = useState<number>(50000);
  const [transferNote, setTransferNote] = useState<string>('ক্যাশ থেকে ইসলামী ব্যাংক চলতি হিসাবে জমা');
  const [transferFeedback, setTransferFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 8 Logical Funds (Section 7-9 & 46)
  const funds = [
    {
      id: 'FND-01',
      nameBn: 'সাধারণ পরিচালন তহবিল (General/Operating Fund)',
      nameEn: 'General / Operating Fund',
      descriptionBn: 'দৈনিক অফিস ব্যয়, ইউটিলিটি ও স্টাফ বেতন নির্বাহের তহবিল।',
      balance: financialState.presentCash * 0.35,
      type: 'OPERATING',
      color: 'slate',
    },
    {
      id: 'FND-02',
      nameBn: 'ভর্তি ফি রাজস্ব তহবিল (Admission Fee Fund)',
      nameEn: 'Admission Fee Revenue Fund',
      descriptionBn: 'অফেরতযোগ্য ১০০ টাকা সদস্য ভর্তি ফি থেকে অর্জিত নিশ্চিত রাজস্ব।',
      balance: financialState.totalAdmissionFeesCollected,
      type: 'REVENUE',
      color: 'emerald',
    },
    {
      id: 'FND-03',
      nameBn: 'অংশীদার ইকুইটি মূলধন তহবিল (Partner Capital Fund)',
      nameEn: 'Partner Equity Capital Fund',
      descriptionBn: 'সম্মানিত পার্টনারদের প্রারম্ভিক ১০,০০০ ও মাসিক ২,৫০০ টাকার সমন্বিত মূলধন।',
      balance: financialState.totalPartnerCapital,
      type: 'EQUITY',
      color: 'purple',
    },
    {
      id: 'FND-04',
      nameBn: 'সদস্য সঞ্চয় দায় তহবিল (Customer Savings Liability)',
      nameEn: 'Customer Savings Liability Fund',
      descriptionBn: 'সদস্যদের সাধারণ সঞ্চয় ও ডিপিএস আমানত। এটি কখনোই মুনাফা নয়, পরিশোধযোগ্য দায়।',
      balance: financialState.memberSavingsLiability + financialState.dpsLiability,
      type: 'LIABILITY',
      color: 'amber',
    },
    {
      id: 'FND-05',
      nameBn: 'সদস্য কল্যাণ ও বীমা তহবিল (Insurance / Welfare Reserve)',
      nameEn: 'Welfare & Insurance Reserve',
      descriptionBn: 'ঋণ গ্রহণের সময় কর্তনকৃত ০.৫% বীমা প্রিমিয়াম ও ঝুঁকি ব্যবস্থাপনা তহবিল।',
      balance: financialState.insuranceFundBalance,
      type: 'RESERVE',
      color: 'teal',
    },
    {
      id: 'FND-06',
      nameBn: 'ঋণ বিতরণ ও আসল আদায় তহবিল (Loan Principal Receivable)',
      nameEn: 'Loan Principal Receivable Asset',
      descriptionBn: 'সদস্যদের মাঝে বিতরণকৃত ঋণ আসল, যা নিয়মিত কিস্তির মাধ্যমে আদায়যোগ্য।',
      balance: financialState.totalOutstandingLoanPrincipal,
      type: 'ASSET',
      color: 'blue',
    },
    {
      id: 'FND-07',
      nameBn: 'ব্যবসায়িক প্রকল্প তহবিল (Business Investment Fund)',
      nameEn: 'Business Investment Fund',
      descriptionBn: 'অ্যাগ্রো, ট্রেডিং ও অন্যান্য বাণিজ্যিক প্রকল্পে পরিচালিত বিনিয়োগ।',
      balance: financialState.totalBusinessInvestment,
      type: 'ASSET',
      color: 'indigo',
    },
    {
      id: 'FND-08',
      nameBn: 'সংরক্ষিত আপৎকালীন মুনাফা তহবিল (Statutory Reserve Fund)',
      nameEn: 'Statutory Profit Reserve',
      descriptionBn: 'ব্যবসা ও ঋণের নীট মুনাফা থেকে বাধ্যতামূলক ১০% ভবিষ্যৎ নিরাপত্তা সঞ্চয়।',
      balance: financialState.somitiNetProfit * 0.1,
      type: 'RESERVE',
      color: 'rose',
    },
  ];

  const handleExecuteTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (fromAccount === toAccount) {
      setTransferFeedback({
        type: 'error',
        text: isBn ? 'উৎস ও গন্তব্য হিসাব ভিন্ন হতে হবে।' : 'Source and destination accounts must be different',
      });
      return;
    }
    if (transferAmount <= 0) return;

    // Internal Contra Transfer: Does NOT create artificial income or expense (Section 29)
    const newTrx: TransactionRecord = {
      id: `TRX-CONTRA-${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().split('T')[0],
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      referenceType: 'EXPENSE',
      referenceId: 'CONTRA-01',
      referenceName: 'অভ্যন্তরীণ তহবিল স্থানান্তর',
      transactionType: `কন্ট্রা ট্রান্সফার (${fromAccount} → ${toAccount})`,
      amount: transferAmount,
      paymentMethod: toAccount as any,
      debitAccount: `Account: ${toAccount}`,
      creditAccount: `Account: ${fromAccount}`,
      approvalStatus: 'POSTED',
      approvedBy: 'সমিতি কর্তৃপক্ষ',
      postedBy: 'সিস্টেম কন্ট্রা সমন্বয়',
      receiptNumber: `TRF-${Date.now().toString().slice(-5)}`,
      auditTrail: `Internal transfer executed without affecting profit/loss statement.`,
    };

    onAddTransaction(newTrx);
    setTransferFeedback({
      type: 'success',
      text: isBn
        ? `সাফল্যের সাথে ৳ ${transferAmount.toLocaleString()} স্থানান্তর ও লেজারে কন্ট্রা এন্ট্রি লিপিবদ্ধ হয়েছে!`
        : 'Transfer completed',
    });
    setTimeout(() => setTransferFeedback(null), 5000);
    setTransferAmount(50000);
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {transferFeedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold font-bengali border flex items-center justify-between gap-2 ${
            transferFeedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          <span>{transferFeedback.text}</span>
          <button
            type="button"
            onClick={() => setTransferFeedback(null)}
            className="text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      {/* Top Banner */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-emerald-800 font-bold uppercase tracking-widest block">
            BBL SOMITI FINANCIAL ARCHITECTURE & DOUBLE ENTRY LEDGER
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 font-display mt-0.5">
            {isBn ? 'হিসাব খতিয়ান ও ৮টি সংরক্ষিত তহবিল' : 'Chart of Accounts & 8 Logical Funds'}
          </h2>
          <p className="text-xs text-slate-500 font-bengali mt-0.5">
            {isBn
              ? 'মাস্টার রিকোয়ারমেন্ট সেকশন ৭-৯, ২৮ ও ২৯: ফান্ড পৃথকীকরণ এবং ক্যাশ-ব্যাংক-মোবাইল মানি কন্ট্রা ট্রান্সফার'
              : 'Strict separation of capital, savings, loan receivables, and contra account transfers'}
          </p>
        </div>

        <button
          onClick={() => window.print()}
          className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-2 font-bengali transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>{isBn ? 'রিপোর্ট প্রিন্ট' : 'Print Statement'}</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1.5 rounded-2xl w-full sm:w-fit">
        <button
          onClick={() => setActiveTab('funds')}
          className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'funds' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <PieChart className="w-4 h-4 text-emerald-700" />
          <span>{isBn ? '৮টি পৃথক তহবিল (Funds)' : '8 Logical Funds'}</span>
        </button>

        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'ledger' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-4 h-4 text-indigo-700" />
          <span>{isBn ? `সাধারণ খতিয়ান ও জাবেদা (${transactions.length})` : `General Ledger (${transactions.length})`}</span>
        </button>

        <button
          onClick={() => setActiveTab('transfer')}
          className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'transfer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4 text-blue-700" />
          <span>{isBn ? 'ক্যাশ-ব্যাংক ট্রান্সফার (কন্ট্রা)' : 'Cash / Bank Transfer'}</span>
        </button>

        <button
          onClick={() => setActiveTab('statements')}
          className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'statements' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Scale className="w-4 h-4 text-purple-700" />
          <span>{isBn ? 'ব্যালেন্স শিট ও আর্থিক স্টেটমেন্ট' : 'Balance Sheet'}</span>
        </button>
      </div>

      {/* TAB 0: GENERAL LEDGER & JOURNAL ENTRIES */}
      {activeTab === 'ledger' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 font-display">
                {isBn ? 'সাধারণ খতিয়ান ও দ্বৈত-এন্ট্রি জাবেদা (General Ledger)' : 'Double-Entry General Ledger'}
              </h3>
              <p className="text-xs text-slate-500 font-bengali">
                সমিতির সকল পোস্টিংকৃত ডেবিট/ক্রেডিট লেজার লেনদেনের বিস্তারিত তালিকা
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="রশিদ, নাম বা হিসাব খুঁজুন"
                  className="pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bengali"
                />
              </div>
              <select
                value={ledgerTypeFilter}
                onChange={(e) => setLedgerTypeFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono cursor-pointer"
              >
                <option value="ALL">ALL ({transactions.length})</option>
                <option value="MEMBER">MEMBER</option>
                <option value="PARTNER">PARTNER</option>
                <option value="LOAN">LOAN</option>
                <option value="SAVINGS">SAVINGS</option>
                <option value="BUSINESS">BUSINESS</option>
                <option value="EXPENSE">EXPENSE</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bengali">
                <tr>
                  <th className="px-4 py-3 font-semibold">তারিখ</th>
                  <th className="px-4 py-3 font-semibold">রশিদ / আইডি</th>
                  <th className="px-4 py-3 font-semibold">লেনদেনের ধরন ও নাম</th>
                  <th className="px-4 py-3 font-semibold">ডেবিট হিসাব (Dr.)</th>
                  <th className="px-4 py-3 font-semibold">ক্রেডিট হিসাব (Cr.)</th>
                  <th className="px-4 py-3 font-semibold">মাধ্যম</th>
                  <th className="px-4 py-3 font-semibold text-right">টাকার পরিমাণ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLedgerTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-bengali">
                      কোনো লেজার লেনদেন পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  filteredLedgerTransactions.map((trx) => (
                    <tr key={trx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">{trx.date}</td>
                      <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                        {trx.receiptNumber || trx.id}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-900 font-bengali block">
                          {trx.transactionType}
                        </span>
                        <span className="text-slate-500 font-bengali">{trx.referenceName}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-emerald-800">{trx.debitAccount}</td>
                      <td className="px-4 py-3 font-mono text-blue-800">{trx.creditAccount}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{trx.paymentMethod}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatCurrency(trx.amount || 0, lang)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 1: 8 LOGICAL FUNDS */}
      {activeTab === 'funds' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {funds.map((fnd) => (
            <div
              key={fnd.id}
              className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-slate-400 font-bold">{fnd.id}</span>
                  <span className="px-2 py-0.5 rounded text-xs font-bold font-mono bg-slate-100 text-slate-700">
                    {fnd.type}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 font-display mt-1">
                  {fnd.nameBn}
                </h3>
                <p className="text-xs text-slate-500 font-bengali mt-1 leading-relaxed">
                  {fnd.descriptionBn}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100">
                <span className="text-xs text-slate-400 font-mono block">Current Balance</span>
                <span className="text-xl font-extrabold text-slate-900 font-mono">
                  {formatCurrency(fnd.balance, lang)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: CONTRA TRANSFER (CASH <-> BANK <-> MOBILE) */}
      {activeTab === 'transfer' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <span className="text-xs font-mono text-blue-700 font-bold uppercase tracking-widest block">
                SECTION 29: ACCOUNT TRANSFERS
              </span>
              <h3 className="text-base font-bold text-slate-900 font-display mt-0.5">
                {isBn ? 'অভ্যন্তরীণ কন্ট্রা তহবিল স্থানান্তর' : 'Internal Account Transfer'}
              </h3>
              <p className="text-xs text-slate-500 font-bengali mt-1">
                {isBn
                  ? 'ক্যাশ থেকে ব্যাংক বা মোবাইল ব্যাংকিংয়ে অর্থ স্থানান্তর কখনোই কোনো কৃত্রিম আয় বা ব্যয় তৈরি করে না।'
                  : 'Transfers do not create artificial income or expense.'}
              </p>
            </div>

            <form onSubmit={handleExecuteTransfer} className="space-y-4 font-bengali text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">উৎস হিসাব (From) *</label>
                  <select
                    value={fromAccount}
                    onChange={(e) => setFromAccount(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono cursor-pointer"
                  >
                    <option value="CASH">CASH (হাতে নগদ ভল্ট)</option>
                    <option value="BANK">BANK (ইসলামী ব্যাংক চলতি)</option>
                    <option value="BKASH">BKASH (বিকাশ মার্চেন্ট)</option>
                    <option value="NAGAD">NAGAD (নগদ এজেন্ট)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">গন্তব্য হিসাব (To) *</label>
                  <select
                    value={toAccount}
                    onChange={(e) => setToAccount(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono cursor-pointer"
                  >
                    <option value="BANK">BANK (ইসলামী ব্যাংক চলতি)</option>
                    <option value="CASH">CASH (হাতে নগদ ভল্ট)</option>
                    <option value="BKASH">BKASH (বিকাশ মার্চেন্ট)</option>
                    <option value="NAGAD">NAGAD (নগদ এজেন্ট)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">স্থানান্তরের পরিমাণ (টাকা) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-base font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">বিবরণ / ব্যাংক জমা স্লিপ নং</label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="উদাঃ স্লিপ নং #৯৯১২০"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer transition-colors shadow-xs"
              >
                {isBn ? 'কন্ট্রা স্থানান্তর সম্পাদন ও পোস্টিং' : 'Execute Contra Transfer'}
              </button>
            </form>
          </div>

          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <h3 className="text-base font-bold text-slate-900 font-display">
              {isBn ? 'বর্তমান চ্যানেলভিত্তিক তরল ব্যালেন্স' : 'Current Channel Liquidity'}
            </h3>
            <div className="space-y-3 font-bengali text-xs">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex justify-between items-center">
                <div>
                  <span className="font-bold text-emerald-950 block">ক্যাশ ইন হ্যান্ড (প্রধান ভল্ট)</span>
                  <span className="text-xs text-emerald-700 font-mono">Vault Cash 1001</span>
                </div>
                <span className="font-mono font-extrabold text-emerald-900 text-sm">
                  {formatCurrency(financialState.presentCash, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex justify-between items-center">
                <div>
                  <span className="font-bold text-blue-950 block">ইসলামী ব্যাংক বাংলাদেশ লিঃ (চলতি হিসাব)</span>
                  <span className="text-xs text-blue-700 font-mono">IBBL A/C 20501188992211</span>
                </div>
                <span className="font-mono font-extrabold text-blue-900 text-sm">
                  {formatCurrency(financialState.bankBalance * 0.65, lang)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200 flex justify-between items-center">
                <div>
                  <span className="font-bold text-purple-950 block">সোনালী ব্যাংক পিএলসি (সঞ্চয়ী হিসাব)</span>
                  <span className="text-xs text-purple-700 font-mono">Sonali Bank A/C 100288334411</span>
                </div>
                <span className="font-mono font-extrabold text-purple-900 text-sm">
                  {formatCurrency(financialState.bankBalance * 0.35, lang)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PROFIT & LOSS + BALANCE SHEET STATEMENT */}
      {activeTab === 'statements' && (() => {
        const fundSummary = getSomitiAvailableFundSummary(transactions);
        const totalDisbursed = fundSummary.loanDisbursed;
        const installmentCollected = fundSummary.totalInstallmentCollected;
        const admissionIncome = fundSummary.admissionFeesCollected;
        const insuranceCollected = fundSummary.insuranceCollected;
        const savingsDeposited = fundSummary.savingsDeposited;
        const savingsWithdrawn = fundSummary.savingsWithdrawn;
        const partnerDeposits = fundSummary.partnerDeposits;
        const partnerWithdrawals = fundSummary.partnerWithdrawals;
        const businessDeposit = fundSummary.businessCapitalAllocated;
        const businessNet = fundSummary.businessNetProfit;
        const operatingCost = fundSummary.somitiGeneralExpenses;

        // Formula 1: বর্তমান ব্যালেন্স (Authoritative Helper)
        const livePresentBalance = fundSummary.availableFundBalance;

        // Formula 2: মেইন ফান্ড / মোট সম্পদ (Authoritative Helper)
        const liveMainFund = fundSummary.totalFundBalance;

        return (
        <div className="space-y-6">
          {/* Live Present Balance & Main Fund Statement */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 font-display">
                  {isBn ? 'সমন্বিত আর্থিক বিবরণী (বর্তমান ব্যালেন্স ও মেইন ফান্ড)' : 'Consolidated Cash & Main Fund Statement'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isBn ? 'সমিতির অনুমোদিত সূত্র অনুযায়ী রিয়েল-টাইম হিসাব (কোনো ডেমো বা ডাবল এন্ট্রি নেই)' : 'Real-time audited summary'}
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                {isBn ? `বর্তমান ব্যালেন্স: ${formatCurrency(livePresentBalance, lang)}` : `Balance: ${formatCurrency(livePresentBalance, lang)}`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 space-y-2">
                <span className="font-extrabold text-emerald-900 block">১. বর্তমান ব্যালেন্সের হিসাব (Liquid Balance)</span>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span>(+) পার্টনার ডিপোজিট</span>
                  <span className="font-mono font-bold text-emerald-800">+{formatCurrency(partnerDeposits, lang)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span>(+) ভর্তি ফি + বীমা ফি</span>
                  <span className="font-mono font-bold text-emerald-800">+{formatCurrency(admissionIncome + insuranceCollected, lang)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span>(+) সদস্য কিস্তি জমা + সঞ্চয় জমা</span>
                  <span className="font-mono font-bold text-emerald-800">+{formatCurrency(installmentCollected + savingsDeposited, lang)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span>(+) ব্যবসায় লাভ জমা</span>
                  <span className="font-mono font-bold text-emerald-800">{businessNet >= 0 ? '+' : ''}{formatCurrency(businessNet, lang)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span>(-) পার্টনার মূলধন উত্তোলন</span>
                  <span className="font-mono font-bold text-rose-700">-{formatCurrency(partnerWithdrawals, lang)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-emerald-100">
                  <span>(-) লোন বিতরণ + ইত্যাদি খরচ + সঞ্চয় উত্তোলন + ব্যবসার ডিপোজিট</span>
                  <span className="font-mono font-bold text-rose-700">-{formatCurrency(totalDisbursed + operatingCost + savingsWithdrawn + businessDeposit, lang)}</span>
                </div>
                <div className="flex justify-between pt-1.5 font-extrabold text-emerald-950 text-sm">
                  <span>বর্তমান ব্যালেন্স</span>
                  <span className="font-mono">{formatCurrency(livePresentBalance, lang)}</span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200/80 space-y-2 flex flex-col justify-between">
                <div className="space-y-2">
                  <span className="font-extrabold text-blue-950 block">২. মেইন ফান্ড / মোট সম্পদ (Main Fund)</span>
                  <div className="flex justify-between py-1 border-b border-blue-100">
                    <span>(+) পার্টনারদের টোটাল জমা</span>
                    <span className="font-mono font-bold text-blue-800">+{formatCurrency(partnerDeposits, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-blue-100">
                    <span>(+) সঞ্চয় জমা + বীমা জমা + ভর্তি ফি</span>
                    <span className="font-mono font-bold text-blue-800">+{formatCurrency(savingsDeposited + insuranceCollected + admissionIncome, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-blue-100">
                    <span>(+) ব্যবসায়িক লাভ জমা</span>
                    <span className="font-mono font-bold text-blue-800">{businessNet >= 0 ? '+' : ''}{formatCurrency(businessNet, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-blue-100">
                    <span>(-) পার্টনার মূলধন উত্তোলন</span>
                    <span className="font-mono font-bold text-rose-700">-{formatCurrency(partnerWithdrawals, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-blue-100">
                    <span>(-) ব্যবসার ডিপোজিট + সঞ্চয় উত্তোলন</span>
                    <span className="font-mono font-bold text-rose-700">-{formatCurrency(businessDeposit + savingsWithdrawn, lang)}</span>
                  </div>
                </div>
                <div className="p-3 rounded-xl flex justify-between items-center font-extrabold text-sm bg-blue-700 text-white">
                  <span>মোট মেইন ফান্ড</span>
                  <span className="font-mono">{formatCurrency(liveMainFund, lang)}</span>
                </div>
              </div>
            </div>
          </div>

        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
          <div className="text-center pb-4 border-b border-slate-200">
            <h3 className="text-lg font-extrabold text-slate-900 font-display">BBL SOMITI</h3>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn ? 'তুলনামূলক স্থিতিপত্র ও আর্থিক বিবরণী (Balance Sheet)' : 'Comparative Balance Sheet'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-bengali text-xs">
            {/* Assets */}
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 flex justify-between items-center font-bold">
                <span className="text-blue-950">সম্পত্তি (ASSETS)</span>
                <span className="font-mono text-blue-950">Amount</span>
              </div>
              <div className="divide-y divide-slate-100">
                <div className="py-2 flex justify-between">
                  <span>হাতে নগদ ক্যাশ (Cash in Hand)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.presentCash, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>ব্যাংক ব্যালেন্স (Bank Accounts)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.bankBalance, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>ঋণ মূলধন আদায়যোগ্য (Loan Principal Receivable)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.totalOutstandingLoanPrincipal, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>বাণিজ্যিক প্রকল্পে বিনিয়োগ (Business Investments)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.totalBusinessInvestment, lang)}</span>
                </div>
                <div className="py-3 flex justify-between font-bold text-slate-900 text-sm border-t-2 border-slate-300">
                  <span>মোট সম্পত্তি (Total Assets)</span>
                  <span className="font-mono font-extrabold text-blue-900">
                    {formatCurrency(
                      financialState.presentCash +
                      financialState.bankBalance +
                      financialState.totalOutstandingLoanPrincipal +
                      financialState.totalBusinessInvestment,
                      lang
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Liabilities & Equity */}
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex justify-between items-center font-bold">
                <span className="text-amber-950">দায় ও মূলধন (LIABILITIES & EQUITY)</span>
                <span className="font-mono text-amber-950">Amount</span>
              </div>
              <div className="divide-y divide-slate-100">
                <div className="py-2 flex justify-between">
                  <span>সদস্য সাধারণ সঞ্চয় দায় (Savings Liability)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.memberSavingsLiability, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>ডিপিএস স্কিম দায় (DPS Scheme Liability)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.dpsLiability, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>সদস্য কল্যাণ ও বীমা তহবিল (Insurance Reserve)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.insuranceFundBalance, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>পার্টনার মূলধন (Partner Equity Capital)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.totalPartnerCapital, lang)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span>সঞ্চিত নীট উদ্বৃত্ত (ভর্তি ফি + ঋণ মুনাফা + ব্যবসা − খরচ)</span>
                  <span className="font-mono font-bold">{formatCurrency(financialState.somitiNetProfit, lang)}</span>
                </div>
                <div className="py-3 flex justify-between font-bold text-slate-900 text-sm border-t-2 border-slate-300">
                  <span>মোট দায় ও ইকুইটি (Total Liabilities & Equity)</span>
                  <span className="font-mono font-extrabold text-amber-900">
                    {formatCurrency(
                      financialState.memberSavingsLiability +
                      financialState.dpsLiability +
                      financialState.insuranceFundBalance +
                      financialState.totalPartnerCapital +
                      financialState.somitiNetProfit,
                      lang
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
        );
      })()}
    </div>
  );
};
