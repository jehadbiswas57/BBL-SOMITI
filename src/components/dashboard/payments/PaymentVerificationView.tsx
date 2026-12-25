import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Eye,
  Filter,
  Check,
  X,
  FileText,
  Search,
  Plus,
  Printer,
  ShieldCheck,
  CreditCard,
  Building2,
  Users,
  Briefcase,
  Copy,
  ExternalLink,
  ChevronDown,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  RefreshCw,
  Wallet
} from 'lucide-react';
import { Language, BrandingSettings } from '../../../types/dashboard';
import { PaymentRequest } from '../../../types/member';
import { memberService } from '../../../services/memberService';
import { partnerService, PartnerPaymentRequest } from '../../../services/partnerService';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { PartnerRecord } from '../../../types/partner';
import { formatCurrency, formatNumber } from '../../../utils/formatters';
import { compressImageFile } from '../../../utils/imageCompressor';
import { ModalPortal } from '../../common/ModalPortal';

interface PaymentVerificationViewProps {
  lang: Language;
  branding?: BrandingSettings;
  onViewReceipt?: (receiptNumber: string, domain?: 'MEMBER' | 'PARTNER') => void;
}

type UnifiedPaymentItem = {
  kind: 'MEMBER' | 'PARTNER';
  id: string;
  sourceId: string;
  entityName: string;
  entityCode: string;
  mobileNumber?: string;
  typeLabelBn: string;
  typeLabelEn: string;
  typeRaw: string;
  amount: number;
  paymentMethod: string;
  trxId: string;
  slipUrl?: string;
  accountOrWallet?: string;
  submittedDate: string;
  submittedTime: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  receiptNumber?: string;
  submittedByPartnerId?: string;
  submittedByPartnerName?: string;
  rawMemberReq?: PaymentRequest;
  rawPartnerReq?: PartnerPaymentRequest;
};

export const PaymentVerificationView: React.FC<PaymentVerificationViewProps> = ({
  lang,
  branding,
  onViewReceipt,
}) => {
  const isBn = lang === 'bn';

  // Data State
  const [memberReqs, setMemberReqs] = useState<PaymentRequest[]>(() => memberService.getAllPaymentRequests());
  const [partnerReqs, setPartnerReqs] = useState<PartnerPaymentRequest[]>(() => partnerService.getAllPartnerPaymentRequests());

  // Filters
  const [activeTab, setActiveTab] = useState<'ALL' | 'MEMBERS' | 'PARTNERS'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Selected for Batch Action
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals
  const [verifyTarget, setVerifyTarget] = useState<UnifiedPaymentItem | null>(null);
  const [verifyNote, setVerifyNote] = useState<string>('ব্যাংক/এমএফএস স্টেটমেন্ট যাচাই সম্পন্ন ও অনুমোদিত');
  const [verifyInstAmt, setVerifyInstAmt] = useState<number>(0);
  const [verifySavAmt, setVerifySavAmt] = useState<number>(0);
  const [trxMatchConfirmed, setTrxMatchConfirmed] = useState<boolean>(true);

  const [rejectTarget, setRejectTarget] = useState<UnifiedPaymentItem | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('ভুল TrxID বা অ্যাকাউন্টে টাকা জমা হয়নি');

  const [slipPreview, setSlipPreview] = useState<{ url: string; title: string; trxId?: string } | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);

  // New Request Form State
  const [newReqType, setNewReqType] = useState<'MEMBER' | 'PARTNER'>('MEMBER');
  const [newSelectedEntityId, setNewSelectedEntityId] = useState<string>('');
  const [newPurpose, setNewPurpose] = useState<string>('LOAN_INSTALLMENT');
  const [newAmount, setNewAmount] = useState<string>('1000');
  const [newSavPart, setNewSavPart] = useState<string>('500');
  const [newMethod, setNewMethod] = useState<string>('BKASH');
  const [newTrxRef, setNewTrxRef] = useState<string>('');
  const [newSlipUrl, setNewSlipUrl] = useState<string>('');
  const [newAccountInfo, setNewAccountInfo] = useState<string>('');

  // Toast / feedback message
  const [feedback, setFeedback] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [batchConfirming, setBatchConfirming] = useState<boolean>(false);
  const [addModalError, setAddModalError] = useState<string | null>(null);
  const submittingRef = useRef<boolean>(false);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  const refreshData = () => {
    setMemberReqs(memberService.getAllPaymentRequests());
    setPartnerReqs(partnerService.getAllPartnerPaymentRequests());
  };

  useEffect(() => {
    const handleSync = () => refreshData();
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_local_storage_mutated', handleSync);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_local_storage_mutated', handleSync);
    };
  }, []);

  // Convert to Unified List
  const unifiedItems: UnifiedPaymentItem[] = useMemo(() => {
    const list: UnifiedPaymentItem[] = [];

    // Members
    memberReqs.forEach((m) => {
      const member = memberService.getMemberById(m.memberId);
      let labelBn = 'কিস্তি পরিশোধ';
      let labelEn = 'Loan Installment';
      if (m.type === 'COMBINED') {
        labelBn = 'কিস্তি + সঞ্চয় একসাথে';
        labelEn = 'Installment + Savings';
      } else if (m.type === 'SAVINGS_DEPOSIT') {
        labelBn = 'সাধারণ সঞ্চয় জমা (রশিদ ছাড়া)';
        labelEn = 'Savings Deposit (No Receipt)';
      } else if (m.type === 'ADMISSION_FEE') {
        labelBn = 'ভর্তি ফি';
        labelEn = 'Admission Fee';
      } else if (m.type === 'INSURANCE_FEE') {
        labelBn = 'ইনস্যুরেন্স ফান্ড জমা';
        labelEn = 'Insurance Fund';
      }

      list.push({
        kind: 'MEMBER',
        id: `M-${m.id}`,
        sourceId: m.memberId,
        entityName: m.memberName,
        entityCode: m.memberId,
        mobileNumber: member?.mobileNumber || '',
        typeLabelBn: labelBn,
        typeLabelEn: labelEn,
        typeRaw: m.type,
        amount: m.requestedAmount,
        paymentMethod: m.paymentMethod,
        trxId: m.transactionReference || '',
        slipUrl: m.paymentEvidenceUrl,
        submittedDate: m.submittedDate,
        submittedTime: m.submittedTime,
        status: m.status,
        adminNote: m.adminReviewNote,
        reviewedBy: m.reviewedBy,
        reviewedAt: m.reviewedAt,
        receiptNumber: m.generatedReceiptNumber,
        submittedByPartnerId: m.submittedByPartnerId,
        submittedByPartnerName: m.submittedByPartnerName,
        rawMemberReq: m,
      });
    });

    // Partners
    partnerReqs.forEach((p) => {
      let labelBn = 'পার্টনার মূলধন জমা';
      let labelEn = 'Partner Capital Deposit';
      if (p.type === 'PARTNER_PROFIT_WITHDRAWAL') {
        labelBn = 'মুনাফা / কমিশন উত্তোলন';
        labelEn = 'Profit Withdrawal';
      } else if (p.type === 'AGENT_COLLECTION_DEPOSIT') {
        labelBn = 'ফিল্ড কালেকশন জমা';
        labelEn = 'Agent Collection Deposit';
      } else if (p.type === 'PARTNER_MONTHLY_CONTRIBUTION') {
        labelBn = 'পার্টনার মাসিক চাঁদা জমা';
        labelEn = 'Partner Monthly Contribution';
      } else if (p.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION') {
        labelBn = 'ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয়';
        labelEn = 'Balance Deduction Adjustment';
      } else if (p.type === 'AGENT_FLOAT_RECHARGE') {
        labelBn = 'এজেন্ট ফ্লোট রিচার্জ';
        labelEn = 'Agent Float Recharge';
      }

      list.push({
        kind: 'PARTNER',
        id: `P-${p.id}`,
        sourceId: p.partnerId,
        entityName: p.partnerName,
        entityCode: p.partnerCode || p.partnerId,
        mobileNumber: p.mobileNumber,
        typeLabelBn: labelBn,
        typeLabelEn: labelEn,
        typeRaw: p.type,
        amount: p.requestedAmount,
        paymentMethod: p.paymentMethod,
        trxId: p.transactionReference || '',
        slipUrl: p.paymentEvidenceUrl,
        accountOrWallet: p.bankAccountOrWallet,
        submittedDate: p.submittedDate,
        submittedTime: p.submittedTime,
        status: p.status,
        adminNote: p.adminReviewNote,
        reviewedBy: p.reviewedBy,
        reviewedAt: p.reviewedAt,
        receiptNumber: p.generatedReceiptNumber,
        submittedByPartnerId: p.submittedByPartnerId,
        submittedByPartnerName: p.submittedByPartnerName,
        rawPartnerReq: p,
      });
    });

    // Sort by latest submitted
    return list.sort((a, b) => (b.submittedDate + b.submittedTime).localeCompare(a.submittedDate + a.submittedTime));
  }, [memberReqs, partnerReqs]);

  // Duplicate TrxID Map (Fraud Prevention)
  const duplicateTrxMap = useMemo(() => {
    const counts: Record<string, number> = {};
    unifiedItems.forEach((item) => {
      const clean = item.trxId.trim().toUpperCase();
      if (clean && clean.length > 3) {
        counts[clean] = (counts[clean] || 0) + 1;
      }
    });
    return counts;
  }, [unifiedItems]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const pendingItems = unifiedItems.filter((i) => i.status === 'PENDING');
    const approvedItems = unifiedItems.filter((i) => i.status === 'APPROVED');

    const pendingTotal = pendingItems.reduce((acc, i) => acc + i.amount, 0);
    const approvedTotal = approvedItems.reduce((acc, i) => acc + i.amount, 0);

    const memberPendingCount = pendingItems.filter((i) => i.kind === 'MEMBER').length;
    const partnerPendingCount = pendingItems.filter((i) => i.kind === 'PARTNER').length;

    const memberApprovedSum = approvedItems.filter((i) => i.kind === 'MEMBER').reduce((acc, i) => acc + i.amount, 0);
    const partnerApprovedSum = approvedItems.filter((i) => i.kind === 'PARTNER').reduce((acc, i) => acc + i.amount, 0);

    return {
      pendingCount: pendingItems.length,
      pendingTotal,
      approvedCount: approvedItems.length,
      approvedTotal,
      memberPendingCount,
      partnerPendingCount,
      memberApprovedSum,
      partnerApprovedSum,
    };
  }, [unifiedItems]);

  // Filtered Items
  const filteredItems = useMemo(() => {
    return unifiedItems.filter((item) => {
      // Tab Filter
      if (activeTab === 'MEMBERS' && item.kind !== 'MEMBER') return false;
      if (activeTab === 'PARTNERS' && item.kind !== 'PARTNER') return false;

      // Status Filter
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;

      // Method Filter
      if (methodFilter !== 'ALL' && item.paymentMethod !== methodFilter) return false;

      // Search Term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchName = item.entityName.toLowerCase().includes(q);
        const matchCode = item.entityCode.toLowerCase().includes(q);
        const matchPhone = (item.mobileNumber || '').includes(q);
        const matchTrx = item.trxId.toLowerCase().includes(q);
        const matchType = item.typeLabelBn.toLowerCase().includes(q) || item.typeLabelEn.toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchPhone && !matchTrx && !matchType) return false;
      }

      return true;
    });
  }, [unifiedItems, activeTab, statusFilter, methodFilter, searchTerm]);

  // Copy TrxID to Clipboard
  const handleCopyTrx = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Single Approve
  const handleApprove = (item: UnifiedPaymentItem) => {
    if (submittingRef.current || item.status !== 'PENDING') return;
    submittingRef.current = true;
    try {
    if (item.kind === 'MEMBER' && item.rawMemberReq) {
      const isCombined = item.rawMemberReq.type === 'COMBINED';
      const overrideBreakdown = isCombined
        ? {
            installmentAmount: Math.max(0, Number(verifyInstAmt) || 0),
            savingsAmount: Math.max(0, Number(verifySavAmt) || 0),
          }
        : undefined;
      const combinedSum = (Number(verifyInstAmt) || 0) + (Number(verifySavAmt) || 0);
      const overrideAmount =
        isCombined && combinedSum > 0 && combinedSum !== item.rawMemberReq.requestedAmount
          ? combinedSum
          : undefined;

      const res = memberService.approvePaymentRequest(
        item.rawMemberReq.id,
        'সমিতি কর্তৃপক্ষ',
        verifyNote || 'যাচাই ও অনুমোদন সম্পন্ন',
        undefined,
        overrideAmount,
        undefined,
        overrideBreakdown
      );
      if (res.success) {
        showToast(
          res.receipt
            ? `গ্রাহক ${item.entityName}-এর পেমেন্ট সফলভাবে যাচাই ও অনুমোদন হয়েছে! রশিদ নম্বর: ${res.receipt.receiptNumber}`
            : `গ্রাহক ${item.entityName}-এর সঞ্চয় জমা সফলভাবে অনুমোদন ও লেজারে পোস্ট হয়েছে (রশিদ প্রযোজ্য নয়)।`
        );
        refreshData();
      } else {
        showToast(res.message, 'error');
      }
    } else if (item.kind === 'PARTNER' && item.rawPartnerReq) {
      if (item.rawPartnerReq.type === 'PARTNER_CAPITAL_DEPOSIT') {
        const allocRes = partnerFinancialService.allocateAndRecordDeposit({
          partnerId: item.rawPartnerReq.partnerId,
          amount: item.rawPartnerReq.requestedAmount,
          paymentMethod: item.rawPartnerReq.paymentMethod,
          depositDate: item.rawPartnerReq.depositDate || item.rawPartnerReq.submittedDate,
          transactionReference: item.rawPartnerReq.transactionReference,
          purpose: 'অনুমোদিত পার্টনার ডিপোজিট (রিকোয়েস্ট #' + item.rawPartnerReq.id + ')',
          actor: 'সমিতি কর্তৃপক্ষ',
          notes: verifyNote || 'অনলাইন ডিপোজিট আবেদন যাচাই ও অনুমোদন',
        });

        if (allocRes.success) {
          partnerService.finalizePartnerPaymentRequest(
            item.rawPartnerReq.id,
            'সমিতি কর্তৃপক্ষ',
            verifyNote || 'যাচাই ও অনুমোদন সম্পন্ন',
            allocRes.result?.receiptNumber,
            allocRes.result?.transactionId
          );
          showToast(`পার্টনার ${item.entityName}-এর মূলধন ডিপোজিট সফলভাবে অটো-বণ্টন ও অনুমোদন হয়েছে!`);
          refreshData();
        } else {
          showToast(allocRes.message, 'error');
        }
      } else if (item.rawPartnerReq.type === 'PARTNER_MONTHLY_CONTRIBUTION') {
        const allocRes = partnerFinancialService.allocateAndRecordDeposit({
          partnerId: item.rawPartnerReq.partnerId,
          amount: item.rawPartnerReq.requestedAmount,
          paymentMethod: item.rawPartnerReq.paymentMethod,
          depositDate: item.rawPartnerReq.depositDate || item.rawPartnerReq.submittedDate,
          transactionReference: item.rawPartnerReq.transactionReference,
          purpose: 'পার্টনার ডিপোজিট (মাসিক সমন্বয়)',
          notes: verifyNote || 'মূলধন ডিপোজিট হিসেবে গৃহীত ও অতিরিক্ত ব্যালেন্স হতে মাসিক চাঁদা সমন্বয়',
          actor: 'সমিতি কর্তৃপক্ষ',
        });

        if (allocRes.success) {
          partnerService.finalizePartnerPaymentRequest(
            item.rawPartnerReq.id,
            'সমিতি কর্তৃপক্ষ',
            verifyNote || 'যাচাই ও অনুমোদন সম্পন্ন',
            allocRes.result?.receiptNumber,
            allocRes.result?.transactionId
          );
          showToast(`পার্টনার ${item.entityName}-এর ডিপোজিট অনুমোদন ও রসিদ #${allocRes.result?.receiptNumber} সম্পন্ন হয়েছে!`);
          refreshData();
        } else {
          showToast(allocRes.message, 'error');
        }
      } else if (item.rawPartnerReq.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION') {
        const targetKeys =
          item.rawPartnerReq.monthKeys && item.rawPartnerReq.monthKeys.length > 0
            ? item.rawPartnerReq.monthKeys
            : item.rawPartnerReq.monthKey
            ? [item.rawPartnerReq.monthKey]
            : [];
        let adjustedCount = 0;
        let lastError = '';
        targetKeys.forEach((mk) => {
          const dRes = partnerFinancialService.processMonthlyContributionDeduction(
            item.rawPartnerReq!.partnerId,
            mk,
            'সমিতি কর্তৃপক্ষ'
          );
          if (dRes.success) adjustedCount++;
          else lastError = dRes.message;
        });

        if (adjustedCount > 0) {
          partnerService.finalizePartnerPaymentRequest(
            item.rawPartnerReq.id,
            'সমিতি কর্তৃপক্ষ',
            verifyNote || 'অতিরিক্ত ব্যালেন্স থেকে সমন্বয় অনুমোদিত',
            undefined,
            undefined
          );
          showToast(`পার্টনার ${item.entityName}-এর ${adjustedCount} টি মাসের চাঁদা অতিরিক্ত ব্যালেন্স থেকে সমন্বয় হয়েছে!`);
          refreshData();
        } else {
          showToast(lastError || 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ নেই।', 'error');
        }
      } else {
        const res = partnerService.approvePartnerPaymentRequest(
          item.rawPartnerReq.id,
          'সমিতি কর্তৃপক্ষ',
          verifyNote || 'যাচাই ও অনুমোদন সম্পন্ন'
        );
        if (res.success) {
          showToast(`পার্টনার ${item.entityName}-এর লেনদেন সফলভাবে যাচাই ও অনুমোদন হয়েছে! রশিদ: ${res.receiptNumber}`);
          refreshData();
        } else {
          showToast(res.message, 'error');
        }
      }
    }
    setVerifyTarget(null);
    } finally {
      submittingRef.current = false;
    }
  };

  // Single Reject
  const handleReject = (item: UnifiedPaymentItem) => {
    if (item.kind === 'MEMBER' && item.rawMemberReq) {
      const res = memberService.rejectPaymentRequest(
        item.rawMemberReq.id,
        'সমিতি কর্তৃপক্ষ',
        rejectReason || 'তথ্য অসামঞ্জস্যপূর্ণ'
      );
      if (res.success) {
        showToast(`পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে।`, 'info');
        refreshData();
      } else {
        showToast(res.message, 'error');
      }
    } else if (item.kind === 'PARTNER' && item.rawPartnerReq) {
      const res = partnerService.rejectPartnerPaymentRequest(
        item.rawPartnerReq.id,
        'সমিতি কর্তৃপক্ষ',
        rejectReason || 'তথ্য অসামঞ্জস্যপূর্ণ'
      );
      if (res.success) {
        showToast(`পার্টনার পেমেন্ট বাতিল করা হয়েছে।`, 'info');
        refreshData();
      } else {
        showToast(res.message, 'error');
      }
    }
    setRejectTarget(null);
  };

  // Batch Approve
  const handleBatchApprove = () => {
    if (submittingRef.current || selectedIds.length === 0) return;
    submittingRef.current = true;
    try {
    setBatchConfirming(false);

    let successCount = 0;
    selectedIds.forEach((id) => {
      const item = unifiedItems.find((i) => i.id === id);
      if (item && item.status === 'PENDING') {
        if (item.kind === 'MEMBER' && item.rawMemberReq) {
          const res = memberService.approvePaymentRequest(item.rawMemberReq.id, 'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)');
          if (res.success) successCount++;
        } else if (item.kind === 'PARTNER' && item.rawPartnerReq) {
          const pr = item.rawPartnerReq;
          if (pr.type === 'PARTNER_CAPITAL_DEPOSIT') {
            const allocRes = partnerFinancialService.allocateAndRecordDeposit({
              partnerId: pr.partnerId,
              amount: pr.requestedAmount,
              paymentMethod: pr.paymentMethod,
              depositDate: pr.depositDate || pr.submittedDate,
              transactionReference: pr.transactionReference,
              purpose: 'অনুমোদিত পার্টনার ডিপোজিট (ব্যাচ অনুমোদন #' + pr.id + ')',
              actor: 'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)',
              notes: 'ব্যাচ যাচাই ও অনুমোদন',
            });
            if (allocRes.success) {
              partnerService.finalizePartnerPaymentRequest(
                pr.id,
                'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)',
                'ব্যাচ যাচাই ও অনুমোদন',
                allocRes.result?.receiptNumber,
                allocRes.result?.transactionId
              );
              successCount++;
            }
          } else if (pr.type === 'PARTNER_MONTHLY_CONTRIBUTION') {
            const allocRes = partnerFinancialService.allocateAndRecordDeposit({
              partnerId: pr.partnerId,
              amount: pr.requestedAmount,
              paymentMethod: pr.paymentMethod,
              depositDate: pr.depositDate || pr.submittedDate,
              transactionReference: pr.transactionReference,
              purpose: 'পার্টনার ডিপোজিট (ব্যাচ সমন্বয় #' + pr.id + ')',
              notes: 'ব্যাচ যাচাই ও ডিপোজিট অনুমোদন',
              actor: 'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)',
            });
            if (allocRes.success) {
              partnerService.finalizePartnerPaymentRequest(
                pr.id,
                'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)',
                'ব্যাচ ডিপোজিট অনুমোদন',
                allocRes.result?.receiptNumber,
                allocRes.result?.transactionId
              );
              successCount++;
            }
          } else if (pr.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION') {
            const targetKeys = pr.monthKeys?.length ? pr.monthKeys : pr.monthKey ? [pr.monthKey] : [];
            let adj = 0;
            targetKeys.forEach((mk) => {
              if (partnerFinancialService.processMonthlyContributionDeduction(pr.partnerId, mk, 'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)').success) {
                adj++;
              }
            });
            if (adj > 0) {
              partnerService.finalizePartnerPaymentRequest(
                pr.id,
                'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)',
                'অতিরিক্ত ব্যালেন্স সমন্বয় অনুমোদিত',
                undefined,
                undefined
              );
              successCount++;
            }
          } else {
            const res = partnerService.approvePartnerPaymentRequest(pr.id, 'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)');
            if (res.success) successCount++;
          }
        }
      }
    });

    setSelectedIds([]);
    refreshData();
    showToast(`মোট ${successCount}টি পেমেন্ট একসাথে সফলভাবে যাচাই ও অনুমোদিত হয়েছে!`);
    } finally {
      submittingRef.current = false;
    }
  };

  // Submit Manual New Payment Request
  const handleCreateNewRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setAddModalError(null);
    const num = parseFloat(newAmount);
    if (isNaN(num) || num <= 0) {
      setAddModalError(isBn ? 'সঠিক টাকার পরিমাণ দিন' : 'Enter valid amount');
      return;
    }

    if (newReqType === 'MEMBER') {
      const member = memberService.getMemberById(newSelectedEntityId) || memberService.getAllMembers()[0];
      if (!member) {
        setAddModalError('অনুগ্রহ করে সদস্য নির্বাচন করুন');
        return;
      }

      const isCombinedNew = newPurpose === 'COMBINED';
      const savAmtNew = isCombinedNew ? Math.max(0, parseFloat(newSavPart) || 0) : 0;
      const totalReqNew = isCombinedNew ? num + savAmtNew : num;

      const res = memberService.submitPaymentRequest({
        idempotencyKey: `IDEM-VERIF-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        memberId: member.id,
        memberName: member.fullNameBn,
        type: newPurpose as any,
        dueAmount: totalReqNew,
        requestedAmount: totalReqNew,
        installmentAmount: isCombinedNew ? num : undefined,
        savingsAmount: isCombinedNew ? savAmtNew : undefined,
        paymentMethod: newMethod as any,
        transactionReference: newTrxRef || `MAN-${Date.now().toString().slice(-6)}`,
        paymentEvidenceUrl: newSlipUrl || undefined,
      });

      if (res.success) {
        showToast('সদস্যের পেমেন্ট যাচাই আবেদন সফলভাবে দাখিল হয়েছে!');
        refreshData();
        setShowAddModal(false);
        setAddModalError(null);
      } else {
        setAddModalError(res.message);
      }
    } else {
      const partner = partnerService.getPartnerById(newSelectedEntityId) || partnerService.getAllPartners()[0];
      if (!partner) {
        setAddModalError('অনুগ্রহ করে পার্টনার নির্বাচন করুন');
        return;
      }

      const res = partnerService.submitPartnerPaymentRequest({
        partnerId: partner.id,
        type: newPurpose as any,
        requestedAmount: num,
        paymentMethod: newMethod as any,
        transactionReference: newTrxRef || `MAN-PTR-${Date.now().toString().slice(-6)}`,
        paymentEvidenceUrl: newSlipUrl || undefined,
        bankAccountOrWallet: newAccountInfo || partner.bankName,
      });

      if (res.success) {
        showToast('পার্টনার পেমেন্ট যাচাই আবেদন সফলভাবে দাখিল হয়েছে!');
        refreshData();
        setShowAddModal(false);
        setAddModalError(null);
      } else {
        setAddModalError(res.message);
      }
    }
  };

  const allMembers = memberService.getAllMembers();
  const allPartners = partnerService.getAllPartners();

  return (
    <div className="space-y-6 font-bengali animate-fadeIn pb-12">
      {/* Toast Notification */}
      {feedback && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl text-white font-bold text-xs shadow-2xl border flex items-center gap-2.5 ${
            feedback.type === 'error'
              ? 'bg-rose-900 border-rose-700'
              : feedback.type === 'info'
              ? 'bg-slate-800 border-slate-600'
              : 'bg-slate-900 border-slate-700'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Top Banner & Header */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md bg-blue-100 text-blue-800 text-xs font-bold font-mono tracking-wider">
              CENTRAL CLEARING DESK
            </span>
            <span className="flex items-center gap-1 text-xs font-bold text-emerald-800">
              <Sparkles className="w-3.5 h-3.5" />
              <span>রিয়েল-টাইম অডিট ও লেজার সিঙ্ক</span>
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display">
            {isBn ? 'পেমেন্ট যাচাই ও অনুমোদন কেন্দ্র' : 'Payment Verification & Clearance Hub'}
          </h2>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isBn
              ? 'সকল সাধারণ গ্রাহক এবং ব্যবসায়িক পার্টনার/এজেন্টদের প্রেরিত কিস্তি, সঞ্চয়, ভর্তি ফি ও মূলধনের পেমেন্ট রিকোয়েস্ট যাচাই, TrxID ক্রস-চেকিং এবং স্বয়ংক্রিয় ভাউচার পোস্টিং।'
              : 'Cross-verify member installments, savings, partner capital injections, and agent float transactions with audit-proof ledger posting.'}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              refreshData();
              showToast('লেনদেন ডাটা রিফ্রেশ করা হয়েছে!', 'info');
            }}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
            title="রিফ্রেশ করুন"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? '+ নতুন পেমেন্ট যাচাই রিকোয়েস্ট' : '+ New Payment Request'}</span>
          </button>
        </div>
      </div>

      {/* 4 Financial Clearing Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Pending Total */}
        <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {isBn ? '১. মোট যাচাই অপেক্ষমান' : '1. Pending Clearance'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-amber-900 font-mono tabular-nums">
            {formatCurrency(metrics.pendingTotal, lang)}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
            <span>{metrics.pendingCount} টি রিকোয়েস্ট</span>
            <span className="text-amber-800 font-bold font-mono">
              গ্রাহক {metrics.memberPendingCount} · পার্টনার {metrics.partnerPendingCount}
            </span>
          </div>
        </div>

        {/* Card 2: Today Approved */}
        <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {isBn ? '২. অনুমোদিত ও পোস্টকৃত' : '2. Verified & Posted'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-800 font-mono tabular-nums">
            {formatCurrency(metrics.approvedTotal, lang)}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
            <span>{metrics.approvedCount} টি লেনদেন সম্পন্ন</span>
            <span className="text-emerald-800 font-bold">লেজারে সংরক্ষিত</span>
          </div>
        </div>

        {/* Card 3: Member Inflows */}
        <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {isBn ? '৩. গ্রাহকদের কিস্তি ও সঞ্চয়' : '3. Member Collections'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-blue-900 font-mono tabular-nums">
            {formatCurrency(metrics.memberApprovedSum, lang)}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
            <span>অপেক্ষমান: {metrics.memberPendingCount} জন</span>
            <span className="text-blue-800 font-bold">মাইক্রোফাইন্যান্স</span>
          </div>
        </div>

        {/* Card 4: Partner Capital & Agent Collections */}
        <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {isBn ? '৪. পার্টনার ও এজেন্ট লেনদেন' : '4. Partner Capital'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-purple-900 font-mono tabular-nums">
            {formatCurrency(metrics.partnerApprovedSum, lang)}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
            <span>অপেক্ষমান: {metrics.partnerPendingCount} টি</span>
            <span className="text-purple-800 font-bold">মূলধন / পেআউট</span>
          </div>
        </div>
      </div>

      {/* Main Tabs (All vs Members vs Partners) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'ALL'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <span>{isBn ? 'সকল রিকোয়েস্ট' : 'All Requests'}</span>
            <span className="px-2 py-0.5 rounded-full text-xs bg-slate-800 text-slate-200 font-mono">
              {unifiedItems.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('MEMBERS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'MEMBERS'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{isBn ? 'গ্রাহক / সদস্য পেমেন্ট' : 'Customer Payments'}</span>
            <span className="px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-900 font-mono">
              {memberReqs.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('PARTNERS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'PARTNERS'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>{isBn ? 'পার্টনার ও এজেন্ট পেমেন্ট' : 'Partner & Agent'}</span>
            <span className="px-2 py-0.5 rounded-full text-xs bg-purple-100 text-purple-900 font-mono">
              {partnerReqs.length}
            </span>
          </button>
        </div>

        {/* Batch Action Trigger */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-300">
            <span className="text-xs font-bold text-emerald-900">
              {selectedIds.length} টি নির্বাচিত
            </span>
            {!batchConfirming ? (
              <>
                <button
                  type="button"
                  onClick={() => setBatchConfirming(true)}
                  className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer shadow-xs"
                >
                  একসাথে অনুমোদন করুন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setBatchConfirming(false);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 font-bold ml-1 cursor-pointer"
                >
                  বাতিল
                </button>
              </>
            ) : (
              <>
                <span className="text-xs font-bold text-amber-800">
                  {isBn ? 'অনুমোদন নিশ্চিত করুন?' : 'Confirm batch approve?'}
                </span>
                <button
                  type="button"
                  onClick={handleBatchApprove}
                  className="px-3 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs cursor-pointer shadow-xs"
                >
                  {isBn ? 'হ্যাঁ, অনুমোদন করুন' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setBatchConfirming(false)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  {isBn ? 'না' : 'Cancel'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isBn ? 'নাম, আইডি, মোবাইল বা TrxID দিয়ে খুঁজুন...' : 'Search by Name, ID, Mobile, TrxID...'}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sub-Filters: Status & Method */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl">
            {[
              { key: 'PENDING', labelBn: `অপেক্ষমান (${metrics.pendingCount})`, labelEn: 'Pending' },
              { key: 'APPROVED', labelBn: 'অনুমোদিত', labelEn: 'Approved' },
              { key: 'REJECTED', labelBn: 'বাতিলকৃত', labelEn: 'Rejected' },
              { key: 'ALL', labelBn: 'সকল', labelEn: 'All' },
            ].map((st) => (
              <button
                key={st.key}
                onClick={() => setStatusFilter(st.key as any)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                  statusFilter === st.key
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isBn ? st.labelBn : st.labelEn}
              </button>
            ))}
          </div>

          {/* Payment Method Filter */}
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold focus:bg-white focus:outline-none cursor-pointer"
          >
            <option value="ALL">সকল মাধ্যম (All Methods)</option>
            <option value="BKASH">বিকাশ (bKash)</option>
            <option value="NAGAD">নগদ (Nagad)</option>
            <option value="ROCKET">রকেট (Rocket)</option>
            <option value="BANK">ব্যাংক ট্রান্সফার (Bank)</option>
            <option value="CASH">ক্যাশ কাউন্টার (Cash)</option>
          </select>
        </div>
      </div>

      {/* Payment Requests Table / List */}
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-slate-300 mx-auto" />
            <h4 className="text-base font-bold text-slate-800">
              {isBn ? 'কোন পেমেন্ট রিকোয়েস্ট পাওয়া যায়নি' : 'No Payment Requests Found'}
            </h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {isBn
                ? 'বর্তমানে নির্বাচিত ফিল্টারে কোনো লেনদেন অপেক্ষমান বা সংরক্ষিত নেই।'
                : 'There are no transactions matching your active filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-bengali text-slate-600 uppercase tracking-wider text-xs">
                  <th className="py-3.5 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={
                        filteredItems.filter((i) => i.status === 'PENDING').length > 0 &&
                        filteredItems.filter((i) => i.status === 'PENDING').every((i) => selectedIds.includes(i.id))
                      }
                      onChange={(e) => {
                        const pendingFiltered = filteredItems.filter((i) => i.status === 'PENDING').map((i) => i.id);
                        if (e.target.checked) {
                          setSelectedIds(Array.from(new Set([...selectedIds, ...pendingFiltered])));
                        } else {
                          setSelectedIds(selectedIds.filter((id) => !pendingFiltered.includes(id)));
                        }
                      }}
                      className="rounded border-slate-300 text-blue-600 focus:ring-0 cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-4">{isBn ? 'গ্রাহক / পার্টনার তথ্য' : 'Entity'}</th>
                  <th className="py-3.5 px-4">{isBn ? 'খাত ও উদ্দেশ্য' : 'Purpose'}</th>
                  <th className="py-3.5 px-4 text-right">{isBn ? 'টাকার পরিমাণ' : 'Amount'}</th>
                  <th className="py-3.5 px-4">{isBn ? 'মাধ্যম ও TrxID' : 'Method & TrxID'}</th>
                  <th className="py-3.5 px-4">{isBn ? 'রশিদ / স্লিপ' : 'Evidence'}</th>
                  <th className="py-3.5 px-4">{isBn ? 'দাখিলের সময়' : 'Timestamp'}</th>
                  <th className="py-3.5 px-4">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="py-3.5 px-4 text-right">{isBn ? 'যাচাই অ্যাকশন' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {filteredItems.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const isDupTrx = item.trxId && (duplicateTrxMap[item.trxId.trim().toUpperCase()] || 0) > 1;

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-blue-50/40 transition-colors ${
                        isSelected ? 'bg-blue-50/60' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-4">
                        {item.status === 'PENDING' ? (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds([...selectedIds, item.id]);
                              } else {
                                setSelectedIds(selectedIds.filter((id) => id !== item.id));
                              }
                            }}
                            className="rounded border-slate-300 text-blue-600 focus:ring-0 cursor-pointer"
                          />
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Entity Info */}
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.2 rounded text-xs font-bold ${
                                item.kind === 'MEMBER'
                                  ? 'bg-blue-100 text-blue-900'
                                  : 'bg-purple-100 text-purple-900'
                              }`}
                            >
                              {item.kind === 'MEMBER' ? 'গ্রাহক' : 'পার্টনার'}
                            </span>
                            <span className="font-extrabold text-slate-900 font-bengali text-sm">
                              {item.entityName}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 font-mono flex items-center gap-2">
                            <span className="font-bold text-slate-700">{item.entityCode}</span>
                            {item.mobileNumber && <span>· {item.mobileNumber}</span>}
                          </div>
                          {item.submittedByPartnerName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold font-bengali">
                              পার্টনার প্রেরিত: {item.submittedByPartnerName} ({item.submittedByPartnerId})
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Purpose */}
                      <td className="py-3 px-4 font-bengali">
                        <span className="font-bold text-slate-800 block">
                          {isBn ? item.typeLabelBn : item.typeLabelEn}
                        </span>
                        {item.rawMemberReq?.type === 'COMBINED' && (
                          <span className="text-[11px] font-mono text-emerald-800 font-bold block">
                            কিস্তি ৳{(item.rawMemberReq.installmentAmount || 0).toLocaleString()} + সঞ্চয় ৳{(item.rawMemberReq.savingsAmount || 0).toLocaleString()}
                          </span>
                        )}
                        {item.accountOrWallet && (
                          <span className="text-xs text-slate-400 block truncate max-w-[180px]">
                            {item.accountOrWallet}
                          </span>
                        )}
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-4 text-right font-mono font-extrabold text-sm text-slate-900">
                        {formatCurrency(item.amount, lang)}
                      </td>

                      {/* Method & TrxID */}
                      <td className="py-3 px-4 font-mono">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-bold ${
                                item.paymentMethod === 'BKASH'
                                  ? 'bg-pink-100 text-pink-800'
                                  : item.paymentMethod === 'NAGAD'
                                  ? 'bg-amber-100 text-amber-800'
                                  : item.paymentMethod === 'ROCKET'
                                  ? 'bg-purple-100 text-purple-800'
                                  : item.paymentMethod === 'BANK'
                                  ? 'bg-teal-100 text-teal-800'
                                  : 'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {item.paymentMethod}
                            </span>
                          </div>

                          {/* TrxID with copy & duplicate detector */}
                          {item.trxId ? (
                            <div className="flex items-center gap-1 text-xs text-slate-700">
                              <span className="font-bold">{item.trxId}</span>
                              <button
                                onClick={() => handleCopyTrx(item.trxId, item.id)}
                                className="text-slate-400 hover:text-blue-700 cursor-pointer"
                                title="কপি করুন"
                              >
                                {copiedId === item.id ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                              {isDupTrx && (
                                <span
                                  className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 font-bold text-xs border border-rose-300"
                                  title="একই TrxID একাধিকবার ব্যবহৃত হয়েছে"
                                >
                                  ডুপ্লিকেট TrxID
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-xs">TrxID নেই</span>
                          )}
                        </div>
                      </td>

                      {/* Slip / Evidence Thumbnail */}
                      <td className="py-3 px-4">
                        {item.slipUrl ? (
                          <div className="flex items-center gap-1.5">
                            <img
                              src={item.slipUrl}
                              alt="Slip"
                              onClick={() =>
                                setSlipPreview({
                                  url: item.slipUrl!,
                                  title: `${item.entityName} (${item.typeLabelBn}) - পেমেন্ট স্লিপ`,
                                  trxId: item.trxId,
                                })
                              }
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 cursor-pointer hover:opacity-80 transition-opacity shadow-2xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSlipPreview({
                                  url: item.slipUrl!,
                                  title: `${item.entityName} (${item.typeLabelBn}) - পেমেন্ট স্লিপ`,
                                  trxId: item.trxId,
                                })
                              }
                              className="text-blue-700 hover:underline text-xs font-bengali cursor-pointer font-bold"
                            >
                              স্লিপ দেখুন
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs font-bengali">স্লিপ নেই</span>
                        )}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">
                        <div>{item.submittedDate}</div>
                        <div className="text-xs text-slate-400">{item.submittedTime}</div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold font-bengali inline-flex items-center gap-1 ${
                            item.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : item.status === 'REJECTED'
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : 'bg-amber-100 text-amber-900 border border-amber-300'
                          }`}
                        >
                          {item.status === 'APPROVED' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                          {item.status === 'REJECTED' && <XCircle className="w-3.5 h-3.5 text-rose-600" />}
                          {item.status === 'PENDING' && <Clock className="w-3.5 h-3.5 text-amber-600" />}
                          <span>
                            {item.status === 'APPROVED'
                              ? 'অনুমোদিত'
                              : item.status === 'REJECTED'
                              ? 'বাতিল'
                              : 'অপেক্ষমান'}
                          </span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 font-bengali">
                          {item.status === 'PENDING' ? (
                            <>
                              <button
                                onClick={() => {
                                  setVerifyTarget(item);
                                  setVerifyInstAmt(item.rawMemberReq?.installmentAmount ?? 0);
                                  setVerifySavAmt(item.rawMemberReq?.savingsAmount ?? 0);
                                  setVerifyNote('ব্যাংক/এমএফএস স্টেটমেন্ট যাচাই সম্পন্ন ও অনুমোদিত');
                                  setTrxMatchConfirmed(true);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1 cursor-pointer shadow-xs"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>যাচাই ও অনুমোদন</span>
                              </button>

                              <button
                                onClick={() => {
                                  setRejectTarget(item);
                                  setRejectReason('ভুল TrxID বা অ্যাকাউন্টে টাকা জমা হয়নি');
                                }}
                                className="p-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-700 cursor-pointer"
                                title="বাতিল করুন"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : item.status === 'APPROVED' ? (
                            <div className="flex items-center gap-1">
                              {item.receiptNumber &&
                                !item.receiptNumber.startsWith('ADJ-') &&
                                !item.receiptNumber.startsWith('BAL-ADJ-') &&
                                onViewReceipt && (
                                <button
                                  onClick={() => onViewReceipt(item.receiptNumber!, item.kind === 'PARTNER' ? 'PARTNER' : 'MEMBER')}
                                  className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 hover:bg-blue-100 font-bold text-xs border border-blue-200 cursor-pointer"
                                >
                                  রশিদ দেখুন
                                </button>
                              )}
                              <span className="text-xs text-slate-400 font-mono">
                                {item.reviewedBy || 'পোস্টেড'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-rose-600 font-bold">
                              {item.adminNote || 'বাতিল করা হয়েছে'}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL 1: VERIFY & APPROVE MODAL */}
      {verifyTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden font-bengali my-2 sm:my-6 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-emerald-50/80 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    পেমেন্ট যাচাই ও লেজার পোস্টিং
                  </h3>
                  <p className="text-xs text-emerald-900 truncate">
                    {verifyTarget.kind === 'MEMBER' ? 'গ্রাহক' : 'পার্টনার'}: {verifyTarget.entityName} ({verifyTarget.entityCode})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVerifyTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {/* Amount & Purpose Box */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>লেনদেনের উদ্দেশ্য:</span>
                  <span className="font-bold text-slate-900">{verifyTarget.typeLabelBn}</span>
                </div>
                {verifyTarget.submittedByPartnerName && (
                  <div className="flex items-center justify-between text-xs text-emerald-900 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                    <span className="font-bold">অনুরোধকারী পার্টনার:</span>
                    <span className="font-black">
                      {verifyTarget.submittedByPartnerName} ({verifyTarget.submittedByPartnerId})
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>পরিশোধের মাধ্যম:</span>
                  <span className="font-bold text-blue-800 font-mono">{verifyTarget.paymentMethod}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>প্রেরিত TrxID:</span>
                  <span className="font-mono font-bold text-slate-900">{verifyTarget.trxId || 'নেই'}</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                  <span className="text-xs font-bold text-slate-700">জমার পরিমাণ:</span>
                  <span className="text-xl font-extrabold font-mono text-emerald-800">
                    {verifyTarget.rawMemberReq?.type === 'COMBINED'
                      ? formatCurrency((Number(verifyInstAmt) || 0) + (Number(verifySavAmt) || 0), lang)
                      : formatCurrency(verifyTarget.amount, lang)}
                  </span>
                </div>
              </div>

              {verifyTarget.rawMemberReq?.type === 'COMBINED' && (
                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-emerald-900 mb-1">কিস্তির টাকা (৳)</label>
                    <input
                      type="number"
                      min={0}
                      value={verifyInstAmt}
                      onChange={(e) => setVerifyInstAmt(Number(e.target.value) || 0)}
                      className="w-full p-2 rounded-xl border border-emerald-300 bg-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-blue-900 mb-1">সঞ্চয়ের টাকা (৳)</label>
                    <input
                      type="number"
                      min={0}
                      value={verifySavAmt}
                      onChange={(e) => setVerifySavAmt(Number(e.target.value) || 0)}
                      className="w-full p-2 rounded-xl border border-blue-300 bg-white font-mono font-bold"
                    />
                  </div>
                </div>
              )}

              {/* Slip thumbnail if present */}
              {verifyTarget.slipUrl && (
                <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50 flex items-center gap-3">
                  <img
                    src={verifyTarget.slipUrl}
                    alt="Slip"
                    className="w-14 h-14 rounded-xl object-cover border"
                  />
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-800 block">সংযুক্ত রসিদ / স্ক্রিনশট</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSlipPreview({
                          url: verifyTarget.slipUrl!,
                          title: `${verifyTarget.entityName} - স্লিপ প্রমাণক`,
                          trxId: verifyTarget.trxId,
                        })
                      }
                      className="text-blue-700 hover:underline text-xs font-bold"
                    >
                      পূর্ণ আকারে দেখুন ও চেক করুন
                    </button>
                  </div>
                </div>
              )}

              {/* Verification Checklist */}
              <label className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trxMatchConfirmed}
                  onChange={(e) => setTrxMatchConfirmed(e.target.checked)}
                  className="mt-0.5 rounded text-emerald-600 focus:ring-0 cursor-pointer"
                />
                <span className="text-xs text-emerald-950 font-bold leading-relaxed">
                  আমি নিশ্চিত করছি যে ব্যাংকের স্টেটমেন্ট / বিকাশ / নগদ মার্চেন্ট পোর্টালে এই TrxID এবং টাকার পরিমাণ সফলভাবে জমা হয়েছে।
                </span>
              </label>

              {/* Note input */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">যাচাইকরণ নোট / মন্তব্য:</label>
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none"
                  placeholder="যেমন: ব্যাংক স্টেটমেন্ট মিলিয়ে অনুমোদন সম্পন্ন"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  disabled={!trxMatchConfirmed}
                  onClick={() => handleApprove(verifyTarget)}
                  className={`px-5 py-2 rounded-xl text-white font-bold text-xs shadow-sm cursor-pointer ${
                    trxMatchConfirmed ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-slate-400 cursor-not-allowed'
                  }`}
                >
                  যাচাই ও অনুমোদন নিশ্চিত করুন
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 2: REJECT MODAL */}
      {rejectTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden font-bengali my-2 sm:my-6 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-rose-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  পেমেন্ট রিকোয়েস্ট বাতিল
                </h3>
              </div>
              <button
                onClick={() => setRejectTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <p className="text-slate-600">
                আপনি <strong>{rejectTarget.entityName}</strong>-এর{' '}
                <strong>{formatCurrency(rejectTarget.amount, lang)}</strong> টাকার আবেদনটি বাতিল করতে যাচ্ছেন। বাতিলের কারণ উল্লেখ করুন:
              </p>

              {/* Quick reason chips */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  'ভুল TrxID',
                  'অ্যাকাউন্টে টাকা জমা হয়নি',
                  'ভুল পরিমাণ',
                  'ডুপ্লিকেট রিকোয়েস্ট',
                  'অসম্পূর্ণ তথ্য',
                ].map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setRejectReason(reason)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                      rejectReason === reason
                        ? 'bg-rose-100 border-rose-400 text-rose-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>

              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none"
                placeholder="বাতিলের বিস্তারিত কারণ লিখুন..."
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(rejectTarget)}
                  className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  বাতিল করুন
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 3: SLIP LIGHTBOX PREVIEW */}
      {slipPreview && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden font-bengali my-2 sm:my-6 max-h-[93dvh] flex flex-col">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{slipPreview.title}</h3>
                {slipPreview.trxId && (
                  <span className="text-xs font-mono font-bold text-blue-700">
                    TrxID: {slipPreview.trxId}
                  </span>
                )}
              </div>
              <button
                onClick={() => setSlipPreview(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-900 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={slipPreview.url}
                alt={slipPreview.title}
                className="max-h-[70vh] w-auto object-contain rounded-xl shadow-lg"
              />
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">মূল রেজোলিউশনে ছবি প্রদর্শিত হচ্ছে</span>
              <button
                onClick={() => setSlipPreview(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 4: MANUAL PAYMENT REQUEST CREATION */}
      {showAddModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden font-bengali my-2 sm:my-6 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-blue-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Plus className="w-5 h-5 text-blue-700 shrink-0" />
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  নতুন পেমেন্ট যাচাই রিকোয়েস্ট এন্ট্রি
                </h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewRequest} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              {/* Category Radio: Customer vs Partner */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-700">১. আবেদনকারীর ধরন নির্বাচন করুন:</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setNewReqType('MEMBER');
                      setNewPurpose('LOAN_INSTALLMENT');
                      setNewSelectedEntityId(allMembers[0]?.id || '');
                    }}
                    className={`p-3 rounded-2xl border font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      newReqType === 'MEMBER'
                        ? 'bg-blue-50 border-blue-600 text-blue-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>গ্রাহক / সাধারণ সদস্য</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewReqType('PARTNER');
                      setNewPurpose('PARTNER_CAPITAL_DEPOSIT');
                      setNewSelectedEntityId(allPartners[0]?.id || '');
                    }}
                    className={`p-3 rounded-2xl border font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      newReqType === 'PARTNER'
                        ? 'bg-purple-50 border-purple-600 text-purple-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Briefcase className="w-4 h-4 text-purple-600" />
                    <span>পার্টনার / এজেন্ট</span>
                  </button>
                </div>
              </div>

              {/* Select Entity */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">
                  ২. {newReqType === 'MEMBER' ? 'সদস্য' : 'পার্টনার'} নির্বাচন করুন:
                </label>
                <select
                  value={newSelectedEntityId}
                  onChange={(e) => setNewSelectedEntityId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none"
                  required
                >
                  {newReqType === 'MEMBER'
                    ? allMembers.map((m: any) => (
                        <option key={m.id} value={m.id}>
                          {m.fullNameBn} ({m.id}) · {m.mobileNumber}
                        </option>
                      ))
                    : allPartners.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.partnerName} ({p.partnerCode || p.id}) · মূলধন ৳{p.equityCapital}
                        </option>
                      ))}
                </select>
              </div>

              {/* Purpose */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">৩. পেমেন্টের উদ্দেশ্য / খাত:</label>
                <select
                  value={newPurpose}
                  onChange={(e) => setNewPurpose(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none"
                >
                  {newReqType === 'MEMBER' ? (
                    <>
                      <option value="LOAN_INSTALLMENT">ঋণ কিস্তি পরিশোধ (Loan Installment)</option>
                      <option value="COMBINED">কিস্তি + সঞ্চয় একসাথে (Installment + Savings)</option>
                      <option value="SAVINGS_DEPOSIT">সাধারণ সঞ্চয় জমা (রশিদ প্রযোজ্য নয়)</option>
                      <option value="ADMISSION_FEE">ভর্তি ফি (Admission Fee)</option>
                      <option value="INSURANCE_FEE">কল্যাণ ও বীমা তহবিল (Insurance Fee)</option>
                    </>
                  ) : (
                    <>
                      <option value="PARTNER_CAPITAL_DEPOSIT">পার্টনার মূলধন বিনিয়োগ জমা (Capital Deposit)</option>
                      <option value="AGENT_COLLECTION_DEPOSIT">এজেন্ট ফিল্ড কালেকশন জমা (Collection Remit)</option>
                      <option value="PARTNER_PROFIT_WITHDRAWAL">মুনাফা / কমিশন উত্তোলন আবেদন (Profit Withdrawal)</option>
                      <option value="AGENT_FLOAT_RECHARGE">এজেন্ট ফ্লোট ব্যালেন্স রিচার্জ (Float Recharge)</option>
                    </>
                  )}
                </select>
              </div>

              {/* Amount and Method */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">
                    {newReqType === 'MEMBER' && newPurpose === 'COMBINED' ? 'কিস্তির টাকা (৳):' : 'টাকার পরিমাণ (৳):'}
                  </label>
                  <input
                    type="number"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold focus:bg-white focus:outline-none"
                    placeholder="টাকা"
                    required
                  />
                </div>

                {newReqType === 'MEMBER' && newPurpose === 'COMBINED' ? (
                  <div className="space-y-1">
                    <label className="font-bold text-blue-800">সঞ্চয়ের টাকা (৳):</label>
                    <input
                      type="number"
                      value={newSavPart}
                      onChange={(e) => setNewSavPart(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-blue-50/50 border border-blue-200 text-xs font-mono font-bold focus:bg-white focus:outline-none"
                      placeholder="সঞ্চয়"
                      required
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">পরিশোধের মাধ্যম:</label>
                    <select
                      value={newMethod}
                      onChange={(e) => setNewMethod(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none"
                    >
                      <option value="BKASH">বিকাশ (bKash)</option>
                      <option value="NAGAD">নগদ (Nagad)</option>
                      <option value="ROCKET">রকেট (Rocket)</option>
                      <option value="BANK">ব্যাংক ট্রান্সফার (Bank)</option>
                      <option value="CASH">ক্যাশ কাউন্টার (Cash)</option>
                    </select>
                  </div>
                )}
              </div>

              {newReqType === 'MEMBER' && newPurpose === 'COMBINED' && (
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">পরিশোধের মাধ্যম:</label>
                  <select
                    value={newMethod}
                    onChange={(e) => setNewMethod(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none"
                  >
                    <option value="BKASH">বিকাশ (bKash)</option>
                    <option value="NAGAD">নগদ (Nagad)</option>
                    <option value="ROCKET">রকেট (Rocket)</option>
                    <option value="BANK">ব্যাংক ট্রান্সফার (Bank)</option>
                    <option value="CASH">ক্যাশ কাউন্টার (Cash)</option>
                  </select>
                </div>
              )}

              {/* TrxID */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">ট্রানজেকশন আইডি (TrxID / স্লিপ নম্বর):</label>
                <input
                  type="text"
                  value={newTrxRef}
                  onChange={(e) => setNewTrxRef(e.target.value)}
                  placeholder="যেমন: BK99281, TRF-88129"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:bg-white focus:outline-none"
                />
              </div>

              {/* Evidence / Slip photo upload or URL */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">রশিদ / ভাউচার স্লিপ ছবি আপলোড (ঐচ্ছিক):</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.type.startsWith('image/')) {
                        try {
                          const compressed = await compressImageFile(file, 720, 720, 0.65);
                          if (compressed) {
                            setNewSlipUrl(compressed);
                            return;
                          }
                        } catch {
                          // Fallback below
                        }
                      }
                      const reader = new FileReader();
                      reader.onload = (ev) => {
                        if (ev.target?.result) setNewSlipUrl(ev.target.result as string);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>

              {addModalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  {addModalError}
                </div>
              )}

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setAddModalError(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shadow-sm cursor-pointer"
                >
                  রিকোয়েস্ট দাখিল করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
