import React, { useState, useMemo, useRef } from 'react';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { PartnerRecord } from '../../../types/partner';
import { PaymentMethod, OfficialReceipt } from '../../../types/member';
import { Language } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { ModalPortal } from '../../common/ModalPortal';
import {
  X,
  Coins,
  AlertCircle,
  Sparkles,
  ShieldCheck,
  User,
} from 'lucide-react';

interface DepositAllocationModalProps {
  partner?: PartnerRecord | null;
  allPartners?: PartnerRecord[];
  lang: Language;
  onClose: () => void;
  onSuccess: (receipt: OfficialReceipt) => void;
}

export const DepositAllocationModal: React.FC<DepositAllocationModalProps> = ({
  partner,
  allPartners,
  lang,
  onClose,
  onSuccess,
}) => {
  const isBn = lang === 'bn';

  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(() => {
    if (partner?.id) return partner.id;
    if (allPartners && allPartners.length > 0) return allPartners[0].id;
    return '';
  });

  const activePartner = useMemo<PartnerRecord | null>(() => {
    if (partner && (!selectedPartnerId || partner.id === selectedPartnerId)) return partner;
    if (allPartners) {
      const found = allPartners.find((p) => p.id === selectedPartnerId);
      if (found) return found;
    }
    return partner || allPartners?.[0] || null;
  }, [partner, allPartners, selectedPartnerId]);

  const breakdown = useMemo(() => {
    if (!activePartner) return null;
    return partnerFinancialService.getPartnerAccountBreakdown(activePartner.id);
  }, [activePartner]);

  const monthlySchedule = useMemo(() => {
    if (!activePartner) return [];
    return partnerFinancialService.getMonthlyContributions(activePartner.id);
  }, [activePartner]);

  const unpaidMonthlyTotal = useMemo(() => {
    return monthlySchedule
      .filter((m) => m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID')
      .reduce((sum, m) => sum + m.outstandingAmount, 0);
  }, [monthlySchedule]);

  const [depositAmount, setDepositAmount] = useState<number>(10000);
  const [depositDate, setDepositDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK');
  const [trxRef, setTrxRef] = useState<string>('');
  const [customReceiptNo, setCustomReceiptNo] = useState<string>('');
  const [purpose, setPurpose] = useState<string>(() =>
    lang === 'bn' ? 'অংশীদার মূলধন ও তহবিল জমা' : 'Partner Capital & Fund Deposit'
  );
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const nextAutoReceiptNo = useMemo(() => partnerFinancialService.getNextPartnerReceiptNumber(), [activePartner?.id]);

  // Live Allocation Simulation
  const allocationPreview = useMemo(() => {
    const amt = Number(depositAmount) || 0;
    if (!breakdown) {
      return {
        toInitial: 0,
        toAdditional: amt,
        newInitial: 0,
        isTargetMet: false,
        remainingAfter: 10000,
        autoDeductibleMonthly: 0,
        remainingAdditionalAfterMonthly: amt,
        newTotalDeposits: amt,
      };
    }

    const remainingInitial = breakdown.remainingInitialDeposit;
    const toInitial = Math.min(amt, remainingInitial);
    const toAdditional = Math.max(0, amt - toInitial);
    const newInitial = breakdown.currentInitialDeposit + toInitial;
    const isTargetMet = newInitial >= breakdown.initialDepositTarget;

    const availableAdditional = breakdown.currentAdditionalBalance + toAdditional;
    const autoDeductibleMonthly = Math.min(
      isTargetMet && toAdditional > 0 ? availableAdditional : 0,
      unpaidMonthlyTotal
    );
    const remainingAdditionalAfterMonthly = Math.max(0, availableAdditional - autoDeductibleMonthly);
    const newTotalDeposits = breakdown.totalExternalDeposits + amt;

    return {
      toInitial,
      toAdditional,
      newInitial,
      isTargetMet,
      remainingAfter: Math.max(0, breakdown.initialDepositTarget - newInitial),
      autoDeductibleMonthly,
      remainingAdditionalAfterMonthly,
      newTotalDeposits,
    };
  }, [depositAmount, breakdown, unpaidMonthlyTotal]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isSubmitting) return;
    if (!activePartner) {
      setError(isBn ? 'অনুগ্রহ করে একজন অংশীদার নির্বাচন করুন।' : 'Please select a partner.');
      return;
    }

    if (depositAmount <= 0) {
      setError(isBn ? 'অনুগ্রহ করে ০ টাকার বেশি জমার পরিমাণ দিন।' : 'Please enter an amount greater than 0.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      const res = partnerFinancialService.allocateAndRecordDeposit({
        partnerId: activePartner.id,
        amount: Number(depositAmount),
        paymentMethod,
        depositDate,
        transactionReference: trxRef,
        receiptNumber: customReceiptNo.trim() || undefined,
        purpose,
        actor: isBn ? 'হিসাব শাখা' : 'Accounts Office',
        notes: note,
      });

      if (res.success && res.receipt) {
        onSuccess(res.receipt);
      } else {
        setError(res.message || (isBn ? 'জমা প্রক্রিয়াকরণে ত্রুটি হয়েছে।' : 'Failed to process deposit.'));
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (!activePartner) {
    return (
      <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 text-center space-y-4 font-bengali">
            <AlertCircle className="w-12 h-12 text-amber-500 mx-auto" />
            <h3 className="font-extrabold text-slate-800 text-base">
              {isBn ? 'কোনো সক্রিয় অংশীদার পাওয়া যায়নি' : 'No Active Partner Found'}
            </h3>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'প্রথমে একজন পার্টনার আবেদন বা প্রোফাইল তৈরি করুন।'
                : 'Please register or activate a partner profile first.'}
            </p>
            <button
              onClick={onClose}
              className="px-5 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              {isBn ? 'বন্ধ করুন' : 'Close'}
            </button>
          </div>
        </div>
      </ModalPortal>
    );
  }

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-7 shadow-2xl border border-slate-200 space-y-4 sm:space-y-5 my-4 sm:my-8">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200 shadow-xs">
                <Coins className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900 font-display">
                  {isBn ? 'অংশীদার মূলধন ডিপোজিট ও স্বয়ংক্রিয় বণ্টন' : 'Partner Capital Deposit & Allocation'}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {activePartner.partnerName} ({activePartner.id}) · {activePartner.partnerCode}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Partner Selector */}
          {allPartners && allPartners.length > 1 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 font-bengali">
                <User className="w-3.5 h-3.5 text-blue-600" />
                <span>{isBn ? 'অংশীদার নির্বাচন করুন *' : 'Select Partner *'}</span>
              </label>
              <select
                value={activePartner.id}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
              >
                {allPartners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {p.partnerName} ({p.partnerCode}) [{isBn ? 'শেয়ার' : 'Share'}: {p.sharePercent ?? 0}%]
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Current State Summary */}
          {breakdown && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <span className="text-xs text-slate-500 block">
                  {isBn ? 'প্রাথমিক লক্ষ্যমাত্রা:' : 'Initial Deposit Target:'}
                </span>
                <span className="font-extrabold font-mono text-slate-900">
                  {formatCurrency(breakdown.initialDepositTarget, lang)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  {isBn ? 'বর্তমান প্রাথমিক জমা:' : 'Current Initial Deposit:'}
                </span>
                <span className="font-extrabold font-mono text-blue-700">
                  {formatCurrency(breakdown.currentInitialDeposit, lang)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  {isBn ? 'বাকি প্রাথমিক প্রয়োজন:' : 'Remaining Initial Due:'}
                </span>
                <span className="font-extrabold font-mono text-amber-700">
                  {formatCurrency(breakdown.remainingInitialDeposit, lang)}
                </span>
              </div>
            </div>
          )}

          {/* Live Allocation Engine Card */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-900 via-indigo-900 to-slate-900 text-white space-y-3 shadow-lg">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-bold flex items-center gap-1.5 text-blue-200">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isBn
                    ? 'স্বয়ংক্রিয় বণ্টন প্রিভিউ ও মাসিক চাঁদা সমন্বয়'
                    : 'Auto-Allocation Preview & Monthly Settlement'}
                </span>
              </span>
              <span className="text-xs bg-white/10 px-2 py-0.5 rounded-full font-mono shrink-0">
                {isBn ? 'তাৎক্ষণিক হিসাব' : 'Live Preview'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
              <div className="p-2.5 rounded-xl bg-white/10 border border-white/10 space-y-0.5">
                <span className="text-xs text-blue-200 block">
                  {isBn ? '১. প্রাথমিক জমায়' : '1. To Initial'}
                </span>
                <span className="text-sm font-black font-mono text-emerald-300 block">
                  {formatCurrency(allocationPreview.toInitial, lang)}
                </span>
                <span className="text-xs text-slate-300 block">
                  {allocationPreview.isTargetMet
                    ? isBn
                      ? '✓ পূর্ণ'
                      : '✓ Completed'
                    : isBn
                    ? `বাকি: ${formatCurrency(allocationPreview.remainingAfter, lang)}`
                    : `Remaining: ${formatCurrency(allocationPreview.remainingAfter, lang)}`}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white/10 border border-white/10 space-y-0.5">
                <span className="text-xs text-purple-200 block">
                  {isBn ? '২. অতিরিক্ত ব্যালেন্সে' : '2. To Additional'}
                </span>
                <span className="text-sm font-black font-mono text-purple-300 block">
                  {formatCurrency(allocationPreview.toAdditional, lang)}
                </span>
                <span className="text-xs text-slate-300 block">
                  {isBn ? 'উদ্বৃত্ত তহবিল' : 'Surplus Balance'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white/10 border border-white/10 space-y-0.5">
                <span className="text-xs text-amber-200 block">
                  {isBn ? '৩. মাসিক চাঁদা কর্তন' : '3. Monthly Deducted'}
                </span>
                <span className="text-sm font-black font-mono text-amber-300 block">
                  {formatCurrency(allocationPreview.autoDeductibleMonthly, lang)}
                </span>
                <span className="text-xs text-slate-300 block">
                  {allocationPreview.autoDeductibleMonthly > 0
                    ? isBn
                      ? 'স্বয়ংক্রিয় কর্তন'
                      : 'Auto Settled'
                    : isBn
                    ? 'বকেয়া নেই / প্রযোজ্য নয়'
                    : 'No Deduction'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white/10 border border-white/10 space-y-0.5">
                <span className="text-xs text-cyan-200 block">
                  {isBn ? '৪. অতিরিক্ত অবশিষ্ট' : '4. Net Additional'}
                </span>
                <span className="text-sm font-black font-mono text-cyan-300 block">
                  {formatCurrency(allocationPreview.remainingAdditionalAfterMonthly, lang)}
                </span>
                <span className="text-xs text-slate-300 block">
                  {isBn ? 'কার্যকর ব্যালেন্স' : 'Available Balance'}
                </span>
              </div>
            </div>

            <div className="p-2 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between text-xs font-mono">
              <span className="text-slate-300">
                {isBn ? 'পার্টনারের নতুন মোট জমা দাঁড়াবে:' : 'Updated Partner Total Deposit:'}
              </span>
              <span className="font-black text-amber-300">
                {formatCurrency(allocationPreview.newTotalDeposits, lang)}
              </span>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs font-sans">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'জমার মোট পরিমাণ (টাকা) *' : 'Deposit Amount (BDT) *'}
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={depositAmount || ''}
                  onChange={(e) => setDepositAmount(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-base font-black text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                  placeholder={isBn ? 'যেমন: 5000, 10000 বা 28000' : 'e.g., 5000, 10000, or 28000'}
                  required
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'জমার তারিখ *' : 'Deposit Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={depositDate}
                  onChange={(e) => setDepositDate(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'পেমেন্ট মাধ্যম *' : 'Payment Method *'}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800"
                >
                  <option value="BANK">
                    {isBn ? 'ব্যাংক ডিপোজিট / অনলাইন ট্রান্সফার' : 'Bank Deposit / Online Transfer'}
                  </option>
                  <option value="CASH">{isBn ? 'নগদ প্রাপ্তি' : 'Cash Receipt'}</option>
                  <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                  <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                  <option value="ROCKET">{isBn ? 'রকেট' : 'Rocket'}</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'ট্রানজেকশন আইডি / স্লিপ নম্বর' : 'Transaction ID / Slip No'}
                </label>
                <input
                  type="text"
                  value={trxRef}
                  onChange={(e) => setTrxRef(e.target.value)}
                  placeholder={isBn ? 'যেমন: TRXBANK-99124 বা স্লিপ নং' : 'e.g., TRXBANK-99124'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn
                    ? `রসিদ নম্বর (খালি রাখলে স্বয়ংক্রিয় #${nextAutoReceiptNo})`
                    : `Receipt No (Leave blank for auto #${nextAutoReceiptNo})`}
                </label>
                <input
                  type="text"
                  value={customReceiptNo}
                  onChange={(e) => setCustomReceiptNo(e.target.value)}
                  placeholder={isBn ? `স্বয়ংক্রিয় সিরিয়াল: ${nextAutoReceiptNo}` : `Auto Serial: ${nextAutoReceiptNo}`}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-blue-900"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'উদ্দেশ্য / বিবরণ' : 'Purpose / Description'}
                </label>
                <input
                  type="text"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {isBn ? 'অফিস নোট (ঐচ্ছিক)' : 'Office Note (Optional)'}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isBn ? 'ব্যাংক স্লিপ যাচাইকৃত ও অনুমোদিত' : 'Bank slip verified and approved'}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer transition-colors"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-2 cursor-pointer shadow-md shadow-emerald-700/20 transition-all disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? isBn
                      ? 'প্রক্রিয়াকরণ হচ্ছে...'
                      : 'Processing...'
                    : isBn
                    ? 'জমা পোস্ট ও রসিদ তৈরি করুন'
                    : 'Post Deposit & Issue Receipt'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
