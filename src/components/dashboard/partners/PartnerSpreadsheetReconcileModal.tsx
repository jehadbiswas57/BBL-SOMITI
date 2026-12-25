import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Language } from '../../../types/dashboard';
import { formatCurrency, formatNumber } from '../../../utils/formatters';
import { ModalPortal } from '../../common/ModalPortal';
import {
  applySpreadsheetReconcile,
  buildSpreadsheetReconcilePreview,
} from '../../../utils/partnerSpreadsheetReconcile';
import { getLedgerProtectionStatus } from '../../../utils/ledgerProtectionGuard';
import { cloudSyncService } from '../../../services/cloudSyncService';

interface PartnerSpreadsheetReconcileModalProps {
  lang: Language;
  onClose: () => void;
  onCompleted: (message: string) => void;
}

export const PartnerSpreadsheetReconcileModal: React.FC<PartnerSpreadsheetReconcileModalProps> = ({
  lang,
  onClose,
  onCompleted,
}) => {
  const isBn = lang === 'bn';
  const [applying, setApplying] = useState(false);
  const [restoringPair, setRestoringPair] = useState(false);
  const [restoringSajalHafijul, setRestoringSajalHafijul] = useState(false);
  const [resettingPair, setResettingPair] = useState(false);
  const [confirmPairReset, setConfirmPairReset] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const preview = useMemo(() => buildSpreadsheetReconcilePreview(), []);
  const protectionStatus = useMemo(() => getLedgerProtectionStatus(), []);

  const handleRestoreSajalHafijul = async () => {
    if (restoringSajalHafijul) return;
    setRestoringSajalHafijul(true);
    setErrorMsg(null);
    try {
      const res = await cloudSyncService.restoreSajalAndHafijulToCloud({
        persistMigrationFlag: true,
      });
      if (res.success) {
        onCompleted(res.message);
        onClose();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isBn
            ? 'সজল ও হাফিজুলের হিসাব পুনরুদ্ধার করতে সমস্যা হয়েছে।'
            : 'Failed to restore Sajal & Hafijul records.')
      );
    } finally {
      setRestoringSajalHafijul(false);
    }
  };

  const handleRestoreJihadAlamin = async () => {
    if (restoringPair) return;
    setRestoringPair(true);
    setErrorMsg(null);
    try {
      const res = await cloudSyncService.restoreJihadAndAlaminToCloud();
      if (res.success) {
        onCompleted(res.message);
        onClose();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isBn
            ? 'জিহাদ হাসান ও আলামিনের হিসাব পুনরুদ্ধার করতে সমস্যা হয়েছে।'
            : 'Failed to restore Jihad Hossain & MD Alamin records.')
      );
    } finally {
      setRestoringPair(false);
    }
  };

  const handleResetSajalHafijul = async () => {
    if (!confirmPairReset || resettingPair) return;
    setResettingPair(true);
    setErrorMsg(null);
    try {
      const res = await cloudSyncService.executeSajalHafijulFullServerReset();
      if (res.success) {
        onCompleted(res.message);
        onClose();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isBn
            ? 'সজল ও হাফিজুলের হিসাব মুছতে সমস্যা হয়েছে।'
            : 'Failed to reset Sajal & Hafijul records.')
      );
    } finally {
      setResettingPair(false);
    }
  };

  const handleApply = async () => {
    if (!confirmed || applying) return;
    setApplying(true);
    setErrorMsg(null);
    try {
      const res = await applySpreadsheetReconcile(
        isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
      );
      if (res.success) {
        onCompleted(res.message);
        onClose();
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isBn
            ? 'সমন্বয় করার সময় ত্রুটি ঘটেছে। আবার চেষ্টা করুন।'
            : 'An error occurred while applying reconciliation.')
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[95] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
        <div className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#064e3b] via-[#047857] to-[#065f46] px-5 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5 text-emerald-100" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold leading-tight">
                  {isBn
                    ? 'স্প্রেডশিট ডিপোজিট অডিট ও রসিদ সংশোধন'
                    : 'Spreadsheet Deposit Audit & Receipt Reconciliation'}
                </h3>
                <p className="text-[11px] sm:text-xs text-emerald-100/90 mt-0.5">
                  {isBn
                    ? 'সব ৮ জন পার্টনার (P01–P08) · ২৫টি জমা (৳১,৬২,৩৯০) · ৪টি ফাঁকা + ২১টি রসিদ'
                    : 'All 8 partners (P01–P08) · 25 deposits (৳162,390) · 4 blank + 21 receipts'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs">
            {/* Summary Comparison Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <span className="text-[11px] font-bold text-slate-500 block">
                  {isBn ? 'বর্তমান অ্যাপের মোট জমা' : 'Current App Deposits'}
                </span>
                <span className="text-lg font-black text-slate-900 font-mono mt-0.5 block">
                  {formatCurrency(preview.currentTotalDeposits, lang)}
                </span>
                <span className="text-[11px] text-slate-600">
                  {isBn
                    ? `${formatNumber(preview.currentDepositCount, lang)}টি ডিপোজিট`
                    : `${formatNumber(preview.currentDepositCount, lang)} deposits`}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="text-[11px] font-bold text-emerald-700 block">
                  {isBn ? 'যাচাইকৃত স্প্রেডশিট হিসাব' : 'Verified Spreadsheet Total'}
                </span>
                <span className="text-lg font-black text-emerald-900 font-mono mt-0.5 block">
                  {formatCurrency(preview.expectedTotalDeposits, lang)}
                </span>
                <span className="text-[11px] text-emerald-700">
                  {isBn
                    ? '২৫টি জমা (৪টি ফাঁকা + ২১টি রসিদ, P01–P08)'
                    : '25 deposits (4 blank + 21 receipts, P01–P08)'}
                </span>
              </div>

              <div
                className={`p-3.5 rounded-2xl border ${
                  preview.totalDiff === 0 && !preview.hasIssues
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <span
                  className={`text-[11px] font-bold block ${
                    preview.totalDiff === 0 && !preview.hasIssues
                      ? 'text-emerald-700'
                      : 'text-amber-800'
                  }`}
                >
                  {isBn ? 'পার্থক্য ও অবস্থা' : 'Difference & Status'}
                </span>
                <span
                  className={`text-lg font-black font-mono mt-0.5 block ${
                    preview.totalDiff === 0 && !preview.hasIssues
                      ? 'text-emerald-900'
                      : 'text-amber-900'
                  }`}
                >
                  {preview.totalDiff > 0 ? '+' : ''}
                  {formatCurrency(preview.totalDiff, lang)}
                </span>
                <span className="text-[11px] font-bold text-slate-700">
                  {preview.hasIssues
                    ? isBn
                      ? `অতিরিক্ত/ডুপ্লিকেট: ${formatNumber(preview.extraOrDuplicateInvestments.length, lang)}টি · ক্রস-রসিদ: ${formatNumber(preview.crossAssignedReceipts.length, lang)}টি`
                      : `Extras/Duplicates: ${preview.extraOrDuplicateInvestments.length} · Cross-assigned: ${preview.crossAssignedReceipts.length}`
                    : isBn
                    ? 'সম্পূর্ণ ১০০% মিল আছে'
                    : '100% matched'}
                </span>
              </div>
            </div>

            {/* Hard Ledger Protection Lock Banner */}
            <div className="p-3.5 rounded-2xl bg-emerald-950 text-emerald-50 border border-emerald-700 flex items-start gap-2.5 shadow-xs">
              <div className="w-8 h-8 rounded-xl bg-emerald-800/80 border border-emerald-600/60 flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4 text-emerald-200" />
              </div>
              <div className="leading-relaxed">
                <div className="font-extrabold text-white">
                  {isBn
                    ? `হার্ড লেনদেন সুরক্ষা লক সক্রিয় — কোনো লেনদেন অটোমেটিক ডিলিট হবে না (${formatNumber(protectionStatus.protectedCollectionCount, lang)}টি কালেকশন সুরক্ষিত)`
                    : `Hard Ledger Protection Lock Active — Zero Auto-Delete (${protectionStatus.protectedCollectionCount} collections locked)`}
                </div>
                <p className="text-[11px] text-emerald-200/95 mt-0.5">
                  {isBn
                    ? 'সকল পুরোনো অটো-পার্জ, অটো-ওয়াইপ ও স্টার্টআপ ডিলিট স্ক্রিপ্ট স্থায়ীভাবে বন্ধ করা হয়েছে। অ্যাডমিন নিজে নিশ্চিত করে ডিলিট না করা পর্যন্ত কোনো জমা, রসিদ, ঋণ বা লেনদেন কখনো মুছে যাবে না।'
                    : 'All legacy auto-purge, wipe, and startup deletion routines are permanently disabled. No deposit, receipt, loan, or ledger entry can be removed without explicit Admin action.'}
                </p>
              </div>
            </div>

            {/* Key Guarantees Notice */}
            <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>{isBn ? 'নিরাপদ সংশোধন নীতি:' : 'Safe Reconciliation Rules:'}</strong>{' '}
                {isBn
                  ? 'সব ৮ জন পার্টনারের (P01–P08) ৪টি প্রারম্ভিক জমা রসিদবিহীন (ফাঁকা) রাখা হবে এবং ২১টি রসিদ নম্বর (০১–২১) নিজ নিজ পার্টনারের আইডিতেই লক থাকবে — মোট ২৫টি জমা = ৳১,৬২,৩৯০।'
                  : 'All 8 partners (P01–P08) keep their 4 blank opening deposits and 21 receipts (01–21) locked to their own partner IDs — 25 total deposits = ৳162,390.'}
              </div>
            </div>

            {/* Safe Recovery Card for Sajal & Hafijul */}
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-emerald-950">
                <div className="font-extrabold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {isBn
                      ? 'সজল ও হাফিজুলের লেনদেন পুনরুদ্ধার (যাচাইকৃত স্প্রেডশিট অনুযায়ী)'
                      : 'Restore Sajal & Hafijul Transactions (Verified Spreadsheet)'}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-900 leading-relaxed">
                  {isBn
                    ? 'কোনো ডুপ্লিকেট বা অন্য পার্টনারের হিসাব নষ্ট না করেই হাফিজুল রহমান (৳৪৫,৪৮০ — ৫টি জমা: ২৮,০০০ + ৭,৪৮০ + ৫,০০০ + ২,৫০০ + ২,৫০০) ও সজলের (৳১৪,৬৪০ — ৩টি জমা: ৪,৮১০ + ৩,২৪০ + ৬,৫৯০) সকল জমা ও রসিদ ক্লাউডে ফিরিয়ে আনুন।'
                    : 'Additively restore all missing deposits and receipts for Hafijul Rahmane (৳45,480 — 5 deposits) and sojol (৳14,640 — 3 deposits) to Cloud Firestore without duplicates or touching any other partner.'}
                </p>
              </div>
              <button
                type="button"
                disabled={restoringSajalHafijul}
                onClick={handleRestoreSajalHafijul}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 disabled:cursor-not-allowed text-white font-bold text-xs whitespace-nowrap cursor-pointer shrink-0 shadow-xs flex items-center gap-1.5"
              >
                {restoringSajalHafijul ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {restoringSajalHafijul
                    ? isBn
                      ? 'পুনরুদ্ধার হচ্ছে...'
                      : 'Restoring...'
                    : isBn
                    ? 'সজল ও হাফিজুল ফিরিয়ে আনুন'
                    : 'Restore Sajal & Hafijul'}
                </span>
              </button>
            </div>

            {/* Safe Recovery Card for Jihad Hossain & MD Alamin */}
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-emerald-950">
                <div className="font-extrabold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {isBn
                      ? 'জিহাদ হাসান ও আলামিনের হিসাব পুনরুদ্ধার (অটো-পার্জ স্থায়ীভাবে বন্ধ)'
                      : 'Restore Jihad Hossain & MD Alamin Deposits (Auto-Purge Disabled)'}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-900 leading-relaxed">
                  {isBn
                    ? 'পুরোনো অটো-পার্জ ত্রুটিটি স্থায়ীভাবে বন্ধ করা হয়েছে। কোনো ডুপ্লিকেট না করেই জিহাদ হাসান (৳২৮,০২০ — ৩টি জমা) ও আলামিনের (৳২০,০১০ — ৪টি জমা) হারানো জমা ও রসিদ ক্লাউডে ফিরিয়ে আনুন।'
                    : 'The legacy silent auto-purge bug has been permanently disabled. Safely restore missing deposits and receipts for Jihad Hossain (৳28,020 — 3 deposits) and MD Alamin (৳20,010 — 4 deposits) without duplicates.'}
                </p>
              </div>
              <button
                type="button"
                disabled={restoringPair}
                onClick={handleRestoreJihadAlamin}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-300 disabled:cursor-not-allowed text-white font-bold text-xs whitespace-nowrap cursor-pointer shrink-0 shadow-xs flex items-center gap-1.5"
              >
                {restoringPair ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {restoringPair
                    ? isBn
                      ? 'পুনরুদ্ধার হচ্ছে...'
                      : 'Restoring...'
                    : isBn
                    ? 'এখনই ফিরিয়ে আনুন'
                    : 'Restore Both Now'}
                </span>
              </button>
            </div>

            {/* Fresh Reset Card for Sajal & Hafijul */}
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-rose-900">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>
                    {isBn
                      ? 'সজল ও হাফিজুলের সকল টাকার হিসাব ও রসিদ ফ্রেশ রিসেট'
                      : 'Fresh Reset: Sajal & Hafijul Financial Ledger & Receipts'}
                  </span>
                </div>
                <p className="text-[11px] text-rose-800 leading-relaxed">
                  {isBn
                    ? 'ওদের প্রোফাইল ও লগইন আইডি অক্ষত রেখেই আগের সব জমা, লেনদেন ও রসিদ নম্বর মুছে মুক্ত করা হবে — যাতে একই বা নতুন রসিদ নম্বর ও একই টাকা দিয়েও নতুন করে এন্ট্রি করতে পারেন।'
                    : 'Keeps both partner profiles/logins intact while wiping all prior deposits, ledger entries, and freeing old receipt numbers for immediate reuse.'}
                </p>
                <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmPairReset}
                    onChange={(e) => setConfirmPairReset(e.target.checked)}
                    className="w-3.5 h-3.5 accent-rose-700 cursor-pointer"
                  />
                  <span className="text-[11px] font-bold text-rose-900">
                    {isBn
                      ? 'হ্যাঁ, সজল ও হাফিজুলের আগের সকল টাকার হিসাব মুছে রসিদ নম্বর মুক্ত করুন'
                      : 'Yes, wipe prior financial records and free receipt numbers for Sajal & Hafijul'}
                  </span>
                </label>
              </div>
              <button
                type="button"
                disabled={!confirmPairReset || resettingPair}
                onClick={handleResetSajalHafijul}
                className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:bg-rose-300 disabled:cursor-not-allowed text-white font-bold text-xs whitespace-nowrap cursor-pointer shrink-0 shadow-xs"
              >
                {resettingPair
                  ? isBn
                    ? 'মুছা হচ্ছে...'
                    : 'Clearing...'
                  : isBn
                  ? 'এখনই রিসেট করুন'
                  : 'Reset Both Now'}
              </button>
            </div>

            {/* Alerts for Unmatched / Cross-assigned / Extra rows */}
            {preview.unmatchedTargetCodes.length > 0 && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {isBn
                    ? `অ্যাপে এই পার্টনারগুলো খুঁজে পাওয়া যায়নি: ${preview.unmatchedTargetCodes.join(', ')}। সমন্বয় করার আগে পার্টনার তালিকা যাচাই করুন।`
                    : `Missing partners in app: ${preview.unmatchedTargetCodes.join(', ')}. Please verify partner directory before applying.`}
                </span>
              </div>
            )}

            {preview.extraOrDuplicateInvestments.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5">
                <div className="font-bold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  <span>
                    {isBn
                      ? `সমন্বয়ে যে অতিরিক্ত/ডুপ্লিকেট এন্ট্রিগুলো মুছে ফেলা হবে (${formatNumber(preview.extraOrDuplicateInvestments.length, lang)}টি):`
                      : `Extra / duplicate entries to be removed (${preview.extraOrDuplicateInvestments.length}):`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {preview.extraOrDuplicateInvestments.map((inv) => (
                    <span
                      key={inv.id}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-950 font-mono text-[11px]"
                    >
                      {inv.partnerName} · {inv.date} · {formatCurrency(inv.amount, lang)}{' '}
                      {inv.generatedReceiptNumber ? `(#${inv.generatedReceiptNumber})` : isBn ? '(রসিদবিহীন)' : '(blank)'}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {preview.crossAssignedReceipts.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-1.5">
                <div className="font-bold text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-700" />
                  <span>
                    {isBn
                      ? `অন্য পার্টনারের আইডিতে ঢুকে যাওয়া রসিদ শনাক্ত হয়েছে (${formatNumber(preview.crossAssignedReceipts.length, lang)}টি):`
                      : `Cross-assigned receipts detected (${preview.crossAssignedReceipts.length}):`}
                  </span>
                </div>
                <ul className="space-y-1 text-[11px] text-rose-900 font-mono">
                  {preview.crossAssignedReceipts.map((c, idx) => (
                    <li key={`${c.receiptNumber}-${idx}`}>
                      #{c.receiptNumber} ({formatCurrency(c.amount, lang)}): {c.currentOwnerName} →{' '}
                      <strong>
                        {c.expectedOwnerName} ({c.expectedOwnerCode})
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Side-by-Side Table */}
            <div className="rounded-2xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-[11px] uppercase">
                    <th className="py-2.5 px-3 font-bold">{isBn ? 'কোড' : 'Code'}</th>
                    <th className="py-2.5 px-3 font-bold">{isBn ? 'পার্টনারের নাম' : 'Partner Name'}</th>
                    <th className="py-2.5 px-3 font-bold">{isBn ? 'রসিদ নম্বরসমূহ' : 'Receipts'}</th>
                    <th className="py-2.5 px-3 font-bold text-right">{isBn ? 'বর্তমান অ্যাপ' : 'Current App'}</th>
                    <th className="py-2.5 px-3 font-bold text-right">{isBn ? 'স্প্রেডশিট হিসাব' : 'Spreadsheet'}</th>
                    <th className="py-2.5 px-3 font-bold text-right">{isBn ? 'পার্থক্য' : 'Diff'}</th>
                    <th className="py-2.5 px-3 font-bold text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.partnerRows.map((row) => (
                    <tr
                      key={row.targetCode}
                      className={row.isExactMatch ? 'bg-white' : 'bg-amber-50/40'}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-emerald-800">
                        {row.matchedPartner?.partnerCode || row.targetCode}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">
                          {row.matchedPartner?.partnerName || row.spreadsheetName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {row.spreadsheetName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        {row.receiptList.join(', ')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <div className="font-bold text-slate-900">
                          {formatCurrency(row.currentTotal, lang)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {isBn ? `${formatNumber(row.currentCount, lang)}টি জমা` : `${row.currentCount} deposits`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <div className="font-bold text-emerald-800">
                          {formatCurrency(row.expectedTotal, lang)}
                        </div>
                        <div className="text-[10px] text-emerald-700">
                          {isBn ? `${formatNumber(row.expectedCount, lang)}টি জমা` : `${row.expectedCount} deposits`}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold ${
                          row.diffAmount === 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {row.diffAmount > 0 ? '+' : ''}
                        {formatCurrency(row.diffAmount, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {row.isExactMatch ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            {isBn ? 'মিল আছে' : 'Matched'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            {isBn ? 'সমন্বয় প্রয়োজন' : 'Needs Fix'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                {errorMsg}
              </div>
            )}

            {/* Confirmation Checkbox */}
            {preview.unmatchedTargetCodes.length === 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-700 cursor-pointer"
                />
                <span className="text-slate-700 leading-relaxed">
                  {isBn
                    ? 'আমি উপরের হিসাবটি যাচাই করেছি। সব ৮ জন পার্টনারের (P01–P08) ২৫টি জমা (৳১,৬২,৩৯০) সমন্বয় করে ক্লাউডে সিঙ্ক করতে সম্মত আছি।'
                    : 'I have reviewed the comparison above and confirm aligning all 8 partners (P01–P08) to 25 deposits (৳162,390) and syncing to the cloud.'}
                </span>
              </label>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={applying}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              {isBn ? 'বন্ধ করুন' : 'Close'}
            </button>
            <button
              type="button"
              disabled={!confirmed || applying || preview.unmatchedTargetCodes.length > 0}
              onClick={handleApply}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              {applying ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {applying
                  ? isBn
                    ? 'সমন্বয় ও সিঙ্ক হচ্ছে...'
                    : 'Reconciling & Syncing...'
                  : isBn
                  ? 'নিশ্চিত করে সমন্বয় ও ক্লাউড সিঙ্ক করুন'
                  : 'Confirm, Reconcile & Sync Cloud'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
