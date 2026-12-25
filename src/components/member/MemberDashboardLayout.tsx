import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  User,
  LogOut,
  CreditCard,
  PiggyBank,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  FileText,
  Printer,
  ShieldCheck,
  Send,
  Plus,
  X,
  Loader2,
  AlertCircle,
  HelpCircle,
  Calendar,
  Phone,
  Wallet,
  FileCheck,
  Download,
  Building,
  Users,
  Landmark,
  BadgeAlert,
  ChevronRight,
  Check,
  Bell,
  CloudOff,
  UploadCloud,
  MessageCircle,
  Menu,
  Home,
  Sparkles,
  Headphones,
  Lock,
} from 'lucide-react';
import { Language } from '../../types';
import {
  MemberRecord,
  MemberLoan,
  LoanRequest,
  PaymentRequest,
  ProfileUpdateRequest,
  OfficialReceipt,
  RepaymentFrequency,
} from '../../types/member';
import { memberService } from '../../services/memberService';
import { customerCareService } from '../../services/customerCareService';
import {
  formatLoanDurationLabelBn,
  getDueWindowLabelBn,
  getRecommendedInstallmentCount,
} from '../../services/loanCalculator';
import { noticeService } from '../../services/noticeService';
import { sanitizeSomitiName, getActiveBranding } from '../../data/defaultSettings';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { buildCanonicalMemberReceipts } from '../../utils/memberReceiptHelper';
import { ReceiptModal } from '../common/ReceiptModal';
import { PortalAiAssistant, PortalAiAction } from '../common/PortalAiAssistant';
import { MemberCustomerCareView } from '../common/MemberCustomerCareView';
import { LiveNoticeToast } from '../common/LiveNoticeToast';
import { BrandedNoticeCard } from '../common/BrandedNoticeCard';
import {
  MobileDrawerProvider,
  MobileDrawerPortal,
  useMobileDrawer,
} from '../common/MobileDrawerPortal';
import { cloudSyncService, CloudSyncState } from '../../services/cloudSyncService';
import { ModalPortal } from '../common/ModalPortal';
import { SegmentedProgressBar } from '../common/SegmentedProgressBar';
import { usePortalUsageGuard } from '../common/PortalUsageGuard';
import { sanitizeAuthorityLabel } from '../../utils/authorityLabel';

interface MemberDashboardLayoutProps {
  memberId: string;
  lang: Language;
  onLogout: () => void;
  somitiNameBn?: string;
  somitiNameEn?: string;
  logoUrl?: string | null;
}

const MemberMobileHeaderTrigger: React.FC<{ isBn: boolean }> = ({ isBn }) => {
  const { isOpen, toggleDrawer } = useMobileDrawer();
  return (
    <button
      type="button"
      onClick={toggleDrawer}
      aria-expanded={isOpen}
      aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
      className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white active:scale-95 transition-all cursor-pointer shrink-0 touch-manipulation"
    >
      <Menu className="w-5 h-5" />
    </button>
  );
};

const MemberMobileBottomMenuBtn: React.FC = () => {
  const { isOpen, openDrawer } = useMobileDrawer();
  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-expanded={isOpen}
      className={`flex flex-col items-center justify-center h-12 mx-1 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
        isOpen ? 'bg-[#0d6c49] text-white font-bold shadow-sm' : 'text-white/75 hover:text-white'
      }`}
    >
      <Menu className="w-5 h-5" />
      <span className="text-[11px] leading-tight">মেনু</span>
    </button>
  );
};

const MemberMobileDrawerShell: React.FC<{
  renderContent: (closeDrawer: () => void) => React.ReactNode;
}> = ({ renderContent }) => {
  const { closeDrawer } = useMobileDrawer();
  return (
    <MobileDrawerPortal
      drawerBgClass="bg-[#f4fbf7]"
      hideBelowClass="md:hidden"
      ariaLabel="সদস্য নেভিগেশন মেনু"
    >
      {renderContent(closeDrawer)}
    </MobileDrawerPortal>
  );
};

export const MemberDashboardLayout: React.FC<MemberDashboardLayoutProps> = ({
  memberId,
  lang,
  onLogout,
  somitiNameBn = 'বহুমুখী সমবায় সমিতি',
  somitiNameEn = 'BBL SOMITI',
  logoUrl,
}) => {
  const isBn = lang === 'bn';
  const cleanSomitiBn = sanitizeSomitiName(somitiNameBn);

  // Member state loaded strictly for this member
  const [member, setMember] = useState<MemberRecord | undefined>(() => memberService.getMemberById(memberId));
  const [loans, setLoans] = useState<MemberLoan[]>(() => memberService.getLoansByMemberId(memberId));
  const [loanRequests, setLoanRequests] = useState<LoanRequest[]>(() => memberService.getLoanRequestsByMember(memberId));
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>(() => memberService.getPaymentRequestsByMember(memberId));
  const [profileRequests, setProfileRequests] = useState<ProfileUpdateRequest[]>(() => memberService.getProfileRequestsByMember(memberId));
  const [receipts, setReceipts] = useState<OfficialReceipt[]>(() => memberService.getReceiptsByMember(memberId));
  const [memberNotices, setMemberNotices] = useState(() => {
    const initialM = memberService.getMemberById(memberId);
    const ids = [memberId, initialM?.id, initialM?.userId].filter((x): x is string => Boolean(x));
    return noticeService.getPublishedNotices('MEMBERS', ids);
  });

  // Active view tab in Member Portal (HELPLINE replaces direct self-editing)
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'LOANS' | 'SAVINGS' | 'PAYMENTS' | 'RECEIPTS' | 'NOTICES' | 'HELPLINE'>('OVERVIEW');
  const [careInitialSubTab, setCareInitialSubTab] = useState<'HELPLINE' | 'EMAIL' | 'LIVE_CHAT'>('HELPLINE');
  const [careUnreadCount, setCareUnreadCount] = useState<number>(0);

  const handleSelectMemberTab = (
    tab: 'OVERVIEW' | 'LOANS' | 'SAVINGS' | 'PAYMENTS' | 'RECEIPTS' | 'NOTICES' | 'HELPLINE',
    closeDrawer?: () => void
  ) => {
    setActiveTab(tab);
    closeDrawer?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Modals (Zero profile/data edit modals allowed for Member ID)
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<OfficialReceipt | null>(null);
  const [mistakeTarget, setMistakeTarget] = useState<{
    receiptNumber: string;
    depositType: string;
    date: string;
    amount: number;
  } | null>(null);
  const [mistakeType, setMistakeType] = useState<string>('অ্যামাউন্ট বেশি লেখা হয়েছে');
  const [proposedAmount, setProposedAmount] = useState<string>('');
  const [proposedDate, setProposedDate] = useState<string>('');
  const [mistakeNote, setMistakeNote] = useState<string>('');
  const [submittingMistake, setSubmittingMistake] = useState(false);
  const [complaintBanner, setComplaintBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Payment Form State
  const [payType, setPayType] = useState<'LOAN_INSTALLMENT' | 'SAVINGS_DEPOSIT' | 'COMBINED'>('LOAN_INSTALLMENT');
  const [payAmount, setPayAmount] = useState<number>(() => member?.nextInstallmentAmount || 1000);
  const [paySavingsPart, setPaySavingsPart] = useState<number>(500);
  const [payDate, setPayDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [payMethod, setPayMethod] = useState<'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK' | 'CASH'>('BKASH');
  const [payTrxRef, setPayTrxRef] = useState('');
  const [payEvidenceUrl, setPayEvidenceUrl] = useState('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);
  const [payMessage, setPayMessage] = useState<{ type: 'success' | 'error'; text: string; whatsappUrl?: string } | null>(null);
  const paySubmittingRef = useRef<boolean>(false);

  useEffect(() => {
    paySubmittingRef.current = false;
  }, [showPaymentModal]);

  const buildAdminWhatsappUrl = (text: string): string | undefined => {
    const rawNum = getActiveBranding().whatsappNumber || '';
    const digits = rawNum.replace(/\D/g, '');
    if (!digits) return undefined;
    const normalized = digits.startsWith('01') ? `88${digits}` : digits;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  };

  // Loan Application State
  const [reqLoanAmount, setReqLoanAmount] = useState<number>(20000);
  const [reqLoanFrequency, setReqLoanFrequency] = useState<RepaymentFrequency>('MONTHLY');
  const [reqLoanTenure, setReqLoanTenure] = useState<number>(12);
  const [reqLoanPurpose, setReqLoanPurpose] = useState<string>('ক্ষুদ্র ব্যবসা সম্প্রসারণ');
  const [isSubmittingLoan, setIsSubmittingLoan] = useState(false);
  const [loanAppMessage, setLoanAppMessage] = useState<{ type: 'success' | 'error'; text: string; whatsappUrl?: string } | null>(null);

  const refreshData = () => {
    const updatedM = memberService.getMemberById(memberId);
    setMember(updatedM);
    setLoans(memberService.getLoansByMemberId(memberId));
    setLoanRequests(memberService.getLoanRequestsByMember(memberId));
    setPaymentRequests(memberService.getPaymentRequestsByMember(memberId));
    setProfileRequests(memberService.getProfileRequestsByMember(memberId));
    setReceipts(memberService.getReceiptsByMember(memberId));
    const ids = [memberId, updatedM?.id, updatedM?.userId].filter((x): x is string => Boolean(x));
    setMemberNotices(noticeService.getPublishedNotices('MEMBERS', ids));
  };

  useEffect(() => {
    refreshData();
    const handleSync = () => refreshData();
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_members_updated', handleSync);
    window.addEventListener('bbl_loans_updated', handleSync);
    window.addEventListener('bbl_receipts_updated', handleSync);
    window.addEventListener('bbl_local_storage_mutated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_members_updated', handleSync);
      window.removeEventListener('bbl_loans_updated', handleSync);
      window.removeEventListener('bbl_receipts_updated', handleSync);
      window.removeEventListener('bbl_local_storage_mutated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [memberId]);

  const [cloudState, setCloudState] = useState<CloudSyncState>(() => cloudSyncService.getState());
  const [cloudConnecting, setCloudConnecting] = useState(false);

  useEffect(() => {
    return cloudSyncService.subscribe(setCloudState);
  }, []);

  usePortalUsageGuard(
    'MEMBER',
    member?.id || memberId,
    cloudState.userUid,
    cloudState.isCloudAdmin
  );

  const handleConnectAndFlushCloud = async () => {
    setCloudConnecting(true);
    try {
      if (!cloudState.userEmail) {
        const res = await cloudSyncService.connectGoogleCloud();
        if (!res.success) {
          setPayMessage({ type: 'error', text: res.message });
          return;
        }
        await cloudSyncService.waitForSyncReady(15000);
      }
      await cloudSyncService.flushPendingScopedRequests();
      refreshData();
    } finally {
      setCloudConnecting(false);
    }
  };

  const eligibility = useMemo(() => {
    return memberService.checkLoanEligibility(memberId);
  }, [memberId, member]);

  // Active Loan & Schedule Analysis (aligned with memberService.getMemberFinancialTotals focusLoan)
  const primaryLoan = useMemo(() => {
    if (loans.length === 0) return null;
    if (member?.activeLoanId) {
      const activeMatch = loans.find((l) => l.id === member.activeLoanId);
      if (activeMatch) return activeMatch;
    }
    return loans.find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE') || loans[0];
  }, [loans, member?.activeLoanId]);

  // Overdue Installments & Overdue Amount
  const { overdueCount, overdueAmount } = useMemo(() => {
    if (!primaryLoan?.schedule || primaryLoan.schedule.length === 0) {
      return { overdueCount: 0, overdueAmount: 0 };
    }
    const overdueList = primaryLoan.schedule.filter((s) => s.status === 'OVERDUE');
    const amt = overdueList.reduce((acc, s) => acc + (s.totalAmount - (s.paidAmount || 0)), 0);
    return { overdueCount: overdueList.length, overdueAmount: amt };
  }, [primaryLoan]);

  // Primary Savings Status Mapping
  const primarySavingsInfo = useMemo(() => {
    if (!member) {
      return {
        label: 'জমা হয়নি',
        color: 'bg-rose-100 text-rose-800 border-rose-200',
        dot: 'bg-rose-500',
        detail: 'প্রাথমিক সঞ্চয় জমা দেওয়া হয়নি।',
      };
    }
    const hasPendingSavings = paymentRequests.some(
      (p) => p.type === 'SAVINGS_DEPOSIT' && p.status === 'PENDING'
    );
    if (member.initialSavingsStatus === 'PAID') {
      return {
        label: 'অনুমোদিত ও পোস্ট করা হয়েছে',
        color: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        dot: 'bg-emerald-500',
        detail: `নির্ধারিত ৳${member.initialSavingsRequired} পূর্ণ পরিশোধিত ও লেজারে অন্তর্ভুক্ত।`,
      };
    }
    if (hasPendingSavings) {
      return {
        label: 'জমার অনুরোধ অপেক্ষমাণ',
        color: 'bg-amber-100 text-amber-800 border-amber-300',
        dot: 'bg-amber-500',
        detail: 'আপনার প্রেরিত প্রাথমিক সঞ্চয় অনুরোধটি অফিস অনুমোদনের অপেক্ষায় রয়েছে।',
      };
    }
    if (member.initialSavingsStatus === 'PARTIAL' || member.initialSavingsPaid > 0) {
      return {
        label: 'জমা যাচাইাধীন',
        color: 'bg-blue-100 text-blue-800 border-blue-300',
        dot: 'bg-blue-500',
        detail: `আংশিক ৳${member.initialSavingsPaid} জমা হয়েছে, অবশিষ্ট ৳${Math.max(0, member.initialSavingsRequired - member.initialSavingsPaid)} বাকি।`,
      };
    }
    return {
      label: 'জমা হয়নি',
      color: 'bg-rose-100 text-rose-800 border-rose-200',
      dot: 'bg-rose-500',
      detail: `প্রাথমিক সঞ্চয় বাবদ ৳${member.initialSavingsRequired || 500} বকেয়া রয়েছে।`,
    };
  }, [member, paymentRequests]);

  const memberTotals = useMemo(
    () => memberService.getMemberFinancialTotals(memberId),
    [memberId, member, loans, receipts]
  );

  // Active official receipts (canonical order & deduplication shared identically with Admin MemberProfileDetail)
  const { visibleReceipts, installmentReceipts, voucherAndFeeReceipts } = useMemo(
    () => buildCanonicalMemberReceipts(receipts, loans),
    [receipts, loans]
  );

  // Savings Ledger entries: chronologically ordered with running balances
  // Reconstructed from initial savings, combined installment receipts, approved requests, journal ledger & withdrawals (no receipt required for savings)
  const savingsLedger = useMemo(() => {
    if (!member) return [];
    const entries: {
      id: string;
      date: string;
      description: string;
      deposit: number;
      withdrawal: number;
      balance: number;
      receiptNumber?: string;
      status: 'POSTED' | 'PENDING';
    }[] = [];

    const seenTrxIds = new Set<string>();
    const seenReceiptNos = new Set<string>();

    // 1. Official Posted Receipts with Savings component (Combined kisti+savings OR legacy SAVINGS_DEPOSIT)
    receipts
      .filter((r) => r.postedStatus !== 'REVERSED')
      .forEach((r) => {
        let savAmt = 0;
        if (typeof r.currentSavingsDeposit === 'number' && r.currentSavingsDeposit > 0) {
          savAmt = r.currentSavingsDeposit;
        } else if (r.itemizedLines && r.itemizedLines.length > 0) {
          savAmt = r.itemizedLines
            .filter((l) => l.label.includes('সঞ্চয়') || l.label.includes('সঞ্চয়') || l.label.includes('Savings'))
            .reduce((s, l) => s + (Number(l.amount) || 0), 0);
        } else if (r.type === 'SAVINGS_DEPOSIT') {
          savAmt = r.amount || 0;
        }
        if (savAmt > 0) {
          if (r.transactionId) seenTrxIds.add(r.transactionId);
          if (r.receiptNumber) seenReceiptNos.add(r.receiptNumber);
          entries.push({
            id: r.receiptNumber || r.transactionId || `SAV-RCP-${entries.length + 1}`,
            date: r.paymentDate,
            description:
              r.type === 'LOAN_INSTALLMENT'
                ? `কিস্তির সাথে সঞ্চয় জমা${r.receiptNumber ? ` (কিস্তি রশিদ #${r.receiptNumber})` : ''}`
                : r.detailsNote || 'সঞ্চয় আমানত জমা',
            deposit: savAmt,
            withdrawal: 0,
            balance: 0,
            receiptNumber: r.type === 'LOAN_INSTALLMENT' ? r.receiptNumber : undefined,
            status: 'POSTED',
          });
        }
      });

    // 2. Approved savings payment requests that did not issue a receipt (new no-receipt policy)
    paymentRequests
      .filter(
        (p) =>
          p.status === 'APPROVED' &&
          (p.type === 'SAVINGS_DEPOSIT' || (p.type === 'COMBINED' && (p.savingsAmount || 0) > 0))
      )
      .forEach((p) => {
        if (p.postedTransactionId && seenTrxIds.has(p.postedTransactionId)) return;
        if (p.generatedReceiptNumber && seenReceiptNos.has(p.generatedReceiptNumber)) return;
        const amt =
          p.type === 'COMBINED'
            ? Number(p.savingsAmount) || 0
            : Number(p.savingsAmount ?? p.requestedAmount) || 0;
        if (amt <= 0) return;
        if (p.postedTransactionId) seenTrxIds.add(p.postedTransactionId);
        entries.push({
          id: p.id,
          date: p.depositDate || p.submittedDate,
          description: `অনুমোদিত সঞ্চয় জমা (${p.paymentMethod})`,
          deposit: amt,
          withdrawal: 0,
          balance: 0,
          status: 'POSTED',
        });
      });

    // 3. Direct Journal Transactions (SAVINGS deposits & withdrawals not yet counted)
    try {
      const rawTrx = localStorage.getItem('bbl_transactions_v1');
      if (rawTrx) {
        const parsed = JSON.parse(rawTrx);
        if (Array.isArray(parsed)) {
          parsed.forEach((t: any) => {
            if (!t || t.approvalStatus !== 'POSTED') return;
            if (t.referenceType !== 'SAVINGS') return;
            const belongs =
              t.referenceId === member.id ||
              (typeof t.referenceName === 'string' && t.referenceName.includes(`(${member.id})`));
            if (!belongs) return;
            if (t.id && seenTrxIds.has(t.id)) return;
            if (t.receiptNumber && seenReceiptNos.has(t.receiptNumber)) return;
            const amt = Number(t.amount) || 0;
            if (amt <= 0) return;
            if (t.id) seenTrxIds.add(t.id);
            const isWithdrawal =
              String(t.transactionType || '').includes('উত্তোলন') ||
              String(t.transactionType || '').toLowerCase().includes('withdraw') ||
              String(t.id || '').startsWith('TRX-WTH');
            entries.push({
              id: t.id || `SAV-TRX-${entries.length + 1}`,
              date: t.date || member.admissionDate || '',
              description: t.transactionType || (isWithdrawal ? 'সঞ্চয় উত্তোলন' : 'সঞ্চয় আমানত জমা'),
              deposit: isWithdrawal ? 0 : amt,
              withdrawal: isWithdrawal ? amt : 0,
              balance: 0,
              status: 'POSTED',
            });
          });
        }
      }
    } catch {}

    // 4. Initial Savings & Legacy Reconciliation so ledger totals strictly match member totals
    const postedDepositSum = entries
      .filter((e) => e.status === 'POSTED')
      .reduce((s, e) => s + e.deposit, 0);
    if (member.initialSavingsPaid > 0 && !seenReceiptNos.has(member.initialSavingsReceiptRef || '__NONE__')) {
      const missingFromTotal = Math.max(0, (member.totalSavingsDeposits || 0) - postedDepositSum);
      const initAmt = Math.min(member.initialSavingsPaid, missingFromTotal || member.initialSavingsPaid);
      if (initAmt > 0 && postedDepositSum < (member.totalSavingsDeposits || 0)) {
        entries.push({
          id: 'INIT-SAVINGS',
          date: member.admissionDate || 'ভর্তিকালীন',
          description: 'প্রাথমিক সদস্যপদ সঞ্চয় আমানত',
          deposit: initAmt,
          withdrawal: 0,
          balance: 0,
          status: 'POSTED',
        });
      }
    }
    const finalDepSum = entries
      .filter((e) => e.status === 'POSTED')
      .reduce((s, e) => s + e.deposit, 0);
    if ((member.totalSavingsDeposits || 0) > finalDepSum) {
      entries.push({
        id: 'SAV-DIRECT-SUM',
        date: member.updatedAt ? member.updatedAt.split('T')[0] : member.admissionDate || '—',
        description: 'কাউন্টার / সরাসরি সঞ্চয় আমানত',
        deposit: (member.totalSavingsDeposits || 0) - finalDepSum,
        withdrawal: 0,
        balance: 0,
        status: 'POSTED',
      });
    }
    const finalWthSum = entries
      .filter((e) => e.status === 'POSTED')
      .reduce((s, e) => s + e.withdrawal, 0);
    if ((member.totalSavingsWithdrawals || 0) > finalWthSum) {
      entries.push({
        id: 'SAV-WTH-SUM',
        date: member.updatedAt ? member.updatedAt.split('T')[0] : member.admissionDate || '—',
        description: 'সঞ্চয় উত্তোলন',
        deposit: 0,
        withdrawal: (member.totalSavingsWithdrawals || 0) - finalWthSum,
        balance: 0,
        status: 'POSTED',
      });
    }

    // Sort posted entries chronologically before appending pending requests
    entries.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // 5. Pending requests
    const pendingSavings = paymentRequests.filter(
      (p) =>
        p.status === 'PENDING' &&
        (p.type === 'SAVINGS_DEPOSIT' || (p.type === 'COMBINED' && (p.savingsAmount || 0) > 0))
    );
    pendingSavings.forEach((p) => {
      const amt =
        p.type === 'COMBINED'
          ? Number(p.savingsAmount) || 0
          : Number(p.savingsAmount ?? p.requestedAmount) || 0;
      if (amt <= 0) return;
      entries.push({
        id: p.id,
        date: p.depositDate || p.submittedDate,
        description:
          p.type === 'COMBINED'
            ? 'কিস্তির সাথে সঞ্চয় জমার অনুরোধ (যাচাইাধীন)'
            : 'অনলাইন সঞ্চয় জমার অনুরোধ (যাচাইাধীন)',
        deposit: amt,
        withdrawal: 0,
        balance: 0,
        status: 'PENDING',
      });
    });

    // Calculate running balance for posted entries
    let running = 0;
    entries.forEach((e) => {
      if (e.status === 'POSTED') {
        running += e.deposit - e.withdrawal;
        e.balance = Math.max(0, running);
      } else {
        e.balance = Math.max(0, running);
      }
    });

    return entries.reverse(); // latest first
  }, [member, receipts, paymentRequests]);

  if (!member) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-100 font-bengali">
        <div className="p-8 rounded-3xl bg-white border border-slate-200 text-center space-y-4 max-w-md shadow-lg">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
          <h3 className="font-bold text-slate-900 text-base">সদস্য একাউন্ট খুঁজে পাওয়া যায়নি</h3>
          <button
            onClick={onLogout}
            className="px-5 py-2.5 rounded-xl bg-blue-700 text-white font-bold text-xs cursor-pointer hover:bg-blue-800"
          >
            লগইন পেজে ফিরে যান
          </button>
        </div>
      </div>
    );
  }

  // Handle Installment / Savings / Combined Payment Submit with Idempotency Protection
  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paySubmittingRef.current || isSubmittingPay) return;
    paySubmittingRef.current = true;
    let keepLockedForClose = false;
    try {
      const instAmt =
        payType === 'COMBINED'
          ? Math.max(0, Number(payAmount) || 0)
          : payType === 'LOAN_INSTALLMENT'
          ? Math.max(0, Number(payAmount) || 0)
          : 0;
      const savAmt =
        payType === 'COMBINED'
          ? Math.max(0, Number(paySavingsPart) || 0)
          : payType === 'SAVINGS_DEPOSIT'
          ? Math.max(0, Number(payAmount) || 0)
          : 0;
      const totalReqAmt = instAmt + savAmt;

      if (payType === 'COMBINED' && (instAmt <= 0 || savAmt <= 0)) {
        setPayMessage({ type: 'error', text: 'একসাথে জমার ক্ষেত্রে কিস্তি ও সঞ্চয় উভয় খাতে সঠিক পরিমাণ লিখুন।' });
        return;
      }
      if (totalReqAmt <= 0) {
        setPayMessage({ type: 'error', text: 'সঠিক টাকার পরিমাণ লিখুন।' });
        return;
      }

      setIsSubmittingPay(true);
      setPayMessage(null);

      const idempotencyKey = `MEM-PAY-${member.id}-${Date.now()}-${Math.floor(Math.random() * 89999 + 10000)}`;

      const res = memberService.submitPaymentRequest({
        idempotencyKey,
        memberId: member.id,
        memberName: member.fullNameBn,
        memberUserId: member.userId,
        loanId: payType !== 'SAVINGS_DEPOSIT' ? member.activeLoanId : undefined,
        type: payType,
        installmentNumber: payType !== 'SAVINGS_DEPOSIT' ? (primaryLoan?.installmentsPaidCount || 0) + 1 : undefined,
        dueAmount: member.nextInstallmentAmount || totalReqAmt,
        requestedAmount: totalReqAmt,
        installmentAmount: instAmt > 0 ? instAmt : undefined,
        savingsAmount: savAmt > 0 ? savAmt : undefined,
        depositDate: payDate || undefined,
        paymentMethod: payMethod,
        transactionReference: payTrxRef.trim() || undefined,
        paymentEvidenceUrl: payEvidenceUrl || undefined,
      });

      if (res.success) {
        const flushRes = await cloudSyncService.flushPendingScopedRequests();
        setIsSubmittingPay(false);
        refreshData();
        if (flushRes.needsGoogleAuth) {
          const typeLabel =
            payType === 'COMBINED'
              ? `কিস্তি (৳${instAmt}) + সঞ্চয় (৳${savAmt})`
              : payType === 'LOAN_INSTALLMENT'
              ? 'ঋণ কিস্তি'
              : 'সঞ্চয় জমা';
          const waText = `BBL SOMITI — সদস্য পেমেন্ট অনুরোধ\nসদস্য: ${member.fullNameBn} (${member.userId || member.id})\nধরন: ${typeLabel}\nমোট পরিমাণ: ৳ ${totalReqAmt.toLocaleString()}\nজমার তারিখ: ${payDate}\nমাধ্যম: ${payMethod}${payTrxRef ? `\nTrxID: ${payTrxRef}` : ''}`;
          setPayMessage({
            type: 'error',
            text: 'রিকোয়েস্ট আপনার ফোনে সেভ হয়েছে। সরাসরি অফিসের অনুমোদন কেন্দ্রে পাঠাতে "১-ক্লিকে অনলাইনে যুক্ত হোন" অথবা নিচের WhatsApp বাটনে চাপ দিন।',
            whatsappUrl: buildAdminWhatsappUrl(waText),
          });
        } else {
          keepLockedForClose = true;
          setPayMessage({ type: 'success', text: res.message });
          setTimeout(() => {
            setShowPaymentModal(false);
            setPayMessage(null);
            setPayTrxRef('');
            setPayEvidenceUrl('');
            setPayDate(new Date().toISOString().split('T')[0]);
          }, 1500);
        }
      } else {
        setIsSubmittingPay(false);
        setPayMessage({ type: 'error', text: res.message });
      }
    } finally {
      setIsSubmittingPay(false);
      if (!keepLockedForClose) {
        paySubmittingRef.current = false;
      }
    }
  };

  // Handle Loan Application Submit (Always submits a PENDING request to Admin)
  const handleLoanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eligibility.isEligible) {
      setLoanAppMessage({
        type: 'error',
        text: `ঋণ আবেদনের পূর্বে নীতিমালা পূরণ আবশ্যক: ${eligibility.missingReasons.join(', ')}`,
      });
      return;
    }

    setIsSubmittingLoan(true);
    setLoanAppMessage(null);

    const calcInstCount = getRecommendedInstallmentCount(reqLoanFrequency, reqLoanTenure);
    const res = memberService.submitLoanRequest({
      memberId: member.id,
      requestedAmount: reqLoanAmount,
      tenureMonths: reqLoanTenure,
      durationMonths: reqLoanTenure,
      repaymentFrequency: reqLoanFrequency,
      installmentCount: calcInstCount,
      purpose: reqLoanPurpose,
    });

    if (res.success) {
      const flushRes = await cloudSyncService.flushPendingScopedRequests();
      setIsSubmittingLoan(false);
      refreshData();

      if (flushRes.needsGoogleAuth) {
        const waText = `BBL SOMITI — সদস্য ঋণ আবেদন অনুরোধ\nসদস্য: ${member.fullNameBn} (${member.userId || member.id})\nপরিমাণ: ৳ ${reqLoanAmount.toLocaleString()}\nধরন: ${reqLoanFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} (${formatLoanDurationLabelBn(reqLoanTenure)})\nউদ্দেশ্য: ${reqLoanPurpose}`;
        setLoanAppMessage({
          type: 'error',
          text: 'ঋণ আবেদনটি আপনার ডিভাইসে সেভ হয়েছে। সরাসরি অফিসে পাঠাতে "১-ক্লিকে অনলাইনে যুক্ত হোন" অথবা নিচের WhatsApp বাটনে চাপ দিন।',
          whatsappUrl: buildAdminWhatsappUrl(waText),
        });
      } else {
        setLoanAppMessage({ type: 'success', text: res.message });
        setTimeout(() => {
          setShowLoanModal(false);
          setLoanAppMessage(null);
        }, 1600);
      }
    } else {
      setIsSubmittingLoan(false);
      setLoanAppMessage({ type: 'error', text: res.message });
    }
  };

  // Member portal strictly operates in Read-Only mode for personal/nominee/guarantor records.
  // Any correction requests go exclusively through Helpline / Customer Care -> Admin approval.

  // Has valid nominee & guarantor
  const hasNominee = !!(member.nominee && member.nominee.name && member.nominee.name.trim().length > 0);
  const hasGuarantor = !!(member.guarantor && member.guarantor.name && member.guarantor.name.trim().length > 0);

  const pendingLocalSyncCount = useMemo(
    () => cloudSyncService.getPendingLocalSyncCount(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cloudState, member, paymentRequests, loanRequests, profileRequests]
  );

  // Member Receipt helpers with exact আগের জমা / এখনকার জমা / মোট জমা
  const enrichMemberReceipt = (r: OfficialReceipt): OfficialReceipt => ({
    ...r,
    variant: 'MEMBER',
    memberMobile: r.memberMobile || member.mobileNumber,
  });

  const findLoanInstallmentReceipt = (
    loan: MemberLoan,
    installmentIndex: number
  ): OfficialReceipt | null => {
    const schedule = loan.schedule || [];
    const inst = schedule[installmentIndex];
    if (!inst) return null;
    const paidAmt = inst.paidAmount || inst.totalAmount || 0;

    const loanInstallmentReceipts = receipts
      .filter((r) => {
        const rNo = String(r.receiptNumber || '').trim();
        return (
          r.postedStatus !== 'REVERSED' &&
          (Number(r.amount) || 0) > 0 &&
          r.type === 'LOAN_INSTALLMENT' &&
          (!r.loanId || r.loanId === loan.id) &&
          Boolean(rNo) &&
          !/^LV-/i.test(rNo) &&
          !/^RCP-.*-K\d+$/i.test(rNo) &&
          !/^(RCP-MC-|RCP-ST-|ADJ-|BAL-ADJ-|TRX-CONTRA-)/i.test(rNo) &&
          !r.detailsNote?.includes('বিতরণ') &&
          !r.detailsNote?.includes('Disbursed') &&
          !r.detailsNote?.includes('Disbursement')
        );
      })
      .sort((a, b) => {
        const cmpDate = (a.paymentDate || '').localeCompare(b.paymentDate || '');
        if (cmpDate !== 0) return cmpDate;
        return (a.installmentNumber || 0) - (b.installmentNumber || 0);
      });

    const matchedReceipt =
      loanInstallmentReceipts.find(
        (r) =>
          r.installmentNumber === inst.installmentNumber ||
          (inst.paidDate &&
            r.paymentDate === inst.paidDate &&
            Math.abs((r.currentInstallmentPaid ?? r.amount) - paidAmt) <= 1) ||
          r.detailsNote?.includes(`${inst.installmentNumber} নং কিস্তি`)
      ) ||
      (!loanInstallmentReceipts[installmentIndex]?.installmentNumber
        ? loanInstallmentReceipts[installmentIndex]
        : undefined);

    return matchedReceipt ? enrichMemberReceipt(matchedReceipt) : null;
  };

  // Member-safe AI Snapshot (strictly excludes internal profit rates & principal/profit margins)
  const memberAiSnapshot = useMemo(() => {
    return {
      memberId: member.id,
      userId: member.userId,
      fullNameBn: member.fullNameBn,
      mobileNumber: member.mobileNumber,
      status: member.status,
      admissionFeeStatus: member.admissionFeeStatus,
      insuranceStatus: member.insuranceStatus,
      initialSavingsStatus: member.initialSavingsStatus,
      initialSavingsPaid: member.initialSavingsPaid,
      initialSavingsRequired: member.initialSavingsRequired,
      totalSavingsDeposits: member.totalSavingsDeposits,
      totalSavingsWithdrawals: member.totalSavingsWithdrawals,
      currentSavingsBalance: member.currentSavingsBalance,
      hasNominee,
      hasGuarantor,
      eligibility,
      overdueCount,
      overdueAmount,
      loans: loans.map((l) => ({
        id: l.id,
        approvedAmount: l.approvedAmount,
        totalPayableAmount: l.totalPayableAmount,
        totalPaidAmount: (l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0),
        installmentsPaidCount: l.installmentsPaidCount,
        totalInstallments: l.totalInstallments,
        monthlyInstallmentAmount: l.monthlyInstallmentAmount,
        nextInstallmentDueDate: l.nextInstallmentDueDate,
        loanStatus: l.loanStatus,
      })),
      pendingPaymentRequestsCount: paymentRequests.filter((p) => p.status === 'PENDING').length,
      pendingLoanRequestsCount: loanRequests.filter((l) => l.status === 'PENDING').length,
      pendingProfileRequestsCount: profileRequests.filter((p) => p.status === 'PENDING').length,
      recentReceipts: receipts.slice(0, 8).map((r) => ({
        receiptNumber: r.receiptNumber,
        type: r.type,
        amount: r.amount,
        paymentDate: r.paymentDate,
        paymentMethod: r.paymentMethod,
      })),
      pendingLocalSyncCount,
      cloudConnected: !!cloudState.userEmail,
    };
  }, [
    member,
    hasNominee,
    hasGuarantor,
    eligibility,
    overdueCount,
    overdueAmount,
    loans,
    paymentRequests,
    loanRequests,
    profileRequests,
    receipts,
    pendingLocalSyncCount,
    cloudState.userEmail,
  ]);

  const handleMemberAiAction = async (
    action: PortalAiAction
  ): Promise<{ success: boolean; message: string }> => {
    const VALID_TABS = [
      'OVERVIEW',
      'LOANS',
      'SAVINGS',
      'PAYMENTS',
      'RECEIPTS',
      'NOTICES',
      'HELPLINE',
    ] as const;

    switch (action.actionType) {
      case 'NAVIGATE_TAB': {
        const rawTab = action.actionTab === 'PROFILE_REQUEST' ? 'HELPLINE' : action.actionTab;
        const target = rawTab as (typeof VALID_TABS)[number];
        if (target && VALID_TABS.includes(target)) {
          handleSelectMemberTab(target);
          return { success: true, message: 'নির্ধারিত সেকশন খোলা হয়েছে।' };
        }
        return { success: false, message: 'সঠিক ট্যাব পাওয়া যায়নি।' };
      }
      case 'OPEN_DEPOSIT_MODAL': {
        if (action.paymentType === 'SAVINGS_DEPOSIT') {
          setPayType('SAVINGS_DEPOSIT');
          setPayAmount(typeof action.amount === 'number' && action.amount > 0 ? action.amount : 500);
        } else {
          setPayType('LOAN_INSTALLMENT');
          setPayAmount(
            typeof action.amount === 'number' && action.amount > 0
              ? action.amount
              : member.nextInstallmentAmount || 1000
          );
        }
        setShowPaymentModal(true);
        return { success: true, message: 'পেমেন্ট অনুরোধের ফর্ম খোলা হয়েছে।' };
      }
      case 'OPEN_LATEST_RECEIPT': {
        if (visibleReceipts.length > 0) {
          setSelectedReceipt(enrichMemberReceipt(visibleReceipts[0]));
          return { success: true, message: 'আপনার সর্বশেষ মানি রসিদ খোলা হয়েছে।' };
        }
        return { success: false, message: 'এখনো কোনো কিস্তি/অফিসিয়াল রসিদ পাওয়া যায়নি (সঞ্চয়ের জন্য আলাদা রশিদ হয় না)।' };
      }
      case 'SUBMIT_PROFILE_UPDATE':
      case 'SUBMIT_CORRECTION_TO_CARE':
      case 'SEND_SOMITI_EMAIL': {
        const subject = (
          action.ticketSubject ||
          (action.profileField
            ? `তথ্য সংশোধন অনুরোধ (${action.profileField})`
            : 'সমিতির অফিসিয়াল ইমেইল ও তথ্য সহায়তা')
        ).trim();
        const details = (
          action.ticketMessage ||
          (action.proposedValue
            ? `সদস্য আইডি ${member.userId || member.id} এর ${action.profileField || 'প্রোফাইল'} তথ্যের প্রস্তাবিত সংশোধন: ${action.proposedValue}`
            : '')
        ).trim();

        if (!details) {
          setCareInitialSubTab('EMAIL');
          handleSelectMemberTab('HELPLINE');
          return {
            success: true,
            message: 'সদস্য পোর্টাল থেকে সরাসরি এডিট বন্ধ রয়েছে — হেল্পলাইন ও ইমেইল ফর্ম খোলা হয়েছে।',
          };
        }

        try {
          await customerCareService.createThread({
            memberId: member.id,
            memberUserId: member.userId,
            memberName: member.fullNameBn,
            memberMobile: member.mobileNumber,
            channel: 'EMAIL_INQUIRY',
            subject,
            category: action.ticketCategory || 'তথ্য সংশোধন অনুরোধ',
            priority: 'HIGH',
            initialMessage: details,
            memberContextSnapshot: memberAiSnapshot,
          });
          setCareInitialSubTab('EMAIL');
          handleSelectMemberTab('HELPLINE');
          return {
            success: true,
            message: 'আপনার অনুরোধটি কাস্টমার কেয়ার ও অফিস ইনবক্সে পাঠানো হয়েছে। যাচাই করে আপডেট করা হবে।',
          };
        } catch {
          setCareInitialSubTab('EMAIL');
          handleSelectMemberTab('HELPLINE');
          return {
            success: false,
            message: 'সরাসরি পাঠানো যায়নি — অনুগ্রহ করে হেল্পলাইন ও ইমেইল ফর্ম থেকে পুনরায় পাঠান।',
          };
        }
      }
      case 'SUBMIT_SUPPORT_TICKET':
      case 'ESCALATE_URGENT_HUMAN': {
        const isUrgent = action.actionType === 'ESCALATE_URGENT_HUMAN';
        const subj = (
          action.ticketSubject ||
          (isUrgent ? 'জরুরি মানবিক কাস্টমার কেয়ার সহায়তা' : 'লাইভ কাস্টমার কেয়ার সহায়তা')
        ).trim();
        const msg = (
          action.ticketMessage ||
          (isUrgent
            ? 'জরুরি: অনুগ্রহ করে একজন ফ্রি পার্টনার, ম্যানেজার বা স্টাফ সদস্যের সাথে লাইভ চ্যাটে সংযুক্ত করুন।'
            : subj)
        ).trim();

        try {
          await customerCareService.createThread({
            memberId: member.id,
            memberUserId: member.userId,
            memberName: member.fullNameBn,
            memberMobile: member.mobileNumber,
            channel: 'LIVE_CHAT',
            subject: subj,
            category: action.ticketCategory || 'লাইভ কাস্টমার কেয়ার',
            priority: isUrgent ? 'URGENT' : 'HIGH',
            initialMessage: msg,
            memberContextSnapshot: memberAiSnapshot,
          });
          setCareInitialSubTab('LIVE_CHAT');
          handleSelectMemberTab('HELPLINE');
          return {
            success: true,
            message: isUrgent
              ? 'জরুরি অনুরোধ ফ্রি পার্টনার, ম্যানেজার ও স্টাফদের লাইভ চ্যাট কিউতে পাঠানো হয়েছে।'
              : 'লাইভ চ্যাট টিকিট কাস্টমার কেয়ারে পাঠানো হয়েছে।',
          };
        } catch {
          setCareInitialSubTab('LIVE_CHAT');
          handleSelectMemberTab('HELPLINE');
          return { success: false, message: 'লাইভ চ্যাট খোলা হয়েছে — অনুগ্রহ করে এখান থেকে বার্তা পাঠান।' };
        }
      }
      case 'SUBMIT_PAYMENT_REQUEST': {
        const amt = Number(action.amount) || 0;
        if (amt <= 0) {
          setShowPaymentModal(true);
          return { success: true, message: 'টাকার পরিমাণ উল্লেখ করতে পেমেন্ট ফর্ম খোলা হয়েছে।' };
        }
        const pType = action.paymentType === 'SAVINGS_DEPOSIT' ? 'SAVINGS_DEPOSIT' : 'LOAN_INSTALLMENT';
        const pMethod = (['BKASH', 'NAGAD', 'ROCKET', 'BANK', 'CASH'].includes(
          (action.paymentMethod || '').toUpperCase()
        )
          ? (action.paymentMethod || '').toUpperCase()
          : 'BKASH') as 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK' | 'CASH';
        const res = memberService.submitPaymentRequest({
          idempotencyKey: `MEM-AI-${member.id}-${Date.now()}-${Math.floor(Math.random() * 89999 + 10000)}`,
          memberId: member.id,
          memberName: member.fullNameBn,
          memberUserId: member.userId,
          loanId: member.activeLoanId,
          type: pType,
          installmentNumber: (primaryLoan?.installmentsPaidCount || 0) + 1,
          dueAmount: member.nextInstallmentAmount || amt,
          requestedAmount: amt,
          paymentMethod: pMethod,
          transactionReference: action.transactionReference || '',
        });
        if (res.success) {
          await cloudSyncService.flushPendingScopedRequests();
          refreshData();
        }
        return { success: res.success, message: res.message };
      }
      case 'SUBMIT_LOAN_REQUEST': {
        if (!eligibility.isEligible) {
          setCareInitialSubTab('EMAIL');
          handleSelectMemberTab('HELPLINE');
          return {
            success: false,
            message: `ঋণ আবেদনের শর্ত অসম্পূর্ণ: ${eligibility.missingReasons.join(', ')}। হেল্পলাইনে যোগাযোগ করুন।`,
          };
        }
        const amt = Number(action.amount) || 0;
        if (amt <= 0) {
          setShowLoanModal(true);
          return { success: true, message: 'ঋণ আবেদনের ফর্ম খোলা হয়েছে।' };
        }
        const tenure = Number(action.tenureMonths) || 12;
        const freq: RepaymentFrequency =
          (action as { repaymentFrequency?: RepaymentFrequency }).repaymentFrequency || 'MONTHLY';
        const res = memberService.submitLoanRequest({
          memberId: member.id,
          requestedAmount: amt,
          tenureMonths: tenure,
          durationMonths: tenure,
          repaymentFrequency: freq,
          installmentCount: getRecommendedInstallmentCount(freq, tenure),
          purpose: action.purpose || 'ক্ষুদ্র ব্যবসা সম্প্রসারণ',
        });
        if (res.success) {
          await cloudSyncService.flushPendingScopedRequests();
          refreshData();
        }
        return { success: res.success, message: res.message };
      }
      case 'SYNC_CLOUD': {
        await handleConnectAndFlushCloud();
        return { success: true, message: 'আপনার সব অপেক্ষমাণ রিকোয়েস্ট ক্লাউডে পাঠানো হয়েছে।' };
      }
      case 'MARK_RESOLVED': {
        return { success: true, message: 'সমস্যাটি সমাধানকৃত হিসেবে চিহ্নিত হয়েছে।' };
      }
      default:
        return { success: true, message: 'সম্পন্ন হয়েছে।' };
    }
  };

  return (
    <MobileDrawerProvider desktopBreakpointPx={768}>
      <div className="min-h-screen bg-[#f1faf5] text-[#07261b] font-sans antialiased font-bengali">
      <LiveNoticeToast
        lang={lang}
        audienceFilter={['ALL', 'MEMBERS']}
        recipientIds={[memberId, member?.id, member?.userId].filter((x): x is string => Boolean(x))}
        onNoticeReceived={() => {
          const ids = [memberId, member?.id, member?.userId].filter((x): x is string => Boolean(x));
          setMemberNotices(noticeService.getPublishedNotices('MEMBERS', ids));
        }}
        onActionClick={() => setActiveTab('NOTICES')}
      />
      {/* Deep Forest Emerald Curved Banking Hero Header */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white pb-10 sm:pb-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(141,246,192,0.18),transparent_55%)]" />

        {/* Top Utility Navigation Strip */}
        <div className="relative z-10 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-3 flex items-center justify-between gap-2 border-b border-white/10">
          <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
            <MemberMobileHeaderTrigger isBn={isBn} />

            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white font-extrabold flex items-center justify-center shadow-sm overflow-hidden p-0.5 border border-emerald-200/60 shrink-0">
              <img src={logoUrl || '/bbl-logo.png'} alt="BBL Logo" className="w-full h-full object-contain rounded-lg" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-white leading-tight truncate">
                {cleanSomitiBn}
              </h1>
              <p className="text-xs text-emerald-200/90 font-semibold truncate flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#8df6c0] shrink-0" />
                <span className="truncate">{isBn ? 'সদস্য পোর্টাল' : `${somitiNameEn} · Member Portal`}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {cloudState.userEmail && (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-emerald-100 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-[#7beab3]" />
                <span>{isBn ? 'লাইভ সংযুক্ত' : 'Live Connected'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAiAssistant(true)}
              title="AI সমাধান"
              className="min-w-[42px] min-h-[42px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#a7f3cd] shrink-0" />
              <span className="hidden sm:inline">AI সমাধান</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const ids = [memberId, member?.id, member?.userId].filter((x): x is string => Boolean(x));
                setMemberNotices(noticeService.getPublishedNotices('MEMBERS', ids));
                handleSelectMemberTab('NOTICES');
              }}
              className="relative min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer transition-colors"
              title="নোটিশ ও আপডেট"
            >
              <Bell className="w-4 h-4 text-emerald-100" />
              {memberNotices.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                  {memberNotices.length}
                </span>
              )}
            </button>
            <div className="hidden md:flex items-center gap-2 text-xs text-white/90 bg-white/10 px-3 py-1.5 rounded-xl border border-white/15">
              <span className="font-bold text-white">{member.fullNameBn}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-400/20 text-[#b9f7d7] font-mono text-xs font-bold">
                {member.userId || member.id}
              </span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/80 border border-white/15 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">{isBn ? 'লগআউট' : 'Logout'}</span>
            </button>
          </div>
        </div>

        {/* Hero Identity, Prominent Balance & Quick Actions */}
        <div className="relative z-10 max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            {/* Left: Member Photo, Greeting & Identity */}
            <div className="flex items-start sm:items-center gap-3.5 sm:gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 overflow-hidden shrink-0 flex items-center justify-center font-bold text-white text-xl border-2 border-emerald-200/40 shadow-md">
                {member.photoUrl ? (
                  <img src={member.photoUrl} alt={member.fullNameBn} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[#b9f7d7] font-serif font-black">{member.fullNameBn.slice(0, 1)}</span>
                )}
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight font-display truncate">
                    {member.fullNameBn}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono tracking-wider flex items-center gap-1 ${
                      member.status === 'ACTIVE'
                        ? 'bg-emerald-400/20 text-[#b9f7d7] border border-emerald-300/30'
                        : 'bg-amber-400/20 text-amber-100 border border-amber-300/30'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${member.status === 'ACTIVE' ? 'bg-[#7beab3]' : 'bg-amber-300'}`} />
                    {member.status === 'ACTIVE' ? 'সক্রিয় অ্যাকাউন্ট (Active)' : member.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs text-emerald-100/80 font-mono">
                  <span className="truncate">{member.fullNameEn}</span>
                  <span className="text-white/30">·</span>
                  <span className="text-white font-bold bg-white/10 px-2 py-0.5 rounded-lg border border-white/15">
                    ID: {member.id}
                  </span>
                  {member.userId && (
                    <span className="text-[#b9f7d7] font-bold bg-emerald-400/15 px-2 py-0.5 rounded-lg border border-emerald-300/20">
                      User: {member.userId}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-100/85 pt-0.5">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-[#8df6c0]" />
                    <strong className="font-mono text-white">{member.mobileNumber}</strong>
                  </span>
                  <span className="text-white/30">·</span>
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-200" />
                    <span>ভর্তি: <strong className="text-white">{member.admissionDate}</strong></span>
                  </span>
                  <span className="text-white/30 hidden sm:inline">·</span>
                  <span className="flex items-center gap-1">
                    <Landmark className="w-3.5 h-3.5 text-[#8df6c0]" />
                    <span>
                      ঋণ অনুমোদন ও বিতরণ:{' '}
                      <strong className="text-[#b9f7d7]">
                        {primaryLoan?.disbursementDate || (member.activeLoanId ? 'বিতরণ সম্পন্ন' : 'অনুমোদিত ঋণ নেই')}
                      </strong>
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Hero Balance KPI */}
            <div className="lg:text-right space-y-1 bg-white/8 lg:bg-transparent p-3.5 lg:p-0 rounded-2xl border border-white/10 lg:border-0">
              <span className="text-xs font-bold text-emerald-100/80 block">বর্তমান সঞ্চয় স্থিতি</span>
              <div className="text-3xl sm:text-4xl font-black text-white font-mono tabular-nums tracking-tight">
                {formatCurrency(memberTotals.currentSavingsBalance, lang)}
              </div>
              <div className="flex flex-wrap lg:justify-end items-center gap-2 text-[11px] text-emerald-100/85 font-mono tabular-nums pt-0.5">
                <span>মোট কিস্তি জমা: <strong className="text-[#b9f7d7]">{formatCurrency(memberTotals.totalInstallmentsPaid, lang)}</strong></span>
                <span className="text-white/30">·</span>
                <span>ঋণ বাকি: <strong className="text-amber-200">{formatCurrency(memberTotals.remainingLoanTotal, lang)}</strong></span>
              </div>
            </div>
          </div>

          {/* Action Buttons Row (Luminous Mint Primary + Frosted Secondary) */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPayType('LOAN_INSTALLMENT');
                setPayAmount(member.nextInstallmentAmount || 1000);
                setShowPaymentModal(true);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#d4f8e5] via-[#a7f3cd] to-[#7beab3] hover:brightness-105 text-[#033624] font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-[0_8px_22px_-6px_rgba(123,234,179,0.55)] cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>কিস্তি জমা দিন</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPayType('COMBINED');
                setPayAmount(member.nextInstallmentAmount || 1000);
                setPaySavingsPart(500);
                setShowPaymentModal(true);
              }}
              className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/14 hover:bg-white/22 border border-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-[#a7f3cd] shrink-0" />
              <span>কিস্তি + সঞ্চয় একসাথে</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPayType('SAVINGS_DEPOSIT');
                setPayAmount(500);
                setShowPaymentModal(true);
              }}
              className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/14 hover:bg-white/22 border border-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <PiggyBank className="w-4 h-4 text-[#a7f3cd] shrink-0" />
              <span>সঞ্চয় জমা</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLoanModal(true)}
              className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/14 hover:bg-white/22 border border-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#a7f3cd] shrink-0" />
              <span>নতুন ঋণ আবেদন</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCareInitialSubTab('LIVE_CHAT');
                handleSelectMemberTab('HELPLINE');
              }}
              className="col-span-2 sm:col-span-1 min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-emerald-50 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0"
            >
              <Headphones className="w-3.5 h-3.5 text-[#a7f3cd] shrink-0" />
              <span>হেল্পলাইন / লাইভ চ্যাট</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile 3-Line Slide-Over Navigation Drawer (Portal-mounted, zero re-render of main portal) */}
      <MemberMobileDrawerShell
        renderContent={(closeDrawer) => (
          <>
            {/* Drawer Header */}
            <div className="px-4 py-4 bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center font-extrabold text-sm shrink-0 overflow-hidden">
                  {member.photoUrl ? (
                    <img src={member.photoUrl} alt={member.fullNameBn} className="w-full h-full object-cover" />
                  ) : (
                    <span>{member.fullNameBn.slice(0, 1)}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold truncate">{member.fullNameBn}</p>
                  <p className="text-xs text-emerald-200 font-mono truncate">ID: {member.userId || member.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close drawer"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 active:scale-95 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Items */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1 overscroll-contain">
              {[
                { id: 'OVERVIEW', label: 'আর্থিক সারসংক্ষেপ', icon: Home },
                { id: 'LOANS', label: `আমার ঋণ ও কিস্তি (${loans.length})`, icon: Landmark },
                { id: 'SAVINGS', label: `আমার সঞ্চয় হিসাব (${savingsLedger.length})`, icon: PiggyBank },
                { id: 'PAYMENTS', label: `পেমেন্ট অনুরোধ (${paymentRequests.length})`, icon: Send },
                { id: 'RECEIPTS', label: `আমার মানি রসিদ (${visibleReceipts.length})`, icon: FileCheck },
                { id: 'NOTICES', label: `নোটিশ বোর্ড (${memberNotices.length})`, icon: Bell },
                {
                  id: 'HELPLINE',
                  label:
                    careUnreadCount > 0
                      ? `হেল্পলাইন ও লাইভ চ্যাট (${careUnreadCount})`
                      : 'হেল্পলাইন ও কাস্টমার কেয়ার',
                  icon: Headphones,
                },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => handleSelectMemberTab(item.id as typeof activeTab, closeDrawer)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold transition-colors cursor-pointer touch-manipulation ${
                      active
                        ? 'bg-[#064e34] text-white shadow-sm'
                        : 'text-[#0b3828] hover:bg-[#e2f3ea]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#a7f3cd]' : 'text-[#064e34]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-3 mt-3 border-t border-slate-200 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    closeDrawer();
                    setPayType('LOAN_INSTALLMENT');
                    setPayAmount(member.nextInstallmentAmount || 1000);
                    setShowPaymentModal(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex items-center gap-2.5 cursor-pointer"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>কিস্তি / সঞ্চয় জমার অনুরোধ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeDrawer();
                    setShowLoanModal(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-sm font-bold flex items-center gap-2.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>নতুন ঋণ আবেদন</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeDrawer();
                    onLogout();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{isBn ? 'লগআউট করুন' : 'Logout'}</span>
                </button>
              </div>
            </div>
          </>
        )}
      />

      {/* Curved Mint-Mist Content Sheet */}
      <main className="relative z-10 -mt-5 rounded-t-[28px] sm:rounded-t-[32px] bg-[#f1faf5] border-t border-[#cce6d7]/70 min-h-[60vh]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-5 pb-28 md:py-7 space-y-5 sm:space-y-6">
          {/* Easy Direct Send Banner (Shown only when logged in via password-only or has pending requests) */}
          {(!cloudState.userEmail || pendingLocalSyncCount > 0) && (() => {
            const pendingCount = pendingLocalSyncCount;
            const bannerWaUrl = buildAdminWhatsappUrl(
              `BBL SOMITI — সদস্য রিকোয়েস্ট আপডেট\nসদস্য: ${member.fullNameBn} (${member.userId || member.id})\nফোন: ${member.mobileNumber || ''}\nআমি সদস্য পোর্টাল থেকে রিকোয়েস্ট দিয়েছি — অনুগ্রহ করে যাচাই করুন।`
            );
            return (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs">
                <div className="flex items-start gap-2.5">
                  <CloudOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {!cloudState.userEmail
                        ? 'অনলাইন লাইভ সিঙ্ক সংযুক্ত নয় — WhatsApp-এ সরাসরি পাঠাতে পারেন'
                        : `${pendingCount}টি অপেক্ষমাণ রিকোয়েস্ট অনুমোদন কেন্দ্রে পাঠানোর অপেক্ষায় আছে`}
                    </p>
                    <p className="text-xs text-amber-800 mt-0.5">
                      {!cloudState.userEmail
                        ? 'সরাসরি সমিতির অফিসে পাঠাতে একবার লগআউট করে ইউজার আইডি ও পাসওয়ার্ড দিয়ে আবার লগইন করুন—অথবা WhatsApp বাটনে পাঠান।'
                        : 'নিচের বাটনে চাপ দিয়ে এখনই অফিসের ড্যাশবোর্ডে পাঠিয়ে দিন।'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {bannerWaUrl && (
                    <a
                      href={bannerWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp-এ পাঠান</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={cloudConnecting}
                    onClick={() => void handleConnectAndFlushCloud()}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>
                      {cloudConnecting
                        ? 'যুক্ত হচ্ছে...'
                        : !cloudState.userEmail
                        ? 'অনলাইনে যুক্ত হোন'
                        : 'এখনই অফিসে পাঠান'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Soft Mint Category Tile Grid Navigation */}
          <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-7 gap-2 sm:gap-2.5">
            {[
              { id: 'OVERVIEW', label: 'আর্থিক সারসংক্ষেপ', icon: Home },
              { id: 'LOANS', label: `আমার ঋণ ও কিস্তি (${loans.length})`, icon: Landmark },
              { id: 'SAVINGS', label: `আমার সঞ্চয় হিসাব (${savingsLedger.length})`, icon: PiggyBank },
              { id: 'PAYMENTS', label: `পেমেন্ট অনুরোধ (${paymentRequests.length})`, icon: Send },
              { id: 'RECEIPTS', label: `আমার মানি রসিদ (${visibleReceipts.length})`, icon: FileCheck },
              { id: 'NOTICES', label: `নোটিশ বোর্ড (${memberNotices.length})`, icon: Bell },
              {
                id: 'HELPLINE',
                label:
                  careUnreadCount > 0
                    ? `হেল্পলাইন (${careUnreadCount})`
                    : 'হেল্পলাইন ও কাস্টমার কেয়ার',
                icon: Headphones,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => handleSelectMemberTab(tab.id as typeof activeTab)}
                  className={`min-h-[68px] sm:min-h-[74px] p-2 sm:p-2.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer touch-manipulation ${
                    isActive
                      ? 'bg-[#064e34] text-white shadow-[0_10px_22px_-8px_rgba(4,59,39,0.5)] border border-[#064e34]'
                      : 'bg-[#e2f3ea] hover:bg-[#d3ece0] text-[#053b27] border border-[#cde6d8]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-white/15 text-[#a7f3cd]' : 'bg-white text-[#064e34] shadow-2xs'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold leading-tight line-clamp-2">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>

        {/* Complaint / Mistake Feedback Banner */}
        {complaintBanner && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 animate-fadeIn ${
              complaintBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {complaintBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              )}
              <span>{complaintBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setComplaintBanner(null)}
              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1: FINANCIAL OVERVIEW */}
        {activeTab === 'OVERVIEW' && (
          <div className="space-y-6">
            {/* 4 Key Account Totals Required on Login */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-2.5 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-[#4a6f5d] block">এ পর্যন্ত মোট কিস্তি জমা</span>
                  <div className="text-xl sm:text-2xl font-black text-[#043b27] font-mono tabular-nums mt-0.5">
                    {formatCurrency(memberTotals.totalInstallmentsPaid, lang)}
                  </div>
                </div>
                <SegmentedProgressBar
                  percent={Math.round((memberTotals.paidInstallmentsCount / Math.max(1, memberTotals.totalInstallmentsCount)) * 100)}
                  segments={3}
                />
                <p className="text-[11px] text-[#4a6f5d] font-mono tabular-nums">
                  পরিশোধিত কিস্তি: <strong className="text-[#064e34]">{memberTotals.paidInstallmentsCount} / {memberTotals.totalInstallmentsCount} টি</strong>
                </p>
              </div>

              <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-2 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-[#4a6f5d] block">এখনো মোট বাকি (ঋণ)</span>
                  <div className="text-xl sm:text-2xl font-black text-rose-700 font-mono tabular-nums mt-0.5">
                    {formatCurrency(memberTotals.remainingLoanTotal, lang)}
                  </div>
                </div>
                <div className="pt-2 border-t border-[#e8f3ed] flex items-center justify-between text-[11px] text-[#4a6f5d]">
                  <span>বাকি কিস্তি</span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-mono font-bold tabular-nums">
                    {Math.max(0, memberTotals.totalInstallmentsCount - memberTotals.paidInstallmentsCount)} টি
                  </span>
                </div>
              </div>

              <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-2 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-[#4a6f5d] block">এ পর্যন্ত মোট সঞ্চয় জমা</span>
                  <div className="text-xl sm:text-2xl font-black text-[#064e34] font-mono tabular-nums mt-0.5">
                    {formatCurrency(memberTotals.totalSavingsDeposits, lang)}
                  </div>
                </div>
                <div className="pt-2 border-t border-[#e8f3ed] flex items-center justify-between text-[11px] text-[#4a6f5d]">
                  <span>বর্তমান নিট সঞ্চয়</span>
                  <strong className="font-mono text-[#043b27] tabular-nums">
                    {formatCurrency(memberTotals.currentSavingsBalance, lang)}
                  </strong>
                </div>
              </div>

              <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-2 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-[#4a6f5d] block">এ পর্যন্ত মোট সঞ্চয় উত্তোলন</span>
                  <div className="text-xl sm:text-2xl font-black text-[#123828] font-mono tabular-nums mt-0.5">
                    {formatCurrency(memberTotals.totalSavingsWithdrawals, lang)}
                  </div>
                </div>
                <div className="pt-2 border-t border-[#e8f3ed] text-[11px] text-[#4a6f5d]">
                  উত্তোলিত মোট সঞ্চয় অর্থ
                </div>
              </div>
            </div>

            {/* Requirement 2: 8 Financial Summary Cards */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm sm:text-base font-extrabold text-[#043b27] flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-[#0b6847]" />
                  <span>সদস্যের আর্থিক সারসংক্ষেপ (Financial Summary)</span>
                </h3>
                <span className="text-xs text-[#4a6f5d] font-mono">
                  অনুমোদিত ও পোস্টকৃত লেজার হিসাব
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {/* 1. মোট অনুমোদিত / গৃহীত ঋণ */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-[#7ecfa6] transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#4a6f5d]">গৃহীত ঋণের পরিমাণ</span>
                    <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                      <Building className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-[#043b27] font-mono tabular-nums">
                    {formatCurrency(primaryLoan?.approvedAmount || member.totalLoanDisbursedAmount || 0, lang)}
                  </div>
                  <p className="text-xs text-[#5d806f]">অনুমোদিত মোট ঋণ অংক</p>
                </div>

                {/* 2. পরিশোধিত কিস্তির সংখ্যা */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-[#7ecfa6] transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#4a6f5d]">পরিশোধিত কিস্তি</span>
                    <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-[#064e34] font-mono tabular-nums">
                    {memberTotals.totalInstallmentsCount > 0
                      ? `${memberTotals.paidInstallmentsCount}/${memberTotals.totalInstallmentsCount} টি`
                      : primaryLoan
                      ? `${primaryLoan.installmentsPaidCount} টি`
                      : '০ টি'}
                  </div>
                  <p className="text-xs text-[#5d806f] tabular-nums">
                    মোট কিস্তি জমা: {formatCurrency(memberTotals.totalInstallmentsPaid, lang)}
                  </p>
                </div>

                {/* 3. বাকি কিস্তির সংখ্যা */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-amber-300 transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-900">বাকি কিস্তির সংখ্যা</span>
                    <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-amber-900 font-mono tabular-nums">
                    {primaryLoan ? `${Math.max(0, primaryLoan.totalInstallments - primaryLoan.installmentsPaidCount)} টি` : '০ টি'}
                  </div>
                  <p className="text-xs text-[#5d806f] tabular-nums">
                    মোট {primaryLoan?.totalInstallments || 0} টি কিস্তির মধ্যে বাকি
                  </p>
                </div>

                {/* 4. আগামী কিস্তির তারিখ ও পরিমাণ */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-[#7ecfa6] transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#064e34]">আগামী কিস্তির তারিখ</span>
                    <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                      <Calendar className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-base sm:text-lg font-black text-[#043b27] font-mono tabular-nums">
                    {primaryLoan?.nextInstallmentDueDate ||
                      primaryLoan?.schedule?.find((s) => s.status !== 'PAID')?.dueDate ||
                      member.nextInstallmentDate ||
                      (primaryLoan?.loanStatus === 'COMPLETED' ? 'সম্পন্ন' : '—')}
                  </div>
                  <p className="text-xs text-[#5d806f] tabular-nums">
                    আগামী কিস্তি:{' '}
                    {formatCurrency(
                      primaryLoan?.schedule?.find((s) => s.status !== 'PAID')?.totalAmount ||
                        member.nextInstallmentAmount ||
                        primaryLoan?.regularInstallmentAmount ||
                        primaryLoan?.monthlyInstallmentAmount ||
                        0,
                      lang
                    )}
                  </p>
                </div>

                {/* 5. বকেয়া কিস্তির সংখ্যা ও মোট বকেয়া টাকা */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-rose-300 transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-900">বকেয়া কিস্তি ও টাকা</span>
                    <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-rose-700 font-mono tabular-nums">
                    {formatCurrency(overdueAmount, lang)}
                  </div>
                  <p className="text-xs text-rose-700 font-medium tabular-nums">
                    বকেয়া কিস্তির সংখ্যা: <strong className="font-mono">{overdueCount} টি</strong>
                  </p>
                </div>

                {/* 6. মোট সঞ্চয় জমা */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-[#7ecfa6] transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#4a6f5d]">মোট সঞ্চয় জমা</span>
                    <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                      <PiggyBank className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-[#043b27] font-mono tabular-nums">
                    {formatCurrency(memberTotals.totalSavingsDeposits, lang)}
                  </div>
                  <p className="text-xs text-[#5d806f]">সর্বমোট জমাকৃত সঞ্চয়</p>
                </div>

                {/* 7. মোট সঞ্চয় উত্তোলন */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.07)] hover:border-[#7ecfa6] transition-colors space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#4a6f5d]">মোট সঞ্চয় উত্তোলন</span>
                    <span className="w-8 h-8 rounded-xl bg-[#f1faf5] text-[#285440] flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-[#123828] font-mono tabular-nums">
                    {formatCurrency(memberTotals.totalSavingsWithdrawals, lang)}
                  </div>
                  <p className="text-xs text-[#5d806f]">উত্তোলিত সঞ্চয় অর্থ</p>
                </div>

                {/* 8. বর্তমান সঞ্চয় ব্যালেন্স */}
                <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white shadow-[0_10px_26px_-10px_rgba(4,59,39,0.45)] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-100">বর্তমান সঞ্চয় স্থিতি</span>
                    <span className="w-8 h-8 rounded-xl bg-white/15 text-[#a7f3cd] flex items-center justify-center shrink-0">
                      <PiggyBank className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-black text-white font-mono tabular-nums">
                    {formatCurrency(memberTotals.currentSavingsBalance, lang)}
                  </div>
                  <p className="text-xs text-[#a7f3cd] font-medium">হিসাবে সক্রিয় স্থিতি</p>
                </div>
              </div>
            </div>

            {/* Requirement 3: Primary Savings Verification Status */}
            <div className="p-5 sm:p-6 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e8f3ed] pb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#043b27] flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0b6847]" />
                    <span>প্রাথমিক সঞ্চয় যাচাই স্ট্যাটাস (Mandatory Initial Savings)</span>
                  </h3>
                  <p className="text-xs text-[#4a6f5d] mt-0.5">
                    সমিতির নীতি অনুযায়ী প্রাথমিক সঞ্চয় জমা ও যাচাই না হলে কোনো নতুন ঋণ অনুমোদন বা বিতরণ করা যাবে না।
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3.5 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ${primarySavingsInfo.color}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${primarySavingsInfo.dot}`}></span>
                    {primarySavingsInfo.label}
                  </span>
                </div>
              </div>

              <SegmentedProgressBar
                percent={Math.round(
                  ((member.initialSavingsPaid || 0) / Math.max(1, member.initialSavingsRequired || 500)) * 100
                )}
                segments={3}
              />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                  <span className="text-[#4a6f5d] block">নির্ধারিত প্রাথমিক সঞ্চয়:</span>
                  <span className="font-mono font-bold text-base text-[#043b27] tabular-nums">
                    ৳ {member.initialSavingsRequired || 500}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                  <span className="text-[#4a6f5d] block">পরিশোধিত প্রাথমিক সঞ্চয়:</span>
                  <span className="font-mono font-bold text-base text-[#064e34] tabular-nums">
                    ৳ {member.initialSavingsPaid || 0}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                  <span className="text-[#4a6f5d] block">বর্তমান স্ট্যাটাস বিবরণ:</span>
                  <p className="text-[#123828] font-medium leading-snug">{primarySavingsInfo.detail}</p>
                </div>
              </div>

              {member.initialSavingsStatus !== 'PAID' && (
                <div className="pt-2 flex justify-end">
                  <button
                    onClick={() => {
                      setPayType('SAVINGS_DEPOSIT');
                      setPayAmount(Math.max(500, (member.initialSavingsRequired || 500) - (member.initialSavingsPaid || 0)));
                      setShowPaymentModal(true);
                    }}
                    className="px-4 py-2.5 rounded-2xl bg-[#064e34] hover:bg-[#043b27] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>প্রাথমিক সঞ্চয় জমার অনুরোধ পাঠান</span>
                  </button>
                </div>
              )}
            </div>

            {/* Requirement 6: Nominee and Guarantor Verification Section (Strictly Read-Only for Member ID) */}
            <div className="p-5 sm:p-6 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e8f3ed] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#043b27] flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0b6847]" />
                    <span>নমিনি ও জামিনদারের বিবরণ (Nominee & Guarantor · Read-Only)</span>
                  </h3>
                  <p className="text-xs text-[#4a6f5d] mt-0.5">
                    সদস্যের নিরাপত্তার জন্য এখান থেকে সরাসরি তথ্য পরিবর্তন বন্ধ। নতুন যুক্ত বা সংশোধনের জন্য হেল্পলাইনে যোগাযোগ করুন।
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <span className="px-2.5 py-1 rounded-xl bg-[#f4fbf7] border border-[#dceee4] text-[#285440] text-xs font-bold flex items-center gap-1">
                    <Lock className="w-3 h-3 text-[#4a6f5d]" />
                    <span>শুধুমাত্র দেখার জন্য</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCareInitialSubTab('EMAIL');
                      handleSelectMemberTab('HELPLINE');
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-[#064e34] text-[#064e34] hover:bg-[#e2f3ea] font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    <span>হেল্পলাইনে সংশোধন অনুরোধ</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Nominee Card */}
                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#dceee4] pb-2">
                    <span className="font-bold text-[#043b27] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#064e34]" />
                      <span>নমিনির তথ্য</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        hasNominee
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}
                    >
                      {hasNominee ? 'যাচাইকৃত' : 'তথ্য অসম্পূর্ণ'}
                    </span>
                  </div>

                  {hasNominee ? (
                    <div className="space-y-1.5 text-[#123828]">
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">নাম:</span>
                        <strong className="text-[#043b27]">{member.nominee?.name}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">সম্পর্ক:</span>
                        <span>{member.nominee?.relation || '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">মোবাইল:</span>
                        <span className="font-mono tabular-nums">{member.nominee?.mobile || '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">জাতীয় পরিচয়পত্র:</span>
                        <span className="font-mono tabular-nums">{member.nominee?.nid || '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">অংশের হার:</span>
                        <span className="font-mono tabular-nums">{member.nominee?.sharePercent || 100}%</span>
                      </div>
                    </div>
                  ) : (
                    <div className="py-3 text-center space-y-2">
                      <p className="text-[#4a6f5d] text-xs">
                        নমিনির তথ্য এখনো অফিস থেকে যুক্ত করা হয়নি।
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCareInitialSubTab('LIVE_CHAT');
                          handleSelectMemberTab('HELPLINE');
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#064e34] text-white font-bold text-xs cursor-pointer"
                      >
                        হেল্পলাইনে তথ্য পাঠান
                      </button>
                    </div>
                  )}
                </div>

                {/* Guarantor Card */}
                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#dceee4] pb-2">
                    <span className="font-bold text-[#043b27] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0b6847]" />
                      <span>জামিনদারের তথ্য</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        hasGuarantor
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}
                    >
                      {hasGuarantor ? 'যাচাইকৃত' : 'তথ্য অসম্পূর্ণ'}
                    </span>
                  </div>

                  {hasGuarantor ? (
                    <div className="space-y-1.5 text-[#123828]">
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">নাম:</span>
                        <strong className="text-[#043b27]">{member.guarantor?.name}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">সম্পর্ক / পেশা:</span>
                        <span>{member.guarantor?.relation || member.guarantor?.occupation || '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">মোবাইল:</span>
                        <span className="font-mono tabular-nums">{member.guarantor?.mobile || '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d806f]">জাতীয় পরিচয়পত্র:</span>
                        <span className="font-mono tabular-nums">{member.guarantor?.nid || '—'}</span>
                      </div>
                      {member.guarantor?.memberId && (
                        <div className="flex justify-between">
                          <span className="text-[#5d806f]">সমিতি সদস্য আইডি:</span>
                          <span className="font-mono text-[#064e34] font-bold">{member.guarantor.memberId}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-3 text-center space-y-2">
                      <p className="text-[#4a6f5d] text-xs">
                        জামিনদারের বিবরণ এখনো অফিস থেকে যুক্ত করা হয়নি।
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCareInitialSubTab('LIVE_CHAT');
                          handleSelectMemberTab('HELPLINE');
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#064e34] text-white font-bold text-xs cursor-pointer"
                      >
                        হেল্পলাইনে তথ্য পাঠান
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {!eligibility.isEligible && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                  <BadgeAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>নীতিমালা সতর্কতা:</strong> নমিনি বিবরণ এবং জামিনদারের বিবরণ সম্পূর্ণ না হওয়া পর্যন্ত কোনো ঋণ অনুমোদন বা সক্রিয় করা সম্ভব নয়।
                  </span>
                </div>
              )}
            </div>

            {/* Requirement 7: Compact Admission & Initial Fees Card */}
            <div className="p-5 sm:p-6 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4">
              <h3 className="text-sm font-bold text-[#043b27] border-b border-[#e8f3ed] pb-3 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-[#0b6847]" />
                <span>ভর্তি ফি ও প্রাথমিক বাধ্যতামূলক চার্জ স্থিতি</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-[#043b27]">ভর্তি ফি (Admission Fee)</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        member.admissionFeeStatus === 'PAID'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {member.admissionFeeStatus === 'PAID' ? 'পরিশোধিত' : 'বকেয়া'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#4a6f5d] font-mono tabular-nums">
                    <span>জমা: ৳{member.admissionFeePaid}</span>
                    <span>নির্ধারিত: ৳{member.admissionFeeRequired}</span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-[#043b27]">কল্যাণ ও বীমা তহবিল</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        member.insuranceStatus === 'PAID'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {member.insuranceStatus === 'PAID' ? 'পরিশোধিত' : 'বকেয়া'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#4a6f5d] font-mono tabular-nums">
                    <span>জমা: ৳{member.insuranceFeePaid}</span>
                    <span>নির্ধারিত: ৳{member.insuranceFeeRequired}</span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-[#043b27]">প্রাথমিক সঞ্চয় শেয়ার</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        member.initialSavingsStatus === 'PAID'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {member.initialSavingsStatus === 'PAID' ? 'পরিশোধিত' : 'বকেয়া'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#4a6f5d] font-mono tabular-nums">
                    <span>জমা: ৳{member.initialSavingsPaid}</span>
                    <span>নির্ধারিত: ৳{member.initialSavingsRequired}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: REQUIREMENT 4: "আমার ঋণ ও কিস্তি" (My Loans & Installments) */}
        {activeTab === 'LOANS' && (
          <div className="space-y-6">
            {/* 1st - 10th Payment Window Rule Banner */}
            <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white shadow-[0_10px_26px_-10px_rgba(4,59,39,0.45)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-[#a7f3cd] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <h4 className="font-bold text-sm text-white">
                    📢 কিস্তি পরিশোধের সময়সীমা সংক্রান্ত জরুরি নোটিশ
                  </h4>
                  <p className="text-xs text-emerald-100 leading-relaxed">
                    লোন বিতরণের তারিখ অনুযায়ী <strong>পরবর্তী প্রতি মাসের নির্ধারিত তারিখের মধ্যে</strong> নিয়মিত কিস্তি পরিশোধ করুন। নির্ধারিত সময়ের পর কিস্তি বকেয়া ও বিলম্বিত হিসেবে গণ্য হতে পারে।
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setPayType('LOAN_INSTALLMENT');
                  setPayAmount(member.nextInstallmentAmount || 1000);
                  setShowPaymentModal(true);
                }}
                className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#d4f8e5] to-[#8df6c0] hover:brightness-105 text-[#033624] font-extrabold text-xs whitespace-nowrap cursor-pointer transition-all shadow-sm self-start sm:self-auto"
              >
                কিস্তি জমার অনুরোধ
              </button>
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-extrabold text-[#043b27]">আমার ঋণ বিবরণী ও কিস্তির হিসাব</h3>
              <button
                onClick={() => setShowLoanModal(true)}
                className="px-4 py-2.5 rounded-2xl bg-[#064e34] hover:bg-[#043b27] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>+ নতুন ঋণ আবেদন</span>
              </button>
            </div>

            {/* Pending / Recent Loan Requests Status Banner */}
            {loanRequests.length > 0 && (
              <div className="p-4 rounded-3xl bg-amber-50/90 border border-amber-200 space-y-2.5">
                <h4 className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-700" />
                  <span>আমার প্রেরিত ঋণ আবেদনের অবস্থা ({loanRequests.length})</span>
                </h4>
                <div className="space-y-2">
                  {loanRequests.map((lr) => (
                    <div
                      key={lr.id}
                      className="p-3.5 rounded-2xl bg-white border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-[#064e34]">{lr.id}</span>
                          <span className="font-bold text-[#043b27] tabular-nums">৳{lr.requestedAmount.toLocaleString()}</span>
                          <span className="text-[#4a6f5d]">· {lr.tenureMonths} মাস · {lr.purpose}</span>
                        </div>
                        <p className="text-xs text-[#4a6f5d]">
                          দাখিলের তারিখ: {lr.submittedDate} ({lr.submittedTime})
                          {lr.adminReviewNote ? ` · অফিস মন্তব্য: ${sanitizeAuthorityLabel(lr.adminReviewNote)}` : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold self-start sm:self-center ${
                          lr.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : lr.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-rose-100 text-rose-900 border border-rose-300'
                        }`}
                      >
                        {lr.status === 'PENDING'
                          ? 'অফিস যাচাইয়ের অপেক্ষায়'
                          : lr.status === 'APPROVED'
                          ? 'অনুমোদিত হয়েছে'
                          : 'বাতিলকৃত'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {loans.length === 0 ? (
              <div className="p-10 rounded-3xl bg-white border border-[#dceee4] text-center space-y-3">
                <CreditCard className="w-10 h-10 text-[#8bb8a2] mx-auto" />
                <h4 className="font-bold text-[#043b27] text-sm">বর্তমানে কোনো সক্রিয় ঋণ নেই</h4>
                <p className="text-xs text-[#4a6f5d] max-w-sm mx-auto">
                  আপনার ভর্তি ফি ও প্রাথমিক সঞ্চয় সম্পন্ন থাকলে আপনি নতুন ঋণের জন্য অনলাইনে আবেদন করতে পারেন।
                </p>
                <button
                  onClick={() => setShowLoanModal(true)}
                  className="px-4 py-2.5 rounded-2xl bg-[#064e34] text-white font-bold text-xs cursor-pointer"
                >
                  ঋণ আবেদন করুন
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {loans.map((l) => (
                  <div key={l.id} className="p-5 sm:p-6 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-5">
                    {/* Loan Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e8f3ed] pb-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-black text-[#043b27] text-base">{l.id}</span>
                          <span
                            className={`px-3 py-0.5 rounded-full text-xs font-bold font-mono ${
                              l.loanStatus === 'ACTIVE'
                                ? 'bg-[#e2f3ea] text-[#064e34] border border-[#b7dfca]'
                                : l.loanStatus === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {l.loanStatus === 'ACTIVE' ? 'সক্রিয় (ACTIVE)' : l.loanStatus}
                          </span>
                        </div>
                        <p className="text-xs text-[#4a6f5d] mt-1">
                          উদ্দেশ্য: <strong className="text-[#043b27]">{l.purpose}</strong> ·{' '}
                          <span className="font-bold text-[#0b6847]">
                            {l.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'মাসিক কিস্তি'} ·{' '}
                            {formatLoanDurationLabelBn(l.durationMonths || l.tenureMonths)}
                          </span>{' '}
                          · মোট কিস্তি: {l.totalInstallments} টি
                        </p>
                      </div>

                      <div className="text-left sm:text-right">
                        <span className="text-xs text-[#5d806f] block">গৃহীত ঋণ পরিমাণ</span>
                        <span className="text-xl font-black text-[#043b27] font-mono tabular-nums">
                          {formatCurrency(l.approvedAmount, lang)}
                        </span>
                      </div>
                    </div>

                    {/* Segmented Repayment Progress Bar */}
                    <div className="space-y-1.5">
                      <SegmentedProgressBar
                        percent={Math.round((l.installmentsPaidCount / Math.max(1, l.totalInstallments)) * 100)}
                        segments={3}
                      />
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#4a6f5d] tabular-nums">
                        <span>পরিশোধিত: {l.installmentsPaidCount}/{l.totalInstallments} টি</span>
                        <span className="font-bold text-[#064e34]">
                          {Math.round((l.installmentsPaidCount / Math.max(1, l.totalInstallments)) * 100)}% সম্পূর্ণ
                        </span>
                      </div>
                    </div>

                    {/* Key Metrics (Member-Safe: Installment counts & next date only, NO profit rates or profit split) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3.5 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                        <span className="text-[#4a6f5d] block font-semibold">পরিশোধিত কিস্তি:</span>
                        <span className="font-mono font-extrabold text-[#064e34] text-base tabular-nums">
                          {l.installmentsPaidCount} টি
                        </span>
                        <span className="text-xs text-[#4a6f5d] block">মোট কিস্তি: {l.totalInstallments} টি</span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200">
                        <span className="text-amber-800 block font-semibold">বাকি কিস্তি:</span>
                        <span className="font-mono font-extrabold text-amber-950 text-base tabular-nums">
                          {Math.max(0, l.totalInstallments - l.installmentsPaidCount)} টি
                        </span>
                        <span className="text-xs text-amber-800 block">অবশিষ্ট কিস্তি সংখ্যা</span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                        <span className="text-[#064e34] block font-semibold">আগামী কিস্তির তারিখ:</span>
                        <span className="font-mono font-extrabold text-[#043b27] text-sm block tabular-nums">
                          {l.nextInstallmentDueDate || (l.loanStatus === 'COMPLETED' ? 'সব পরিশোধিত' : '—')}
                        </span>
                        <span className="text-xs text-[#4a6f5d] block tabular-nums">
                          কিস্তি: ৳{l.monthlyInstallmentAmount || l.schedule?.find((s) => s.status !== 'PAID')?.totalAmount || 0}
                        </span>
                        <span className="text-[11px] text-[#064e34] font-semibold block">
                          {l.dueWindowLabel ||
                            getDueWindowLabelBn({
                              repaymentFrequency: l.repaymentFrequency,
                              dueDayRule: l.dueDayRule,
                              customDueDay: l.customDueDay,
                              disbursementDate: l.disbursementDate || l.plannedDisbursementDate,
                              firstInstallmentDate: l.firstInstallmentDate,
                            })}
                        </span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                        <span className="text-[#4a6f5d] block font-semibold">মোট কিস্তি জমা / বাকি:</span>
                        <span className="font-mono font-extrabold text-[#064e34] block tabular-nums">
                          জমা: ৳{(l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0)}
                        </span>
                        <span className="text-xs text-[#5d806f] font-mono block tabular-nums">
                          বাকি: ৳{Math.max(0, (l.totalPayableAmount || 0) - ((l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0)))}
                        </span>
                      </div>
                    </div>

                    {/* Installments Schedule Table (Only Installment, Due Date, Amount, Paid, Status — NO profit/principal columns) */}
                    {l.schedule && l.schedule.length > 0 && (
                      <div className="space-y-3 pt-2">
                        <h4 className="text-xs font-bold text-[#043b27]">
                          কিস্তির বিস্তারিত শিডিউল ও স্ট্যাটাস ({l.installmentsPaidCount}/{l.totalInstallments} টি পরিশোধিত · {Math.max(0, l.totalInstallments - l.installmentsPaidCount)} টি বাকি)
                        </h4>
                        <div className="rounded-2xl border border-[#dceee4] overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-[#e9f5ef] border-b border-[#cde6d8] text-[#063a28] font-bold uppercase font-mono">
                                <th className="py-2.5 px-3">কিস্তি</th>
                                <th className="py-2.5 px-3">নির্ধারিত তারিখ</th>
                                <th className="py-2.5 px-3 text-right">কিস্তির পরিমাণ</th>
                                <th className="py-2.5 px-3 text-right">পরিশোধিত</th>
                                <th className="py-2.5 px-3 text-center">স্ট্যাটাস</th>
                                <th className="py-2.5 px-3 text-center">রসিদ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {l.schedule.map((s, instIdx) => (
                                <tr key={s.installmentNumber} className="hover:bg-slate-50/80">
                                  <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                                    {s.label || `${s.installmentNumber} নং কিস্তি`}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="font-mono font-bold text-slate-800 block">{s.dueDate}</span>
                                    <span className="text-xs text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                                      নির্ধারিত তারিখ
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">৳{s.totalAmount}</td>
                                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-bold">
                                    ৳{s.paidAmount || 0}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold font-mono ${
                                        s.status === 'PAID'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : s.status === 'OVERDUE'
                                          ? 'bg-rose-100 text-rose-800'
                                          : s.status === 'PARTIAL'
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {s.status === 'PAID'
                                        ? 'পরিশোধিত'
                                        : s.status === 'OVERDUE'
                                        ? 'বিলম্বিত/খেলাপি'
                                        : s.status === 'PARTIAL'
                                        ? 'আংশিক'
                                        : 'বকেয়া'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    {(() => {
                                      const instReceipt =
                                        s.paidAmount > 0 || s.status === 'PAID'
                                          ? findLoanInstallmentReceipt(l, instIdx)
                                          : null;
                                      if (!instReceipt) {
                                        return <span className="text-slate-400 font-mono">—</span>;
                                      }
                                      return (
                                        <div className="inline-flex items-center justify-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedReceipt(instReceipt)}
                                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold font-bengali text-xs inline-flex items-center gap-1 cursor-pointer transition-colors"
                                          >
                                            <Printer className="w-3 h-3" />
                                            <span>রসিদ</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setMistakeTarget({
                                                receiptNumber: instReceipt.receiptNumber,
                                                depositType: 'ঋণ কিস্তি আদায়',
                                                date: instReceipt.paymentDate,
                                                amount: instReceipt.amount,
                                              });
                                              setMistakeType('অ্যামাউন্ট বেশি লেখা হয়েছে');
                                              setProposedAmount(String(instReceipt.amount));
                                              setProposedDate(instReceipt.paymentDate);
                                              setMistakeNote('');
                                            }}
                                            className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold font-bengali text-xs inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <AlertTriangle className="w-3 h-3 text-amber-700" />
                                            <span>ভুল রিপোর্ট</span>
                                          </button>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: REQUIREMENT 5: "আমার সঞ্চয়" (My Savings) */}
        {activeTab === 'SAVINGS' && (
          <div className="space-y-6">
            {/* Savings Overview Top Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-1">
                <span className="text-xs text-[#4a6f5d] font-bold">মোট সঞ্চয় জমা</span>
                <div className="text-2xl font-black text-[#043b27] font-mono tabular-nums">
                  {formatCurrency(member.totalSavingsDeposits, lang)}
                </div>
                <p className="text-xs text-[#5d806f]">সকল অনুমোদিত সঞ্চয় জমার যোগফল</p>
              </div>

              <div className="p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-1">
                <span className="text-xs text-[#4a6f5d] font-bold">মোট সঞ্চয় উত্তোলন</span>
                <div className="text-2xl font-black text-[#123828] font-mono tabular-nums">
                  {formatCurrency(member.totalSavingsWithdrawals, lang)}
                </div>
                <p className="text-xs text-[#5d806f]">উত্তোলিত সঞ্চয় স্থিতি</p>
              </div>

              <div className="p-5 rounded-3xl bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white shadow-[0_10px_26px_-10px_rgba(4,59,39,0.45)] space-y-1">
                <span className="text-xs text-emerald-100 font-bold">বর্তমান সঞ্চয় স্থিতি</span>
                <div className="text-2xl font-black text-white font-mono tabular-nums">
                  {formatCurrency(memberTotals.currentSavingsBalance, lang)}
                </div>
                <p className="text-xs text-[#a7f3cd]">হিসাবে অবশিষ্ট ব্যালেন্স</p>
              </div>
            </div>

            {/* Savings Ledger Table */}
            <div className="p-5 sm:p-6 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e8f3ed] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#043b27]">
                    আমার সঞ্চয় হিসাব ও লেনদেন খতিয়ান (Savings Ledger)
                  </h3>
                  <p className="text-xs text-[#4a6f5d]">
                    নীতিমালা অনুযায়ী সঞ্চয় জমার জন্য আলাদা রশিদ তৈরি হয় না — কিস্তির সাথে সঞ্চয় জমা দিলে কিস্তির রশিদেই হিসাব থাকে
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    onClick={() => {
                      setPayType('COMBINED');
                      setPayAmount(member.nextInstallmentAmount || 1000);
                      setPaySavingsPart(500);
                      setShowPaymentModal(true);
                    }}
                    className="px-3.5 py-2.5 rounded-2xl bg-[#e2f3ea] hover:bg-[#d3ece0] border border-[#b7dfca] text-[#043b27] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>কিস্তি + সঞ্চয় একসাথে</span>
                  </button>
                  <button
                    onClick={() => {
                      setPayType('SAVINGS_DEPOSIT');
                      setPayAmount(500);
                      setShowPaymentModal(true);
                    }}
                    className="px-4 py-2.5 rounded-2xl bg-[#064e34] hover:bg-[#043b27] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ নতুন সঞ্চয় জমা</span>
                  </button>
                </div>
              </div>

              {savingsLedger.length === 0 ? (
                <div className="p-8 text-center text-[#5d806f] text-xs">
                  কোনো সঞ্চয় লেনদেন রেকর্ড এখনও নেই।
                </div>
              ) : (
                <div className="rounded-2xl border border-[#dceee4] overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#e9f5ef] border-b border-[#cde6d8] text-[#063a28] font-bold uppercase font-mono">
                        <th className="py-3 px-4">তারিখ</th>
                        <th className="py-3 px-4">বিবরণ</th>
                        <th className="py-3 px-4 text-right">জমা (+)</th>
                        <th className="py-3 px-4 text-right">উত্তোলন (-)</th>
                        <th className="py-3 px-4 text-right">অবশিষ্ট ব্যালেন্স</th>
                        <th className="py-3 px-4 text-center">তথ্য / রিপোর্ট</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {savingsLedger.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4 font-mono text-slate-600">{row.date}</td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-800 block">{row.description}</span>
                            {row.status === 'PENDING' && (
                              <span className="text-xs text-amber-700 font-bold">
                                (অনুমোদনের জন্য অপেক্ষমাণ)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                            {row.deposit > 0 ? `+৳${row.deposit}` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-rose-700">
                            {row.withdrawal > 0 ? `-৳${row.withdrawal}` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                            ৳{row.balance}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {row.status === 'POSTED' && row.deposit > 0 ? (
                              <div className="inline-flex items-center justify-center gap-1.5">
                                {row.receiptNumber ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const r = memberService.getReceiptByNumber(row.receiptNumber!);
                                      if (r) setSelectedReceipt(enrichMemberReceipt(r));
                                    }}
                                    className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold font-mono text-xs inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Printer className="w-3 h-3" />
                                    <span>কিস্তি #{row.receiptNumber}</span>
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400 font-medium">রশিদ প্রযোজ্য নয়</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const ledgerRef = row.receiptNumber || `SAV-${row.id}`;
                                    setMistakeTarget({
                                      receiptNumber: ledgerRef,
                                      depositType: 'সঞ্চয় জমা',
                                      date: row.date,
                                      amount: row.deposit,
                                    });
                                    setMistakeType('অ্যামাউন্ট বেশি লেখা হয়েছে');
                                    setProposedAmount(String(row.deposit));
                                    setProposedDate(row.date);
                                    setMistakeNote('');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold font-bengali text-xs inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <AlertTriangle className="w-3 h-3 text-amber-700" />
                                  <span>ভুল রিপোর্ট</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-slate-400 font-mono">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: PAYMENT REQUESTS */}
        {activeTab === 'PAYMENTS' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-extrabold text-[#043b27]">
                আমার প্রেরিত কিস্তি ও জমার অনুরোধ
              </h3>
              <button
                onClick={() => setShowPaymentModal(true)}
                className="px-4 py-2.5 rounded-2xl bg-[#064e34] hover:bg-[#043b27] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>+ নতুন জমার অনুরোধ</span>
              </button>
            </div>

            {paymentRequests.length === 0 ? (
              <div className="p-8 rounded-3xl bg-white border border-[#dceee4] text-center text-xs text-[#5d806f]">
                কোনো পেমেন্ট অনুরোধ পাঠানো হয়নি।
              </div>
            ) : (
              <div className="rounded-3xl bg-white border border-[#dceee4] overflow-x-auto shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#e9f5ef] border-b border-[#cde6d8] text-[#063a28] font-bold uppercase font-mono">
                      <th className="py-3 px-4">Request ID</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paymentRequests.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-bold text-blue-700">{p.id}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {p.type === 'COMBINED' ? (
                            <div>
                              <span className="block text-indigo-800 font-bold">কিস্তি ও সঞ্চয় (একসাথে)</span>
                              <span className="text-[11px] text-slate-500 font-mono">
                                কিস্তি: ৳{(p.installmentAmount || 0).toLocaleString()} + সঞ্চয়: ৳{(p.savingsAmount || 0).toLocaleString()}
                              </span>
                            </div>
                          ) : p.type === 'LOAN_INSTALLMENT' ? (
                            'ঋণ কিস্তি'
                          ) : (
                            'সঞ্চয় জমা'
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700">{p.paymentMethod}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(p.requestedAmount, lang)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500">{p.submittedDate}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                              p.status === 'PENDING'
                                ? 'bg-amber-100 text-amber-800'
                                : p.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {p.generatedReceiptNumber ? (
                            <button
                              type="button"
                              onClick={() => {
                                const r = memberService.getReceiptByNumber(p.generatedReceiptNumber!);
                                if (r) setSelectedReceipt(enrichMemberReceipt(r));
                              }}
                              className="text-blue-700 hover:underline font-bold cursor-pointer"
                            >
                              {p.generatedReceiptNumber}
                            </button>
                          ) : p.status === 'APPROVED' && p.type === 'SAVINGS_DEPOSIT' ? (
                            <span className="text-[11px] text-slate-400 font-sans">রশিদ প্রযোজ্য নয়</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: MY RECEIPTS */}
        {activeTab === 'RECEIPTS' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#043b27]">অনুমোদিত কিস্তি মানি রিসিট ও ভাউচার</h3>
              <p className="text-xs text-[#4a6f5d]">
                নীতিমালা অনুযায়ী সঞ্চয় জমার জন্য আলাদা রশিদ তৈরি হয় না — শুধুমাত্র কিস্তি (ও কিস্তির সাথে সঞ্চয় সহ) এবং অনুমোদিত ফি/বিতরণ ভাউচার এখানে প্রদর্শিত হয়।
              </p>
            </div>
            {visibleReceipts.length === 0 ? (
              <div className="p-8 rounded-3xl bg-white border border-[#dceee4] text-center text-xs text-[#5d806f]">
                কোনো অনুমোদিত কিস্তি/অফিসিয়াল রিসিট পাওয়া যায়নি।
              </div>
            ) : (
              <div className="space-y-6">
                {/* 1. Installment Collection Receipts */}
                {installmentReceipts.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-[#043b27] uppercase tracking-wide">
                        কিস্তি আদায় রসিদসমূহ ({installmentReceipts.length} টি পরিশোধিত কিস্তি · মোট {formatCurrency(memberTotals.totalInstallmentsPaid, lang)})
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {installmentReceipts.map((r, idx) => {
                        const instPart =
                          typeof r.currentInstallmentPaid === 'number'
                            ? r.currentInstallmentPaid
                            : Math.max(0, r.amount - (r.currentSavingsDeposit || 0));
                        const savPart = r.currentSavingsDeposit || 0;
                        const kistiLabel = r.installmentNumber ? `${r.installmentNumber} নং কিস্তি` : `কিস্তি #${idx + 1}`;
                        return (
                          <div key={r.receiptNumber} className="p-5 rounded-3xl bg-white border border-[#dceee4] space-y-3 shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)]">
                            <div className="flex items-center justify-between gap-2 border-b border-[#e8f3ed] pb-2.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-2 py-0.5 rounded-full bg-[#e2f3ea] text-[#064e34] font-bold text-[11px] shrink-0">
                                  {kistiLabel}
                                </span>
                                <span className="font-mono font-bold text-[#064e34] text-xs truncate">
                                  রসিদ #{r.receiptNumber}
                                </span>
                              </div>
                              <span className="text-xs text-slate-500 font-mono shrink-0">{r.paymentDate}</span>
                            </div>
                            <div className="text-xs space-y-1">
                              <span className="font-bold text-slate-800 block">
                                {savPart > 0 ? 'কিস্তি ও সঞ্চয় একসাথে আদায়' : 'ঋণ কিস্তি আদায়'}
                              </span>
                              <span className="font-mono font-black text-emerald-800 text-lg block">
                                {formatCurrency(r.amount, lang)}
                              </span>
                              {savPart > 0 && (
                                <span className="text-[11px] text-indigo-700 font-semibold block">
                                  কিস্তি: {formatCurrency(instPart, lang)} + সঞ্চয়: {formatCurrency(savPart, lang)}
                                </span>
                              )}
                              <span className="text-slate-500 text-xs block">পদ্ধতি: {r.paymentMethod}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedReceipt(enrichMemberReceipt(r))}
                                className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>রশিদ দেখুন</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMistakeTarget({
                                    receiptNumber: r.receiptNumber,
                                    depositType: 'ঋণ কিস্তি',
                                    date: r.paymentDate,
                                    amount: r.amount,
                                  });
                                  setMistakeType('অ্যামাউন্ট বেশি লেখা হয়েছে');
                                  setProposedAmount(String(r.amount));
                                  setProposedDate(r.paymentDate);
                                  setMistakeNote('');
                                }}
                                className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                                <span>ভুল রিপোর্ট</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. Loan Disbursement Vouchers & Fee Receipts */}
                {voucherAndFeeReceipts.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wide">
                      ঋণ বিতরণ ভাউচার ও অন্যান্য অনুমোদিত রসিদ ({voucherAndFeeReceipts.length} টি)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {voucherAndFeeReceipts.map((r) => {
                        const isDisb =
                          /^LV-/i.test(String(r.receiptNumber || '').trim()) ||
                          r.type === 'LOAN_INSTALLMENT';
                        return (
                          <div key={r.receiptNumber} className="p-5 rounded-3xl bg-white border border-slate-200 space-y-3 shadow-2xs">
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`px-2 py-0.5 rounded-lg border font-bold text-[11px] shrink-0 ${
                                    isDisb
                                      ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                      : 'bg-blue-50 text-blue-900 border-blue-200'
                                  }`}
                                >
                                  {isDisb ? 'ঋণ বিতরণ ভাউচার' : r.type === 'ADMISSION_FEE' ? 'ভর্তি ফি' : 'বীমা ফান্ড'}
                                </span>
                                <span className="font-mono font-bold text-blue-700 text-xs truncate">
                                  {isDisb ? `ভাউচার #${r.receiptNumber}` : `রসিদ #${r.receiptNumber}`}
                                </span>
                              </div>
                              <span className="text-xs text-slate-500 font-mono shrink-0">{r.paymentDate}</span>
                            </div>
                            <div className="text-xs space-y-1">
                              <span className="font-bold text-slate-800 block">
                                {isDisb
                                  ? 'ঋণ বিতরণ (গৃহীত মূল ঋণ)'
                                  : r.type === 'ADMISSION_FEE'
                                  ? 'ভর্তি ফি রসিদ'
                                  : 'বীমা ফান্ড রসিদ'}
                              </span>
                              <span className="font-mono font-black text-blue-900 text-lg block">
                                {formatCurrency(r.amount, lang)}
                              </span>
                              <span className="text-slate-500 text-xs block">পদ্ধতি: {r.paymentMethod}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedReceipt(enrichMemberReceipt(r))}
                                className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>ভাউচার দেখুন</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMistakeTarget({
                                    receiptNumber: r.receiptNumber,
                                    depositType: isDisb ? 'ঋণ বিতরণ ভাউচার' : r.type,
                                    date: r.paymentDate,
                                    amount: r.amount,
                                  });
                                  setMistakeType('তারিখ ভুল আছে');
                                  setProposedAmount(String(r.amount));
                                  setProposedDate(r.paymentDate);
                                  setMistakeNote('');
                                }}
                                className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                                <span>ভুল রিপোর্ট</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: HELPLINE, SOMITI EMAIL & LIVE CUSTOMER CARE */}
        {activeTab === 'HELPLINE' && (
          <MemberCustomerCareView
            member={member}
            accountSnapshot={memberAiSnapshot}
            profileRequests={profileRequests}
            initialSubTab={careInitialSubTab}
            onExecuteAiAction={handleMemberAiAction}
            onUnreadCountChange={setCareUnreadCount}
          />
        )}
        {/* TAB: MEMBER NOTICES */}
        {activeTab === 'NOTICES' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-emerald-700" />
                  <span>{cleanSomitiBn} · নোটিশ বোর্ড ও ঘোষণা</span>
                </h3>
                <p className="text-xs text-slate-500">সমিতির সর্বশেষ নীতিমালা, কিস্তি ও জরুরি বিজ্ঞপ্তি</p>
              </div>
            </div>

            {memberNotices.length === 0 ? (
              <div className="p-8 rounded-3xl bg-white border border-slate-200 text-center text-xs text-slate-400">
                {isBn ? 'বর্তমানে কোনো সক্রিয় নোটিশ নেই।' : 'No active notices available right now.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {memberNotices.map((n) => {
                  const isTargetedToMember =
                    Array.isArray(n.targetRecipientIds) && n.targetRecipientIds.length > 0;
                  return (
                    <BrandedNoticeCard
                      lang={lang}
                      key={n.id}
                      notice={n}
                      branding={getActiveBranding()}
                      compact
                      recipientBadgeText={
                        isTargetedToMember
                          ? `${isBn ? 'প্রাপক:' : 'Recipient:'} ${member.fullNameBn} (${member.userId || member.id})`
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
        </div>
      </main>

      {/* MODAL 1: SUBMIT PAYMENT REQUEST */}
      {showPaymentModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
            <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center overflow-hidden p-0.5 shrink-0">
                    {logoUrl ? <img src={logoUrl} alt="Logo" className="w-full h-full object-contain" /> : <span className="text-xs font-extrabold text-emerald-800">BBL</span>}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] sm:text-xs font-bold text-emerald-800 block truncate">{somitiNameEn} · {cleanSomitiBn}</span>
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      {payType === 'COMBINED'
                        ? 'কিস্তি ও সঞ্চয় একসাথে জমার অনুরোধ'
                        : payType === 'LOAN_INSTALLMENT'
                        ? 'ঋণ কিস্তি জমার অনুরোধ'
                        : 'সঞ্চয় আমানত জমার অনুরোধ'}
                    </h3>
                  </div>
                </div>
                <button onClick={() => setShowPaymentModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer shrink-0">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handlePaymentSubmit} className="p-4 sm:p-6 space-y-3.5 text-xs font-bengali overflow-y-auto">
              {payMessage && (
                <div
                  className={`p-3 rounded-xl space-y-2 ${
                    payMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                  }`}
                >
                  <p>{payMessage.text}</p>
                  {payMessage.whatsappUrl && (
                    <a
                      href={payMessage.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp-এ অফিসে পাঠান</span>
                    </a>
                  )}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">জমার খাত *</label>
                <select
                  value={payType}
                  onChange={(e) => setPayType(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                >
                  <option value="LOAN_INSTALLMENT">ঋণ কিস্তি পরিশোধ</option>
                  <option value="COMBINED">কিস্তি + সঞ্চয় একসাথে জমা</option>
                  <option value="SAVINGS_DEPOSIT">শুধু সঞ্চয় আমানত জমা</option>
                </select>
              </div>

              {payType === 'COMBINED' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">কিস্তির টাকা (৳) *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={payAmount}
                        onChange={(e) => setPayAmount(Number(e.target.value))}
                        className="w-full p-2.5 rounded-xl border border-indigo-300 font-mono font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">সঞ্চয়ের টাকা (৳) *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={paySavingsPart}
                        onChange={(e) => setPaySavingsPart(Number(e.target.value))}
                        className="w-full p-2.5 rounded-xl border border-emerald-300 font-mono font-bold text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold flex items-center justify-between">
                      <span>সর্বমোট জমা:</span>
                      <span className="font-mono text-sm font-black">
                        ৳ {((Number(payAmount) || 0) + (Number(paySavingsPart) || 0)).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">জমার তারিখ *</label>
                      <input
                        type="date"
                        required
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-xs"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">টাকার পরিমাণ *</label>
                    <input
                      type="number"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value))}
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">জমার তারিখ *</label>
                    <input
                      type="date"
                      required
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">পেমেন্ট মেথড *</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="BKASH">বিকাশ (bKash)</option>
                  <option value="NAGAD">নগদ (Nagad)</option>
                  <option value="ROCKET">রকেট (Rocket)</option>
                  <option value="BANK">ব্যাংক ট্রান্সফার (Bank)</option>
                  <option value="CASH">ক্যাশ (অফিসে নগদ জমা)</option>
                </select>
              </div>

              {payMethod !== 'CASH' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ট্রানজেকশন / রেফারেন্স আইডি (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={payTrxRef}
                    onChange={(e) => setPayTrxRef(e.target.value)}
                    placeholder="উদাঃ 9A8B7C6D"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">পেমেন্ট স্লিপ / স্ক্রিনশট লিঙ্ক (ঐচ্ছিক)</label>
                <input
                  type="url"
                  value={payEvidenceUrl}
                  onChange={(e) => setPayEvidenceUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                />
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                {payType === 'SAVINGS_DEPOSIT'
                  ? 'অনুমোদনের পর আপনার সঞ্চয় ব্যালেন্সে জমা যুক্ত হবে। সমিতির নীতিমালা অনুযায়ী শুধু সঞ্চয় জমার ক্ষেত্রে আলাদা রশিদ তৈরি হয় না।'
                  : 'অনুমোদনের পর লেজারে পোস্ট হয়ে কিস্তির ডিজিটাল মানি রসিদ তৈরি হবে যেখানে আগে ও পরের কিস্তি ও সঞ্চয়ের সম্পূর্ণ হিসাব এবং কথায় অংক লেখা থাকবে।'}
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPay}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-75"
                >
                  {isSubmittingPay && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>অনুরোধ জমা দিন</span>
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}



      {/* MODAL 3: APPLY LOAN */}
      {showLoanModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn font-bengali overflow-y-auto">
            <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
                <h3 className="text-sm font-bold text-slate-900">নতুন ঋণের আবেদন</h3>
                <button onClick={() => setShowLoanModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleLoanSubmit} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto">
              {loanAppMessage && (
                <div
                  className={`p-3 rounded-xl space-y-2 ${
                    loanAppMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                  }`}
                >
                  <p>{loanAppMessage.text}</p>
                  {loanAppMessage.whatsappUrl && (
                    <a
                      href={loanAppMessage.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp-এ অফিসে পাঠান</span>
                    </a>
                  )}
                </div>
              )}

              {!eligibility.isEligible && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>ঋণ আবেদনের শর্ত এখনও অপূর্ণ</span>
                  </div>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    সমিতির নীতিমালা অনুযায়ী ঋণ সক্রিয় করার পূর্বে নিচের প্রয়োজনীয় শর্ত পূরণ করুন:
                  </p>
                  <ul className="list-disc list-inside font-bold text-xs text-rose-900 pt-1 space-y-0.5">
                    {eligibility.missingReasons.map((m, idx) => (
                      <li key={idx}>{m}</li>
                    ))}
                  </ul>
                  {(!hasNominee || !hasGuarantor) && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowLoanModal(false);
                          setCareInitialSubTab('LIVE_CHAT');
                          handleSelectMemberTab('HELPLINE');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-blue-700 text-white font-bold text-xs cursor-pointer"
                      >
                        হেল্পলাইন / কাস্টমার কেয়ারে যোগাযোগ করুন
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">আবেদনকৃত ঋণের পরিমাণ (টাকা) *</label>
                <input
                  type="number"
                  required
                  disabled={!eligibility.isEligible}
                  value={reqLoanAmount}
                  onChange={(e) => setReqLoanAmount(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  কিস্তির ধরন (মাসিক নাকি সাপ্তাহিক?) *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'MONTHLY' as RepaymentFrequency, label: 'মাসিক কিস্তি (Monthly)' },
                    { id: 'WEEKLY' as RepaymentFrequency, label: 'সাপ্তাহিক কিস্তি (Weekly)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!eligibility.isEligible}
                      onClick={() => setReqLoanFrequency(opt.id)}
                      className={`p-2 rounded-xl border font-bold text-xs cursor-pointer transition-all disabled:opacity-50 ${
                        reqLoanFrequency === opt.id
                          ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  মেয়াদ উল্লেখ করুন (৬ মাসে শেষ নাকি ১ বছরে শেষ?) *
                </label>
                <select
                  disabled={!eligibility.isEligible}
                  value={reqLoanTenure}
                  onChange={(e) => setReqLoanTenure(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-bold disabled:bg-slate-100"
                >
                  <option value={6}>
                    ৬ মাসে শেষ (৬ মাস — মোট {getRecommendedInstallmentCount(reqLoanFrequency, 6)} কিস্তি)
                  </option>
                  <option value={12}>
                    ১ বছরে শেষ (১২ মাস — মোট {getRecommendedInstallmentCount(reqLoanFrequency, 12)} কিস্তি)
                  </option>
                  <option value={24}>
                    ২ বছরে শেষ (২৪ মাস — মোট {getRecommendedInstallmentCount(reqLoanFrequency, 24)} কিস্তি)
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ঋণের উদ্দেশ্য *</label>
                <input
                  type="text"
                  required
                  disabled={!eligibility.isEligible}
                  value={reqLoanPurpose}
                  onChange={(e) => setReqLoanPurpose(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 disabled:bg-slate-100"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLoanModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!eligibility.isEligible || isSubmittingLoan}
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {isSubmittingLoan ? 'দাখিল হচ্ছে...' : 'আবেদন দাখিল করুন'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}



      {/* RECEIPT MODAL (Member view hides internal profit breakdown) */}
      {selectedReceipt && (
        <ReceiptModal
          receipt={selectedReceipt}
          lang={lang}
          hideProfitBreakdown={true}
          onReportMistake={(r) => {
            setSelectedReceipt(null);
            setMistakeTarget({
              receiptNumber: r.receiptNumber,
              depositType:
                r.type === 'LOAN_INSTALLMENT'
                  ? 'ঋণ কিস্তি আদায়'
                  : r.type === 'SAVINGS_DEPOSIT'
                  ? 'সঞ্চয় জমা'
                  : r.type,
              date: r.paymentDate,
              amount: r.amount,
            });
            setMistakeType('অ্যামাউন্ট বেশি লেখা হয়েছে');
            setProposedAmount(String(r.amount));
            setProposedDate(r.paymentDate);
            setMistakeNote('');
          }}
          onClose={() => setSelectedReceipt(null)}
        />
      )}

      {/* Member Deposit / Receipt Mistake Complaint Modal */}
      {mistakeTarget && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn font-bengali overflow-y-auto">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-base text-slate-900">ডিপোজিট / রসিদ ভুল সংশোধন অভিযোগ</h3>
                  <p className="text-xs text-slate-500">আপনার অভিযোগ সরাসরি সমিতির অফিস ও কাস্টমার কেয়ার ডেস্কে পৌঁছাবে</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMistakeTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs grid grid-cols-3 gap-2">
              <div>
                <span className="text-slate-500 block">রসিদ নং</span>
                <strong className="font-mono text-blue-800">{mistakeTarget.receiptNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">পোস্টকৃত তারিখ</span>
                <strong className="font-mono text-slate-900">{mistakeTarget.date}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">পোস্টকৃত টাকা</span>
                <strong className="font-mono text-emerald-800 tabular-nums">
                  ৳{mistakeTarget.amount.toLocaleString('en-US')}
                </strong>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!mistakeTarget || submittingMistake) return;
                setSubmittingMistake(true);
                try {
                  const messageLines = [
                    `রসিদ নম্বর: #${mistakeTarget.receiptNumber}`,
                    `জমার খাত: ${mistakeTarget.depositType}`,
                    `পোস্টকৃত অ্যামাউন্ট: ৳${mistakeTarget.amount.toLocaleString('en-US')}`,
                    `পোস্টকৃত তারিখ: ${mistakeTarget.date}`,
                    `ভুলের ধরন: ${mistakeType}`,
                    proposedAmount.trim() ? `সঠিক অ্যামাউন্ট হওয়া উচিত: ৳${proposedAmount.trim()}` : '',
                    proposedDate.trim() ? `সঠিক তারিখ হওয়া উচিত: ${proposedDate.trim()}` : '',
                    mistakeNote.trim() ? `সদস্যের বিবরণ: ${mistakeNote.trim()}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n');

                  await customerCareService.createThread({
                    memberId: member.id,
                    memberUserId: member.userId,
                    memberName: member.fullNameBn,
                    memberMobile: member.mobileNumber,
                    channel: 'LIVE_CHAT',
                    category: 'ডিপোজিট ও রসিদ সংশোধন',
                    priority: 'URGENT',
                    subject: `[ডিপোজিট ভুল অভিযোগ] রসিদ #${mistakeTarget.receiptNumber} (৳${mistakeTarget.amount.toLocaleString('en-US')})`,
                    initialMessage: messageLines,
                    memberContextSnapshot: {
                      ...memberAiSnapshot,
                      receiptNumber: mistakeTarget.receiptNumber,
                      depositType: mistakeTarget.depositType,
                      postedAmount: mistakeTarget.amount,
                      postedDate: mistakeTarget.date,
                    },
                  });

                  setComplaintBanner({
                    type: 'success',
                    text: `রসিদ #${mistakeTarget.receiptNumber} সংশোধনের অভিযোগ সমিতির অফিসে পাঠানো হয়েছে। কাস্টমার কেয়ার ট্যাব থেকে আপডেট দেখতে পারবেন।`,
                  });
                  setMistakeTarget(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } catch (err) {
                  setComplaintBanner({
                    type: 'error',
                    text: err instanceof Error ? err.message : 'অভিযোগ পাঠানো যায়নি, অনুগ্রহ করে আবার চেষ্টা করুন।',
                  });
                } finally {
                  setSubmittingMistake(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-700 mb-1">ভুলের ধরন নির্বাচন করুন *</label>
                <select
                  value={mistakeType}
                  onChange={(e) => setMistakeType(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                >
                  <option value="অ্যামাউন্ট বেশি লেখা হয়েছে">অ্যামাউন্ট বেশি লেখা হয়েছে</option>
                  <option value="অ্যামাউন্ট কম লেখা হয়েছে">অ্যামাউন্ট কম লেখা হয়েছে</option>
                  <option value="তারিখ ভুল হয়েছে">তারিখ ভুল হয়েছে</option>
                  <option value="বিবরণ বা মাধ্যম ভুল হয়েছে">বিবরণ বা মাধ্যম ভুল হয়েছে</option>
                  <option value="অজানা বা ভুল এন্ট্রি (বাতিল করুন)">অজানা বা ভুল এন্ট্রি (বাতিল করুন)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সঠিক অ্যামাউন্ট (৳)</label>
                  <input
                    type="number"
                    min={0}
                    value={proposedAmount}
                    onChange={(e) => setProposedAmount(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সঠিক তারিখ</label>
                  <input
                    type="date"
                    value={proposedDate}
                    onChange={(e) => setProposedDate(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">বিস্তারিত অভিযোগ ও প্রমাণ তথ্য *</label>
                <textarea
                  rows={3}
                  required
                  value={mistakeNote}
                  onChange={(e) => setMistakeNote(e.target.value)}
                  placeholder="কী ভুল হয়েছে এবং কোন সঠিক হিসাব বসাতে হবে তা লিখুন..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMistakeTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={submittingMistake}
                  className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingMistake ? 'পাঠানো হচ্ছে...' : 'সংশোধন অভিযোগ পাঠান'}</span>
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Member AI Account Assistant & Problem Solver */}
      <PortalAiAssistant
        lang={lang}
        role="MEMBER"
        userName={member.fullNameBn}
        userId={member.userId || member.id}
        accountSnapshot={memberAiSnapshot}
        onExecuteAction={handleMemberAiAction}
        isOpenExternal={showAiAssistant}
        onOpenExternal={() => setShowAiAssistant(true)}
        onCloseExternal={() => setShowAiAssistant(false)}
      />

      {/* Floating Deep Forest Emerald Pill Bottom Navigation Bar */}
      <nav
        aria-label={isBn ? 'সদস্য মোবাইল নেভিগেশন' : 'Member Mobile Navigation'}
        className="fixed bottom-3 left-3 right-3 z-30 md:hidden pb-safe print:hidden pointer-events-none"
      >
        <div className="max-w-md mx-auto h-16 rounded-full bg-[#043b27] text-white/75 shadow-[0_12px_32px_rgba(3,43,29,0.38)] border border-white/10 px-1.5 grid grid-cols-5 items-center pointer-events-auto">
          <button
            type="button"
            onClick={() => handleSelectMemberTab('OVERVIEW')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'OVERVIEW'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[11px] leading-tight">হোম</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMemberTab('LOANS')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'LOANS'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Landmark className="w-5 h-5" />
            <span className="text-[11px] leading-tight">ঋণ</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMemberTab('SAVINGS')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'SAVINGS'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <PiggyBank className="w-5 h-5" />
            <span className="text-[11px] leading-tight">সঞ্চয়</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMemberTab('PAYMENTS')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'PAYMENTS' || activeTab === 'RECEIPTS'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Send className="w-5 h-5" />
            <span className="text-[11px] leading-tight">পেমেন্ট</span>
          </button>

          <MemberMobileBottomMenuBtn />
        </div>
      </nav>
    </div>
    </MobileDrawerProvider>
  );
};
