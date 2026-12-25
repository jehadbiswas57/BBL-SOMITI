import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Eye,
  FileCheck,
  CreditCard,
  User,
  ArrowRight,
  Filter,
  Check,
  X,
  FileText,
  Loader2,
  Calendar,
  Wallet,
  HandCoins,
  ShieldCheck,
  HelpCircle,
  Edit,
  Save,
  MessageSquare,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  UserPlus,
} from 'lucide-react';
import { Language } from '../../../types';
import {
  LoanRequest,
  PaymentRequest,
  ProfileUpdateRequest,
  RepaymentFrequency,
  MemberAdmissionRequest,
} from '../../../types/member';
import {
  PartnerCapitalWithdrawalRecord,
  PartnerProfileUpdateRequest,
  PartnerSupportTicket,
} from '../../../types/partner';
import { PartnerApplicationRecord } from '../../../types/partnerApplication';
import { memberService } from '../../../services/memberService';
import { partnerService, PartnerPaymentRequest } from '../../../services/partnerService';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { partnerApplicationService } from '../../../services/partnerApplicationService';
import {
  formatLoanDurationLabelBn,
  getRecommendedInstallmentCount,
} from '../../../services/loanCalculator';
import { formatCurrency } from '../../../utils/formatters';
import { ModalPortal } from '../../common/ModalPortal';

const formatMemberProfileValue = (raw: string): string => {
  if (!raw) return '—';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const parts: string[] = [];
      if (parsed.name) parts.push(`নাম: ${parsed.name}`);
      if (parsed.relation) parts.push(`সম্পর্ক: ${parsed.relation}`);
      if (parsed.mobile) parts.push(`মোবাইল: ${parsed.mobile}`);
      if (parsed.nid) parts.push(`NID: ${parsed.nid}`);
      if (parsed.address) parts.push(`ঠিকানা: ${parsed.address}`);
      if (parsed.memberId) parts.push(`সদস্য আইডি: ${parsed.memberId}`);
      if (parts.length > 0) return parts.join(' • ');
    }
  } catch {}
  return raw;
};

const extractPartnerTicketReceiptRef = (subject?: string, message?: string): string | null => {
  const combined = `${subject || ''} ${message || ''}`;
  const rcpMatch = /(?:রসিদ(?:\s*\/\s*আইডি)?\s*:?\s*#?|INV-|RCP-INV-|RCP-DEP-|RCP-MC-)([A-Za-z0-9-]+)/i.exec(combined);
  if (!rcpMatch) return null;
  const fullToken = rcpMatch[0];
  if (/^(INV-|RCP-)/i.test(fullToken)) return fullToken.trim();
  return rcpMatch[1].trim();
};

interface AdminPaymentApprovalsViewProps {
  lang: Language;
  initialSector?: 'PARTNER' | 'MEMBER';
  onViewReceipt?: (receiptNumber: string, domain?: 'MEMBER' | 'PARTNER') => void;
}

export const AdminPaymentApprovalsView: React.FC<AdminPaymentApprovalsViewProps> = ({
  lang,
  initialSector = 'PARTNER',
  onViewReceipt,
}) => {
  const isBn = lang === 'bn';

  // Sector Selection: 'PARTNER' vs 'MEMBER'
  const [activeSector, setActiveSector] = useState<'PARTNER' | 'MEMBER'>(initialSector);

  // Partner State
  const [partnerRequests, setPartnerRequests] = useState<PartnerPaymentRequest[]>(() =>
    partnerService.getAllPartnerPaymentRequests()
  );
  const [partnerWithdrawals, setPartnerWithdrawals] = useState<PartnerCapitalWithdrawalRecord[]>(() =>
    partnerService.getAllWithdrawals()
  );
  const [partnerProfileReqs, setPartnerProfileReqs] = useState<PartnerProfileUpdateRequest[]>(() =>
    partnerService.getAllProfileUpdateRequests()
  );
  const [partnerTickets, setPartnerTickets] = useState<PartnerSupportTicket[]>(() =>
    partnerService.getAllSupportTickets()
  );

  // Member State
  const [memberRequests, setMemberRequests] = useState<PaymentRequest[]>(() =>
    memberService.getAllPaymentRequests()
  );
  const [memberLoanRequests, setMemberLoanRequests] = useState<LoanRequest[]>(() =>
    memberService.getAllLoanRequests()
  );
  const [memberProfileReqs, setMemberProfileReqs] = useState<ProfileUpdateRequest[]>(() =>
    memberService.getAllProfileRequests()
  );
  const [memberAdmissionReqs, setMemberAdmissionReqs] = useState<MemberAdmissionRequest[]>(() =>
    memberService.getAllAdmissionRequests()
  );
  const [partnerApplications, setPartnerApplications] = useState<PartnerApplicationRecord[]>(() =>
    partnerApplicationService.getAllApplications()
  );

  // Filter Status
  const [filterStatus, setFilterStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [partnerCategoryFilter, setPartnerCategoryFilter] = useState<'ALL' | 'DEPOSIT' | 'MONTHLY' | 'WITHDRAWAL' | 'PROFILE' | 'TICKET' | 'ADMISSION'>('ALL');
  const [memberCategoryFilter, setMemberCategoryFilter] = useState<'ALL' | 'PAYMENT' | 'LOAN' | 'PROFILE' | 'ADMISSION'>('ALL');

  // Partner Action Modals
  const [selectedPartnerPayment, setSelectedPartnerPayment] = useState<PartnerPaymentRequest | null>(null);
  const [selectedPartnerWithdrawal, setSelectedPartnerWithdrawal] = useState<PartnerCapitalWithdrawalRecord | null>(null);
  const [selectedPartnerProfile, setSelectedPartnerProfile] = useState<PartnerProfileUpdateRequest | null>(null);
  const [selectedPartnerTicket, setSelectedPartnerTicket] = useState<PartnerSupportTicket | null>(null);
  const [selectedPartnerApp, setSelectedPartnerApp] = useState<PartnerApplicationRecord | null>(null);
  const [ticketReplyText, setTicketReplyText] = useState<string>('');

  // Member Action Modals
  const [selectedMemberReq, setSelectedMemberReq] = useState<PaymentRequest | null>(null);
  const [selectedMemberLoanReq, setSelectedMemberLoanReq] = useState<LoanRequest | null>(null);
  const [selectedMemberProfileReq, setSelectedMemberProfileReq] = useState<ProfileUpdateRequest | null>(null);
  const [selectedMemberAdmissionReq, setSelectedMemberAdmissionReq] = useState<MemberAdmissionRequest | null>(null);
  const [appApprovedCapital, setAppApprovedCapital] = useState<number>(500000);
  const [appApprovedInitial, setAppApprovedInitial] = useState<number>(10000);
  const [appApprovedShare, setAppApprovedShare] = useState<number>(5);
  const [editedLoanAmount, setEditedLoanAmount] = useState<number>(0);
  const [editedLoanInstallments, setEditedLoanInstallments] = useState<number>(12);
  const [editedLoanFrequency, setEditedLoanFrequency] = useState<RepaymentFrequency>('MONTHLY');
  const [editedLoanDurationMonths, setEditedLoanDurationMonths] = useState<number>(12);

  // Admin Review / Edit States
  const [isEditing, setIsEditing] = useState(false);
  const [editedAmount, setEditedAmount] = useState<number>(0);
  const [editedInstallmentAmount, setEditedInstallmentAmount] = useState<number>(0);
  const [editedSavingsAmount, setEditedSavingsAmount] = useState<number>(0);
  const [editedMonthKey, setEditedMonthKey] = useState<string>('');
  const [editedDepositDate, setEditedDepositDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [editedNotes, setEditedNotes] = useState<string>('');
  const [reviewNote, setReviewNote] = useState<string>('');
  const [actionType, setActionType] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const actionLockRef = useRef<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string; receiptNo?: string; receiptDomain?: 'MEMBER' | 'PARTNER' } | null>(null);

  useEffect(() => {
    actionLockRef.current = false;
  }, [
    selectedPartnerPayment,
    selectedPartnerWithdrawal,
    selectedPartnerProfile,
    selectedPartnerTicket,
    selectedPartnerApp,
    selectedMemberReq,
    selectedMemberLoanReq,
    selectedMemberProfileReq,
    selectedMemberAdmissionReq,
  ]);

  const refreshAllData = () => {
    setPartnerRequests(partnerService.getAllPartnerPaymentRequests());
    setPartnerWithdrawals(partnerService.getAllWithdrawals());
    setPartnerProfileReqs(partnerService.getAllProfileUpdateRequests());
    setPartnerTickets(partnerService.getAllSupportTickets());
    setPartnerApplications(partnerApplicationService.getAllApplications());
    setMemberRequests(memberService.getAllPaymentRequests());
    setMemberLoanRequests(memberService.getAllLoanRequests());
    setMemberProfileReqs(memberService.getAllProfileRequests());
    setMemberAdmissionReqs(memberService.getAllAdmissionRequests());
  };

  useEffect(() => {
    const handleSync = () => refreshAllData();
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_local_storage_mutated', handleSync);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_local_storage_mutated', handleSync);
    };
  }, []);

  const isPartnerAppPendingStatus = (status: PartnerApplicationRecord['status']) =>
    status === 'PENDING' ||
    status === 'SUBMITTED' ||
    status === 'UNDER_REVIEW' ||
    status === 'RESUBMITTED' ||
    status === 'RECOMMENDED';

  // Counts
  const pendingPartnerCount =
    partnerRequests.filter((r) => r.status === 'PENDING').length +
    partnerWithdrawals.filter((w) => w.status === 'PENDING').length +
    partnerProfileReqs.filter((r) => r.status === 'PENDING').length +
    partnerTickets.filter((t) => t.status === 'OPEN').length +
    partnerApplications.filter((a) => isPartnerAppPendingStatus(a.status)).length;

  const pendingMemberCount =
    memberRequests.filter((r) => r.status === 'PENDING').length +
    memberLoanRequests.filter((l) => l.status === 'PENDING').length +
    memberProfileReqs.filter((r) => r.status === 'PENDING').length +
    memberAdmissionReqs.filter((a) => a.status === 'PENDING').length;

  // Filtered Partner Items
  const filteredPartnerPayments = partnerRequests.filter((r) => {
    if (filterStatus !== 'ALL' && r.status !== filterStatus) return false;
    if (partnerCategoryFilter === 'DEPOSIT' && r.type !== 'PARTNER_CAPITAL_DEPOSIT') return false;
    if (
      partnerCategoryFilter === 'MONTHLY' &&
      r.type !== 'PARTNER_MONTHLY_CONTRIBUTION' &&
      r.type !== 'PARTNER_MONTHLY_BALANCE_DEDUCTION'
    ) {
      return false;
    }
    if (
      partnerCategoryFilter === 'WITHDRAWAL' ||
      partnerCategoryFilter === 'PROFILE' ||
      partnerCategoryFilter === 'TICKET' ||
      partnerCategoryFilter === 'ADMISSION'
    ) {
      return false;
    }
    return true;
  });

  const filteredPartnerWithdrawals = partnerWithdrawals.filter((w) => {
    if (filterStatus !== 'ALL' && w.status !== filterStatus) return false;
    if (partnerCategoryFilter !== 'ALL' && partnerCategoryFilter !== 'WITHDRAWAL') return false;
    return true;
  });

  const filteredPartnerProfiles = partnerProfileReqs.filter((r) => {
    if (filterStatus !== 'ALL' && r.status !== filterStatus) return false;
    if (partnerCategoryFilter !== 'ALL' && partnerCategoryFilter !== 'PROFILE') return false;
    return true;
  });

  const filteredPartnerTickets = partnerTickets.filter((t) => {
    if (filterStatus === 'PENDING' && t.status !== 'OPEN') return false;
    if (filterStatus === 'APPROVED' && t.status !== 'RESOLVED') return false;
    if (filterStatus === 'REJECTED') return false;
    if (partnerCategoryFilter !== 'ALL' && partnerCategoryFilter !== 'TICKET') return false;
    return true;
  });

  const filteredPartnerApps = partnerApplications.filter((a) => {
    if (a.status === 'DRAFT') return false;
    if (partnerCategoryFilter !== 'ALL' && partnerCategoryFilter !== 'ADMISSION') return false;
    if (filterStatus === 'PENDING') return isPartnerAppPendingStatus(a.status);
    if (filterStatus === 'APPROVED') return a.status === 'APPROVED';
    if (filterStatus === 'REJECTED') return a.status === 'REJECTED' || a.status === 'CORRECTION_REQUIRED';
    return true;
  });

  // Filtered Member Items
  const filteredMemberRequests = memberRequests.filter((r) => {
    if (memberCategoryFilter !== 'ALL' && memberCategoryFilter !== 'PAYMENT') return false;
    if (filterStatus === 'ALL') return true;
    return r.status === filterStatus;
  });

  const filteredMemberLoanRequests = memberLoanRequests.filter((l) => {
    if (memberCategoryFilter !== 'ALL' && memberCategoryFilter !== 'LOAN') return false;
    if (filterStatus === 'ALL') return true;
    return l.status === filterStatus;
  });

  const filteredMemberProfiles = memberProfileReqs.filter((p) => {
    if (memberCategoryFilter !== 'ALL' && memberCategoryFilter !== 'PROFILE') return false;
    if (filterStatus === 'ALL') return true;
    return p.status === filterStatus;
  });

  const filteredMemberAdmissions = memberAdmissionReqs.filter((a) => {
    if (memberCategoryFilter !== 'ALL' && memberCategoryFilter !== 'ADMISSION') return false;
    if (filterStatus === 'ALL') return true;
    return a.status === filterStatus;
  });

  // Open Partner Payment Review Modal
  const handleOpenPartnerPayment = (req: PartnerPaymentRequest) => {
    setSelectedPartnerPayment(req);
    setEditedAmount(req.requestedAmount);
    setEditedMonthKey(req.monthKey || '');
    setEditedDepositDate(req.depositDate || req.submittedDate.split('T')[0] || new Date().toISOString().split('T')[0]);
    setEditedNotes(req.notes || '');
    setReviewNote('');
    setIsEditing(false);
    setActionType(null);
    setFeedback(null);
    setIsProcessing(false);
  };

  // Execute Partner Payment Action (Approve / Reject / Edit & Approve)
  const handleExecutePartnerPaymentAction = (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedPartnerPayment || isProcessing || actionLockRef.current) return;
    if (selectedPartnerPayment.status !== 'PENDING') {
      setFeedback({ type: 'error', text: 'এই অনুরোধটি ইতিমধ্যেই নিষ্পত্তি হয়েছে।' });
      return;
    }
    actionLockRef.current = true;
    let succeeded = false;
    setIsProcessing(true);
    setFeedback(null);
    try {

    const partner = partnerService.getPartnerById(selectedPartnerPayment.partnerId);

    if (decision === 'APPROVE') {
      const finalAmount = isEditing ? editedAmount : selectedPartnerPayment.requestedAmount;
      const effectiveDepositDate =
        editedDepositDate ||
        selectedPartnerPayment.depositDate ||
        selectedPartnerPayment.submittedDate.split('T')[0];
      const noteToPost = reviewNote || (isEditing ? `সমিতি কর্তৃপক্ষ কর্তৃক সংশোধিত অনুমোদন (মূল: ৳${selectedPartnerPayment.requestedAmount})` : 'যাচাই ও অনুমোদন সম্পন্ন');

      if (selectedPartnerPayment.type === 'PARTNER_CAPITAL_DEPOSIT') {
        // Execute capital deposit with auto-allocation
        const res = partnerFinancialService.allocateAndRecordDeposit({
          partnerId: selectedPartnerPayment.partnerId,
          amount: finalAmount,
          depositDate: effectiveDepositDate,
          paymentMethod: selectedPartnerPayment.paymentMethod,
          transactionReference: selectedPartnerPayment.transactionReference?.trim() || undefined,
          notes: noteToPost,
          actor: 'সমিতি কর্তৃপক্ষ',
        });

        if (res.success) {
          partnerService.finalizePartnerPaymentRequest(
            selectedPartnerPayment.id,
            'সমিতি কর্তৃপক্ষ',
            noteToPost,
            res.result?.receiptNumber,
            res.result?.transactionId
          );
          setFeedback({
            type: 'success',
            text: `পার্টনার ${partner?.partnerName || selectedPartnerPayment.partnerId}-এর ৳${finalAmount.toLocaleString()} মূলধন ডিপোজিট সফলভাবে অটো-অ্যালোকেশন ও অনুমোদন সম্পন্ন হয়েছে!`,
            receiptNo: res.result?.receiptNumber,
          });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedPartnerPayment(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      } else if (selectedPartnerPayment.type === 'PARTNER_MONTHLY_CONTRIBUTION') {
        const res = partnerFinancialService.allocateAndRecordDeposit({
          partnerId: selectedPartnerPayment.partnerId,
          amount: finalAmount,
          depositDate: effectiveDepositDate,
          paymentMethod: selectedPartnerPayment.paymentMethod,
          transactionReference: selectedPartnerPayment.transactionReference?.trim() || undefined,
          purpose: 'পার্টনার ডিপোজিট (মাসিক সমন্বয়)',
          notes: noteToPost || 'মূলধন ডিপোজিট হিসেবে গৃহীত (অতিরিক্ত ব্যালেন্স হতে মাসিক চাঁদা সমন্বয়)',
          actor: 'সমিতি কর্তৃপক্ষ',
        });

        if (res.success) {
          partnerService.finalizePartnerPaymentRequest(
            selectedPartnerPayment.id,
            'সমিতি কর্তৃপক্ষ',
            noteToPost,
            res.result?.receiptNumber,
            res.result?.transactionId
          );
          setFeedback({
            type: 'success',
            text: `পার্টনার ${partner?.partnerName || selectedPartnerPayment.partnerId}-এর ৳${finalAmount.toLocaleString()} ডিপোজিট রসিদ (#${res.result?.receiptNumber}) তৈরি ও অতিরিক্ত ব্যালেন্স হতে মাসিক চাঁদা সমন্বয় সম্পন্ন হয়েছে!`,
            receiptNo: res.result?.receiptNumber,
            receiptDomain: 'PARTNER',
          });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedPartnerPayment(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      } else if (selectedPartnerPayment.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION') {
        const targetKeys =
          selectedPartnerPayment.monthKeys && selectedPartnerPayment.monthKeys.length > 0
            ? selectedPartnerPayment.monthKeys
            : selectedPartnerPayment.monthKey
            ? [selectedPartnerPayment.monthKey]
            : [];

        if (targetKeys.length === 0) {
          setFeedback({ type: 'error', text: 'সমন্বয়ের জন্য কোনো মাস নির্ধারিত নেই।' });
        } else {
          let adjustedCount = 0;
          let lastError = '';
          targetKeys.forEach((mk) => {
            const dRes = partnerFinancialService.processMonthlyContributionDeduction(
              selectedPartnerPayment.partnerId,
              mk,
              'সমিতি কর্তৃপক্ষ'
            );
            if (dRes.success) {
              adjustedCount++;
            } else {
              lastError = dRes.message;
            }
          });

          if (adjustedCount > 0) {
            partnerService.finalizePartnerPaymentRequest(
              selectedPartnerPayment.id,
              'সমিতি কর্তৃপক্ষ',
              noteToPost,
              undefined,
              undefined
            );
            setFeedback({
              type: 'success',
              text: `পার্টনার ${partner?.partnerName || selectedPartnerPayment.partnerId}-এর ${adjustedCount} টি মাসের চাঁদা অতিরিক্ত ব্যালেন্স থেকে সমন্বয় ও অনুমোদন সম্পন্ন হয়েছে!`,
            });
            succeeded = true;
            refreshAllData();
            setTimeout(() => setSelectedPartnerPayment(null), 1500);
          } else {
            setFeedback({
              type: 'error',
              text: lastError || 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ না থাকায় সমন্বয় সম্পন্ন হয়নি।',
            });
          }
        }
      } else {
        const res = partnerService.approvePartnerPaymentRequest(
          selectedPartnerPayment.id,
          'সমিতি কর্তৃপক্ষ',
          noteToPost
        );
        if (res.success) {
          setFeedback({
            type: 'success',
            text: res.message,
            receiptNo: res.receiptNumber,
            receiptDomain: 'PARTNER',
          });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedPartnerPayment(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      }
    } else {
      const res = partnerService.rejectPartnerPaymentRequest(
        selectedPartnerPayment.id,
        'সমিতি কর্তৃপক্ষ',
        reviewNote || 'তথ্য বা ট্রানজেকশন অসামঞ্জস্যপূর্ণ'
      );
      if (res.success) {
        setFeedback({ type: 'success', text: 'পার্টনারের পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে।' });
        succeeded = true;
        refreshAllData();
        setTimeout(() => setSelectedPartnerPayment(null), 1200);
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    }
    } finally {
      if (!succeeded) actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Execute Partner Profile Review
  const handleExecutePartnerProfile = (decision: 'APPROVED' | 'REJECTED') => {
    if (!selectedPartnerProfile || isProcessing || actionLockRef.current || selectedPartnerProfile.status !== 'PENDING') return;
    actionLockRef.current = true;
    let succeeded = false;
    setIsProcessing(true);
    try {
      const res = partnerService.reviewProfileUpdateRequest(
        selectedPartnerProfile.id,
        decision,
        reviewNote || (decision === 'APPROVED' ? 'যাচাইকৃত ও অনুমোদিত' : 'প্রয়োজনীয় প্রমাণপত্র পাওয়া যায়নি'),
        'সমিতি কর্তৃপক্ষ'
      );

      if (res.success) {
        setFeedback({ type: 'success', text: res.message });
        succeeded = true;
        refreshAllData();
        setTimeout(() => setSelectedPartnerProfile(null), 1500);
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    } finally {
      if (!succeeded) actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Execute Member Payment Action
  const handleExecuteMemberPaymentAction = (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedMemberReq || isProcessing || actionLockRef.current || selectedMemberReq.status !== 'PENDING') return;
    actionLockRef.current = true;
    let succeeded = false;
    setIsProcessing(true);
    try {
      if (decision === 'APPROVE') {
        const effectiveDepositDate =
          editedDepositDate ||
          selectedMemberReq.depositDate ||
          selectedMemberReq.submittedDate.split('T')[0];

        const isCombined = selectedMemberReq.type === 'COMBINED';
        const overrideBreakdown =
          isEditing && isCombined
            ? {
                installmentAmount: Math.max(0, Number(editedInstallmentAmount) || 0),
                savingsAmount: Math.max(0, Number(editedSavingsAmount) || 0),
              }
            : undefined;
        const computedEditedTotal = isCombined
          ? (Number(editedInstallmentAmount) || 0) + (Number(editedSavingsAmount) || 0)
          : editedAmount;
        const overrideAmount =
          isEditing && computedEditedTotal > 0 && computedEditedTotal !== selectedMemberReq.requestedAmount
            ? computedEditedTotal
            : undefined;

        const res = memberService.approvePaymentRequest(
          selectedMemberReq.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote ||
            (isEditing ? `সংশোধিত অনুমোদন: ৳${computedEditedTotal}` : 'অনুমোদিত ও পোস্টিং সম্পন্ন'),
          effectiveDepositDate,
          overrideAmount,
          undefined,
          overrideBreakdown
        );
        if (res.success) {
          setFeedback({
            type: 'success',
            text: res.message,
            receiptNo: res.receipt?.receiptNumber,
            receiptDomain: res.receipt ? 'MEMBER' : undefined,
          });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedMemberReq(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      } else {
        const res = memberService.rejectPaymentRequest(
          selectedMemberReq.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote || 'তথ্য অসামঞ্জস্যপূর্ণ'
        );
        if (res.success) {
          setFeedback({ type: 'success', text: res.message });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedMemberReq(null), 1200);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      }
    } finally {
      if (!succeeded) actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Execute Partner Capital Withdrawal Review
  const handleExecutePartnerWithdrawalAction = (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedPartnerWithdrawal || isProcessing || actionLockRef.current || selectedPartnerWithdrawal.status !== 'PENDING') return;
    actionLockRef.current = true;
    let succeeded = false;
    setIsProcessing(true);
    setFeedback(null);
    try {
      if (decision === 'APPROVE') {
        const res = partnerService.approveCapitalWithdrawal(
          selectedPartnerWithdrawal.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote || 'যাচাই ও অনুমোদন সম্পন্ন'
        );
        if (res.success) {
          setFeedback({
            type: 'success',
            text: res.message,
            receiptNo: res.receiptNumber,
            receiptDomain: 'PARTNER',
          });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedPartnerWithdrawal(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      } else {
        const res = partnerService.rejectCapitalWithdrawal(
          selectedPartnerWithdrawal.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote || 'তথ্য অসামঞ্জস্যপূর্ণ বা অনুমোদনযোগ্য নয়'
        );
        if (res.success) {
          setFeedback({ type: 'success', text: res.message });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedPartnerWithdrawal(null), 1200);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      }
    } finally {
      if (!succeeded) actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Execute Partner Support Ticket Reply
  const handleExecutePartnerTicketReply = () => {
    if (!selectedPartnerTicket || isProcessing || actionLockRef.current) return;
    if (!ticketReplyText.trim()) {
      setFeedback({ type: 'error', text: 'অনুগ্রহ করে উত্তর লিখুন।' });
      return;
    }
    actionLockRef.current = true;
    setIsProcessing(true);
    try {
      const res = partnerService.replySupportTicket(
        selectedPartnerTicket.id,
        ticketReplyText.trim(),
        'সমিতি কর্তৃপক্ষ'
      );
      if (res.success) {
        setFeedback({ type: 'success', text: res.message });
        refreshAllData();
        setTimeout(() => setSelectedPartnerTicket(null), 1200);
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    } finally {
      actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Execute Member Loan Request Action
  const handleExecuteMemberLoanAction = (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedMemberLoanReq || isProcessing || actionLockRef.current || selectedMemberLoanReq.status !== 'PENDING') return;
    actionLockRef.current = true;
    let succeeded = false;
    setIsProcessing(true);
    setFeedback(null);
    try {
      if (decision === 'APPROVE') {
        const res = memberService.approveLoanRequest(
          selectedMemberLoanReq.id,
          'সমিতি কর্তৃপক্ষ',
          {
            approvedAmount: isEditing ? editedLoanAmount : undefined,
            installmentCount: isEditing ? editedLoanInstallments : undefined,
            repaymentFrequency: isEditing ? editedLoanFrequency : undefined,
            durationMonths: isEditing ? editedLoanDurationMonths : undefined,
            reviewNote: reviewNote || undefined,
          }
        );
        if (res.success) {
          setFeedback({ type: 'success', text: res.message });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedMemberLoanReq(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      } else {
        const res = memberService.rejectLoanRequest(
          selectedMemberLoanReq.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote || 'শর্ত অপূর্ণ বা তথ্য অসামঞ্জস্যপূর্ণ'
        );
        if (res.success) {
          setFeedback({ type: 'success', text: res.message });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedMemberLoanReq(null), 1200);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      }
    } finally {
      if (!succeeded) actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  // Execute Member Profile Update Action
  const handleExecuteMemberProfileAction = (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedMemberProfileReq || isProcessing || actionLockRef.current || selectedMemberProfileReq.status !== 'PENDING') return;
    actionLockRef.current = true;
    let succeeded = false;
    setIsProcessing(true);
    setFeedback(null);
    try {
      if (decision === 'APPROVE') {
        const res = memberService.approveProfileUpdateRequest(
          selectedMemberProfileReq.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote || 'যাচাইকৃত ও প্রোফাইলে হালনাগাদ করা হয়েছে'
        );
        if (res.success) {
          setFeedback({ type: 'success', text: res.message });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedMemberProfileReq(null), 1500);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      } else {
        const res = memberService.rejectProfileUpdateRequest(
          selectedMemberProfileReq.id,
          'সমিতি কর্তৃপক্ষ',
          reviewNote || 'প্রয়োজনীয় তথ্য বা প্রমাণপত্র পাওয়া যায়নি'
        );
        if (res.success) {
          setFeedback({ type: 'success', text: res.message });
          succeeded = true;
          refreshAllData();
          setTimeout(() => setSelectedMemberProfileReq(null), 1200);
        } else {
          setFeedback({ type: 'error', text: res.message });
        }
      }
    } finally {
      if (!succeeded) actionLockRef.current = false;
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn font-bengali">
      {/* ===================================================================== */}
      {/* TOP HEADER: DUAL SECTOR TABS (PARTNER VS MEMBER SEPARATE SECTORS)     */}
      {/* ===================================================================== */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-blue-700" />
            <span>অপেক্ষমাণ রিকোয়েস্ট ও নোটিফিকেশন সেন্টার</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            পার্টনার ও সদস্যদের পৃথক সেক্টরে সকল ডিপোজিট, চাঁদা, প্রোফাইল সংশোধন ও সমস্যা পর্যবেক্ষণ, এডিট ও অনুমোদন করুন
          </p>
        </div>

        {/* The 2 Dedicated Sector Selector Tabs */}
        <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200 w-full sm:w-auto">
          {/* SECTOR 1: PARTNER SECTOR */}
          <button
            onClick={() => {
              setActiveSector('PARTNER');
              setFilterStatus('PENDING');
            }}
            className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeSector === 'PARTNER'
                ? 'bg-gradient-to-r from-blue-900 to-indigo-900 text-white shadow-md'
                : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/70'
            }`}
          >
            <HandCoins className="w-4 h-4 text-amber-300" />
            <span>১. পার্টনার রিকোয়েস্ট সেক্টর</span>
            {pendingPartnerCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-rose-600 text-white animate-pulse">
                {pendingPartnerCount}
              </span>
            )}
          </button>

          {/* SECTOR 2: MEMBER SECTOR */}
          <button
            onClick={() => {
              setActiveSector('MEMBER');
              setFilterStatus('PENDING');
            }}
            className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeSector === 'MEMBER'
                ? 'bg-gradient-to-r from-blue-900 to-indigo-900 text-white shadow-md'
                : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/70'
            }`}
          >
            <User className="w-4 h-4 text-emerald-300" />
            <span>২. সদস্য রিকোয়েস্ট সেক্টর</span>
            {pendingMemberCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-rose-600 text-white">
                {pendingMemberCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-bold flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <span>{feedback.text}</span>
          </div>
          {feedback.receiptNo && onViewReceipt && (
            <button
              onClick={() => onViewReceipt(feedback.receiptNo!, feedback.receiptDomain)}
              className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold"
            >
              রসিদ দেখুন
            </button>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTOR 1: PARTNER REQUESTS & NOTIFICATIONS                            */}
      {/* ===================================================================== */}
      {activeSector === 'PARTNER' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Sub-Filters Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
            {/* Category Filter */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-bold text-xs mr-1">ক্যাটাগরি:</span>
              <button
                onClick={() => setPartnerCategoryFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'ALL' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                সকল পার্টনার রিকোয়েস্ট ({partnerRequests.length + partnerWithdrawals.length + partnerProfileReqs.length + partnerTickets.length + partnerApplications.filter((a) => a.status !== 'DRAFT').length})
              </button>
              <button
                onClick={() => setPartnerCategoryFilter('ADMISSION')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'ADMISSION' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                🆕 পার্টনার ভর্তি ({partnerApplications.filter((a) => a.status !== 'DRAFT').length})
              </button>
              <button
                onClick={() => setPartnerCategoryFilter('DEPOSIT')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'DEPOSIT' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                💰 মূলধন ডিপোজিট ({partnerRequests.filter((r) => r.type === 'PARTNER_CAPITAL_DEPOSIT').length})
              </button>
              <button
                onClick={() => setPartnerCategoryFilter('MONTHLY')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'MONTHLY' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                📅 মাসিক চাঁদা ও সমন্বয় ({partnerRequests.filter((r) => r.type === 'PARTNER_MONTHLY_CONTRIBUTION' || r.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION').length})
              </button>
              <button
                onClick={() => setPartnerCategoryFilter('WITHDRAWAL')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'WITHDRAWAL' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                🏦 মূলধন উত্তোলন ({partnerWithdrawals.length})
              </button>
              <button
                onClick={() => setPartnerCategoryFilter('PROFILE')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'PROFILE' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                📝 তথ্য সংশোধন ({partnerProfileReqs.length})
              </button>
              <button
                onClick={() => setPartnerCategoryFilter('TICKET')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  partnerCategoryFilter === 'TICKET' ? 'bg-blue-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                🎫 সাপোর্ট টিকিট ({partnerTickets.length})
              </button>
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-bold text-xs mr-1">অবস্থা:</span>
              {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                    filterStatus === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'PENDING' ? 'অপেক্ষমাণ' : st === 'APPROVED' ? 'অনুমোদিত' : st === 'REJECTED' ? 'বাতিলকৃত' : 'সব'}
                </button>
              ))}
            </div>
          </div>

          {/* Partner Payments List */}
          {filteredPartnerPayments.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center justify-between">
                <span>পার্টনার ডিপোজিট ও চাঁদার রিকোয়েস্ট তালিকা ({filteredPartnerPayments.length})</span>
                <span className="text-xs text-slate-400">অফিস সরাসরি এডিট, রিজেক্ট বা একসেপ্ট করতে পারবেন</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {filteredPartnerPayments.map((req) => {
                  const p = partnerService.getPartnerById(req.partnerId);
                  const isPending = req.status === 'PENDING';
                  return (
                    <div key={req.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-900 flex items-center justify-center font-bold text-sm shrink-0">
                          {p?.partnerName ? p.partnerName.slice(0, 2) : 'PT'}
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-black text-sm text-slate-900">{p?.partnerName || req.partnerId}</h4>
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-mono font-bold">
                              {req.partnerId}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                              req.type === 'PARTNER_CAPITAL_DEPOSIT'
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : req.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION'
                                ? 'bg-indigo-100 text-indigo-900 border border-indigo-300'
                                : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            }`}>
                              {req.type === 'PARTNER_CAPITAL_DEPOSIT'
                                ? 'মূলধন ডিপোজিট'
                                : req.type === 'PARTNER_MONTHLY_CONTRIBUTION'
                                ? 'মাসিক চাঁদা'
                                : req.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION'
                                ? 'ব্যালেন্স থেকে চাঁদা সমন্বয়'
                                : 'উত্তোলন'}
                            </span>
                            {(req.monthKeys?.length || req.monthKey) && (
                              <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 text-xs font-mono font-bold">
                                মাস: {req.monthKeys?.length ? req.monthKeys.join(', ') : req.monthKey}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            তারিখ: <strong className="text-slate-700">{req.submittedDate}</strong> • মাধ্যম: <strong className="text-slate-700">{req.paymentMethod}</strong>
                            {req.transactionReference && (
                              <span> • ট্রানজেকশন/স্লিপ: <strong className="text-blue-700 font-mono">{req.transactionReference}</strong></span>
                            )}
                          </p>
                          {req.submittedByPartnerName && (
                            <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg inline-block font-bold">
                              অনুরোধকারী পার্টনার: {req.submittedByPartnerName} ({req.submittedByPartnerId})
                            </p>
                          )}
                          {req.notes && (
                            <p className="text-xs text-slate-600 bg-slate-50 p-1.5 rounded-lg border border-slate-200/70 inline-block">
                              📝 মন্তব্য: {req.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 w-full md:w-auto justify-between md:justify-end shrink-0">
                        <div className="text-right">
                          <span className="text-lg font-black font-mono text-emerald-700 block">
                            ৳ {req.requestedAmount.toLocaleString()}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-xs font-bold inline-block ${
                            req.status === 'PENDING' ? 'bg-amber-100 text-amber-900' : req.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                          }`}>
                            {req.status === 'PENDING' ? 'অপেক্ষমাণ' : req.status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিলকৃত'}
                          </span>
                        </div>

                        <button
                          onClick={() => handleOpenPartnerPayment(req)}
                          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{isPending ? 'যাচাই ও সিদ্ধান্ত নিন' : 'বিস্তারিত বিবরণ'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Partner Withdrawal Requests List */}
          {filteredPartnerWithdrawals.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-rose-50/70 border-b border-rose-200 font-bold text-xs text-rose-950 flex items-center justify-between">
                <span>পার্টনার মূলধন উত্তোলন আবেদন তালিকা ({filteredPartnerWithdrawals.length})</span>
                <span className="text-xs text-rose-700">যাচাই করে একসেপ্ট করলে মূলধন ও ব্যালেন্স সমন্বয় হবে</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {filteredPartnerWithdrawals.map((wd) => {
                  const p = partnerService.getPartnerById(wd.partnerId);
                  const isPending = wd.status === 'PENDING';
                  return (
                    <div key={wd.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-black text-sm text-slate-900">{p?.partnerName || wd.partnerName || wd.partnerId}</h4>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-mono font-bold">
                            {wd.partnerId}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 text-xs font-bold">
                            মূলধন উত্তোলন আবেদন
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          তারিখ: <strong className="text-slate-700">{wd.date}</strong> • মাধ্যম: <strong className="text-slate-700">{wd.paymentMethod}</strong>
                          {wd.bankAccountOrWallet && <span> • হিসাব/নম্বর: <strong className="font-mono text-slate-700">{wd.bankAccountOrWallet}</strong></span>}
                        </p>
                        {wd.reason && (
                          <p className="text-xs text-slate-600 bg-slate-50 p-1.5 rounded-lg border border-slate-200/70 inline-block">
                            কারণ: {wd.reason}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 w-full md:w-auto justify-between md:justify-end shrink-0">
                        <div className="text-right">
                          <span className="text-lg font-black font-mono text-rose-700 block">
                            ৳ {wd.requestedAmount.toLocaleString()}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-xs font-bold inline-block ${
                            wd.status === 'PENDING' ? 'bg-amber-100 text-amber-900' : wd.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                          }`}>
                            {wd.status === 'PENDING' ? 'অপেক্ষমাণ' : wd.status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিলকৃত'}
                          </span>
                        </div>
                        <button
                          onClick={() => {
                            setSelectedPartnerWithdrawal(wd);
                            setReviewNote('');
                          }}
                          className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{isPending ? 'যাচাই ও সিদ্ধান্ত নিন' : 'বিবরণ'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Partner Profile Update Requests List */}
          {filteredPartnerProfiles.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center justify-between">
                <span>পার্টনার তথ্য ও প্রোফাইল সংশোধন আবেদন তালিকা ({filteredPartnerProfiles.length})</span>
                <span className="text-xs text-slate-400">তথ্য পরিবর্তন যাচাই ও অনুমোদন</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {filteredPartnerProfiles.map((pr) => {
                  const p = partnerService.getPartnerById(pr.partnerId);
                  const isPending = pr.status === 'PENDING';
                  return (
                    <div key={pr.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-black text-sm text-slate-900">{p?.partnerName || pr.partnerId}</h4>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-mono font-bold">
                            {pr.partnerId}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 text-xs font-bold">
                            তথ্য সংশোধনের আবেদন ({pr.fields.length} টি ক্ষেত্র)
                          </span>
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                            pr.status === 'PENDING' ? 'bg-amber-100 text-amber-900' : pr.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                          }`}>
                            {pr.status === 'PENDING' ? 'অপেক্ষমাণ' : pr.status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিলকৃত'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          আবেদনের তারিখ: <strong className="text-slate-700">{pr.requestDate}</strong>
                        </p>
                        <div className="flex flex-wrap gap-2 text-xs">
                          {pr.fields.map((f, i) => (
                            <span key={i} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                              {f.fieldLabel}: <strong className="text-emerald-700">{f.newValue}</strong>
                            </span>
                          ))}
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setSelectedPartnerProfile(pr);
                          setReviewNote('');
                        }}
                        className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isPending ? 'আবেদন পরীক্ষা ও অনুমোদন' : 'বিবরণ দেখুন'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Partner Support Tickets List */}
          {filteredPartnerTickets.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center justify-between">
                <span>পার্টনার সাপোর্ট টিকিট ও জিজ্ঞাসা ({filteredPartnerTickets.length})</span>
                <span className="text-xs text-slate-400">উত্তর প্রদান করে সমাধান করুন</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {filteredPartnerTickets.map((t) => {
                  const p = partnerService.getPartnerById(t.partnerId);
                  const extractedRef = extractPartnerTicketReceiptRef(t.subject, t.message);
                  return (
                    <div key={t.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-black text-sm text-slate-900">{t.subject}</h4>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-mono font-bold">
                            {p?.partnerName || t.partnerName || t.partnerId}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                            t.status === 'OPEN' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
                          }`}>
                            {t.status === 'OPEN' ? 'সমাধান অপেক্ষমাণ' : 'সমাধানকৃত'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 whitespace-pre-line">{t.message}</p>
                        {t.reply && (
                          <p className="text-xs text-emerald-800 bg-emerald-50 p-1.5 rounded-lg border border-emerald-200 inline-block">
                            অফিস উত্তর: {t.reply}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {onViewReceipt && extractedRef && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(extractedRef, 'PARTNER')}
                            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>রসিদ/জমা সংশোধন করুন</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setSelectedPartnerTicket(t);
                            setTicketReplyText(t.reply || '');
                          }}
                          className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{t.status === 'OPEN' ? 'উত্তর ও সমাধান দিন' : 'বিস্তারিত'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Partner Admission Applications List */}
          {filteredPartnerApps.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-emerald-50/70 border-b border-emerald-200 font-bold text-xs text-emerald-950 flex items-center justify-between">
                <span>নতুন পার্টনার ভর্তি রিকোয়েস্ট ({filteredPartnerApps.length})</span>
                <span className="text-xs text-emerald-800">অনুমোদন করলে নতুন পার্টনার আইডি ও পোর্টাল লগইন তৈরি হবে</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {filteredPartnerApps.map((app) => {
                  const isPendingApp = isPartnerAppPendingStatus(app.status);
                  return (
                    <div key={app.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-black text-sm text-slate-900">{app.fullNameBn}</h4>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold text-xs">
                            {app.id}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
                            নতুন পার্টনার আবেদন
                          </span>
                          {app.submittedByPartnerName && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold">
                              প্রেরক: {app.submittedByPartnerName} ({app.submittedByPartnerId})
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          মোবাইল: <strong className="font-mono text-slate-700">{app.primaryMobile}</strong> · NID: <strong className="font-mono text-slate-700">{app.nid}</strong> · প্রস্তাবিত মূলধন: <strong className="font-mono text-emerald-800">৳ {(app.proposedTotalInvestment || 0).toLocaleString()}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPartnerApp(app);
                          setAppApprovedCapital(app.proposedTotalInvestment || 500000);
                          setAppApprovedInitial(app.proposedInitialDeposit || 10000);
                          setAppApprovedShare(app.proposedSharePercent || 5);
                          setReviewNote('');
                        }}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isPendingApp ? 'যাচাই ও অনুমোদন' : 'বিবরণ'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Empty State */}
          {filteredPartnerPayments.length === 0 &&
            filteredPartnerWithdrawals.length === 0 &&
            filteredPartnerProfiles.length === 0 &&
            filteredPartnerTickets.length === 0 &&
            filteredPartnerApps.length === 0 && (
              <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                <h3 className="text-base font-black text-slate-800">কোনো পার্টনার রিকোয়েস্ট নেই</h3>
                <p className="text-xs text-slate-500">
                  নির্বাচিত ফিল্টারে এই মুহূর্তে কোনো অপেক্ষমাণ পার্টনার আবেদন নেই।
                </p>
              </div>
            )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTOR 2: MEMBER REQUESTS & NOTIFICATIONS                             */}
      {/* ===================================================================== */}
      {activeSector === 'MEMBER' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Sub-Filters Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-bold text-xs mr-1">ক্যাটাগরি:</span>
              <button
                onClick={() => setMemberCategoryFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  memberCategoryFilter === 'ALL' ? 'bg-emerald-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                সকল ({memberRequests.length + memberLoanRequests.length + memberProfileReqs.length + memberAdmissionReqs.length})
              </button>
              <button
                onClick={() => setMemberCategoryFilter('ADMISSION')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  memberCategoryFilter === 'ADMISSION' ? 'bg-emerald-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                🆕 সদস্য ভর্তি আবেদন ({memberAdmissionReqs.length})
              </button>
              <button
                onClick={() => setMemberCategoryFilter('PAYMENT')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  memberCategoryFilter === 'PAYMENT' ? 'bg-emerald-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                💳 কিস্তি ও সঞ্চয় ({memberRequests.length})
              </button>
              <button
                onClick={() => setMemberCategoryFilter('LOAN')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  memberCategoryFilter === 'LOAN' ? 'bg-emerald-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                📄 ঋণ আবেদন ({memberLoanRequests.length})
              </button>
              <button
                onClick={() => setMemberCategoryFilter('PROFILE')}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                  memberCategoryFilter === 'PROFILE' ? 'bg-emerald-800 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                🪪 প্রোফাইল / নমিনি / জামিনদার ({memberProfileReqs.length})
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-bold text-xs mr-1">অবস্থা:</span>
              {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                    filterStatus === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'PENDING' ? 'অপেক্ষমাণ' : st === 'APPROVED' ? 'অনুমোদিত' : st === 'REJECTED' ? 'বাতিলকৃত' : 'সব'}
                </button>
              ))}
            </div>
          </div>

          {/* Member Payment Requests List */}
          {filteredMemberRequests.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center justify-between">
                <span>সদস্য কিস্তি ও সঞ্চয় জমার রিকোয়েস্ট ({filteredMemberRequests.length})</span>
                <span className="text-xs text-slate-400">যাচাই করে একসেপ্ট করলে রসিদ ও লেজার পোস্ট হবে</span>
              </div>
              {filteredMemberRequests.map((req) => {
                const mem = memberService.getMemberById(req.memberId);
                const isPending = req.status === 'PENDING';
                return (
                  <div key={req.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-900 flex items-center justify-center font-bold text-sm shrink-0">
                        {mem?.fullNameBn ? mem.fullNameBn.slice(0, 2) : 'MB'}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-black text-sm text-slate-900">{mem?.fullNameBn || req.memberName || req.memberId}</h4>
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-xs font-mono font-bold">
                            {req.memberId}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            req.type === 'COMBINED'
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              : 'bg-slate-100 text-slate-800'
                          }`}>
                            {req.type === 'COMBINED'
                              ? 'কিস্তি + সঞ্চয় একসাথে'
                              : req.type === 'SAVINGS_DEPOSIT'
                              ? 'সঞ্চয় জমা (রশিদ ছাড়া)'
                              : req.type === 'LOAN_INSTALLMENT'
                              ? 'ঋণ কিস্তি'
                              : 'ভর্তি/বীমা ফি'}
                          </span>
                          {req.type === 'COMBINED' && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-[11px] font-mono font-bold">
                              কিস্তি ৳{(req.installmentAmount || 0).toLocaleString()} + সঞ্চয় ৳{(req.savingsAmount || 0).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          তারিখ: <strong className="text-slate-700">{req.submittedDate}</strong> • মাধ্যম: <strong className="text-slate-700">{req.paymentMethod}</strong>
                          {req.transactionReference && (
                            <span> • ট্রানজেকশন আইডি: <strong className="text-blue-700 font-mono">{req.transactionReference}</strong></span>
                          )}
                        </p>
                        {req.submittedByPartnerName && (
                          <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg inline-block font-bold">
                            অনুরোধকারী পার্টনার: {req.submittedByPartnerName} ({req.submittedByPartnerId})
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 w-full md:w-auto justify-between md:justify-end shrink-0">
                      <div className="text-right">
                        <span className="text-lg font-black font-mono text-emerald-700 block">
                          ৳ {req.requestedAmount.toLocaleString()}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold inline-block ${
                          req.status === 'PENDING' ? 'bg-amber-100 text-amber-900' : req.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                        }`}>
                          {req.status === 'PENDING' ? 'অপেক্ষমাণ' : req.status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিলকৃত'}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          setSelectedMemberReq(req);
                          setEditedAmount(req.requestedAmount);
                          setEditedInstallmentAmount(req.installmentAmount ?? 0);
                          setEditedSavingsAmount(req.savingsAmount ?? 0);
                          setEditedDepositDate(
                            req.depositDate || req.submittedDate.split('T')[0] || new Date().toISOString().split('T')[0]
                          );
                          setReviewNote('');
                          setIsEditing(false);
                        }}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isPending ? 'যাচাই ও অনুমোদন' : 'বিবরণ'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Member Loan Requests List */}
          {filteredMemberLoanRequests.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3.5 bg-blue-50/70 border-b border-blue-200 font-bold text-xs text-blue-950 flex items-center justify-between">
                <span>সদস্যের নতুন ঋণ আবেদনের রিকোয়েস্ট ({filteredMemberLoanRequests.length})</span>
                <span className="text-xs text-blue-700">যাচাই করে একসেপ্ট করলে ঋণ ফাইল তৈরি হবে</span>
              </div>
              {filteredMemberLoanRequests.map((lr) => {
                const mem = memberService.getMemberById(lr.memberId);
                const isPending = lr.status === 'PENDING';
                return (
                  <div key={lr.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-sm text-slate-900">{mem?.fullNameBn || lr.memberName || lr.memberId}</h4>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-mono font-bold">
                          {lr.memberId}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 text-xs font-bold">
                          ঋণ আবেদন ({lr.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} ·{' '}
                          {formatLoanDurationLabelBn(lr.durationMonths || lr.tenureMonths)} / {lr.installmentCount} কিস্তি)
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        তারিখ: <strong className="text-slate-700">{lr.submittedDate}</strong> • উদ্দেশ্য: <strong className="text-slate-800">{lr.purpose}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 w-full md:w-auto justify-between md:justify-end shrink-0">
                      <div className="text-right">
                        <span className="text-lg font-black font-mono text-blue-800 block">
                          ৳ {lr.requestedAmount.toLocaleString()}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold inline-block ${
                          lr.status === 'PENDING' ? 'bg-amber-100 text-amber-900' : lr.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                        }`}>
                          {lr.status === 'PENDING' ? 'অপেক্ষমাণ' : lr.status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিলকৃত'}
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedMemberLoanReq(lr);
                          setEditedLoanAmount(lr.requestedAmount);
                          setEditedLoanInstallments(lr.installmentCount);
                          setEditedLoanFrequency(lr.repaymentFrequency || 'MONTHLY');
                          setEditedLoanDurationMonths(lr.durationMonths || lr.tenureMonths || 12);
                          setIsEditing(false);
                          setReviewNote('');
                        }}
                        className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isPending ? 'যাচাই ও সিদ্ধান্ত নিন' : 'বিবরণ'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Member Profile / Nominee / Guarantor Update Requests List */}
          {filteredMemberProfiles.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3.5 bg-purple-50/70 border-b border-purple-200 font-bold text-xs text-purple-950 flex items-center justify-between">
                <span>সদস্য প্রোফাইল / নমিনি / জামিনদার সংশোধনের আবেদন ({filteredMemberProfiles.length})</span>
                <span className="text-xs text-purple-700">অফিস একসেপ্ট করলেই সদস্য প্রোফাইলে আপডেট হবে</span>
              </div>
              {filteredMemberProfiles.map((pr) => {
                const mem = memberService.getMemberById(pr.memberId);
                const isPending = pr.status === 'PENDING';
                return (
                  <div key={pr.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-sm text-slate-900">{mem?.fullNameBn || pr.memberName || pr.memberId}</h4>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-xs font-mono font-bold">
                          {pr.memberId}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 text-xs font-bold">
                          {pr.requestType === 'NOMINEE'
                            ? 'নমিনি সংযোজন/সংশোধন'
                            : pr.requestType === 'GUARANTOR'
                            ? 'জামিনদার সংযোজন/সংশোধন'
                            : pr.requestType}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                          pr.status === 'PENDING' ? 'bg-amber-100 text-amber-900' : pr.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                        }`}>
                          {pr.status === 'PENDING' ? 'অপেক্ষমাণ' : pr.status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিলকৃত'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">তারিখ: {pr.requestDate}</p>
                      <p className="text-xs text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                        প্রস্তাবিত তথ্য: <strong className="text-emerald-800">{formatMemberProfileValue(pr.proposedValue)}</strong>
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedMemberProfileReq(pr);
                        setReviewNote('');
                      }}
                      className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isPending ? 'যাচাই ও অনুমোদন' : 'বিবরণ'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Member Admission Requests List */}
          {filteredMemberAdmissions.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3.5 bg-emerald-50/70 border-b border-emerald-200 font-bold text-xs text-emerald-950 flex items-center justify-between">
                <span>নতুন সদস্য ভর্তির রিকোয়েস্ট ({filteredMemberAdmissions.length})</span>
                <span className="text-xs text-emerald-800">অনুমোদন করলে নতুন সদস্য আইডি (BBL-...) তৈরি হবে</span>
              </div>
              {filteredMemberAdmissions.map((adm) => {
                const isPendingAdm = adm.status === 'PENDING';
                return (
                  <div key={adm.id} className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-sm text-slate-900">{adm.fullNameBn}</h4>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-mono font-bold">
                          {adm.id}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
                          নতুন সদস্য ভর্তি আবেদন
                        </span>
                        {adm.submittedByPartnerName && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold">
                            প্রেরক: {adm.submittedByPartnerName} ({adm.submittedByPartnerId})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        মোবাইল: <strong className="font-mono text-slate-700">{adm.mobileNumber}</strong> · NID: <strong className="font-mono text-slate-700">{adm.nidNumber}</strong> · ঠিকানা: <strong className="text-slate-700">{adm.address}</strong>
                      </p>
                      {adm.createdMemberId && (
                        <p className="text-xs font-bold text-emerald-800">
                          নিবন্ধিত সদস্য আইডি: {adm.createdMemberId}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMemberAdmissionReq(adm);
                        setReviewNote('');
                      }}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isPendingAdm ? 'যাচাই ও ভর্তি করুন' : 'বিবরণ'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Member Empty State */}
          {filteredMemberRequests.length === 0 &&
            filteredMemberLoanRequests.length === 0 &&
            filteredMemberProfiles.length === 0 &&
            filteredMemberAdmissions.length === 0 && (
              <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                <h3 className="text-base font-black text-slate-800">কোনো সদস্য আবেদন নেই</h3>
                <p className="text-xs text-slate-500">নির্বাচিত ফিল্টারে এই মুহূর্তে কোনো অপেক্ষমাণ সদস্য আবেদন নেই।</p>
              </div>
            )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: PARTNER PAYMENT REVIEW, EDIT & APPROVE                       */}
      {/* ===================================================================== */}
      {selectedPartnerPayment && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-900 flex items-center justify-center">
                  <HandCoins className="w-5 h-5 text-blue-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    পার্টনার রিকোয়েস্ট যাচাই ও সিদ্ধান্ত
                  </h3>
                  <p className="text-xs text-slate-500">আইডি: {selectedPartnerPayment.id}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPartnerPayment(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Request Summary Box */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">অংশীদার:</span>
                <span className="font-bold text-slate-900">
                  {partnerService.getPartnerById(selectedPartnerPayment.partnerId)?.partnerName} ({selectedPartnerPayment.partnerId})
                </span>
              </div>
              {selectedPartnerPayment.submittedByPartnerName && (
                <div className="flex justify-between bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-900">
                  <span className="font-bold">অনুরোধকারী পার্টনার:</span>
                  <span className="font-black">
                    {selectedPartnerPayment.submittedByPartnerName} ({selectedPartnerPayment.submittedByPartnerId})
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">রিকোয়েস্টের ধরন:</span>
                <span className="font-bold text-blue-800">
                  {selectedPartnerPayment.type === 'PARTNER_CAPITAL_DEPOSIT'
                    ? 'মূলধন ডিপোজিট (অটো-বণ্টন)'
                    : selectedPartnerPayment.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION'
                    ? 'অতিরিক্ত ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয়'
                    : 'মাসিক চাঁদা পরিশোধ'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">দাখিলকৃত জমার পরিমাণ:</span>
                <span className="font-black text-emerald-700 font-mono text-sm">
                  ৳ {selectedPartnerPayment.requestedAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">পেমেন্ট মাধ্যম:</span>
                <span className="font-bold">{selectedPartnerPayment.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">জমার তারিখ (রসিদের তারিখ):</span>
                <span className="font-mono font-bold text-slate-900">
                  {selectedPartnerPayment.depositDate || selectedPartnerPayment.submittedDate.split('T')[0]}
                </span>
              </div>
              {selectedPartnerPayment.transactionReference && (
                <div className="flex justify-between">
                  <span className="text-slate-500">ট্রানজেকশন রেফারেন্স / স্লিপ:</span>
                  <span className="font-mono font-bold text-blue-700">{selectedPartnerPayment.transactionReference}</span>
                </div>
              )}
              {selectedPartnerPayment.notes && (
                <div className="pt-1 border-t border-slate-200 text-slate-600">
                  <span className="font-bold text-slate-700">পার্টনারের বক্তব্য: </span>
                  {selectedPartnerPayment.notes}
                </div>
              )}
            </div>

            {/* EDITING & DATE CONTROLS FOR ADMIN */}
            {selectedPartnerPayment.status === 'PENDING' && (
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-amber-950 flex items-center gap-1.5">
                    <Edit className="w-3.5 h-3.5 text-amber-700" />
                    <span>রসিদের জমার তারিখ ও পরিমাণ নির্ধারণ</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditing(!isEditing)}
                    className="text-xs font-bold text-amber-800 underline cursor-pointer"
                  >
                    {isEditing ? 'পরিমাণ এডিট বাতিল' : 'পরিমাণ / মাস পরিবর্তন করুন'}
                  </button>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold text-xs mb-1">
                    টাকা জমার তারিখ (এই তারিখেই রসিদ হবে) *
                  </label>
                  <input
                    type="date"
                    value={editedDepositDate}
                    onChange={(e) => setEditedDepositDate(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold"
                  />
                </div>

                {isEditing && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">অনুমোদনযোগ্য সঠিক পরিমাণ (৳) *</label>
                      <input
                        type="number"
                        value={editedAmount}
                        onChange={(e) => setEditedAmount(Number(e.target.value))}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold"
                      />
                    </div>
                    {selectedPartnerPayment.type === 'PARTNER_MONTHLY_CONTRIBUTION' && (
                      <div>
                        <label className="block text-slate-700 font-bold mb-1">চাঁদার মাস (YYYY-MM)</label>
                        <input
                          type="text"
                          value={editedMonthKey}
                          onChange={(e) => setEditedMonthKey(e.target.value)}
                          placeholder="e.g. 2026-07"
                          className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Review Note */}
            {selectedPartnerPayment.status === 'PENDING' && (
              <div>
                <label className="block text-slate-700 font-bold text-xs mb-1">অফিস মন্তব্য / সিদ্ধান্ত নোট</label>
                <input
                  type="text"
                  placeholder="যাচাই ও অনুমোদন সম্পন্ন / অথবা বাতিলের কারণ লিখুন"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedPartnerPayment(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>

              {selectedPartnerPayment.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => handleExecutePartnerPaymentAction('REJECT')}
                    disabled={isProcessing}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>রিজেক্ট করুন</span>
                  </button>
                  <button
                    onClick={() => handleExecutePartnerPaymentAction('APPROVE')}
                    disabled={isProcessing}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>একসেপ্ট ও পোস্টিং সম্পন্ন করুন</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: PARTNER PROFILE CORRECTION REVIEW                            */}
      {/* ===================================================================== */}
      {selectedPartnerProfile && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-900 flex items-center justify-center">
                  <Edit className="w-5 h-5 text-purple-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    পার্টনার প্রোফাইল সংশোধন আবেদন
                  </h3>
                  <p className="text-xs text-slate-500">আইডি: {selectedPartnerProfile.id}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPartnerProfile(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Changed Fields Diff Table */}
            <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-3">তথ্যের বিষয়</th>
                    <th className="p-3">পূর্বের তথ্য</th>
                    <th className="p-3">আবেদনকৃত নতুন তথ্য</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedPartnerProfile.fields.map((f, i) => (
                    <tr key={i} className="hover:bg-slate-50/50">
                      <td className="p-3 font-bold text-slate-800">{f.fieldLabel}</td>
                      <td className="p-3 text-slate-500 font-mono">{f.oldValue || '—'}</td>
                      <td className="p-3 text-emerald-700 font-mono font-bold bg-emerald-50/50">{f.newValue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Review Note */}
            {selectedPartnerProfile.status === 'PENDING' && (
              <div>
                <label className="block text-slate-700 font-bold text-xs mb-1">অফিস মন্তব্য</label>
                <input
                  type="text"
                  placeholder="যাচাইকৃত ও অনুমোদিত"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedPartnerProfile(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>
              {selectedPartnerProfile.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => handleExecutePartnerProfile('REJECTED')}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    onClick={() => handleExecutePartnerProfile('APPROVED')}
                    className="px-5 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shadow-sm"
                  >
                    একসেপ্ট ও তথ্য আপডেট করুন
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: MEMBER PAYMENT REVIEW & APPROVE                              */}
      {/* ===================================================================== */}
      {selectedMemberReq && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-900 flex items-center justify-center">
                  <User className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    সদস্য পেমেন্ট রিকোয়েস্ট যাচাই
                  </h3>
                  <p className="text-xs text-slate-500">আইডি: {selectedMemberReq.id}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedMemberReq(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">সদস্যের নাম:</span>
                <span className="font-bold text-slate-900">
                  {memberService.getMemberById(selectedMemberReq.memberId)?.fullNameBn || selectedMemberReq.memberName || selectedMemberReq.memberId}
                </span>
              </div>
              {selectedMemberReq.submittedByPartnerName && (
                <div className="flex justify-between bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-900">
                  <span className="font-bold">অনুরোধকারী পার্টনার:</span>
                  <span className="font-black">
                    {selectedMemberReq.submittedByPartnerName} ({selectedMemberReq.submittedByPartnerId})
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">খাত / উদ্দেশ্য:</span>
                <span className="font-bold text-emerald-800">
                  {selectedMemberReq.type === 'COMBINED'
                    ? 'কিস্তি + সঞ্চয় একসাথে'
                    : selectedMemberReq.type === 'SAVINGS_DEPOSIT'
                    ? 'সাধারণ সঞ্চয় জমা (রশিদ প্রযোজ্য নয়)'
                    : selectedMemberReq.type === 'LOAN_INSTALLMENT'
                    ? 'ঋণ কিস্তি আদায়'
                    : selectedMemberReq.type}
                </span>
              </div>
              {selectedMemberReq.type === 'COMBINED' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2 rounded-xl bg-white border border-emerald-200 flex justify-between">
                    <span className="text-slate-500">কিস্তির অংশ:</span>
                    <span className="font-mono font-bold text-emerald-800">৳ {(selectedMemberReq.installmentAmount || 0).toLocaleString()}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-blue-200 flex justify-between">
                    <span className="text-slate-500">সঞ্চয়ের অংশ:</span>
                    <span className="font-mono font-bold text-blue-800">৳ {(selectedMemberReq.savingsAmount || 0).toLocaleString()}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">জমার পরিমাণ:</span>
                <span className="font-black text-emerald-700 font-mono text-sm">
                  ৳ {selectedMemberReq.requestedAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">পেমেন্ট মাধ্যম:</span>
                <span className="font-bold">{selectedMemberReq.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">জমার তারিখ:</span>
                <span className="font-mono font-bold">
                  {selectedMemberReq.depositDate || selectedMemberReq.submittedDate.split('T')[0]}
                </span>
              </div>
              {selectedMemberReq.transactionReference && (
                <div className="flex justify-between">
                  <span className="text-slate-500">ট্রানজেকশন রেফারেন্স:</span>
                  <span className="font-mono font-bold text-blue-700">{selectedMemberReq.transactionReference}</span>
                </div>
              )}
            </div>

            {selectedMemberReq.status === 'PENDING' && (
              <div className="space-y-3">
                <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-amber-950 flex items-center gap-1.5">
                      <Edit className="w-3.5 h-3.5 text-amber-700" />
                      <span>জমার তারিখ ও পরিমাণ নির্ধারণ</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsEditing(!isEditing)}
                      className="text-xs font-bold text-amber-800 underline cursor-pointer"
                    >
                      {isEditing ? 'পরিমাণ এডিট বাতিল' : 'টাকার পরিমাণ পরিবর্তন করুন'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">জমার তারিখ (রসিদ ডেট) *</label>
                      <input
                        type="date"
                        value={editedDepositDate}
                        onChange={(e) => setEditedDepositDate(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                      />
                    </div>
                    {isEditing && selectedMemberReq.type === 'COMBINED' ? (
                      <>
                        <div>
                          <label className="block text-slate-700 font-bold mb-1">সংশোধিত কিস্তি (৳) *</label>
                          <input
                            type="number"
                            min={0}
                            value={editedInstallmentAmount}
                            onChange={(e) => setEditedInstallmentAmount(Number(e.target.value) || 0)}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-slate-700 font-bold mb-1">সংশোধিত সঞ্চয় (৳) *</label>
                          <input
                            type="number"
                            min={0}
                            value={editedSavingsAmount}
                            onChange={(e) => setEditedSavingsAmount(Number(e.target.value) || 0)}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                          />
                        </div>
                      </>
                    ) : isEditing ? (
                      <div>
                        <label className="block text-slate-700 font-bold mb-1">সংশোধিত পরিমাণ (৳) *</label>
                        <input
                          type="number"
                          value={editedAmount}
                          onChange={(e) => setEditedAmount(Number(e.target.value))}
                          className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                        />
                      </div>
                    ) : null}
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold text-xs mb-1">অফিস মন্তব্য</label>
                  <input
                    type="text"
                    placeholder="যাচাই ও অনুমোদন সম্পন্ন"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedMemberReq(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>
              {selectedMemberReq.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => handleExecuteMemberPaymentAction('REJECT')}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    onClick={() => handleExecuteMemberPaymentAction('APPROVE')}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                  >
                    {selectedMemberReq.type === 'SAVINGS_DEPOSIT'
                      ? 'একসেপ্ট ও সঞ্চয় জমা সম্পন্ন'
                      : 'একসেপ্ট ও রসিদ ইস্যু'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: PARTNER CAPITAL WITHDRAWAL REVIEW                           */}
      {/* ===================================================================== */}
      {selectedPartnerWithdrawal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-900 flex items-center justify-center">
                  <ArrowDownLeft className="w-5 h-5 text-rose-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">পার্টনার মূলধন উত্তোলন যাচাই</h3>
                  <p className="text-xs text-slate-500">আইডি: {selectedPartnerWithdrawal.id}</p>
                </div>
              </div>
              <button onClick={() => setSelectedPartnerWithdrawal(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">পার্টনার:</span>
                <span className="font-bold text-slate-900">
                  {partnerService.getPartnerById(selectedPartnerWithdrawal.partnerId)?.partnerName || selectedPartnerWithdrawal.partnerName} ({selectedPartnerWithdrawal.partnerId})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">উত্তোলনের পরিমাণ:</span>
                <span className="font-black text-rose-700 font-mono text-sm">
                  ৳ {selectedPartnerWithdrawal.requestedAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">মাধ্যম ও হিসাব:</span>
                <span className="font-bold">{selectedPartnerWithdrawal.paymentMethod} {selectedPartnerWithdrawal.bankAccountOrWallet ? `(${selectedPartnerWithdrawal.bankAccountOrWallet})` : ''}</span>
              </div>
              <div className="pt-1 border-t border-slate-200 text-slate-600">
                <span className="font-bold text-slate-700">কারণ: </span>
                {selectedPartnerWithdrawal.reason}
              </div>
            </div>

            {selectedPartnerWithdrawal.status === 'PENDING' && (
              <div>
                <label className="block text-slate-700 font-bold text-xs mb-1">সিদ্ধান্ত নোট</label>
                <input
                  type="text"
                  placeholder="যাচাই ও অনুমোদন সম্পন্ন / বাতিলের কারণ"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedPartnerWithdrawal(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>
              {selectedPartnerWithdrawal.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => handleExecutePartnerWithdrawalAction('REJECT')}
                    disabled={isProcessing}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    onClick={() => handleExecutePartnerWithdrawalAction('APPROVE')}
                    disabled={isProcessing}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-sm"
                  >
                    একসেপ্ট ও মূলধন সমন্বয় করুন
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: PARTNER SUPPORT TICKET REPLY                                 */}
      {/* ===================================================================== */}
      {selectedPartnerTicket && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">সাপোর্ট টিকিট পর্যবেক্ষণ ও উত্তর</h3>
                <p className="text-xs text-slate-500">টিকিট আইডি: {selectedPartnerTicket.id}</p>
              </div>
              <button onClick={() => setSelectedPartnerTicket(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="font-bold text-slate-900">{selectedPartnerTicket.subject}</div>
              <p className="text-slate-700 whitespace-pre-line">{selectedPartnerTicket.message}</p>
            </div>

            {onViewReceipt && (() => {
              const extracted = extractPartnerTicketReceiptRef(selectedPartnerTicket.subject, selectedPartnerTicket.message);
              if (!extracted) return null;
              return (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                  <span className="font-bold text-amber-950">রসিদ #{extracted} এখান থেকেই সংশোধন/বাতিল করুন:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPartnerTicket(null);
                      onViewReceipt(extracted, 'PARTNER');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>রসিদ/জমা সংশোধন করুন</span>
                  </button>
                </div>
              );
            })()}

            <div>
              <label className="block text-slate-700 font-bold text-xs mb-1">অফিসের উত্তর / সমাধান বার্তা *</label>
              <textarea
                rows={3}
                value={ticketReplyText}
                onChange={(e) => setTicketReplyText(e.target.value)}
                placeholder="পার্টনারের জন্য সমাধান ও উত্তর লিখুন..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedPartnerTicket(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>
              <button
                onClick={handleExecutePartnerTicketReply}
                disabled={isProcessing}
                className="px-5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold shadow-sm"
              >
                উত্তর পাঠান ও সমাধানকৃত করুন
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: MEMBER LOAN REQUEST REVIEW & APPROVE                         */}
      {/* ===================================================================== */}
      {selectedMemberLoanReq && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-900 flex items-center justify-center">
                  <CreditCard className="w-5 h-5 text-blue-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">সদস্যের ঋণ আবেদন যাচাই ও অনুমোদন</h3>
                  <p className="text-xs text-slate-500">আবেদন আইডি: {selectedMemberLoanReq.id}</p>
                </div>
              </div>
              <button onClick={() => setSelectedMemberLoanReq(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">সদস্য:</span>
                <span className="font-bold text-slate-900">{selectedMemberLoanReq.memberName} ({selectedMemberLoanReq.memberId})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">আবেদনকৃত ঋণের পরিমাণ:</span>
                <span className="font-black text-blue-800 font-mono text-sm">৳ {selectedMemberLoanReq.requestedAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">কিস্তির ধরন ও মেয়াদ:</span>
                <span className="font-bold">
                  {selectedMemberLoanReq.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক লোন' : 'মাসিক লোন'} ·{' '}
                  {formatLoanDurationLabelBn(selectedMemberLoanReq.durationMonths || selectedMemberLoanReq.tenureMonths)} (
                  {selectedMemberLoanReq.installmentCount} কিস্তি)
                </span>
              </div>
              <div className="pt-1 border-t border-slate-200 text-slate-600">
                <span className="font-bold text-slate-700">উদ্দেশ্য: </span>{selectedMemberLoanReq.purpose}
              </div>
            </div>

            {selectedMemberLoanReq.status === 'PENDING' && (
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-amber-950">প্রয়োজনে পরিমাণ, ধরন, মেয়াদ বা কিস্তি পরিবর্তন করুন</span>
                  <button
                    type="button"
                    onClick={() => setIsEditing(!isEditing)}
                    className="text-xs font-bold text-amber-800 underline cursor-pointer"
                  >
                    {isEditing ? 'এডিট বাতিল' : 'এডিট করুন'}
                  </button>
                </div>
                {isEditing && (
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">কিস্তির ধরন</label>
                      <select
                        value={editedLoanFrequency}
                        onChange={(e) => {
                          const freq = e.target.value as RepaymentFrequency;
                          setEditedLoanFrequency(freq);
                          setEditedLoanInstallments(getRecommendedInstallmentCount(freq, editedLoanDurationMonths));
                        }}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold"
                      >
                        <option value="MONTHLY">মাসিক লোন</option>
                        <option value="WEEKLY">সাপ্তাহিক লোন</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">মেয়াদ</label>
                      <select
                        value={editedLoanDurationMonths}
                        onChange={(e) => {
                          const m = Number(e.target.value);
                          setEditedLoanDurationMonths(m);
                          setEditedLoanInstallments(getRecommendedInstallmentCount(editedLoanFrequency, m));
                        }}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold"
                      >
                        <option value={3}>৩ মাসে শেষ</option>
                        <option value={6}>৬ মাসে শেষ</option>
                        <option value={12}>১ বছরে শেষ</option>
                        <option value={18}>১.৫ বছরে শেষ</option>
                        <option value={24}>২ বছরে শেষ</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">অনুমোদনযোগ্য ঋণ (৳)</label>
                      <input
                        type="number"
                        value={editedLoanAmount}
                        onChange={(e) => setEditedLoanAmount(Number(e.target.value))}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">মোট কিস্তি সংখ্যা</label>
                      <input
                        type="number"
                        value={editedLoanInstallments}
                        onChange={(e) => setEditedLoanInstallments(Number(e.target.value))}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedMemberLoanReq.status === 'PENDING' && (
              <div>
                <label className="block text-slate-700 font-bold text-xs mb-1">অফিস মন্তব্য</label>
                <input
                  type="text"
                  placeholder="যাচাই ও ঋণ আবেদন একসেপ্ট / বাতিলের কারণ"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedMemberLoanReq(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>
              {selectedMemberLoanReq.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => handleExecuteMemberLoanAction('REJECT')}
                    disabled={isProcessing}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    onClick={() => handleExecuteMemberLoanAction('APPROVE')}
                    disabled={isProcessing}
                    className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold shadow-sm"
                  >
                    একসেপ্ট ও ঋণ ফাইল তৈরি করুন
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 7: MEMBER PROFILE / NOMINEE / GUARANTOR REVIEW                  */}
      {/* ===================================================================== */}
      {selectedMemberProfileReq && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">সদস্য প্রোফাইল / নমিনি / জামিনদার যাচাই</h3>
                <p className="text-xs text-slate-500">আবেদন আইডি: {selectedMemberProfileReq.id}</p>
              </div>
              <button onClick={() => setSelectedMemberProfileReq(null)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">সদস্য:</span>
                <span className="font-bold text-slate-900">{selectedMemberProfileReq.memberName} ({selectedMemberProfileReq.memberId})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">সংশোধনের বিষয়:</span>
                <span className="font-bold text-purple-800">
                  {selectedMemberProfileReq.requestType === 'NOMINEE'
                    ? 'নমিনি তথ্য'
                    : selectedMemberProfileReq.requestType === 'GUARANTOR'
                    ? 'জামিনদার তথ্য'
                    : selectedMemberProfileReq.requestType}
                </span>
              </div>
              <div className="pt-1 border-t border-slate-200">
                <span className="text-slate-500 block font-bold mb-0.5">পূর্বের তথ্য:</span>
                <span className="text-slate-700">{selectedMemberProfileReq.oldValue || 'তথ্য নেই'}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="text-emerald-900 block font-bold mb-0.5">আবেদনকৃত নতুন তথ্য:</span>
                <span className="text-emerald-950 font-semibold">{formatMemberProfileValue(selectedMemberProfileReq.proposedValue)}</span>
              </div>
              {selectedMemberProfileReq.supportingDocumentUrl && (
                <div>
                  <a
                    href={selectedMemberProfileReq.supportingDocumentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 underline font-bold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>সাপোর্টিং ডকুমেন্ট দেখুন</span>
                  </a>
                </div>
              )}
            </div>

            {selectedMemberProfileReq.status === 'PENDING' && (
              <div>
                <label className="block text-slate-700 font-bold text-xs mb-1">অফিস মন্তব্য</label>
                <input
                  type="text"
                  placeholder="যাচাইকৃত ও অনুমোদিত"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedMemberProfileReq(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                বন্ধ করুন
              </button>
              {selectedMemberProfileReq.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => handleExecuteMemberProfileAction('REJECT')}
                    disabled={isProcessing}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    onClick={() => handleExecuteMemberProfileAction('APPROVE')}
                    disabled={isProcessing}
                    className="px-5 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shadow-sm"
                  >
                    একসেপ্ট ও প্রোফাইলে যুক্ত করুন
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: MEMBER ADMISSION REQUEST REVIEW & APPROVE                    */}
      {/* ===================================================================== */}
      {selectedMemberAdmissionReq && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-900 flex items-center justify-center">
                  <UserPlus className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">সদস্য ভর্তি রিকোয়েস্ট যাচাই</h3>
                  <p className="text-xs text-slate-500">আইডি: {selectedMemberAdmissionReq.id}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedMemberAdmissionReq(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              {selectedMemberAdmissionReq.submittedByPartnerName && (
                <div className="flex justify-between bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-900">
                  <span className="font-bold">অনুরোধকারী পার্টনার:</span>
                  <span className="font-black">
                    {selectedMemberAdmissionReq.submittedByPartnerName} ({selectedMemberAdmissionReq.submittedByPartnerId})
                  </span>
                </div>
              )}
              <div className="flex justify-between"><span className="text-slate-500">পূর্ণ নাম:</span><span className="font-bold text-slate-900">{selectedMemberAdmissionReq.fullNameBn}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">পিতা / স্বামী:</span><span className="font-bold">{selectedMemberAdmissionReq.fatherOrHusbandName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">মাতা:</span><span className="font-bold">{selectedMemberAdmissionReq.motherName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">মোবাইল:</span><span className="font-mono font-bold">{selectedMemberAdmissionReq.mobileNumber}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">NID:</span><span className="font-mono font-bold">{selectedMemberAdmissionReq.nidNumber}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">পেশা:</span><span className="font-bold">{selectedMemberAdmissionReq.occupation}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">ঠিকানা:</span><span className="font-bold text-right">{selectedMemberAdmissionReq.address}</span></div>
              {selectedMemberAdmissionReq.nomineeName && (
                <div className="flex justify-between"><span className="text-slate-500">নমিনী:</span><span className="font-bold">{selectedMemberAdmissionReq.nomineeName} ({selectedMemberAdmissionReq.nomineeRelation || ''})</span></div>
              )}
              {selectedMemberAdmissionReq.requestedInitialLoanAmount ? (
                <div className="flex justify-between"><span className="text-slate-500">প্রস্তাবিত প্রাথমিক লোন:</span><span className="font-mono font-black text-blue-800">৳ {selectedMemberAdmissionReq.requestedInitialLoanAmount.toLocaleString()}</span></div>
              ) : null}
            </div>

            {selectedMemberAdmissionReq.status === 'PENDING' && (
              <div>
                <label className="block text-slate-700 font-bold text-xs mb-1">অফিস মন্তব্য</label>
                <input
                  type="text"
                  placeholder="যাচাই ও সদস্য ভর্তি অনুমোদিত"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedMemberAdmissionReq(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                বন্ধ করুন
              </button>
              {selectedMemberAdmissionReq.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => {
                      const res = memberService.rejectAdmissionRequest(
                        selectedMemberAdmissionReq.id,
                        'সমিতি কর্তৃপক্ষ',
                        reviewNote.trim() || 'কাগজপত্র অসম্পূর্ণ'
                      );
                      setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                      setSelectedMemberAdmissionReq(null);
                      refreshAllData();
                    }}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 cursor-pointer"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    onClick={() => {
                      const res = memberService.approveAdmissionRequest(
                        selectedMemberAdmissionReq.id,
                        'সমিতি কর্তৃপক্ষ',
                        reviewNote.trim() || 'যাচাই ও সদস্য ভর্তি অনুমোদিত'
                      );
                      setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                      setSelectedMemberAdmissionReq(null);
                      refreshAllData();
                    }}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                  >
                    অনুমোদন ও সদস্য তৈরি করুন
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 7: PARTNER ADMISSION APPLICATION REVIEW & APPROVE               */}
      {/* ===================================================================== */}
      {selectedPartnerApp && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-900 flex items-center justify-center">
                  <UserPlus className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">নতুন পার্টনার ভর্তি রিকোয়েস্ট যাচাই</h3>
                  <p className="text-xs text-slate-500">আবেদন আইডি: {selectedPartnerApp.id}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedPartnerApp(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
              {selectedPartnerApp.submittedByPartnerName && (
                <div className="flex justify-between bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-900">
                  <span className="font-bold">অনুরোধকারী পার্টনার:</span>
                  <span className="font-black">
                    {selectedPartnerApp.submittedByPartnerName} ({selectedPartnerApp.submittedByPartnerId})
                  </span>
                </div>
              )}
              <div className="flex justify-between"><span className="text-slate-500">আবেদনকারীর নাম:</span><span className="font-bold text-slate-900">{selectedPartnerApp.fullNameBn}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">পিতা / মাতা:</span><span className="font-bold">{selectedPartnerApp.fatherName} / {selectedPartnerApp.motherName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">মোবাইল:</span><span className="font-mono font-bold">{selectedPartnerApp.primaryMobile}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">NID:</span><span className="font-mono font-bold">{selectedPartnerApp.nid}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">ঠিকানা:</span><span className="font-bold text-right">{selectedPartnerApp.currentAddress}</span></div>
            </div>

            {isPartnerAppPendingStatus(selectedPartnerApp.status) && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-amber-50/70 border border-amber-200">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">অনুমোদিত মূলধন (৳)</label>
                    <input
                      type="number"
                      value={appApprovedCapital}
                      onChange={(e) => setAppApprovedCapital(Number(e.target.value) || 0)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">প্রাথমিক লক্ষ্য (৳)</label>
                    <input
                      type="number"
                      value={appApprovedInitial}
                      onChange={(e) => setAppApprovedInitial(Number(e.target.value) || 0)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">শেয়ার %</label>
                    <input
                      type="number"
                      step="0.1"
                      value={appApprovedShare}
                      onChange={(e) => setAppApprovedShare(Number(e.target.value) || 0)}
                      className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">অফিস মন্তব্য</label>
                  <input
                    type="text"
                    placeholder="যাচাই ও অনুমোদন সম্পন্ন"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedPartnerApp(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                বন্ধ করুন
              </button>
              {isPartnerAppPendingStatus(selectedPartnerApp.status) && (
                <>
                  <button
                    onClick={() => {
                      const res = partnerApplicationService.transitionStatus({
                        applicationId: selectedPartnerApp.id,
                        newStatus: 'REJECTED',
                        actor: 'সমিতি কর্তৃপক্ষ',
                        actorRole: 'SUPER_ADMIN',
                        reason: reviewNote.trim() || 'যাচাইয়ে বাতিল',
                        remarks: reviewNote.trim() || 'যাচাইয়ে বাতিল',
                      });
                      setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                      setSelectedPartnerApp(null);
                      refreshAllData();
                    }}
                    className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 cursor-pointer"
                  >
                    রিজেক্ট করুন
                  </button>
                  <button
                    disabled={isProcessing}
                    onClick={async () => {
                      setIsProcessing(true);
                      try {
                        const res = await partnerApplicationService.superAdminFinalApproval({
                          applicationId: selectedPartnerApp.id,
                          approvedTotalInvestment: appApprovedCapital,
                          approvedInitialDeposit: appApprovedInitial,
                          approvedSharePercent: appApprovedShare,
                          actor: 'সমিতি কর্তৃপক্ষ',
                          superAdminNotes: reviewNote.trim() || 'পার্টনার আবেদন অনুমোদিত',
                        });
                        setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                        setSelectedPartnerApp(null);
                        refreshAllData();
                      } finally {
                        setIsProcessing(false);
                      }
                    }}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                  >
                    অনুমোদন ও পার্টনার অ্যাকাউন্ট তৈরি করুন
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
