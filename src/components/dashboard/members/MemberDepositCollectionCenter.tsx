import React, { useState, useMemo, useEffect, useRef } from 'react';
import { memberService } from '../../../services/memberService';
import {
  MemberRecord,
  MemberLoan,
  OfficialReceipt,
  PaymentMethod,
} from '../../../types/member';
import { Language, BrandingSettings, TransactionRecord } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import { sanitizeSomitiName } from '../../../data/defaultSettings';
import { getLocalTodayDateISO } from '../../../services/loanCalculator';
import {
  ArrowDownToLine,
  Search,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Printer,
  Calendar,
  Wallet,
  Coins,
  PiggyBank,
  HandCoins,
  User,
  Phone,
  MapPin,
  Clock,
  Sparkles,
  ShieldCheck,
  CreditCard,
  FileCheck2,
} from 'lucide-react';

interface MemberDepositCollectionCenterProps {
  lang: Language;
  branding: BrandingSettings;
  onViewReceipt: (receiptNo: string) => void;
  onAddTransaction?: (trx: TransactionRecord) => void;
}

export const MemberDepositCollectionCenter: React.FC<MemberDepositCollectionCenterProps> = ({
  lang,
  branding,
  onViewReceipt,
  onAddTransaction,
}) => {
  const isBn = lang === 'bn';
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const refresh = () => setRefreshTick((t) => t + 1);
    window.addEventListener('bbl_receipts_updated', refresh);
    window.addEventListener('bbl_members_updated', refresh);
    window.addEventListener('bbl_loans_updated', refresh);
    window.addEventListener('bbl_cloud_sync_updated', refresh);
    return () => {
      window.removeEventListener('bbl_receipts_updated', refresh);
      window.removeEventListener('bbl_members_updated', refresh);
      window.removeEventListener('bbl_loans_updated', refresh);
      window.removeEventListener('bbl_cloud_sync_updated', refresh);
    };
  }, []);

  const allMembers = useMemo(() => memberService.getAllMembers(), [refreshTick]);
  const allLoans = useMemo(() => memberService.getAllLoans(), [refreshTick]);
  const allReceipts = useMemo(() => memberService.getAllReceipts(), [refreshTick]);

  // Search & Selected Member
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string>(allMembers[0]?.id || '');

  // Form State
  const [installmentAmount, setInstallmentAmount] = useState<number>(0);
  const [savingsAmount, setSavingsAmount] = useState<number>(0);
  const [dpsAmount, setDpsAmount] = useState<number>(0);
  const [admissionAmount, setAdmissionAmount] = useState<number>(0);
  const [insuranceAmount, setInsuranceAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentDate, setPaymentDate] = useState<string>(() => getLocalTodayDateISO());
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [customReceiptNo, setCustomReceiptNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [receiptSearch, setReceiptSearch] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const nextAutoReceiptNo = useMemo(() => memberService.getNextMemberReceiptNumber(), [refreshTick, allReceipts.length]);

  // Selected Member Details
  const selectedMember = useMemo(() => {
    return allMembers.find((m) => m.id === selectedMemberId) || allMembers[0];
  }, [allMembers, selectedMemberId]);

  const memberLoans = useMemo(() => {
    if (!selectedMember) return [];
    return allLoans.filter((l) => l.memberId === selectedMember.id);
  }, [allLoans, selectedMember]);

  const activeLoan = useMemo(() => {
    if (!selectedMember) return undefined;
    if (selectedMember.activeLoanId) {
      return allLoans.find((l) => l.id === selectedMember.activeLoanId);
    }
    return memberLoans.find((l) => l.loanStatus === 'ACTIVE');
  }, [allLoans, selectedMember, memberLoans]);

  const selectedMemberTotals = useMemo(() => {
    if (!selectedMember) return null;
    return memberService.getMemberFinancialTotals(selectedMember.id);
  }, [selectedMember, allLoans, allReceipts, refreshTick]);

  // When selected member changes, pre-populate default installment
  const handleSelectMember = (member: MemberRecord) => {
    setSelectedMemberId(member.id);
    const loan = member.activeLoanId
      ? allLoans.find((l) => l.id === member.activeLoanId)
      : allLoans.find((l) => l.memberId === member.id && l.loanStatus === 'ACTIVE');

    if (loan) {
      setInstallmentAmount(loan.regularInstallmentAmount || loan.monthlyInstallmentAmount || member.nextInstallmentAmount || 1000);
    } else {
      setInstallmentAmount(0);
    }
    setSavingsAmount(500); // Standard general savings recommendation
    setDpsAmount(0);
    setAdmissionAmount(member.admissionFeeStatus !== 'PAID' ? member.admissionFeeRequired - member.admissionFeePaid : 0);
    setInsuranceAmount(member.insuranceStatus !== 'PAID' ? member.insuranceFeeRequired - member.insuranceFeePaid : 0);
    setFeedbackMessage(null);
  };

  // Filtered members list for search
  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return allMembers.slice(0, 10);
    return allMembers.filter((m) => {
      return (
        m.id.toLowerCase().includes(q) ||
        m.fullNameBn.toLowerCase().includes(q) ||
        m.fullNameEn.toLowerCase().includes(q) ||
        m.mobileNumber.includes(q) ||
        (m.activeLoanId && m.activeLoanId.toLowerCase().includes(q))
      );
    });
  }, [allMembers, searchTerm]);

  // Calculate total to be collected
  const totalAmount =
    (Number(installmentAmount) || 0) +
    (Number(savingsAmount) || 0) +
    (Number(dpsAmount) || 0) +
    (Number(admissionAmount) || 0) +
    (Number(insuranceAmount) || 0);

  const monthlyInstallmentConflict = useMemo(() => {
    if (!selectedMember || (Number(installmentAmount) || 0) <= 0) return undefined;
    return memberService.findConflictingMonthlyInstallmentReceipt(
      selectedMember.id,
      paymentDate,
      activeLoan?.id
    );
  }, [selectedMember, installmentAmount, paymentDate, activeLoan?.id, allReceipts]);

  // Form Submit Handler
  const handleSubmitCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isSubmitting) return;
    if (!selectedMember) {
      setFeedbackMessage({ type: 'error', text: isBn ? 'সদস্য নির্বাচন করুন।' : 'Please select a member.' });
      return;
    }

    if (totalAmount <= 0) {
      setFeedbackMessage({
        type: 'error',
        text: isBn ? 'কমপক্ষে একটি খাতে জমার পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Amount must be greater than 0.',
      });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFeedbackMessage(null);

    try {
      const res = memberService.recordDirectCollection({
        memberId: selectedMember.id,
        installmentAmount: Number(installmentAmount) || 0,
        savingsAmount: Number(savingsAmount) || 0,
        dpsAmount: Number(dpsAmount) || 0,
        admissionFeeAmount: Number(admissionAmount) || 0,
        insuranceFeeAmount: Number(insuranceAmount) || 0,
        paymentMethod,
        paymentDate,
        transactionReference: transactionRef.trim() || undefined,
        receiptNumber: customReceiptNo.trim() || undefined,
        notes: notes || 'কাউন্টার সরাসরি জমা গ্রহণ',
        actor: 'সমিতি কর্তৃপক্ষ',
      });

      if (res.success) {
        setFeedbackMessage({ type: 'success', text: res.message });
        if (res.transaction && onAddTransaction) {
          onAddTransaction(res.transaction);
        }
        if (res.receipt) {
          onViewReceipt(res.receipt.receiptNumber);
        }
        // Reset inputs
        setInstallmentAmount(0);
        setSavingsAmount(0);
        setDpsAmount(0);
        setAdmissionAmount(0);
        setInsuranceAmount(0);
        setNotes('');
        setTransactionRef('');
        setCustomReceiptNo('');
      } else {
        setFeedbackMessage({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err?.message || 'জমা প্রক্রিয়াকরণে সমস্যা হয়েছে।' });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Recent & Filtered Collections (excludes pure SAVINGS_DEPOSIT, reversed, zero-amount, and synthetic RCP-*-K* receipts)
  const officialReceiptsOnly = useMemo(
    () =>
      allReceipts.filter((r) => {
        const rNo = String(r.receiptNumber || '').trim();
        if (!rNo || /^RCP-.*-K\d+$/i.test(rNo)) return false;
        if (r.type === 'SAVINGS_DEPOSIT') return false;
        if (r.postedStatus === 'REVERSED') return false;
        if ((Number(r.amount) || 0) <= 0) return false;
        return true;
      }),
    [allReceipts]
  );

  const recentReceipts = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    if (!q) return officialReceiptsOnly.slice(0, 20);
    return officialReceiptsOnly
      .filter(
        (r) =>
          r.receiptNumber.toLowerCase().includes(q) ||
          r.memberId.toLowerCase().includes(q) ||
          r.memberName.toLowerCase().includes(q) ||
          (r.memberMobile || '').toLowerCase().includes(q) ||
          (r.transactionReference || r.referenceNumber || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [officialReceiptsOnly, receiptSearch]);

  return (
    <div className="space-y-6 animate-fadeIn font-bengali">
      {/* Top Banner */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          {branding.logoUrl && (
            <img
              src={branding.logoUrl}
              alt={branding.englishName}
              className="w-12 h-12 rounded-2xl object-contain bg-emerald-50 border border-emerald-200 p-1 shrink-0"
            />
          )}
          <div>
            <span className="text-xs font-mono text-emerald-800 font-bold uppercase tracking-widest block">
              {branding.englishName} • {sanitizeSomitiName(branding.banglaName)}
            </span>
            <h2 className="text-xl font-extrabold text-slate-900 font-display mt-0.5">
              {isBn ? 'সদস্যের জমা ও কিস্তি গ্রহণ কেন্দ্র' : 'Member Deposit & Installment Collection Center'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? 'সদস্যের ঋণ কিস্তি, সাধারণ সঞ্চয়, ডিপিএস ও ফি সরাসরি গ্রহণ করুন এবং তৎক্ষণাৎ ডিজিটাল মানি রসিদ তৈরি করুন।'
                : 'Direct counter collection for loans, savings, DPS and fees with instant digital receipt.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3.5 py-1.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-xs font-bold text-emerald-900 font-mono">
              Total Members: {allMembers.length}
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid: Search & Member Selector (Left) + Collection Form & Member Card (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Member Search & Quick Picker (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider font-mono">
              {isBn ? 'সদস্য অনুসন্ধান (SEARCH MEMBER)' : 'Search Member'}
            </h3>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={isBn ? 'আইডি, নাম, মোবাইল বা লোন আইডি...' : 'Search by ID, name, phone, loan ID...'}
                className="w-full pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-emerald-600 focus:bg-white transition-all font-sans"
              />
            </div>

            {/* Search Results List */}
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto custom-scrollbar pt-1">
              {searchResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  {isBn ? 'কোনো সদস্য পাওয়া যায়নি।' : 'No members found.'}
                </div>
              ) : (
                searchResults.map((m) => {
                  const isSelected = selectedMember?.id === m.id;
                  const loan = allLoans.find((l) => l.memberId === m.id && l.loanStatus === 'ACTIVE');
                  return (
                    <div
                      key={m.id}
                      onClick={() => handleSelectMember(m)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-950 text-white border-emerald-800 shadow-md ring-2 ring-emerald-600/30'
                          : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                          isSelected ? 'bg-emerald-700 text-white' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {m.photoUrl ? (
                            <img src={m.photoUrl} alt="" className="w-full h-full rounded-full object-cover" />
                          ) : (
                            m.fullNameBn.slice(0, 1)
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold truncate">{m.fullNameBn}</h4>
                            <span className={`text-xs font-mono px-1.5 py-0.5 rounded font-bold ${
                              isSelected ? 'bg-emerald-800 text-emerald-200' : 'bg-slate-100 text-slate-600'
                            }`}>
                              {m.id}
                            </span>
                          </div>
                          <div className={`flex items-center justify-between text-xs mt-0.5 ${
                            isSelected ? 'text-emerald-200/80' : 'text-slate-400'
                          }`}>
                            <span className="font-mono">{m.mobileNumber}</span>
                            {loan && (
                              <span className="font-bold text-amber-400 font-mono">
                                বকেয়া: ৳{loan.outstandingTotal.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Selected Member Snapshot & Collection Entry Form (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {selectedMember ? (
            <>
              {/* Member Financial Snapshot Card (Section 12 details) */}
              <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 font-extrabold flex items-center justify-center text-base shrink-0 overflow-hidden border border-emerald-200">
                      {selectedMember.photoUrl ? (
                        <img src={selectedMember.photoUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        selectedMember.fullNameBn.slice(0, 1)
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-bold text-xs">
                          {selectedMember.id}
                        </span>
                        <h3 className="text-base font-extrabold text-slate-900 font-display">
                          {selectedMember.fullNameBn}
                        </h3>
                        <span className="text-xs text-slate-400 font-sans">({selectedMember.fullNameEn})</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                        <span className="flex items-center gap-1 font-mono">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {selectedMember.mobileNumber}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {selectedMember.address}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold font-mono self-start sm:self-auto ${
                    selectedMember.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-100 text-amber-800'
                  }`}>
                    {selectedMember.status}
                  </span>
                </div>

                {/* 4 Required Financial Metric Tiles (Paid Installment, Remaining Due, Savings In, Savings Out) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200">
                    <span className="text-xs text-blue-900 font-bold block">
                      {isBn ? 'এ পর্যন্ত মোট কিস্তি জমা' : 'Installments Paid'}
                    </span>
                    <span className="text-base font-extrabold text-blue-950 font-mono mt-0.5 block">
                      {formatCurrency(selectedMemberTotals?.totalInstallmentsPaid ?? 0, lang)}
                    </span>
                    <span className="text-xs text-blue-700 font-mono mt-0.5 block">
                      {activeLoan
                        ? `${activeLoan.installmentsPaidCount}/${activeLoan.totalInstallments} কিস্তি (${activeLoan.id})`
                        : 'কোনো সক্রিয় ঋণ নেই'}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
                    <span className="text-xs text-rose-900 font-bold block">
                      {isBn ? 'এখনো মোট বাকি (ঋণ)' : 'Remaining Loan Due'}
                    </span>
                    <span className="text-base font-extrabold text-rose-950 font-mono mt-0.5 block">
                      {formatCurrency(selectedMemberTotals?.remainingLoanTotal ?? 0, lang)}
                    </span>
                    <span className="text-xs text-rose-700 font-mono mt-0.5 block">
                      {activeLoan
                        ? `পরবর্তী কিস্তি: ৳${(activeLoan.regularInstallmentAmount || activeLoan.monthlyInstallmentAmount).toLocaleString()}`
                        : 'বকেয়া নেই'}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                    <span className="text-xs text-emerald-900 font-bold block">
                      {isBn ? 'এ পর্যন্ত মোট সঞ্চয় জমা' : 'Total Savings In'}
                    </span>
                    <span className="text-base font-extrabold text-emerald-950 font-mono mt-0.5 block">
                      {formatCurrency(selectedMemberTotals?.totalSavingsDeposits ?? selectedMember.totalSavingsDeposits, lang)}
                    </span>
                    <span className="text-xs text-emerald-700 font-mono font-bold mt-0.5 block">
                      বর্তমান স্থিতি: ৳{(selectedMemberTotals?.currentSavingsBalance ?? selectedMember.currentSavingsBalance).toLocaleString()}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200">
                    <span className="text-xs text-purple-900 font-bold block">
                      {isBn ? 'এ পর্যন্ত সঞ্চয় উত্তোলন' : 'Total Savings Out'}
                    </span>
                    <span className="text-base font-extrabold text-purple-950 font-mono mt-0.5 block">
                      {formatCurrency(selectedMemberTotals?.totalSavingsWithdrawals ?? selectedMember.totalSavingsWithdrawals, lang)}
                    </span>
                    <span className="text-xs text-purple-700 font-mono mt-0.5 block">
                      {activeLoan?.nextInstallmentDueDate ? `কিস্তির তারিখ: ${activeLoan.nextInstallmentDueDate}` : 'সঞ্চয়ে রশিদ প্রযোজ্য নয়'}
                    </span>
                  </div>
                </div>
              </div>

              {/* In-Person Collection Form (Section 12: Admin can enter amounts) */}
              <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 font-display">
                      {isBn ? 'জমা গ্রহণ ভাউচার ফর্ম' : 'Collection Voucher Form'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isBn ? 'প্রয়োজন অনুযায়ী প্রতিটি খাতে জমার পরিমাণ নির্ধারণ করুন।' : 'Enter amounts for each category.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {activeLoan?.disbursementDate
                        ? `প্রতি মাসের ${activeLoan.disbursementDate.split('-')[2]} তারিখ কিস্তি পরিশোধের সময়`
                        : 'বিতরণ তারিখ অনুযায়ী মাসিক কিস্তি'}
                    </span>
                  </div>
                </div>

                {feedbackMessage && (
                  <div className={`p-4 rounded-2xl text-xs flex items-center gap-2.5 ${
                    feedbackMessage.type === 'success'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'bg-rose-50 text-rose-900 border border-rose-200'
                  }`}>
                    {feedbackMessage.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{feedbackMessage.text}</span>
                  </div>
                )}

                {monthlyInstallmentConflict && (
                  <div className="p-3.5 rounded-2xl text-xs bg-amber-50 text-amber-950 border border-amber-300 flex items-start gap-2.5 font-bold">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      সতর্কতা: এই সদস্যের {(paymentDate || '').slice(0, 7)} মাসে ইতিমধ্যেই কিস্তি রসিদ #{monthlyInstallmentConflict.receiptNumber} ({monthlyInstallmentConflict.paymentDate}) জমা রয়েছে! মাসিক ঋণে একই মাসে ডাবল কিস্তি নেওয়া যাবে না।
                    </span>
                  </div>
                )}

                <form onSubmit={handleSubmitCollection} className="space-y-5 text-xs">
                  {/* Category Amounts Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {/* Loan Installment */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 focus-within:border-emerald-600 focus-within:bg-white transition-all">
                      <label className="font-bold text-slate-800 flex items-center justify-between mb-1">
                        <span className="flex items-center gap-1.5">
                          <HandCoins className="w-3.5 h-3.5 text-emerald-700" />
                          <span>{isBn ? 'ঋণ কিস্তি (টাকা)' : 'Loan Installment'}</span>
                        </span>
                        {activeLoan && (
                          <span className="text-xs text-emerald-700 font-mono font-normal">
                            রেগুলার: ৳{activeLoan.regularInstallmentAmount || activeLoan.monthlyInstallmentAmount}
                          </span>
                        )}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        value={installmentAmount || ''}
                        onChange={(e) => setInstallmentAmount(Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full text-base font-extrabold font-mono text-slate-900 bg-transparent focus:outline-none"
                      />
                    </div>

                    {/* General Savings */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 focus-within:border-emerald-600 focus-within:bg-white transition-all">
                      <label className="font-bold text-slate-800 flex items-center justify-between mb-1">
                        <span className="flex items-center gap-1.5">
                          <PiggyBank className="w-3.5 h-3.5 text-blue-700" />
                          <span>{isBn ? 'সাধারণ সঞ্চয় (টাকা)' : 'General Savings'}</span>
                        </span>
                        <span className="text-xs text-blue-700 font-mono font-normal">
                          বর্তমান: ৳{selectedMember.currentSavingsBalance.toLocaleString()}
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        value={savingsAmount || ''}
                        onChange={(e) => setSavingsAmount(Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full text-base font-extrabold font-mono text-slate-900 bg-transparent focus:outline-none"
                      />
                    </div>

                    {/* DPS Scheme */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 focus-within:border-emerald-600 focus-within:bg-white transition-all">
                      <label className="font-bold text-slate-800 flex items-center justify-between mb-1">
                        <span className="flex items-center gap-1.5">
                          <Coins className="w-3.5 h-3.5 text-purple-700" />
                          <span>{isBn ? 'ডিপিএস কিস্তি (টাকা)' : 'DPS Installment'}</span>
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="10"
                        value={dpsAmount || ''}
                        onChange={(e) => setDpsAmount(Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full text-base font-extrabold font-mono text-slate-900 bg-transparent focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Secondary fees (Admission / Insurance if due) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <label className="font-bold text-slate-800 flex items-center justify-between mb-1">
                        <span>{isBn ? 'ভর্তি ফি (Admission Fee)' : 'Admission Fee'}</span>
                        <span className={`text-xs font-mono font-bold ${
                          selectedMember.admissionFeeStatus === 'PAID' ? 'text-emerald-700' : 'text-amber-700'
                        }`}>
                          {selectedMember.admissionFeeStatus === 'PAID' ? 'পরিশোধিত' : `বকেয়া: ৳${selectedMember.admissionFeeRequired - selectedMember.admissionFeePaid}`}
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={admissionAmount || ''}
                        onChange={(e) => setAdmissionAmount(Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full font-mono text-sm font-bold bg-transparent focus:outline-none text-slate-900"
                      />
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <label className="font-bold text-slate-800 flex items-center justify-between mb-1">
                        <span>{isBn ? 'কল্যাণ ও বীমা ফান্ড (Insurance)' : 'Insurance Fee'}</span>
                        <span className={`text-xs font-mono font-bold ${
                          selectedMember.insuranceStatus === 'PAID' ? 'text-emerald-700' : 'text-amber-700'
                        }`}>
                          {selectedMember.insuranceStatus === 'PAID' ? 'পরিশোধিত' : `বকেয়া: ৳${selectedMember.insuranceFeeRequired - selectedMember.insuranceFeePaid}`}
                        </span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={insuranceAmount || ''}
                        onChange={(e) => setInsuranceAmount(Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-full font-mono text-sm font-bold bg-transparent focus:outline-none text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Payment Method, Date, Receipt No & Ref */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        {isBn ? 'পেমেন্ট পদ্ধতি (Method) *' : 'Payment Method *'}
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs cursor-pointer focus:outline-emerald-600 focus:bg-white"
                      >
                        <option value="CASH">CASH (কাউন্টার নগদ গ্রহণ)</option>
                        <option value="BANK">BANK (ব্যাংক একাউন্ট ট্রান্সফার)</option>
                        <option value="BKASH">BKASH (বিকাশ)</option>
                        <option value="NAGAD">NAGAD (নগদ)</option>
                        <option value="ROCKET">ROCKET (রকেট)</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        {isBn ? 'জমার তারিখ (Payment Date) *' : 'Payment Date *'}
                      </label>
                      <input
                        type="date"
                        required
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-emerald-600 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        {isBn ? `রসিদ নং (ফাঁকা রাখলে অটো #${nextAutoReceiptNo})` : `Receipt No (Auto #${nextAutoReceiptNo})`}
                      </label>
                      <input
                        type="text"
                        value={customReceiptNo}
                        onChange={(e) => setCustomReceiptNo(e.target.value)}
                        placeholder={`অটো: ${nextAutoReceiptNo}`}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-xs text-blue-900 focus:outline-emerald-600 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        {isBn ? 'রেফারেন্স / স্লিপ নং (ঐচ্ছিক)' : 'Reference / Slip No'}
                      </label>
                      <input
                        type="text"
                        value={transactionRef}
                        onChange={(e) => setTransactionRef(e.target.value)}
                        placeholder="উদাঃ TRX-998812"
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-emerald-600 focus:bg-white"
                      />
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      {isBn ? 'মন্তব্য বা বিবরণ (Notes)' : 'Notes'}
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={isBn ? 'অফিস কাউন্টারে সরাসরি জমা গ্রহণ' : 'Office counter deposit'}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-emerald-600 focus:bg-white"
                    />
                  </div>

                  {/* Summary Bar & Submit Button */}
                  <div className="p-4 rounded-2xl bg-emerald-950 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
                    <div>
                      <span className="text-xs text-emerald-200 block">
                        {isBn ? 'সর্বমোট গৃহীত জমার পরিমাণ' : 'Total Amount to Collect'}
                      </span>
                      <span className="text-2xl font-extrabold font-mono text-white">
                        {formatCurrency(totalAmount, lang)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 w-full sm:w-auto">
                      <button
                        type="submit"
                        disabled={isSubmitting || totalAmount <= 0}
                        className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all active:scale-95"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>
                          {isSubmitting
                            ? isBn
                              ? 'প্রক্রিয়াধীন...'
                              : 'Processing...'
                            : (Number(installmentAmount) || 0) === 0 &&
                              (Number(admissionAmount) || 0) === 0 &&
                              (Number(insuranceAmount) || 0) === 0 &&
                              (Number(dpsAmount) || 0) === 0
                            ? isBn
                              ? 'সঞ্চয় জমা করুন (রশিদ ছাড়া)'
                              : 'Deposit Savings (No Receipt)'
                            : isBn
                            ? 'জমা গ্রহণ ও কিস্তির রসিদ তৈরি'
                            : 'Collect & Issue Receipt'}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </>
          ) : (
            <div className="p-12 text-center rounded-3xl bg-white border border-slate-200 text-slate-400">
              {isBn ? 'বাম পাশ থেকে একজন সদস্য নির্বাচন করুন।' : 'Select a member from the left.'}
            </div>
          )}

          {/* Recent Collections Table */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 font-display">
                  {isBn ? 'কিস্তি ও অনুমোদিত মানি রসিদ তালিকা (Official Receipts)' : 'Official Receipts & Corrections'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'সঞ্চয় জমায় আলাদা রশিদ তৈরি হয় না — কেবল কিস্তি ও ফি রশিদ এখানে প্রদর্শিত ও সংশোধনযোগ্য'
                    : 'Search and view/correct posted vouchers (savings-only deposits do not issue receipts)'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={receiptSearch}
                    onChange={(e) => setReceiptSearch(e.target.value)}
                    placeholder={isBn ? 'রসিদ নং / সদস্য আইডি / নাম...' : 'Search receipt...'}
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs w-48 sm:w-56 focus:outline-emerald-600 focus:bg-white"
                  />
                </div>
                <span className="text-xs font-mono font-bold text-slate-500 whitespace-nowrap">
                  {recentReceipts.length} / {officialReceiptsOnly.length}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase font-mono text-xs">
                    <th className="py-2.5 px-3">Receipt No</th>
                    <th className="py-2.5 px-3">Member</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Method & Date</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sans">
                  {recentReceipts.map((r) => {
                    const isDisb =
                      /^LV-/i.test(String(r.receiptNumber || '').trim()) ||
                      (r.type === 'LOAN_INSTALLMENT' &&
                        !r.installmentNumber &&
                        (r.detailsNote?.includes('বিতরণ') ||
                          r.detailsNote?.includes('Disbursed') ||
                          r.detailsNote?.includes('Disbursement')));
                    return (
                    <tr key={r.receiptNumber} className={`hover:bg-slate-50/70 transition-colors ${r.postedStatus === 'REVERSED' ? 'opacity-65 bg-rose-50/30' : ''}`}>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={isDisb ? 'text-emerald-800' : 'text-blue-700'}>
                            {isDisb ? `ভাউচার #${r.receiptNumber}` : r.receiptNumber}
                          </span>
                          {r.installmentNumber && !isDisb && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-extrabold font-bengali">
                              {r.installmentNumber} নং কিস্তি
                            </span>
                          )}
                          {r.postedStatus === 'REVERSED' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-extrabold font-bengali">
                              বাতিল
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-bengali">
                        <span className="font-bold text-slate-900 block">{r.memberName}</span>
                        <span className="text-xs text-slate-400 font-mono">{r.memberId}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-bold font-bengali ${
                          isDisb
                            ? 'bg-emerald-100 text-emerald-900'
                            : r.type === 'LOAN_INSTALLMENT'
                            ? 'bg-blue-100 text-blue-800'
                            : r.type === 'SAVINGS_DEPOSIT'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {isDisb
                            ? 'ঋণ বিতরণ ভাউচার'
                            : r.type === 'LOAN_INSTALLMENT'
                            ? 'কিস্তি আদায়'
                            : r.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrency(r.amount, lang)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-600">
                        <div>{r.paymentMethod}</div>
                        <div className="text-xs text-slate-400">{r.paymentDate}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bengali">
                        <button
                          onClick={() => onViewReceipt(r.receiptNumber)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Printer className="w-3 h-3" />
                          <span>{isBn ? 'দেখুন ও সংশোধন' : 'View / Correct'}</span>
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
