import React from 'react';
import { MemberLoan } from '../../types/member';
import { Language } from '../../types';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { X, CreditCard, Calendar, Shield } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { SegmentedProgressBar } from '../common/SegmentedProgressBar';

interface LoanDetailReadOnlyModalProps {
  loan: MemberLoan;
  lang: Language;
  onClose: () => void;
}

export const LoanDetailReadOnlyModal: React.FC<LoanDetailReadOnlyModalProps> = ({
  loan,
  lang,
  onClose,
}) => {
  const isBn = lang === 'bn';
  const approved = Number(loan.approvedAmount || loan.requestedAmount || 0);
  const payable =
    Number(loan.totalPayableAmount) > 0
      ? Number(loan.totalPayableAmount)
      : approved + (Number(loan.totalProfitAmount) || 0);
  const paidTotal = (Number(loan.totalPrincipalRepaid) || 0) + (Number(loan.totalProfitRepaid) || 0);
  const remainingTotal =
    typeof loan.outstandingTotal === 'number'
      ? Math.max(0, loan.outstandingTotal)
      : Math.max(0, payable - paidTotal);
  const totalInst = loan.totalInstallments || loan.installmentCount || loan.schedule?.length || 0;
  const paidInst = loan.installmentsPaidCount || 0;
  const progressPct = totalInst > 0 ? Math.min(100, Math.round((paidInst / totalInst) * 100)) : 0;

  return (
    <ModalPortal>
      <div className={`fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn ${isBn ? 'font-bengali' : ''}`}>
        <div className="bg-[#f1faf5] rounded-2xl sm:rounded-3xl max-w-3xl w-full shadow-2xl border border-[#cde6d8] max-h-[93dvh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white px-4 sm:px-7 py-4 sm:py-5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-white/15 text-[#a7f3cd] rounded-xl border border-white/20 shrink-0">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm sm:text-base text-white truncate">
                  {isBn ? 'সদস্য ঋণ খতিয়ান ও কিস্তি সূচি' : 'Member Loan Ledger & Schedule'}
                </h3>
                <p className="text-xs text-emerald-100/85 font-mono truncate">
                  {isBn ? 'ঋণ আইডি:' : 'Loan ID:'}{' '}
                  <span className="text-[#a7f3cd] font-bold">{loan.id}</span> ·{' '}
                  {isBn ? 'সদস্য:' : 'Member:'}{' '}
                  <span className={`text-white font-bold ${isBn ? 'font-bengali' : ''}`}>{loan.memberName}</span> ({loan.memberId})
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-white/80 hover:text-white rounded-xl bg-white/10 hover:bg-white/20 transition-colors cursor-pointer shrink-0"
              aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
            {/* Loan Financial Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="p-3.5 bg-white rounded-2xl border border-[#dceee4]">
                <span className="text-[11px] text-[#4a6f5d] block">
                  {isBn ? 'লোন নিয়েছে (আসল)' : 'Approved Principal'}
                </span>
                <span className="text-base font-black font-mono text-[#043b27] tabular-nums">
                  {formatCurrency(approved, lang)}
                </span>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-[#dceee4]">
                <span className="text-[11px] text-[#4a6f5d] block">
                  {isBn ? 'মোট পরিশোধ করবে' : 'Total Payable'}
                </span>
                <span className="text-base font-black font-mono text-[#043b27] tabular-nums">
                  {formatCurrency(payable, lang)}
                </span>
              </div>

              <div className="p-3.5 bg-[#e9f5ef] rounded-2xl border border-[#b7dfca]">
                <span className="text-[11px] text-[#064e34] font-bold block">
                  {isBn ? 'কিস্তি জমা দিয়েছে' : 'Total Repaid'}
                </span>
                <span className="text-base font-black font-mono text-[#064e34] tabular-nums">
                  {formatCurrency(paidTotal, lang)}
                </span>
              </div>

              <div className="p-3.5 bg-rose-50/80 rounded-2xl border border-rose-200">
                <span className="text-[11px] text-rose-800 font-bold block">
                  {isBn ? 'এখনো বাকি আছে' : 'Remaining Balance'}
                </span>
                <span className="text-base font-black font-mono text-rose-800 tabular-nums">
                  {formatCurrency(remainingTotal, lang)}
                </span>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-[#dceee4] col-span-2 sm:col-span-1">
                <span className="text-[11px] text-[#4a6f5d] block">
                  {isBn ? 'প্রদত্ত কিস্তি' : 'Installments Paid'}
                </span>
                <span className="text-base font-black font-mono text-[#064e34] tabular-nums">
                  {formatNumber(paidInst, lang)} / {formatNumber(totalInst, lang)} {isBn ? 'টি' : ''}
                </span>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-[#dceee4] space-y-2">
              <SegmentedProgressBar percent={progressPct} segments={3} />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#4a6f5d]">
                <span>
                  {isBn ? 'আসল আদায়:' : 'Principal Paid:'} {formatCurrency(loan.totalPrincipalRepaid || 0, lang)} ·{' '}
                  {isBn ? 'মুনাফা আদায়:' : 'Profit Paid:'} {formatCurrency(loan.totalProfitRepaid || 0, lang)}
                </span>
                <span className="font-bold text-[#064e34]">
                  {formatNumber(progressPct, lang)}% {isBn ? 'পরিশোধিত' : 'Repaid'}
                </span>
              </div>
            </div>

            {/* Installment Schedule */}
            <div className="p-4 bg-white rounded-3xl border border-[#dceee4] space-y-3">
              <h4 className="font-extrabold text-xs text-[#043b27] flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#0b6847]" />
                <span>{isBn ? 'কিস্তি পরিশোধের বিস্তারিত সময়সূচি' : 'Detailed Installment Schedule'}</span>
              </h4>

              {!loan.schedule || loan.schedule.length === 0 ? (
                <div className="p-4 bg-[#f7fcf9] rounded-2xl text-center text-xs text-[#5d806f]">
                  {isBn ? 'কিস্তি সূচি তৈরি করা হয়নি।' : 'Installment schedule has not been generated.'}
                </div>
              ) : (
                <div className="border border-[#dceee4] rounded-2xl overflow-auto text-xs max-h-64">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#e9f5ef] text-[#063a28] font-bold sticky top-0">
                      <tr>
                        <th className="py-2 px-3">{isBn ? 'কিস্তি নং' : 'Installment'}</th>
                        <th className="py-2 px-3">{isBn ? 'নির্ধারিত তারিখ' : 'Due Date'}</th>
                        <th className="py-2 px-3 text-right">{isBn ? 'কিস্তির পরিমাণ' : 'Amount'}</th>
                        <th className="py-2 px-3 text-right">{isBn ? 'আসল + মুনাফা' : 'Principal + Profit'}</th>
                        <th className="py-2 px-3 text-center">{isBn ? 'পরিশোধের অবস্থা' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef7f2] font-mono tabular-nums">
                      {loan.schedule.map((inst) => (
                        <tr key={inst.installmentNumber} className="hover:bg-[#f7fcf9]">
                          <td className="py-2 px-3 font-bold text-[#043b27]">
                            {isBn
                              ? inst.label || `#${formatNumber(inst.installmentNumber, lang)}`
                              : `#${inst.installmentNumber}`}
                          </td>
                          <td className="py-2 px-3 text-[#285440]">{inst.dueDate}</td>
                          <td className="py-2 px-3 text-right font-bold text-[#043b27]">
                            {formatCurrency(inst.totalAmount, lang)}
                          </td>
                          <td className="py-2 px-3 text-right text-xs text-[#4a6f5d]">
                            {formatCurrency(inst.principalAmount, lang)} + {formatCurrency(inst.profitAmount, lang)}
                          </td>
                          <td className={`py-2 px-3 text-center ${isBn ? 'font-bengali' : ''}`}>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                inst.status === 'PAID'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : inst.status === 'OVERDUE'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {inst.status === 'PAID'
                                ? isBn ? 'পরিশোধিত' : 'Paid'
                                : inst.status === 'OVERDUE'
                                ? isBn ? 'খেলাপি' : 'Overdue'
                                : isBn ? 'প্রদেয়' : 'Due'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Read-only reminder */}
            <div className="p-3 bg-[#e9f5ef] rounded-2xl border border-[#cde6d8] text-xs text-[#064e34] flex items-center gap-2">
              <Shield className="w-4 h-4 shrink-0 text-[#0b6847]" />
              <span>
                {isBn
                  ? 'ঋণ বিতরণ ও আদায় সংক্রান্ত সকল কার্যাবলী সমিতি পরিচালনা পর্ষদ ও অনুমোদিত ক্রেডিট অফিসার দ্বারা পরিচালিত। অংশীদারদের জন্য এটি নিরীক্ষা ও স্বচ্ছতা প্রদর্শন মাত্র।'
                  : 'All loan disbursement and collection activities are managed by the society committee and authorized officers. This view is for partner transparency and audit.'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
