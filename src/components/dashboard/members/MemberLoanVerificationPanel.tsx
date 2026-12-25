import React from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  CreditCard,
  PiggyBank,
  Award,
  Users,
  FileCheck,
  Clock,
  Sparkles,
  UserCheck,
  ArrowUpRight,
} from 'lucide-react';
import { MemberLoanVerificationReport } from '../../../types/member';
import { Language } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import { toBnNumber } from '../../../services/loanCalculator';

interface MemberLoanVerificationPanelProps {
  report: MemberLoanVerificationReport;
  lang?: Language;
  compact?: boolean;
  onJumpToTab?: (tab: 'PERSONAL' | 'ADMISSION' | 'LOANS' | 'SAVINGS' | 'NOMINEE' | 'DOCS') => void;
  onUseRequestedAmount?: (amount: number) => void;
}

export const MemberLoanVerificationPanel: React.FC<MemberLoanVerificationPanelProps> = ({
  report,
  lang = 'bn',
  compact = false,
  onJumpToTab,
  onUseRequestedAmount,
}) => {
  if (!report.found || !report.member) {
    return (
      <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2.5 font-bengali">
        <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
        <span>
          সঠিক সদস্য আইডি বা মোবাইল নম্বর নির্বাচন করুন। সিস্টেমে এই আইডির কোনো সদস্য পাওয়া যায়নি।
        </span>
      </div>
    );
  }

  const m = report.member;

  const gradeBadgeStyle = (() => {
    switch (report.performanceGrade) {
      case 'EXCELLENT':
        return 'bg-emerald-100 text-emerald-900 border-emerald-300';
      case 'GOOD':
        return 'bg-blue-100 text-blue-900 border-blue-300';
      case 'FAIR':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      case 'RISKY':
        return 'bg-rose-100 text-rose-900 border-rose-300';
      default:
        return 'bg-indigo-100 text-indigo-900 border-indigo-300';
    }
  })();

  const scoreRingColor = (() => {
    if (report.performanceGrade === 'RISKY') return 'text-rose-700 bg-rose-50 border-rose-300';
    if (report.performanceGrade === 'FAIR') return 'text-amber-700 bg-amber-50 border-amber-300';
    if (report.performanceGrade === 'EXCELLENT') return 'text-emerald-700 bg-emerald-50 border-emerald-300';
    return 'text-blue-700 bg-blue-50 border-blue-300';
  })();

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5 font-bengali text-xs">
      {/* Top Verification Identity Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center font-extrabold text-slate-700 shadow-2xs">
            {m.photoUrl ? (
              <img src={m.photoUrl} alt={m.fullNameBn} className="w-full h-full object-cover" />
            ) : (
              <span>{m.fullNameBn.slice(0, 1)}</span>
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono font-extrabold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">
                {m.id}
              </span>
              <h4 className="font-extrabold text-slate-900 text-sm truncate">{m.fullNameBn}</h4>
              <span
                className={`px-2 py-0.5 rounded-lg border font-bold text-[11px] ${
                  report.isNewBorrower
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : 'bg-slate-800 text-white border-slate-800'
                }`}
              >
                {report.isNewBorrower
                  ? 'নতুন ঋণ গ্রহীতা'
                  : `পুরাতন গ্রাহক (${toBnNumber(report.previousLoansCount)}টি লোন)`}
              </span>
              {report.kycVerified && (
                <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[11px] inline-flex items-center gap-1">
                  <UserCheck className="w-3 h-3" />
                  KYC যাচাইকৃত
                </span>
              )}
            </div>
            <p className="text-slate-600 font-mono text-[11px]">
              মোবাইল: <strong className="text-slate-800">{m.mobileNumber}</strong> · NID:{' '}
              <strong className="text-slate-800">{m.nidNumber || 'নেই'}</strong> · স্ট্যাটাস:{' '}
              <strong className={m.status === 'ACTIVE' ? 'text-emerald-700' : 'text-rose-700'}>{m.status}</strong>
            </p>
          </div>
        </div>

        {/* Credit Performance Gauge Pill */}
        <div className={`px-3 py-2 rounded-xl border flex items-center gap-2.5 shrink-0 ${scoreRingColor}`}>
          <Award className="w-5 h-5 shrink-0" />
          <div>
            <div className="text-[11px] font-bold opacity-80">ক্রেডিট স্কোর ও পারফরম্যান্স</div>
            <div className="font-extrabold text-xs flex items-center gap-1.5">
              <span className="font-mono text-sm">{toBnNumber(report.creditScore)}/১০০</span>
              <span>·</span>
              <span>{report.performanceGrade === 'NEW_BORROWER' ? 'নতুন লোন' : report.performanceLabelBn.split('(')[0].trim()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Requested Loan Banner (if requested or not) */}
      <div
        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
          report.latestRequestedAmount > 0
            ? 'bg-blue-50/90 border-blue-200 text-blue-950'
            : 'bg-white border-slate-200 text-slate-700'
        }`}
      >
        <div className="flex items-start gap-2">
          <Sparkles className={`w-4 h-4 shrink-0 mt-0.5 ${report.latestRequestedAmount > 0 ? 'text-blue-700' : 'text-slate-500'}`} />
          <div>
            <span className="font-bold block">
              {report.latestRequestedAmount > 0
                ? `গ্রাহকের চাহিদাকৃত লোন: ${formatCurrency(report.latestRequestedAmount, lang)}`
                : 'গ্রাহক ভর্তির সময় বা পোর্টালে লোন চাননি'}
            </span>
            <span className="text-[11px] opacity-85 block">
              {report.pendingLoanRequests.length > 0
                ? `পোর্টাল থেকে ${toBnNumber(report.pendingLoanRequests.length)}টি লোন আবেদন অপেক্ষমান আছে।`
                : report.requestedInitialLoanAmount > 0
                ? 'সদস্য নিবন্ধনের সময় এই লোনের চাহিদা উল্লেখ করা হয়েছিল।'
                : 'সমিতি অফিস চাইলে সদস্যের সঞ্চয় ও প্রোফাইল যাচাই করে এখনই সরাসরি নতুন লোন প্রদান করতে পারবেন।'}
            </span>
          </div>
        </div>

        {report.latestRequestedAmount > 0 && onUseRequestedAmount && (
          <button
            type="button"
            onClick={() => onUseRequestedAmount(report.latestRequestedAmount)}
            className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold text-[11px] shrink-0 cursor-pointer"
          >
            চাহিদাকৃত অঙ্ক বসান ({formatCurrency(report.latestRequestedAmount, lang)})
          </button>
        )}
      </div>

      {/* 4 Core Underwriting Pillars */}
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-3`}>
        {/* 1. Previous Dues Check */}
        <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>১. আগের হিসাব ও বকেয়া</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                report.totalPreviousDueAmount === 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {report.totalPreviousDueAmount === 0 ? 'বকেয়া নেই' : `বকেয়া ৳${report.totalPreviousDueAmount.toLocaleString()}`}
            </span>
          </div>
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">ভর্তি ফি:</span>
              <span className={`font-mono font-bold ${report.admissionDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {report.admissionDue > 0 ? `বাকি ৳${report.admissionDue}` : `পরিশোধিত (৳${report.admissionPaid})`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">ইনস্যুরেন্স:</span>
              <span className={`font-mono font-bold ${report.insuranceDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {report.insuranceDue > 0 ? `বাকি ৳${report.insuranceDue}` : `পরিশোধিত (৳${report.insurancePaid})`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">প্রাথমিক সঞ্চয়:</span>
              <span className={`font-mono font-bold ${report.initialSavingsDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {report.initialSavingsDue > 0 ? `বাকি ৳${report.initialSavingsDue}` : `জমা (৳${report.initialSavingsPaid})`}
              </span>
            </div>
            {report.overdueInstallmentDueAmount > 0 && (
              <div className="flex justify-between text-rose-700 font-bold pt-0.5 border-t border-rose-100">
                <span>বকেয়া কিস্তি ({toBnNumber(report.overdueInstallmentsCount)}টি):</span>
                <span className="font-mono">৳{report.overdueInstallmentDueAmount.toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>

        {/* 2. Previous Loan History & Performance */}
        <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-blue-700" />
              <span>২. পূর্ববর্তী লোন ও পারফরম্যান্স</span>
            </span>
            <span className={`px-1.5 py-0.5 rounded border font-bold text-[10px] ${gradeBadgeStyle}`}>
              {report.isNewBorrower ? 'নতুন লোন' : `${toBnNumber(report.onTimeRepaymentPercent)}% পরিশোধ`}
            </span>
          </div>
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">মোট গৃহীত লোন:</span>
              <span className="font-mono font-bold text-slate-900">
                {report.isNewBorrower ? '০টি (প্রথমবার)' : `${toBnNumber(report.previousLoansCount)}টি (${toBnNumber(report.completedLoansCount)} পরিশোধিত)`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">চলমান লোন বকেয়া:</span>
              <span className={`font-mono font-bold ${report.currentOutstandingTotal > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                {formatCurrency(report.currentOutstandingTotal, lang)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">মোট পরিশোধিত (আসল+মুনাফা):</span>
              <span className="font-mono font-bold text-emerald-800">
                {formatCurrency(report.totalPrincipalRepaid + report.totalProfitRepaid, lang)}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 pt-0.5 border-t border-slate-100 leading-snug">
              {report.performanceSummaryBn}
            </div>
          </div>
        </div>

        {/* 3. Savings & Net Financial Position */}
        <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
              <PiggyBank className="w-3.5 h-3.5 text-emerald-700" />
              <span>৩. সঞ্চয় ও আর্থিক অবস্থান</span>
            </span>
          </div>
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">মোট সঞ্চয় জমা:</span>
              <span className="font-mono font-bold text-emerald-800">
                {formatCurrency(report.totalSavingsDeposited, lang)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">চলমান সঞ্চয় স্থিতি:</span>
              <span className="font-mono font-extrabold text-slate-900">
                {formatCurrency(report.currentSavingsBalance, lang)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">নেট অবস্থান (সঞ্চয়-বকেয়া):</span>
              <span className={`font-mono font-bold ${report.netFinancialPosition >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                {formatCurrency(report.netFinancialPosition, lang)}
              </span>
            </div>
            <div className="flex justify-between pt-0.5 border-t border-slate-100">
              <span className="text-slate-500">প্রস্তাবিত লোন সীমা:</span>
              <span className="font-mono font-bold text-blue-800">
                {formatCurrency(report.suggestedMaxLoanLimit, lang)}
              </span>
            </div>
          </div>
        </div>

        {/* 4. KYC, Nominee & Guarantor Checklist */}
        <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
              <FileCheck className="w-3.5 h-3.5 text-purple-700" />
              <span>৪. KYC ও গ্যারান্টি যাচাই</span>
            </span>
            <span className="font-mono font-bold text-[11px] text-blue-700">
              {toBnNumber(report.kycCompletionPercent)}%
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {[
              { ok: report.hasPhoto, label: 'ছবি' },
              { ok: report.hasNidNumber && report.hasNidFront, label: 'NID কপি' },
              { ok: report.hasNominee, label: 'নমিনী' },
              { ok: report.hasGuarantor, label: 'জামিনদার' },
              { ok: report.hasAgreement, label: 'চুক্তিপত্র' },
              { ok: report.hasMobile, label: 'মোবাইল' },
            ].map((item) => (
              <div
                key={item.label}
                className={`px-2 py-1 rounded-lg border flex items-center gap-1 font-semibold ${
                  item.ok
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50/70 border-rose-200 text-rose-800'
                }`}
              >
                {item.ok ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-3 h-3 text-rose-600 shrink-0" />
                )}
                <span className="truncate">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Blockers / Warnings Summary */}
      {report.blockers.length > 0 ? (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold flex items-center gap-1.5 text-rose-800">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>বিতরণ পূর্ব শর্ত অপূর্ণ (অ্যাক্টিভ/বিতরণের আগে সমাধান প্রয়োজন):</span>
            </div>
            {onJumpToTab && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(report.admissionDue > 0 || report.insuranceDue > 0 || report.initialSavingsDue > 0) && (
                  <button
                    type="button"
                    onClick={() => onJumpToTab('ADMISSION')}
                    className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-bold text-[11px] hover:bg-rose-100 cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>ফি ও সঞ্চয় পূরণ</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {(!report.hasNominee || !report.hasGuarantor) && (
                  <button
                    type="button"
                    onClick={() => onJumpToTab('NOMINEE')}
                    className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-bold text-[11px] hover:bg-rose-100 cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>নমিনী ও জামিনদার যোগ করুন</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px] font-semibold">
            {report.blockers.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2 font-bold">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>সদস্য আইডি যাচাই সফল: ভর্তি ফি, ইনস্যুরেন্স, সঞ্চয়, নমিনী ও জামিনদার সম্পূর্ণ প্রস্তুত।</span>
        </div>
      )}

      {report.warnings.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-amber-800">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>সতর্কবার্তা ও পর্যালোচনা:</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
            {report.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
