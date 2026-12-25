import React, { useState, useMemo, useEffect, useRef } from 'react';
import { memberService } from '../../../services/memberService';
import { cloudSyncService } from '../../../services/cloudSyncService';
import {
  MemberLoan,
  MemberRecord,
  OfficialReceipt,
  PaymentMethod,
  LoanScheduleInstallment,
  RepaymentFrequency,
  LoanDueDayRule,
} from '../../../types/member';
import { Language, BrandingSettings, TransactionRecord } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import {
  calculateLoan,
  toBnNumber,
  LoanCalculationMethod,
  getLocalTodayDateISO,
  getMonthlyPaymentDueDate,
  computeFirstInstallmentDateFromDisbursement,
  getInstallmentDueDateForStep,
  getDueWindowLabelBn,
  getRecommendedInstallmentCount,
  formatLoanDurationLabelBn,
  getRuleTargetDay,
} from '../../../services/loanCalculator';
import { checkLoanDisbursementFund } from '../../../utils/somitiFundHelper';
import { MemberLoanVerificationPanel } from './MemberLoanVerificationPanel';
import {
  HandCoins,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Printer,
  Calendar,
  PiggyBank,
  Coins,
  Eye,
  FileCheck2,
  PlusCircle,
  TrendingUp,
  User,
  ShieldCheck,
  ChevronRight,
  X,
  UserCheck,
} from 'lucide-react';
import { ModalPortal } from '../../common/ModalPortal';
import { printIsolatedElement } from '../../../utils/isolatedPrintUtils';

interface LoansManagementViewProps {
  viewMode: 'loans' | 'savings' | 'dps';
  lang: Language;
  branding: BrandingSettings;
  onViewReceipt: (receiptNo: string) => void;
  onAddTransaction?: (trx: TransactionRecord) => void;
}

export const LoansManagementView: React.FC<LoansManagementViewProps> = ({
  viewMode,
  lang,
  branding,
  onViewReceipt,
  onAddTransaction,
}) => {
  const isBn = lang === 'bn';
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const refresh = () => setRefreshTick((t) => t + 1);
    window.addEventListener('bbl_loans_updated', refresh);
    window.addEventListener('bbl_members_updated', refresh);
    window.addEventListener('bbl_receipts_updated', refresh);
    window.addEventListener('bbl_cloud_sync_updated', refresh);
    return () => {
      window.removeEventListener('bbl_loans_updated', refresh);
      window.removeEventListener('bbl_members_updated', refresh);
      window.removeEventListener('bbl_receipts_updated', refresh);
      window.removeEventListener('bbl_cloud_sync_updated', refresh);
    };
  }, []);

  const allLoans = useMemo(() => memberService.getAllLoans(), [refreshTick]);
  const allMembers = useMemo(() => memberService.getAllMembers(), [refreshTick]);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedLoan, setSelectedLoan] = useState<MemberLoan | null>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Manual Disbursement Date & Due-Day Rule Edit State
  const [showDisburseModal, setShowDisburseModal] = useState(false);
  const [disburseLoanId, setDisburseLoanId] = useState<string>('');
  const [disburseMemberId, setDisburseMemberId] = useState<string>('');
  const [disburseDate, setDisburseDate] = useState<string>(() => getLocalTodayDateISO());
  const [disburseMethod, setDisburseMethod] = useState<PaymentMethod>('CASH');
  const [disburseDueDayRule, setDisburseDueDayRule] = useState<LoanDueDayRule>('DISBURSEMENT_DAY');
  const [disburseCustomDueDay, setDisburseCustomDueDay] = useState<number>(10);
  const [disburseError, setDisburseError] = useState<string | null>(null);
  const [toastFeedback, setToastFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const submittingRef = useRef<boolean>(false);
  const statementPrintRef = useRef<HTMLDivElement | null>(null);

  const showToastFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setToastFeedback({ type, text });
    setTimeout(() => setToastFeedback(null), 4000);
  };

  // New Member-ID Verification & Direct Loan Issuance Modal State
  const [showIssueLoanModal, setShowIssueLoanModal] = useState(false);
  const [issueMemberQuery, setIssueMemberQuery] = useState<string>('');
  const [issuePrincipal, setIssuePrincipal] = useState<number>(50000);
  const [issueFrequency, setIssueFrequency] = useState<RepaymentFrequency | ''>('');
  const [issueDurationMonths, setIssueDurationMonths] = useState<number>(0);
  const [issueDueDayRule, setIssueDueDayRule] = useState<LoanDueDayRule>('DISBURSEMENT_DAY');
  const [issueCustomDueDay, setIssueCustomDueDay] = useState<number>(10);
  const [issueInstallmentCount, setIssueInstallmentCount] = useState<number>(12);
  const [issueProfitRate, setIssueProfitRate] = useState<number>(() => branding?.loanProfitRatePercent || 10);
  const [issueCalcMethod, setIssueCalcMethod] = useState<LoanCalculationMethod>(() => branding?.defaultLoanCalculationMethod || 'FLAT');
  const [issueDisburseDate, setIssueDisburseDate] = useState<string>(() => getLocalTodayDateISO());
  const [issueFirstDate, setIssueFirstDate] = useState<string>(() =>
    getMonthlyPaymentDueDate(getLocalTodayDateISO(), 1)
  );
  const [issueFirstDateEdited, setIssueFirstDateEdited] = useState<boolean>(false);
  const [issuePurpose, setIssuePurpose] = useState<string>('ক্ষুদ্র ব্যবসা সম্প্রসারণ');
  const [issueImmediateDisburse, setIssueImmediateDisburse] = useState<boolean>(false);
  const [issueDisburseMethod, setIssueDisburseMethod] = useState<PaymentMethod>('CASH');
  const [issueFeedback, setIssueFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    submittingRef.current = false;
  }, [showIssueLoanModal, showDisburseModal]);

  const disburseLoan = useMemo(
    () => allLoans.find((l) => l.id === disburseLoanId),
    [allLoans, disburseLoanId]
  );

  const issueFundCheck = useMemo(() => {
    void refreshTick;
    return checkLoanDisbursementFund(issuePrincipal);
  }, [issuePrincipal, refreshTick]);

  const disburseFundCheck = useMemo(() => {
    void refreshTick;
    const reqAmt = disburseLoan?.approvedAmount || disburseLoan?.requestedAmount || 0;
    return checkLoanDisbursementFund(reqAmt);
  }, [disburseLoan, refreshTick]);

  const issueVerificationReport = useMemo(() => {
    if (!issueMemberQuery.trim()) return memberService.verifyMemberForLoan('');
    return memberService.verifyMemberForLoan(issueMemberQuery);
  }, [issueMemberQuery, refreshTick]);

  const disburseVerificationReport = useMemo(() => {
    if (!disburseMemberId) return memberService.verifyMemberForLoan('');
    return memberService.verifyMemberForLoan(disburseMemberId);
  }, [disburseMemberId, refreshTick]);

  const issueEffectiveFrequency: RepaymentFrequency = issueFrequency || 'MONTHLY';

  const issueComputedFirstDate = useMemo(() => {
    if (issueFirstDateEdited && !issueImmediateDisburse) {
      return issueFirstDate;
    }
    return computeFirstInstallmentDateFromDisbursement({
      disbursementDate: issueDisburseDate,
      repaymentFrequency: issueEffectiveFrequency,
      dueDayRule: issueDueDayRule,
      customDueDay: issueCustomDueDay,
    });
  }, [
    issueFirstDateEdited,
    issueImmediateDisburse,
    issueFirstDate,
    issueDisburseDate,
    issueEffectiveFrequency,
    issueDueDayRule,
    issueCustomDueDay,
  ]);

  const issueLoanCalc = useMemo(() => {
    return calculateLoan({
      principal: issuePrincipal,
      profitRatePercent: issueProfitRate,
      installmentCount: issueInstallmentCount,
      calculationMethod: issueCalcMethod,
      firstInstallmentDate: issueComputedFirstDate,
      repaymentFrequency: issueEffectiveFrequency,
      durationMonths: issueDurationMonths || undefined,
      dueDayRule: issueDueDayRule,
      customDueDay: issueCustomDueDay,
    });
  }, [
    issuePrincipal,
    issueProfitRate,
    issueInstallmentCount,
    issueCalcMethod,
    issueComputedFirstDate,
    issueEffectiveFrequency,
    issueDurationMonths,
    issueDueDayRule,
    issueCustomDueDay,
  ]);

  const allowedInstallments = useMemo(() => {
    if (issueEffectiveFrequency === 'WEEKLY') {
      return [12, 13, 24, 26, 36, 48, 52];
    }
    const base = branding?.allowedLoanInstallments || [11, 11.5, 12, 12.5, 13, 15, 18, 24];
    return Array.from(new Set([3, 6, 9, ...base])).sort((a, b) => a - b);
  }, [branding, issueEffectiveFrequency]);

  // KPI calculations
  const totalDisbursed = allLoans.reduce((sum, l) => sum + (l.approvedAmount || 0), 0);
  const totalPrincipalRepaid = allLoans.reduce((sum, l) => sum + (l.totalPrincipalRepaid || 0), 0);
  const totalProfitRepaid = allLoans.reduce((sum, l) => sum + (l.totalProfitRepaid || 0), 0);
  const totalOutstanding = allLoans.reduce((sum, l) => sum + (l.outstandingTotal || 0), 0);
  const activeLoansCount = allLoans.filter((l) => l.loanStatus === 'ACTIVE').length;

  const totalSavings = allMembers.reduce((sum, m) => sum + (m.currentSavingsBalance || 0), 0);
  const totalDps = allMembers.reduce((sum, m) => sum + ((m as any).currentDpsBalance || 0), 0);

  // Filtered loans
  const filteredLoans = useMemo(() => {
    return allLoans.filter((l) => {
      const matchesSearch =
        l.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        l.memberName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        l.memberId.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === 'ALL' || l.loanStatus === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [allLoans, searchTerm, statusFilter]);

  // Filtered members for Savings/DPS
  const filteredMembers = useMemo(() => {
    return allMembers.filter((m) => {
      return (
        m.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.fullNameBn.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.mobileNumber.includes(searchTerm)
      );
    });
  }, [allMembers, searchTerm]);

  const handleOpenDisburse = (loan: MemberLoan) => {
    setDisburseLoanId(loan.id);
    setDisburseMemberId(loan.memberId);
    setDisburseDate(loan.disbursementDate || loan.plannedDisbursementDate || getLocalTodayDateISO());
    const initRule: LoanDueDayRule = loan.dueDayRule || 'DISBURSEMENT_DAY';
    setDisburseDueDayRule(initRule);
    setDisburseCustomDueDay(
      loan.customDueDay || (initRule === 'RANGE_1_TO_7' ? 7 : 10)
    );
    setShowDisburseModal(true);
  };

  const syncIssueFirstDate = (
    nextDisburseDate: string,
    nextFreq: RepaymentFrequency,
    nextRule: LoanDueDayRule,
    nextCustomDay: number,
    forceReset = false
  ) => {
    if (forceReset || !issueFirstDateEdited) {
      const nextFirst = computeFirstInstallmentDateFromDisbursement({
        disbursementDate: nextDisburseDate,
        repaymentFrequency: nextFreq,
        dueDayRule: nextRule,
        customDueDay: nextCustomDay,
      });
      setIssueFirstDate(nextFirst);
    }
  };

  const handleOpenIssueModal = () => {
    const firstActive = allMembers.find((m) => m.status === 'ACTIVE') || allMembers[0];
    const defaultId = firstActive?.id || '';
    const todayIso = getLocalTodayDateISO();
    setIssueMemberQuery(defaultId);
    setIssuePrincipal(firstActive?.requestedInitialLoanAmount || 50000);
    setIssueProfitRate(branding?.loanProfitRatePercent || 10);
    setIssueCalcMethod(branding?.defaultLoanCalculationMethod || 'FLAT');
    setIssueFrequency('');
    setIssueDurationMonths(0);
    setIssueDueDayRule('DISBURSEMENT_DAY');
    setIssueCustomDueDay(10);
    setIssueInstallmentCount(12);
    setIssueDisburseDate(todayIso);
    setIssueFirstDateEdited(false);
    setIssueFirstDate(
      computeFirstInstallmentDateFromDisbursement({
        disbursementDate: todayIso,
        repaymentFrequency: 'MONTHLY',
        dueDayRule: 'DISBURSEMENT_DAY',
      })
    );
    setIssueImmediateDisburse(false);
    setIssueFeedback(null);
    setShowIssueLoanModal(true);
  };

  const handleIssueLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    let keepLockedForClose = false;
    try {
      setIssueFeedback(null);

      if (!issueVerificationReport.found || !issueVerificationReport.member) {
        setIssueFeedback({ type: 'error', text: 'প্রথমে সঠিক সদস্য আইডি বা সদস্য নির্বাচন করে যাচাই করুন।' });
        return;
      }

      if (!issueFrequency) {
        setIssueFeedback({
          type: 'error',
          text: 'অনুগ্রহ করে উল্লেখ করুন লোনটি মাসিক নাকি সাপ্তাহিক কিস্তিতে হবে।',
        });
        return;
      }

      if (!issueDurationMonths || issueDurationMonths <= 0) {
        setIssueFeedback({
          type: 'error',
          text: 'অনুগ্রহ করে উল্লেখ করুন লোনের মেয়াদ কত (যেমন: ৬ মাসে শেষ নাকি ১ বছরে শেষ)।',
        });
        return;
      }

      if (!issueDisburseDate) {
        setIssueFeedback({
          type: 'error',
          text: 'অনুগ্রহ করে কত তারিখে লোন দিবেন সেই তারিখটি বসান।',
        });
        return;
      }

      if (issueImmediateDisburse && !issueFundCheck.hasEnoughFunds) {
        setIssueFeedback({
          type: 'error',
          text: `সমিতির ফান্ডে পর্যাপ্ত টাকা নেই! বর্তমান ফান্ড: ৳${issueFundCheck.availableFundBalance.toLocaleString()}, লোন প্রয়োজন: ৳${issuePrincipal.toLocaleString()} (ঘাটতি: ৳${issueFundCheck.shortfallAmount.toLocaleString()})।`,
        });
        return;
      }

      const effectiveCustomDay =
        issueFrequency === 'MONTHLY' && issueDueDayRule !== 'DISBURSEMENT_DAY'
          ? issueCustomDueDay
          : undefined;

      const effectiveFirstInstallmentDate = issueImmediateDisburse
        ? computeFirstInstallmentDateFromDisbursement({
            disbursementDate: issueDisburseDate,
            repaymentFrequency: issueFrequency,
            dueDayRule: issueDueDayRule,
            customDueDay: effectiveCustomDay,
          })
        : issueComputedFirstDate;

      const targetMember = issueVerificationReport.member;
      const applyRes = memberService.applyLoan(targetMember.id, {
        requestedAmount: issuePrincipal,
        installmentCount: issueInstallmentCount,
        tenureMonths: issueDurationMonths,
        durationMonths: issueDurationMonths,
        repaymentFrequency: issueFrequency,
        dueDayRule: issueFrequency === 'MONTHLY' ? issueDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
        disbursementDate: issueDisburseDate,
        profitRatePercent: issueProfitRate,
        calculationMethod: issueCalcMethod,
        firstInstallmentDate: effectiveFirstInstallmentDate,
        purpose: issuePurpose,
        allowProposalWhenIncomplete: !issueImmediateDisburse,
        actor: 'সমিতি কর্তৃপক্ষ',
      });

      if (!applyRes.success || !applyRes.loan) {
        setIssueFeedback({ type: 'error', text: applyRes.message });
        return;
      }

      if (issueImmediateDisburse) {
        memberService.recordMemberConsent(
          applyRes.loan.id,
          'সমিতি কর্তৃপক্ষ (সদস্যের উপস্থিতিতে যাচাইকৃত)',
          'নতুন ঋণ প্রদানের পূর্বে সদস্য আইডি, পূর্ব লেনদেন ও শর্ত যাচাইপূর্বক সম্মতি রেকর্ড করা হয়েছে।'
        );
        const disbRes = memberService.approveAndDisburseLoan(applyRes.loan.id, 'সমিতি কর্তৃপক্ষ', {
          disbursementDate: issueDisburseDate,
          disbursementMethod: issueDisburseMethod,
          repaymentFrequency: issueFrequency,
          dueDayRule: issueFrequency === 'MONTHLY' ? issueDueDayRule : 'DISBURSEMENT_DAY',
          customDueDay: effectiveCustomDay,
          notes: `সদস্য আইডি যাচাইপূর্বক সরাসরি ঋণ প্রদান (${issueDisburseDate}, ${issueFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'}, ${formatLoanDurationLabelBn(issueDurationMonths)})`,
        });
        if (disbRes.success) {
          keepLockedForClose = true;
          if (disbRes.transaction && onAddTransaction) {
            onAddTransaction(disbRes.transaction);
          }
          window.setTimeout(() => {
            void cloudSyncService.flushDirtyDomainsNow();
          }, 60);
          setIssueFeedback({
            type: 'success',
            text: `${targetMember.fullNameBn} (${targetMember.id})-কে ৳ ${issuePrincipal.toLocaleString()} (${issueFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'}, ${formatLoanDurationLabelBn(issueDurationMonths)}) ঋণ সফলভাবে বিতরণ সম্পন্ন হয়েছে! ১ম কিস্তি: ${effectiveFirstInstallmentDate}`,
          });
          setRefreshTick((t) => t + 1);
          setTimeout(() => {
            setShowIssueLoanModal(false);
            setIssueFeedback(null);
          }, 1200);
          return;
        } else {
          setIssueFeedback({
            type: 'error',
            text: `ঋণ ফাইল #${applyRes.loan.id} তৈরি হয়েছে, তবে সরাসরি বিতরণ স্থগিত: ${disbRes.message}`,
          });
          setRefreshTick((t) => t + 1);
          return;
        }
      }

      keepLockedForClose = true;
      setIssueFeedback({
        type: 'success',
        text: `ঋণ প্রস্তাবনা #${applyRes.loan.id} (${issueFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} · ${formatLoanDurationLabelBn(issueDurationMonths)} · নির্ধারিত তারিখ: ${issueDisburseDate}) সফলভাবে তৈরি হয়েছে।`,
      });
      setRefreshTick((t) => t + 1);
      setTimeout(() => {
        setShowIssueLoanModal(false);
        setIssueFeedback(null);
      }, 1200);
    } finally {
      if (!keepLockedForClose) {
        submittingRef.current = false;
      }
    }
  };

  const handleConfirmDisburse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disburseLoanId || submittingRef.current) return;
    submittingRef.current = true;
    try {
      setDisburseError(null);

      if (!disburseFundCheck.hasEnoughFunds) {
        const msg = `সমিতির ফান্ডে পর্যাপ্ত টাকা নেই! বর্তমান ব্যালেন্স: ৳${disburseFundCheck.availableFundBalance.toLocaleString()}, লোন বিতরণের জন্য প্রয়োজন: ৳${disburseFundCheck.requiredAmount.toLocaleString()} (ঘাটতি: ৳${disburseFundCheck.shortfallAmount.toLocaleString()})।`;
        setDisburseError(msg);
        showToastFeedback(msg, 'error');
        return;
      }

      const loanFreq: RepaymentFrequency = disburseLoan?.repaymentFrequency || 'MONTHLY';
      const effectiveCustomDay =
        loanFreq === 'MONTHLY' && disburseDueDayRule !== 'DISBURSEMENT_DAY'
          ? disburseCustomDueDay
          : undefined;

      const res = memberService.approveAndDisburseLoan(disburseLoanId, 'সমিতি কর্তৃপক্ষ', {
        disbursementDate: disburseDate,
        disbursementMethod: disburseMethod,
        repaymentFrequency: loanFreq,
        dueDayRule: loanFreq === 'MONTHLY' ? disburseDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
        notes: `ঋণ বিতরণ তারিখ: ${disburseDate}`,
      });

      if (res.success) {
        showToastFeedback(res.message, 'success');
        if (res.transaction && onAddTransaction) {
          onAddTransaction(res.transaction);
        }
        window.setTimeout(() => {
          void cloudSyncService.flushDirtyDomainsNow();
        }, 60);
        setRefreshTick((t) => t + 1);
        setDisburseError(null);
        setShowDisburseModal(false);
      } else {
        setDisburseError(res.message);
        showToastFeedback(res.message, 'error');
      }
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn font-bengali">
      <div ref={statementPrintRef} className="space-y-6">
      {/* Top Banner */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-emerald-800 font-bold uppercase tracking-widest block">
            {viewMode === 'loans'
              ? 'BBL SOMITI LOAN PORTFOLIO & RECOVERY (SECTIONS 15-16)'
              : viewMode === 'savings'
              ? 'MEMBER SAVINGS & ACCUMULATED DEPOSITS'
              : 'DPS TERM DEPOSIT SCHEME'}
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 font-display mt-0.5">
            {viewMode === 'loans' && (isBn ? 'ঋণ কার্যক্রম ও কিস্তি শিডিউল ব্যবস্থাপনা' : 'Loan Portfolio Management')}
            {viewMode === 'savings' && (isBn ? 'সদস্য সাধারণ সঞ্চয় হিসাব রেজিস্টার' : 'Member Savings Register')}
            {viewMode === 'dps' && (isBn ? 'ডিপিএস আমানত স্কিম রেজিস্টার' : 'DPS Scheme Register')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {viewMode === 'loans'
              ? (isBn ? '১০% মুনাফা, ০.৫% বীমা ও ৫% সঞ্চয় কর্তন সহ লোন বিতরণের তারিখ অনুযায়ী পরবর্তী মাসের কিস্তির সম্পূর্ণ হিসাব।' : '10% profit, 0.5% insurance with monthly due dates based on disbursement date.')
              : (isBn ? 'গ্রাহক সঞ্চয় প্রতিষ্ঠানের কোনো মুনাফা নয়, এটি সদস্যদের আমানত দায় (Liability)।' : 'Member savings tracked as strict liability.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto print:hidden">
          {viewMode === 'loans' && (
            <button
              type="button"
              onClick={handleOpenIssueModal}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer shadow-xs"
            >
              <UserCheck className="w-4 h-4" />
              <span>{isBn ? '+ সদস্য আইডি যাচাই ও নতুন লোন দিন' : '+ Verify & Issue Loan'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              printIsolatedElement(statementPrintRef.current, {
                orientation: viewMode === 'loans' ? 'landscape' : 'portrait',
                documentTitle:
                  viewMode === 'loans'
                    ? 'ঋণ-কার্যক্রম-স্টেটমেন্ট'
                    : viewMode === 'savings'
                    ? 'সদস্য-সঞ্চয়-রেজিস্টার'
                    : 'ডিপিএস-রেজিস্টার',
              })
            }
            className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isBn ? 'স্টেটমেন্ট প্রিন্ট' : 'Print Statement'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      {viewMode === 'loans' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'মোট বিতরণকৃত ঋণ' : 'Total Disbursed'}
            </span>
            <span className="text-2xl font-extrabold text-slate-900 font-mono mt-1 block">
              {formatCurrency(totalDisbursed, lang)}
            </span>
            <span className="text-xs text-blue-600 font-bold font-mono mt-0.5 block">
              {allLoans.length} Loans Total ({activeLoansCount} Active)
            </span>
          </div>

          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'আদায়কৃত মোট আসল' : 'Principal Recovered'}
            </span>
            <span className="text-2xl font-extrabold text-emerald-900 font-mono mt-1 block">
              {formatCurrency(totalPrincipalRepaid, lang)}
            </span>
            <span className="text-xs text-emerald-600 font-bold font-mono mt-0.5 block">
              আদায়কৃত মুনাফা: {formatCurrency(totalProfitRepaid, lang)}
            </span>
          </div>

          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'বর্তমান বকেয়া (আদায়যোগ্য)' : 'Total Outstanding'}
            </span>
            <span className="text-2xl font-extrabold text-rose-900 font-mono mt-1 block">
              {formatCurrency(totalOutstanding, lang)}
            </span>
            <span className="text-xs text-rose-600 font-bold mt-0.5 block">
              লোন বিতরণের তারিখ অনুযায়ী মাসিক কিস্তি
            </span>
          </div>

          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'আসল রিকভারি হার' : 'Recovery Rate'}
            </span>
            <span className="text-2xl font-extrabold text-purple-900 font-mono mt-1 block">
              {totalDisbursed > 0 ? `${Math.round((totalPrincipalRepaid / totalDisbursed) * 100)}%` : '0%'}
            </span>
            <span className="text-xs text-purple-600 font-bold mt-0.5 block">
              উচ্চ মানসম্পন্ন ক্রেডিট পারফরম্যান্স
            </span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'মোট সাধারণ সঞ্চয় স্থিতি' : 'Total General Savings'}
            </span>
            <span className="text-2xl font-extrabold text-emerald-900 font-mono mt-1 block">
              {formatCurrency(totalSavings, lang)}
            </span>
            <span className="text-xs text-emerald-600 font-bold mt-0.5 block">
              {allMembers.length} জন সদস্যের সঞ্চয় দায়
            </span>
          </div>

          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'মোট ডিপিএস জমা স্থিতি' : 'Total DPS Balance'}
            </span>
            <span className="text-2xl font-extrabold text-blue-900 font-mono mt-1 block">
              {formatCurrency(totalDps, lang)}
            </span>
            <span className="text-xs text-blue-600 font-bold mt-0.5 block">
              মেয়াদী আমানত স্কিম
            </span>
          </div>

          <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">
              {isBn ? 'সম্মিলিত আমানত দায় (Liability)' : 'Combined Liability'}
            </span>
            <span className="text-2xl font-extrabold text-purple-900 font-mono mt-1 block">
              {formatCurrency(totalSavings + totalDps, lang)}
            </span>
            <span className="text-xs text-purple-600 font-bold mt-0.5 block">
              ১০০% ফেরতযোগ্য সুরক্ষিত তহবিল
            </span>
          </div>
        </div>
      )}

      {/* Main Table View */}
      {viewMode === 'loans' ? (
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 bg-slate-50/50 print:hidden">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isBn ? 'ঋণ আইডি বা সদস্যের নাম খুঁজুন...' : 'Search loan ID or member...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-emerald-600"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto text-xs font-mono">
              {['ALL', 'ACTIVE', 'SUBMITTED', 'PENDING_APPROVAL', 'COMPLETED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-xl font-bold cursor-pointer transition-colors ${
                    statusFilter === st
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase font-mono text-xs">
                  <th className="py-3 px-4">Loan ID & Member</th>
                  <th className="py-3 px-4 text-right">Principal</th>
                  <th className="py-3 px-4 text-center">Profit %</th>
                  <th className="py-3 px-4 text-right">Payable</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Outstanding</th>
                  <th className="py-3 px-4">Next Due Date</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {filteredLoans.map((loan) => (
                  <tr key={loan.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-bengali">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-blue-700">{loan.id}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            loan.repaymentFrequency === 'WEEKLY'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {loan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'}
                        </span>
                      </div>
                      <div className="font-bold text-slate-900">{loan.memberName}</div>
                      <div className="text-xs text-slate-400 font-mono">
                        {loan.disbursementDate
                          ? `বিতরণ: ${loan.disbursementDate}`
                          : loan.plannedDisbursementDate
                          ? `নির্ধারিত: ${loan.plannedDisbursementDate}`
                          : 'বিতরণ অপেক্ষমাণ'}
                        {' · '}
                        {formatLoanDurationLabelBn(loan.durationMonths || loan.tenureMonths)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(loan.approvedAmount, lang)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-emerald-800">
                      {loan.profitRatePercent}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(loan.totalPayableAmount, lang)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700">
                      {formatCurrency(loan.totalPrincipalRepaid + loan.totalProfitRepaid, lang)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-rose-700">
                      {formatCurrency(loan.outstandingTotal, lang)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      <div>{loan.nextInstallmentDueDate || 'N/A'}</div>
                      <div className="text-xs text-emerald-700 font-bold font-bengali">
                        {loan.dueWindowLabel ||
                          getDueWindowLabelBn({
                            repaymentFrequency: loan.repaymentFrequency,
                            dueDayRule: loan.dueDayRule,
                            customDueDay: loan.customDueDay,
                            disbursementDate: loan.disbursementDate || loan.plannedDisbursementDate,
                            firstInstallmentDate: loan.firstInstallmentDate,
                          })}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                        loan.loanStatus === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : loan.loanStatus === 'COMPLETED'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {loan.loanStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-bengali print:hidden">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setSelectedLoan(loan);
                            setShowScheduleModal(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-xs transition-colors cursor-pointer"
                        >
                          শিডিউল
                        </button>
                        {loan.loanStatus !== 'ACTIVE' && loan.loanStatus !== 'COMPLETED' && (
                          <button
                            onClick={() => handleOpenDisburse(loan)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer"
                          >
                            বিতরণ
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Savings / DPS Register Table */
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/50 print:hidden">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isBn ? 'সদস্যের নাম বা আইডি খুঁজুন...' : 'Search member...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-emerald-600"
              />
            </div>
            <span className="text-xs font-mono font-bold text-slate-500">
              Total Members: {filteredMembers.length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase font-mono text-xs">
                  <th className="py-3 px-4">Member ID & Name</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4 text-right">
                    {viewMode === 'savings' ? 'Current Savings' : 'Current DPS Balance'}
                  </th>
                  <th className="py-3 px-4 text-right">
                    {viewMode === 'savings' ? 'Total Deposited' : 'Total DPS Deposited'}
                  </th>
                  <th className="py-3 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {filteredMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-bengali">
                      <span className="font-mono font-bold text-blue-700">{m.id}</span>
                      <span className="font-bold text-slate-900 block">{m.fullNameBn}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{m.mobileNumber}</td>
                    <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-800 text-sm">
                      {formatCurrency(
                        viewMode === 'savings' ? m.currentSavingsBalance : (m as any).currentDpsBalance || 0,
                        lang
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">
                      {formatCurrency(
                        viewMode === 'savings' ? m.totalSavingsDeposits : (m as any).totalDpsDeposits || 0,
                        lang
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 rounded text-xs font-bold font-mono bg-emerald-100 text-emerald-800">
                        {m.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

      {/* MODAL: Installment Schedule View (Monthly anniversary based on disbursement date) */}
      {showScheduleModal && selectedLoan && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-4 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50 shrink-0">
              <div className="min-w-0">
                <span className="text-xs font-mono text-blue-700 font-bold block truncate">
                  {selectedLoan.id} · {selectedLoan.memberName}
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                  {isBn ? 'কিস্তি পরিশোধের বিস্তারিত শিডিউল' : 'Installment Repayment Schedule'}
                </h3>
              </div>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer p-1 shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex flex-wrap justify-between items-center gap-3 text-xs">
                <div>
                  <span className="font-bold text-blue-950 block">ঋণ বিতরণের তারিখ ও মেয়াদ:</span>
                  <span className="font-mono text-blue-800">
                    {selectedLoan.disbursementDate || selectedLoan.plannedDisbursementDate || 'এখনও বিতরণ হয়নি'}
                    {' · '}
                    <span className="font-bengali font-bold">
                      {selectedLoan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} (
                      {formatLoanDurationLabelBn(selectedLoan.durationMonths || selectedLoan.tenureMonths)})
                    </span>
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-blue-950 block">প্রতিটি কিস্তির তারিখ নিয়ম:</span>
                  <span className="text-emerald-700 font-bold font-bengali">
                    {selectedLoan.dueWindowLabel ||
                      getDueWindowLabelBn({
                        repaymentFrequency: selectedLoan.repaymentFrequency,
                        dueDayRule: selectedLoan.dueDayRule,
                        customDueDay: selectedLoan.customDueDay,
                        disbursementDate: selectedLoan.disbursementDate || selectedLoan.plannedDisbursementDate,
                        firstInstallmentDate: selectedLoan.firstInstallmentDate,
                      })}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase font-mono text-xs">
                      <th className="py-2.5 px-3">No.</th>
                      <th className="py-2.5 px-3">Due Date</th>
                      <th className="py-2.5 px-3 text-right">Principal</th>
                      <th className="py-2.5 px-3 text-right">Profit</th>
                      <th className="py-2.5 px-3 text-right">Total Installment</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {selectedLoan.schedule?.map((item: LoanScheduleInstallment) => (
                      <tr key={item.installmentNumber} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-bold text-blue-700">#{item.installmentNumber}</td>
                        <td className="py-2 px-3 font-sans">
                          <span className="font-mono font-bold text-slate-800">{item.dueDate}</span>
                          <span className="text-xs text-slate-400 block font-bengali">নির্ধারিত তারিখ</span>
                        </td>
                        <td className="py-2 px-3 text-right">{formatCurrency(item.principalAmount, lang)}</td>
                        <td className="py-2 px-3 text-right">{formatCurrency(item.profitAmount, lang)}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">
                          {formatCurrency(item.totalAmount, lang)}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                            item.status === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                onClick={() => setShowScheduleModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-white font-bold text-xs cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: Loan Disbursement with Member Verification Summary & Manual Date */}
      {showDisburseModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-4 backdrop-blur-xs animate-fadeIn overflow-y-auto">
          <div className="w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50 shrink-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                {isBn ? 'সদস্য যাচাই ও ঋণ চূড়ান্ত অনুমোদন ও বিতরণ' : 'Verify & Disburse Loan'}
              </h3>
              <button
                onClick={() => setShowDisburseModal(false)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmDisburse} className="p-4 sm:p-6 space-y-4 text-xs font-bengali overflow-y-auto">
              {disburseVerificationReport.found && (
                <MemberLoanVerificationPanel
                  report={disburseVerificationReport}
                  lang={lang}
                  compact={true}
                />
              )}

              {/* Somiti Live Fund Availability Check */}
              <div
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  disburseFundCheck.hasEnoughFunds
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-rose-50 border-rose-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-slate-900">
                    সমিতির ফান্ড যাচাই (Available Fund Check)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                      disburseFundCheck.hasEnoughFunds
                        ? 'bg-emerald-700 text-white'
                        : 'bg-rose-700 text-white'
                    }`}
                  >
                    {disburseFundCheck.hasEnoughFunds ? 'পর্যাপ্ত তহবিল আছে' : 'তহবিল অপর্যাপ্ত (ব্লক)'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">বর্তমান ফান্ড</span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {formatCurrency(disburseFundCheck.availableFundBalance, lang)}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">বিতরণ মূলধন</span>
                    <span className="font-mono font-extrabold text-blue-800">
                      {formatCurrency(disburseFundCheck.requiredAmount, lang)}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">
                      {disburseFundCheck.hasEnoughFunds ? 'বিতরণের পর ফান্ড' : 'তহবিল ঘাটতি'}
                    </span>
                    <span
                      className={`font-mono font-extrabold ${
                        disburseFundCheck.hasEnoughFunds ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {disburseFundCheck.hasEnoughFunds
                        ? formatCurrency(disburseFundCheck.remainingAfterDisbursement, lang)
                        : `- ${formatCurrency(disburseFundCheck.shortfallAmount, lang)}`}
                    </span>
                  </div>
                </div>
                {!disburseFundCheck.hasEnoughFunds && (
                  <p className="text-[11px] font-bold text-rose-800">
                    ⚠️ সমিতির বর্তমান ব্যালেন্সে পর্যাপ্ত টাকা না থাকায় এই লোন বিতরণ করা যাবে না। আগে ফান্ডে পর্যাপ্ত তহবিল জমা করুন।
                  </p>
                )}
              </div>

              {disburseLoan && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-700">কিস্তির ধরন ও মেয়াদ: </span>
                    <span className="font-extrabold text-blue-800">
                      {disburseLoan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'মাসিক কিস্তি'} ·{' '}
                      {formatLoanDurationLabelBn(disburseLoan.durationMonths || disburseLoan.tenureMonths)}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-600">
                    মোট {toBnNumber(disburseLoan.totalInstallments || disburseLoan.installmentCount)}টি কিস্তি
                  </span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'কত তারিখে লোন দিবেন (ঋণ বিতরণের তারিখ) *' : 'Disbursement Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={disburseDate}
                  onChange={(e) => setDisburseDate(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm focus:outline-emerald-600 focus:bg-white"
                />
              </div>

              {(disburseLoan?.repaymentFrequency || 'MONTHLY') === 'MONTHLY' && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-800 block">
                    পরবর্তী প্রতি মাসের কিস্তি গ্রহণের তারিখ নির্ধারণ করুন *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {[
                      { id: 'DISBURSEMENT_DAY' as LoanDueDayRule, label: 'বিতরণের তারিখ অনুযায়ী' },
                      { id: 'RANGE_1_TO_7' as LoanDueDayRule, label: '১–৭ তারিখের মধ্যে', day: 7 },
                      { id: 'RANGE_1_TO_10' as LoanDueDayRule, label: 'মাসের ১০ তারিখ (১–১০)', day: 10 },
                      { id: 'CUSTOM_DAY' as LoanDueDayRule, label: 'নির্দিষ্ট দিন (১–৩১)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDisburseDueDayRule(opt.id);
                          if (opt.day) setDisburseCustomDueDay(opt.day);
                        }}
                        className={`p-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                          disburseDueDayRule === opt.id
                            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {disburseDueDayRule !== 'DISBURSEMENT_DAY' && (
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-xs font-bold text-slate-700">প্রতি মাসের নির্ধারিত দিন:</span>
                      <input
                        type="number"
                        min={1}
                        max={disburseDueDayRule === 'RANGE_1_TO_7' ? 7 : disburseDueDayRule === 'RANGE_1_TO_10' ? 10 : 31}
                        value={disburseCustomDueDay}
                        onChange={(e) => {
                          const maxD = disburseDueDayRule === 'RANGE_1_TO_7' ? 7 : disburseDueDayRule === 'RANGE_1_TO_10' ? 10 : 31;
                          setDisburseCustomDueDay(Math.min(maxD, Math.max(1, Number(e.target.value) || 1)));
                        }}
                        className="w-20 p-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-center"
                      />
                      <span className="text-[11px] text-slate-500">তারিখ</span>
                    </div>
                  )}
                </div>
              )}

              {disburseDate && (() => {
                const freq: RepaymentFrequency = disburseLoan?.repaymentFrequency || 'MONTHLY';
                const totalSteps = disburseLoan?.totalInstallments || disburseLoan?.installmentCount || 12;
                const firstDue = computeFirstInstallmentDateFromDisbursement({
                  disbursementDate: disburseDate,
                  repaymentFrequency: freq,
                  dueDayRule: disburseDueDayRule,
                  customDueDay: disburseDueDayRule === 'DISBURSEMENT_DAY' ? undefined : disburseCustomDueDay,
                });
                const anchor = freq === 'MONTHLY'
                  ? getRuleTargetDay(disburseDate, disburseDueDayRule, disburseDueDayRule === 'DISBURSEMENT_DAY' ? undefined : disburseCustomDueDay)
                  : undefined;
                const secondDue = getInstallmentDueDateForStep(firstDue, 2, freq, anchor);
                const lastDue = getInstallmentDueDateForStep(firstDue, totalSteps, freq, anchor);
                return (
                  <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-950 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      📅 ১ম কিস্তি: <strong className="font-mono">{firstDue}</strong>
                    </span>
                    <span className="text-blue-700">
                      ২য় কিস্তি: <strong className="font-mono">{secondDue}</strong>
                    </span>
                    <span className="text-emerald-800">
                      শেষ কিস্তি: <strong className="font-mono">{lastDue}</strong>
                    </span>
                  </div>
                );
              })()}

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'বিতরণ মাধ্যম (Disbursement Method)' : 'Disbursement Method'}
                </label>
                <select
                  value={disburseMethod}
                  onChange={(e) => setDisburseMethod(e.target.value as PaymentMethod)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs cursor-pointer focus:outline-emerald-600"
                >
                  <option value="CASH">CASH (কাউন্টার নগদ বিতরণ)</option>
                  <option value="BANK">BANK (ব্যাংক একাউন্ট ট্রান্সফার)</option>
                  <option value="BKASH">BKASH (বিকাশ)</option>
                  <option value="NAGAD">NAGAD (নগদ)</option>
                  <option value="ROCKET">ROCKET (রকেট)</option>
                </select>
              </div>

              {disburseError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  {disburseError}
                </div>
              )}

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setDisburseError(null);
                    setShowDisburseModal(false);
                  }}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!disburseFundCheck.hasEnoughFunds}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold cursor-pointer shadow-xs"
                >
                  বিতরণ সম্পন্ন করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MEMBER ID VERIFICATION & DIRECT LOAN ISSUANCE WIZARD */}
      {showIssueLoanModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-4 backdrop-blur-xs animate-fadeIn overflow-y-auto font-bengali">
          <div className="w-full max-w-4xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50 shrink-0 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shadow-xs shrink-0">
                  <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    সদস্য আইডি যাচাই ও নতুন লোন প্রদান (Loan Verification & Issuance)
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    সদস্যের পূর্ববর্তী বকেয়া, সঞ্চয়, ক্রেডিট স্কোর ও পূর্ব লোনের পারফরম্যান্স যাচাই করে লোন দিন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueLoanModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleIssueLoanSubmit} className="p-4 sm:p-6 space-y-5 overflow-y-auto text-xs">
              {/* Step 1: Member ID Lookup / Selector */}
              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3">
                <label className="font-extrabold text-blue-950 block text-xs">
                  ধাপ ১: সদস্য আইডি লিখুন অথবা তালিকা থেকে সদস্য নির্বাচন করে যাচাই করুন *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <input
                      type="text"
                      placeholder="সদস্য আইডি বা মোবাইল লিখুন (যেমন: BBL-001)"
                      value={issueMemberQuery}
                      onChange={(e) => {
                        setIssueMemberQuery(e.target.value);
                        const found = memberService.verifyMemberForLoan(e.target.value);
                        if (found.found && found.latestRequestedAmount > 0) {
                          setIssuePrincipal(found.latestRequestedAmount);
                        }
                      }}
                      className="w-full p-2.5 rounded-xl border border-blue-300 bg-white font-mono font-bold text-xs outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <select
                      value={issueVerificationReport.found ? issueVerificationReport.memberId : ''}
                      onChange={(e) => {
                        const selectedId = e.target.value;
                        setIssueMemberQuery(selectedId);
                        const found = memberService.verifyMemberForLoan(selectedId);
                        if (found.found && found.latestRequestedAmount > 0) {
                          setIssuePrincipal(found.latestRequestedAmount);
                        }
                      }}
                      className="w-full p-2.5 rounded-xl border border-blue-300 bg-white font-bold text-xs outline-none"
                    >
                      <option value="">-- সদস্য তালিকা থেকে বাছাই করুন --</option>
                      {allMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id} — {m.fullNameBn} ({m.mobileNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Step 2: Live Comprehensive Verification Report */}
              <MemberLoanVerificationPanel
                report={issueVerificationReport}
                lang={lang}
                onUseRequestedAmount={(amt) => setIssuePrincipal(amt)}
              />

              {issueFeedback && (
                <div
                  className={`p-3 rounded-xl font-bold ${
                    issueFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'bg-rose-50 text-rose-900 border border-rose-200'
                  }`}
                >
                  {issueFeedback.text}
                </div>
              )}

              {/* Step 3: Loan Terms, Explicit Frequency/Duration & Manual Date */}
              {issueVerificationReport.found && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-4">
                  <h4 className="font-extrabold text-slate-900 text-xs border-b border-slate-200 pb-2">
                    ধাপ ২: লোনের ধরন, মেয়াদ, লোন প্রদানের তারিখ ও কিস্তির শর্ত নির্ধারণ
                  </h4>

                  {/* Explicit Specification Box: Monthly vs Weekly AND 6 Months vs 1 Year */}
                  <div
                    className={`p-3.5 rounded-2xl border space-y-3 ${
                      !issueFrequency || !issueDurationMonths
                        ? 'bg-amber-50/90 border-amber-300'
                        : 'bg-indigo-50/60 border-indigo-200'
                    }`}
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-extrabold text-slate-900">
                        ⚠️ অবশ্যই উল্লেখ করুন: লোনটি মাসিক নাকি সাপ্তাহিক এবং কত দিনে শেষ হবে? *
                      </span>
                      {(!issueFrequency || !issueDurationMonths) && (
                        <span className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">
                          নির্বাচন আবশ্যক
                        </span>
                      )}
                    </div>

                    {/* Frequency: Monthly vs Weekly */}
                    <div className="space-y-1.5">
                      <label className="font-bold text-slate-800 block">
                        ১. কিস্তির ধরন উল্লেখ করুন (মাসিক নাকি সাপ্তাহিক?) *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          {
                            id: 'MONTHLY' as RepaymentFrequency,
                            title: 'মাসিক লোন (Monthly)',
                            desc: 'প্রতি মাসে কিস্তি (১-৭ তারিখ / ১০ তারিখ / নির্দিষ্ট দিন)',
                          },
                          {
                            id: 'WEEKLY' as RepaymentFrequency,
                            title: 'সাপ্তাহিক লোন (Weekly)',
                            desc: 'প্রতি ৭ দিন পরপর কিস্তি (সাপ্তাহিক আদায়)',
                          },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setIssueFrequency(opt.id);
                              const dur = issueDurationMonths || 12;
                              setIssueInstallmentCount(getRecommendedInstallmentCount(opt.id, dur));
                              syncIssueFirstDate(issueDisburseDate, opt.id, issueDueDayRule, issueCustomDueDay, true);
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              issueFrequency === opt.id
                                ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="font-extrabold text-xs">{opt.title}</div>
                            <div
                              className={`text-[11px] mt-0.5 ${
                                issueFrequency === opt.id ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              {opt.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Duration: 6 months vs 1 year vs custom */}
                    <div className="space-y-1.5">
                      <label className="font-bold text-slate-800 block">
                        ২. লোনের মেয়াদ উল্লেখ করুন (৬ মাসে শেষ নাকি ১ বছরে শেষ?) *
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                        {[
                          { months: 6, label: '৬ মাসে শেষ', sub: '৬ মাস' },
                          { months: 12, label: '১ বছরে শেষ', sub: '১২ মাস' },
                          { months: 3, label: '৩ মাসে শেষ', sub: '৩ মাস' },
                          { months: 18, label: '১.৫ বছরে শেষ', sub: '১৮ মাস' },
                          { months: 24, label: '২ বছরে শেষ', sub: '২৪ মাস' },
                        ].map((dur) => (
                          <button
                            key={dur.months}
                            type="button"
                            onClick={() => {
                              setIssueDurationMonths(dur.months);
                              const f = issueFrequency || 'MONTHLY';
                              setIssueInstallmentCount(getRecommendedInstallmentCount(f, dur.months));
                            }}
                            className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                              issueDurationMonths === dur.months
                                ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs font-bold'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="text-xs font-extrabold">{dur.label}</div>
                            <div
                              className={`text-[10px] ${
                                issueDurationMonths === dur.months ? 'text-indigo-100' : 'text-slate-400'
                              }`}
                            >
                              {dur.sub}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Always-Visible Manual Loan Date & Due-Day Rule */}
                  <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-extrabold text-blue-950 block mb-1">
                          কত তারিখে লোন দিবেন (ম্যানুয়াল লোন তারিখ) *
                        </label>
                        <input
                          type="date"
                          required
                          value={issueDisburseDate}
                          onChange={(e) => {
                            const nextDate = e.target.value;
                            setIssueDisburseDate(nextDate);
                            setIssueFirstDateEdited(false);
                            syncIssueFirstDate(nextDate, issueEffectiveFrequency, issueDueDayRule, issueCustomDueDay, true);
                          }}
                          className="w-full p-2.5 rounded-xl border border-blue-300 bg-white font-mono font-bold text-sm"
                        />
                        <span className="text-[11px] text-blue-800 mt-0.5 block">
                          অফিস নিজ হাতে যেকোনো তারিখ বসাতে পারবেন।
                        </span>
                      </div>

                      <div>
                        <label className="font-bold text-slate-800 block mb-1">
                          প্রথম কিস্তির তারিখ {issueImmediateDisburse ? '(স্বয়ংক্রিয়)' : '(ইচ্ছামতো পরিবর্তনযোগ্য)'} *
                        </label>
                        <input
                          type="date"
                          required
                          value={issueComputedFirstDate}
                          disabled={issueImmediateDisburse}
                          onChange={(e) => {
                            setIssueFirstDateEdited(true);
                            setIssueFirstDate(e.target.value);
                          }}
                          className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-mono font-bold text-sm disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    {issueEffectiveFrequency === 'MONTHLY' ? (
                      <div className="space-y-2 pt-1 border-t border-blue-200/70">
                        <label className="font-bold text-slate-800 block">
                          প্রতি মাসের কিস্তি পরিশোধের তারিখ নিয়ম (১–৭ তারিখ / ১০ তারিখ / বিতরণের তারিখ) *
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {[
                            { id: 'DISBURSEMENT_DAY' as LoanDueDayRule, label: 'বিতরণের তারিখ অনুযায়ী' },
                            { id: 'RANGE_1_TO_7' as LoanDueDayRule, label: 'মাসের ১–৭ তারিখের মধ্যে', day: 7 },
                            { id: 'RANGE_1_TO_10' as LoanDueDayRule, label: 'মাসের ১০ তারিখ (১–১০)', day: 10 },
                            { id: 'CUSTOM_DAY' as LoanDueDayRule, label: 'নির্দিষ্ট দিন (১–৩১)' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                const nextDay = opt.day ?? issueCustomDueDay;
                                setIssueDueDayRule(opt.id);
                                if (opt.day) setIssueCustomDueDay(opt.day);
                                setIssueFirstDateEdited(false);
                                syncIssueFirstDate(issueDisburseDate, issueEffectiveFrequency, opt.id, nextDay, true);
                              }}
                              className={`p-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                                issueDueDayRule === opt.id
                                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {issueDueDayRule !== 'DISBURSEMENT_DAY' && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">প্রতি মাসের নির্ধারিত দিন:</span>
                            <input
                              type="number"
                              min={1}
                              max={issueDueDayRule === 'RANGE_1_TO_7' ? 7 : issueDueDayRule === 'RANGE_1_TO_10' ? 10 : 31}
                              value={issueCustomDueDay}
                              onChange={(e) => {
                                const maxD = issueDueDayRule === 'RANGE_1_TO_7' ? 7 : issueDueDayRule === 'RANGE_1_TO_10' ? 10 : 31;
                                const nextDay = Math.min(maxD, Math.max(1, Number(e.target.value) || 1));
                                setIssueCustomDueDay(nextDay);
                                setIssueFirstDateEdited(false);
                                syncIssueFirstDate(issueDisburseDate, issueEffectiveFrequency, issueDueDayRule, nextDay, true);
                              }}
                              className="w-20 p-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-center"
                            />
                            <span className="text-[11px] text-slate-600">
                              তারিখ ({getDueWindowLabelBn({
                                repaymentFrequency: issueEffectiveFrequency,
                                dueDayRule: issueDueDayRule,
                                customDueDay: issueCustomDueDay,
                                disbursementDate: issueDisburseDate,
                              })})
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 font-bold text-[11px]">
                        📆 সাপ্তাহিক কিস্তি নিয়ম: লোন প্রদানের তারিখ ({issueDisburseDate}) থেকে প্রতি ৭ দিন পরপর কিস্তির তারিখ নির্ধারিত হবে।
                      </div>
                    )}

                    {/* Live 1st / 2nd / Last Installment Date Preview */}
                    {issueLoanCalc.schedule.length > 0 && (
                      <div className="p-2 rounded-xl bg-white border border-blue-200 text-blue-950 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span>
                          📅 ১ম কিস্তি: <strong className="font-mono">{issueLoanCalc.schedule[0]?.dueDate}</strong>
                        </span>
                        {issueLoanCalc.schedule[1] && (
                          <span>
                            ২য় কিস্তি: <strong className="font-mono">{issueLoanCalc.schedule[1]?.dueDate}</strong>
                          </span>
                        )}
                        <span className="text-emerald-800">
                          শেষ কিস্তি ({toBnNumber(issueLoanCalc.schedule.length)}ম):{' '}
                          <strong className="font-mono">
                            {issueLoanCalc.schedule[issueLoanCalc.schedule.length - 1]?.dueDate}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">ঋণের আসল পরিমাণ (টাকা) *</label>
                      <input
                        type="number"
                        min={1000}
                        step={500}
                        required
                        value={issuePrincipal}
                        onChange={(e) => setIssuePrincipal(Math.max(0, Number(e.target.value)))}
                        className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">মুনাফার হার (% বার্ষিক)</label>
                      <input
                        type="number"
                        step={0.5}
                        min={0}
                        max={30}
                        value={issueProfitRate}
                        onChange={(e) => setIssueProfitRate(Math.max(0, Number(e.target.value)))}
                        className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">গণনার পদ্ধতি</label>
                      <select
                        value={issueCalcMethod}
                        onChange={(e) => setIssueCalcMethod(e.target.value as LoanCalculationMethod)}
                        className="w-full p-2.5 rounded-xl border border-slate-300 font-bold bg-white"
                      >
                        <option value="FLAT">সরল মুনাফা (Flat Rate)</option>
                        <option value="REDUCING">হ্রাসমান ব্যালেন্স (Reducing EMI)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                      <label className="font-bold text-slate-800">
                        {issueEffectiveFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} কিস্তি সংখ্যা নির্বাচন ({toBnNumber(issueInstallmentCount)}টি)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500">কাস্টম সংখ্যা:</span>
                        <input
                          type="number"
                          min={1}
                          step={0.5}
                          value={issueInstallmentCount}
                          onChange={(e) => setIssueInstallmentCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-20 p-1 rounded-lg border border-slate-300 font-mono font-bold text-center text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {allowedInstallments.map((inst) => (
                        <button
                          key={inst}
                          type="button"
                          onClick={() => setIssueInstallmentCount(inst)}
                          className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                            issueInstallmentCount === inst
                              ? 'bg-blue-700 text-white border-blue-700 font-bold'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <div className="font-mono text-xs">{inst}</div>
                          <div className="text-[10px] opacity-80">{inst % 1 !== 0 ? 'অর্ধেকসহ' : 'কিস্তি'}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">ঋণের উদ্দেশ্য *</label>
                    <input
                      type="text"
                      required
                      value={issuePurpose}
                      onChange={(e) => setIssuePurpose(e.target.value)}
                      className="w-full p-2 rounded-xl border border-slate-300"
                    />
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-900 text-white grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div>
                      <span className="text-[11px] text-slate-300 block">আসল</span>
                      <span className="font-mono font-bold text-sm">{formatCurrency(issueLoanCalc.principal, lang)}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-emerald-300 block">মোট মুনাফা</span>
                      <span className="font-mono font-bold text-emerald-400 text-sm">
                        + {formatCurrency(issueLoanCalc.totalProfitAmount, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-blue-200 block">মোট পরিশোধযোগ্য</span>
                      <span className="font-mono font-extrabold text-blue-300 text-sm">
                        {formatCurrency(issueLoanCalc.totalPayableAmount, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-amber-200 block">
                        {issueEffectiveFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'মাসিক কিস্তি'}
                      </span>
                      <span className="font-mono font-extrabold text-amber-300 text-sm">
                        {formatCurrency(issueLoanCalc.regularInstallmentAmount, lang)}
                      </span>
                    </div>
                  </div>

                  {/* Somiti Live Fund Availability Check */}
                  <div
                    className={`p-3.5 rounded-2xl border space-y-2 ${
                      issueFundCheck.hasEnoughFunds
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-rose-50 border-rose-300'
                    }`}
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-extrabold text-slate-900">
                        সমিতির ফান্ড যাচাই (Available Somiti Fund)
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                          issueFundCheck.hasEnoughFunds
                            ? 'bg-emerald-700 text-white'
                            : 'bg-rose-700 text-white'
                        }`}
                      >
                        {issueFundCheck.hasEnoughFunds ? 'বিতরণযোগ্য তহবিল পর্যাপ্ত' : 'তহবিল অপর্যাপ্ত'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-white border border-slate-200">
                        <span className="text-[11px] text-slate-500 block">বর্তমান ব্যালেন্স</span>
                        <span className="font-mono font-extrabold text-slate-900">
                          {formatCurrency(issueFundCheck.availableFundBalance, lang)}
                        </span>
                      </div>
                      <div className="p-2 rounded-xl bg-white border border-slate-200">
                        <span className="text-[11px] text-slate-500 block">প্রস্তাবিত লোন</span>
                        <span className="font-mono font-extrabold text-blue-800">
                          {formatCurrency(issueFundCheck.requiredAmount, lang)}
                        </span>
                      </div>
                      <div className="p-2 rounded-xl bg-white border border-slate-200">
                        <span className="text-[11px] text-slate-500 block">
                          {issueFundCheck.hasEnoughFunds ? 'বিতরণের পর ব্যালেন্স' : 'ঘাটতি'}
                        </span>
                        <span
                          className={`font-mono font-extrabold ${
                            issueFundCheck.hasEnoughFunds ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {issueFundCheck.hasEnoughFunds
                            ? formatCurrency(issueFundCheck.remainingAfterDisbursement, lang)
                            : `- ${formatCurrency(issueFundCheck.shortfallAmount, lang)}`}
                        </span>
                      </div>
                    </div>
                    {!issueFundCheck.hasEnoughFunds && (
                      <p className="text-[11px] font-bold text-rose-800">
                        ⚠️ সমিতির ফান্ডে পর্যাপ্ত টাকা না থাকায় এখনই সরাসরি লোন বিতরণ করা যাবে না। চাইলে শুধু প্রস্তাবনা সংরক্ষণ করতে পারেন অথবা ফান্ডে টাকা জমা করে পরে বিতরণ করুন।
                      </p>
                    )}
                  </div>

                  {/* Direct Disbursement Option when eligible */}
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={issueImmediateDisburse}
                        disabled={!issueVerificationReport.canDisburseImmediately}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIssueImmediateDisburse(checked);
                          if (checked) {
                            syncIssueFirstDate(issueDisburseDate, issueEffectiveFrequency, issueDueDayRule, issueCustomDueDay, true);
                          }
                        }}
                        className="mt-0.5 w-4 h-4 rounded accent-emerald-700"
                      />
                      <div>
                        <span className="font-extrabold text-emerald-950 block">
                          সদস্যের সম্মতি গ্রহণ করে এখনই চূড়ান্ত অনুমোদন ও ঋণ বিতরণ করুন
                        </span>
                        <span className="text-[11px] text-emerald-800">
                          {issueVerificationReport.canDisburseImmediately
                            ? 'সব ফি, সঞ্চয়, নমিনী ও জামিনদার সম্পূর্ণ থাকায় সরাসরি সক্রিয় ও বিতরণ করা যাবে (উপরের নির্ধারিত লোন তারিখ অনুযায়ী শিডিউল)।'
                            : 'সদস্যের পূর্ববকেয়া/নমিনী/জামিনদার অপূর্ণ থাকায় সরাসরি বিতরণ বন্ধ আছে; তবে প্রস্তাবনা তৈরি করা যাবে।'}
                        </span>
                      </div>
                    </label>

                    {issueImmediateDisburse && issueVerificationReport.canDisburseImmediately && (
                      <div className="pt-2 border-t border-emerald-200">
                        <label className="font-bold text-emerald-950 block mb-1">বিতরণ মাধ্যম *</label>
                        <select
                          value={issueDisburseMethod}
                          onChange={(e) => setIssueDisburseMethod(e.target.value as PaymentMethod)}
                          className="w-full p-2 rounded-xl border border-emerald-300 bg-white font-bold"
                        >
                          <option value="CASH">নগদ ক্যাশ (CASH)</option>
                          <option value="BANK">ব্যাংক ট্রান্সফার (BANK)</option>
                          <option value="BKASH">বিকাশ (bKash)</option>
                          <option value="NAGAD">নগদ (Nagad)</option>
                          <option value="ROCKET">রকেট (Rocket)</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowIssueLoanModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!issueVerificationReport.found || (issueImmediateDisburse && !issueFundCheck.hasEnoughFunds)}
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold shadow-xs cursor-pointer"
                >
                  {issueImmediateDisburse ? 'যাচাই করে অনুমোদন ও বিতরণ করুন' : 'ঋণ প্রস্তাবনা সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Toast Notification */}
      {toastFeedback && (
        <div
          className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-[75] px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-white font-bold text-xs shadow-2xl border flex items-center gap-2.5 max-w-[90vw] sm:max-w-md ${
            toastFeedback.type === 'error' ? 'bg-rose-900 border-rose-700' : 'bg-slate-900 border-slate-700'
          }`}
        >
          {toastFeedback.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toastFeedback.text}</span>
        </div>
      )}
    </div>
  );
};
