import React, { useState, useMemo, useEffect } from 'react';
import { PartnerRecord } from '../../../../types/partner';
import { Language } from '../../../../types';
import { formatCurrency } from '../../../../utils/formatters';
import { partnerService } from '../../../../services/partnerService';
import { partnerFinancialService } from '../../../../services/partnerFinancialService';
import { partnerCertificateService } from '../../../../services/partnerCertificateService';
import { PartnerCertificateRecord } from '../../../../types/partnerCertificate';
import { PartnerCertificateModal } from '../../../partner/PartnerCertificateModal';
import { PaymentMethod } from '../../../../types/member';
import { PartnerStatus } from '../../../../types/partner';
import { cloudSyncService } from '../../../../services/cloudSyncService';
import { emitLocalStorageMutation } from '../../../../utils/cloudSyncBus';
import { PartnerSevenFinancialCards } from '../../../partner/PartnerSevenFinancialCards';
import { PartnerDocumentsPanel } from '../../../partner/PartnerDocumentsPanel';
import { PartnerBankingReportModal } from '../../../partner/PartnerBankingReportModal';
import { PartnerAgreementPrintModal } from '../../../partner/PartnerAgreementPrintModal';
import {
  User,
  Calendar,
  Briefcase,
  Shield,
  FileText,
  Edit,
  History,
  CheckCircle2,
  AlertCircle,
  Building2,
  X,
  Coins,
  Award,
  Printer,
  Receipt,
  TrendingUp,
  ArrowDownLeft,
  Key,
  Hash,
  Trash2,
  Filter,
  Wallet,
} from 'lucide-react';
import { ModalPortal } from '../../../common/ModalPortal';
import { sanitizeAuthorityLabel } from '../../../../utils/authorityLabel';

interface PartnerAccountDetailsTabProps {
  lang: Language;
  partners: PartnerRecord[];
  selectedPartnerId: string | null;
  onSelectPartnerId: (id: string) => void;
  onRefresh: () => void;
  onOpenDepositModal?: (partner: PartnerRecord) => void;
  onViewReceipt?: (receiptNumber: string) => void;
  onOpenFullFinancialModal?: (partnerId: string) => void;
}

export const PartnerAccountDetailsTab: React.FC<PartnerAccountDetailsTabProps> = ({
  lang,
  partners,
  selectedPartnerId,
  onSelectPartnerId,
  onRefresh,
  onOpenDepositModal,
  onViewReceipt,
  onOpenFullFinancialModal,
}) => {
  const isBn = lang === 'bn';
  const [refreshNonce, setRefreshNonce] = useState(0);

  const currentPartner = useMemo(() => {
    if (!partners || partners.length === 0) return null;
    if (selectedPartnerId) {
      const found = partners.find((p) => p.id === selectedPartnerId);
      if (found) return found;
    }
    return partners[0];
  }, [partners, selectedPartnerId]);

  // Edit Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState<Partial<PartnerRecord>>({});
  const [changeReason, setChangeReason] = useState('');
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Monthly Deduction & General Action Feedback State
  const [monthlyMessage, setMonthlyMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Ledger Statement Filters
  const [stmtStartDate, setStmtStartDate] = useState('');
  const [stmtEndDate, setStmtEndDate] = useState('');
  const [stmtCategory, setStmtCategory] = useState<'ALL' | 'CAPITAL' | 'PROFIT'>('ALL');

  // Certificate & Full Report Modal State
  const [certificateModalRecord, setCertificateModalRecord] = useState<PartnerCertificateRecord | null>(null);
  const [showFullReportModal, setShowFullReportModal] = useState(false);
  const [showAgreementModal, setShowAgreementModal] = useState(false);

  // Admin Control Sub-Modals State
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAccount, setWithdrawAccount] = useState<'ADDITIONAL_BALANCE' | 'INITIAL_DEPOSIT'>('ADDITIONAL_BALANCE');
  const [withdrawAmount, setWithdrawAmount] = useState<number>(5000);
  const [withdrawMethod, setWithdrawMethod] = useState<PaymentMethod>('BANK');
  const [withdrawReason, setWithdrawReason] = useState('অফিস অনুমোদিত মূলধন উত্তোলন');
  const [withdrawInstantApprove, setWithdrawInstantApprove] = useState(true);

  const [showProfitModal, setShowProfitModal] = useState(false);
  const [profitMode, setProfitMode] = useState<'ALLOCATE' | 'PAYOUT'>('ALLOCATE');
  const [profitAmount, setProfitAmount] = useState<number>(0);
  const [profitPeriod, setProfitPeriod] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [profitReason, setProfitReason] = useState('মাসিক / ত্রৈমাসিক মুনাফা বণ্টন');
  const [profitDescription, setProfitDescription] = useState('সমিতির ব্যবসায়িক লভ্যাংশ থেকে বরাদ্দ');
  const [profitPayMethod, setProfitPayMethod] = useState<PaymentMethod>('BANK');
  const [profitPayRef, setProfitPayRef] = useState('');

  const [showChangeIdModal, setShowChangeIdModal] = useState(false);
  const [newPartnerIdInput, setNewPartnerIdInput] = useState('');
  const [idChangeReason, setIdChangeReason] = useState('');

  const [showCredentialsModal, setShowCredentialsModal] = useState(false);
  const [credLoginUserId, setCredLoginUserId] = useState('');
  const [credNewPassword, setCredNewPassword] = useState('');
  const [credForceChange, setCredForceChange] = useState(true);
  const [credSaving, setCredSaving] = useState(false);

  const [editingDepositKey, setEditingDepositKey] = useState<string | null>(null);
  const [editDepAmount, setEditDepAmount] = useState<number>(0);
  const [editDepDate, setEditDepDate] = useState<string>('');
  const [editDepMethod, setEditDepMethod] = useState<PaymentMethod>('CASH');
  const [editDepRef, setEditDepRef] = useState<string>('');
  const [editDepPurpose, setEditDepPurpose] = useState<string>('');
  const [editDepReceiptNo, setEditDepReceiptNo] = useState<string>('');
  const [editDepReason, setEditDepReason] = useState<string>('');

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setActionFeedback({ type, text });
    setTimeout(() => {
      setActionFeedback((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  const bumpRefresh = (flushCloud = true) => {
    setRefreshNonce((n) => n + 1);
    if (flushCloud) {
      void cloudSyncService.flushDirtyDomainsNow();
    }
    onRefresh();
  };

  useEffect(() => {
    const handleSync = () => setRefreshNonce((n) => n + 1);
    window.addEventListener('bbl_receipts_updated', handleSync);
    window.addEventListener('bbl_partners_updated', handleSync);
    return () => {
      window.removeEventListener('bbl_receipts_updated', handleSync);
      window.removeEventListener('bbl_partners_updated', handleSync);
    };
  }, []);

  const handleOpenCertificate = async () => {
    if (!currentPartner) return;
    let cert = partnerCertificateService.getCertificateByPartnerId(currentPartner.id);
    if (!cert && currentPartner.status === 'ACTIVE') {
      const res = await partnerCertificateService.generateCertificate({
        partnerId: currentPartner.id,
        actor: 'সমিতি কর্তৃপক্ষ',
      });
      if (res.certificate) {
        cert = res.certificate;
      }
    }
    if (cert) {
      setCertificateModalRecord(cert);
    } else {
      setMonthlyMessage({
        type: 'error',
        text: 'এই পার্টনারের জন্য সনদ ইস্যু করা সম্ভব হয়নি। শুধুমাত্র সক্রিয় অংশীদারদের সনদ ইস্যু করা যায়।',
      });
      setTimeout(() => setMonthlyMessage(null), 5000);
    }
  };

  const monthlySchedule = useMemo(() => {
    if (!currentPartner) return [];
    return partnerFinancialService.getMonthlyContributions(currentPartner.id);
  }, [currentPartner, refreshNonce]);

  const partnerBreakdown = useMemo(() => {
    if (!currentPartner) return null;
    return partnerFinancialService.getPartnerAccountBreakdown(currentPartner.id);
  }, [currentPartner, refreshNonce]);

  const shareCalc = useMemo(() => {
    if (!currentPartner) return null;
    return partnerFinancialService.getPartnerShareCalculation(currentPartner.id);
  }, [currentPartner, refreshNonce]);

  const partnerInvestments = useMemo(() => {
    if (!currentPartner) return [];
    return partnerService.getInvestmentsByPartner(currentPartner.id);
  }, [currentPartner, refreshNonce]);

  const partnerWithdrawals = useMemo(() => {
    if (!currentPartner) return [];
    return partnerService.getWithdrawalsByPartner(currentPartner.id);
  }, [currentPartner, refreshNonce]);

  const partnerReceipts = useMemo(() => {
    if (!currentPartner) return [];
    return partnerFinancialService.getReceiptsByPartner(currentPartner.id);
  }, [currentPartner, refreshNonce]);

  const statementData = useMemo(() => {
    if (!currentPartner) return null;
    return partnerService.getPartnerFinancialStatement(
      currentPartner.id,
      stmtStartDate || undefined,
      stmtEndDate || undefined
    );
  }, [currentPartner, stmtStartDate, stmtEndDate, refreshNonce]);

  const filteredStatementItems = useMemo(() => {
    if (!statementData) return [];
    const list =
      stmtCategory === 'ALL'
        ? statementData.items
        : statementData.items.filter((i) => i.category === stmtCategory);
    return list.slice().reverse();
  }, [statementData, stmtCategory]);

  const handleDeductFromBalance = (monthKey: string) => {
    if (!currentPartner) return;
    const res = partnerFinancialService.processMonthlyContributionDeduction(currentPartner.id, monthKey, 'সমিতি কর্তৃপক্ষ');
    if (res.success) {
      setMonthlyMessage({ type: 'success', text: res.message });
      bumpRefresh();
    } else {
      setMonthlyMessage({ type: 'error', text: res.message });
    }
    setTimeout(() => setMonthlyMessage(null), 5000);
  };

  const handleStatusToggle = (nextStatus: PartnerStatus) => {
    if (!currentPartner || currentPartner.status === nextStatus) return;
    const res = partnerService.updatePartnerStatus(currentPartner.id, nextStatus, 'সমিতি কর্তৃপক্ষ');
    showFeedback(res.success ? 'success' : 'error', res.message);
    if (res.success) bumpRefresh();
  };

  const handleOpenWithdrawModal = () => {
    if (!currentPartner || !partnerBreakdown) return;
    setWithdrawAccount(partnerBreakdown.currentAdditionalBalance > 0 ? 'ADDITIONAL_BALANCE' : 'INITIAL_DEPOSIT');
    setWithdrawAmount(Math.min(5000, Math.max(0, partnerBreakdown.currentAdditionalBalance || partnerBreakdown.currentInitialDeposit)));
    setWithdrawMethod('BANK');
    setWithdrawReason('অফিস অনুমোদিত মূলধন উত্তোলন');
    setWithdrawInstantApprove(true);
    setShowWithdrawModal(true);
  };

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPartner || !partnerBreakdown) return;
    const avail =
      withdrawAccount === 'ADDITIONAL_BALANCE'
        ? partnerBreakdown.currentAdditionalBalance
        : partnerBreakdown.currentInitialDeposit;
    if (withdrawAmount <= 0) {
      showFeedback('error', 'উত্তোলনের পরিমাণ ০ টাকার বেশি হতে হবে।');
      return;
    }
    if (withdrawAmount > avail) {
      showFeedback('error', `নির্বাচিত হিসাবে সর্বোচ্চ উত্তোলনযোগ্য স্থিতি ৳ ${avail.toLocaleString()}।`);
      return;
    }

    const reqRes = partnerService.requestCapitalWithdrawal({
      partnerId: currentPartner.id,
      amount: Number(withdrawAmount),
      reason: withdrawReason.trim() || 'মূলধন উত্তোলন',
      paymentMethod: withdrawMethod,
    });
    if (!reqRes.success || !reqRes.record) {
      showFeedback('error', reqRes.message);
      return;
    }

    if (withdrawInstantApprove) {
      const appRes = partnerService.approveCapitalWithdrawal(
        reqRes.record.id,
        'সমিতি কর্তৃপক্ষ',
        withdrawReason.trim() || 'পার্টনার প্রোফাইল থেকে সরাসরি মূলধন উত্তোলন ও অনুমোদন'
      );
      if (appRes.success && appRes.transaction) {
        try {
          const raw = localStorage.getItem('bbl_transactions_v1');
          const parsed = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) {
            parsed.unshift(appRes.transaction);
            localStorage.setItem('bbl_transactions_v1', JSON.stringify(parsed));
            emitLocalStorageMutation('bbl_transactions_v1');
            window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
          }
        } catch {}
      }
      showFeedback(appRes.success ? 'success' : 'error', appRes.message);
    } else {
      showFeedback('success', reqRes.message);
    }

    setShowWithdrawModal(false);
    bumpRefresh();
  };

  const handleOpenProfitModal = () => {
    if (!currentPartner) return;
    setProfitMode('ALLOCATE');
    setProfitAmount(0);
    setProfitReason('ব্যবসায়িক মুনাফা বণ্টন');
    setProfitDescription('সমিতির ব্যবসায়িক লভ্যাংশ থেকে বরাদ্দ');
    setProfitPayMethod('BANK');
    setProfitPayRef('');
    setShowProfitModal(true);
  };

  const handleProfitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPartner) return;
    if (profitAmount <= 0) {
      showFeedback('error', 'টাকার পরিমাণ ০ টাকার বেশি হতে হবে।');
      return;
    }

    if (profitMode === 'ALLOCATE') {
      const res = partnerService.allocatePartnerProfits({
        allocations: [{ partnerId: currentPartner.id, amount: Number(profitAmount) }],
        period: profitPeriod.trim() || new Date().toISOString().slice(0, 7),
        reason: profitReason.trim() || 'ব্যবসায়িক মুনাফা বণ্টন',
        description: profitDescription.trim() || 'পার্টনার প্রোফাইল থেকে সরাসরি বরাদ্দ',
        actor: 'সমিতি কর্তৃপক্ষ',
      });
      showFeedback(res.success ? 'success' : 'error', res.message);
      if (res.success) {
        setShowProfitModal(false);
        bumpRefresh();
      }
    } else {
      const res = partnerService.recordProfitPayment({
        partnerId: currentPartner.id,
        amount: Number(profitAmount),
        paymentMethod: profitPayMethod,
        transactionRef: profitPayRef.trim() || undefined,
        notes: profitDescription.trim() || 'মুনাফা পরিশোধ',
        actor: 'সমিতি কর্তৃপক্ষ',
      });
      showFeedback(res.success ? 'success' : 'error', res.message);
      if (res.success) {
        setShowProfitModal(false);
        bumpRefresh();
        if (res.record?.receiptNumber && onViewReceipt) {
          onViewReceipt(res.record.receiptNumber);
        }
      }
    }
  };

  const handleOpenChangeIdModal = () => {
    if (!currentPartner) return;
    setNewPartnerIdInput(currentPartner.id);
    setIdChangeReason('');
    setShowChangeIdModal(true);
  };

  const handleChangeIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPartner || !newPartnerIdInput.trim()) return;
    const targetNewId = newPartnerIdInput.trim().toUpperCase();
    const res = partnerService.updatePartnerId(
      currentPartner.id,
      targetNewId,
      'সমিতি কর্তৃপক্ষ',
      idChangeReason.trim() || 'প্রোফাইল থেকে অফিস কর্তৃক পার্টনার আইডি সংশোধন'
    );
    showFeedback(res.success ? 'success' : 'error', res.message);
    if (res.success) {
      setShowChangeIdModal(false);
      onSelectPartnerId(targetNewId);
      bumpRefresh();
    }
  };

  const handleOpenCredentialsModal = () => {
    if (!currentPartner) return;
    setCredLoginUserId(currentPartner.loginUserId || currentPartner.id);
    setCredNewPassword('');
    setCredForceChange(Boolean(currentPartner.forcePasswordChange));
    setShowCredentialsModal(true);
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPartner || credSaving) return;
    setCredSaving(true);
    try {
      const res = await partnerService.adminUpdatePartnerCredentials({
        partnerId: currentPartner.id,
        newLoginUserId: credLoginUserId.trim() || undefined,
        newPlainPassword: credNewPassword.trim() || undefined,
        forcePasswordChange: credForceChange,
        actor: 'সমিতি কর্তৃপক্ষ',
      });
      showFeedback(res.success && res.cloudSynced !== false ? 'success' : 'error', res.message);
      if (res.success) {
        setShowCredentialsModal(false);
        bumpRefresh();
      }
    } finally {
      setCredSaving(false);
    }
  };

  const handleOpenDepositEdit = (invKey: string) => {
    const inv = partnerService.getInvestmentByIdOrReceipt(invKey);
    if (!inv) {
      showFeedback('error', 'সংশ্লিষ্ট ডিপোজিট রেকর্ড পাওয়া যায়নি।');
      return;
    }
    setEditingDepositKey(inv.id);
    setEditDepAmount(inv.amount);
    setEditDepDate(inv.date);
    setEditDepMethod(inv.paymentMethod);
    setEditDepRef(inv.transactionReference || '');
    setEditDepPurpose(inv.purpose || 'অংশীদার মূলধন জমা');
    setEditDepReceiptNo(inv.generatedReceiptNumber || '');
    setEditDepReason('');
  };

  const handleSaveDepositEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDepositKey) return;
    const res = partnerFinancialService.correctPartnerDepositRecord({
      investmentIdOrReceiptNo: editingDepositKey,
      newAmount: Number(editDepAmount),
      newDate: editDepDate,
      newPaymentMethod: editDepMethod,
      newTransactionReference: editDepRef,
      newPurpose: editDepPurpose,
      newReceiptNumber: editDepReceiptNo.trim() || undefined,
      correctionReason: editDepReason,
      actor: 'সমিতি কর্তৃপক্ষ',
    });
    showFeedback(res.success ? 'success' : 'error', res.message);
    if (res.success) {
      setEditingDepositKey(null);
      bumpRefresh();
    }
  };

  const handleReverseDeposit = () => {
    if (!editingDepositKey) return;
    const res = partnerFinancialService.reversePartnerDepositRecord(
      editingDepositKey,
      editDepReason.trim() || 'অ্যাডমিন কর্তৃক স্থায়ীভাবে ডিলিট',
      'সমিতি কর্তৃপক্ষ'
    );
    showFeedback(res.success ? 'success' : 'error', res.message);
    if (res.success) {
      setEditingDepositKey(null);
      bumpRefresh();
    }
  };

  const handleOpenEdit = () => {
    if (!currentPartner) return;
    setEditForm({
      partnerName: currentPartner.partnerName,
      partnerNameEn: currentPartner.partnerNameEn || '',
      designation: currentPartner.designation,
      status: currentPartner.status,
      fatherName: currentPartner.fatherName || '',
      motherName: currentPartner.motherName || '',
      nid: currentPartner.nid || '',
      mobileNumber: currentPartner.mobileNumber,
      email: currentPartner.email || '',
      linkedGoogleEmail: currentPartner.linkedGoogleEmail || (currentPartner.email && !currentPartner.email.endsWith('@somiti.org') ? currentPartner.email : ''),
      address: currentPartner.address || '',
      presentAddress: currentPartner.presentAddress || currentPartner.address || '',
      permanentAddress: currentPartner.permanentAddress || currentPartner.address || '',
      nominee: currentPartner.nominee || '',
      nomineeFatherName: currentPartner.nomineeFatherName || '',
      nomineeRelation: currentPartner.nomineeRelation || '',
      nomineePhone: currentPartner.nomineePhone || '',
      nomineeNid: currentPartner.nomineeNid || '',
      bankName: currentPartner.bankName || '',
      accountNumber: currentPartner.accountNumber || '',
      bankBranch: currentPartner.bankBranch || '',
      routingNumber: currentPartner.routingNumber || '',
      bkashNumber: currentPartner.bkashNumber || '',
      nagadNumber: currentPartner.nagadNumber || '',
      joinedDate: currentPartner.joinedDate || '2026-06-01',
    });
    setChangeReason('');
    setSaveMessage(null);
    setShowEditModal(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPartner) return;
    if (!changeReason.trim()) {
      setSaveMessage({ type: 'error', text: 'প্রোফাইল সংশোধনের কারণ (Reason) প্রদান করা বাধ্যতামূলক।' });
      return;
    }

    const res = partnerService.updatePartnerDetails(
      currentPartner.id,
      editForm,
      'সমিতি কর্তৃপক্ষ',
      changeReason.trim()
    );

    if (res.success) {
      setSaveMessage({ type: 'success', text: res.message });
      bumpRefresh();
      setTimeout(() => {
        setShowEditModal(false);
        setSaveMessage(null);
      }, 1500);
    } else {
      setSaveMessage({ type: 'error', text: res.message });
    }
  };

  if (!currentPartner) {
    return (
      <div className={`p-12 bg-white rounded-3xl border border-dashed border-slate-300 text-center space-y-2 ${isBn ? 'font-bengali' : ''}`}>
        <Briefcase className="w-12 h-12 text-slate-300 mx-auto" />
        <h4 className="font-extrabold text-slate-700 text-sm">
          {isBn ? 'কোনো পার্টনার রেকর্ড পাওয়া যায়নি' : 'No Partner Record Found'}
        </h4>
        <p className="text-xs text-slate-400">
          {isBn ? 'প্রথমে পার্টনার ভর্তি আবেদন সম্পন্ন করুন।' : 'Please complete a partner admission application first.'}
        </p>
      </div>
    );
  }

  const auditLogs = currentPartner.profileAuditLogs || [];
  const statusLabel = (s: PartnerStatus) =>
    isBn
      ? s === 'ACTIVE'
        ? 'সক্রিয়'
        : s === 'SUSPENDED'
        ? 'স্থগিত'
        : 'নিষ্ক্রিয়'
      : s;

  return (
    <div className={`space-y-5 ${isBn ? 'font-bengali' : ''}`}>
      {/* Top Selector Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1">
          <label className="text-xs font-bold text-slate-600 shrink-0">
            {isBn ? 'পার্টনার নির্বাচন করুন:' : 'Select Partner:'}
          </label>
          <select
            value={currentPartner.id}
            onChange={(e) => onSelectPartnerId(e.target.value)}
            className="w-full max-w-md p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
          >
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} — {p.partnerName} ({p.partnerCode}) [{statusLabel(p.status)}]
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFullReportModal(true)}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={
              isBn
                ? 'পার্টনারের সম্পূর্ণ হিসাব, লেনদেন ও রশিদসহ পূর্ণাঙ্গ রিপোর্ট দেখুন ও প্রিন্ট করুন'
                : 'View and print full partner financial report and receipts'
            }
          >
            <Printer className="w-3.5 h-3.5 text-emerald-300" />
            <span>{isBn ? 'পূর্ণাঙ্গ পার্টনার রিপোর্ট' : 'Full Partner Report'}</span>
          </button>

          {onOpenFullFinancialModal && (
            <button
              type="button"
              onClick={() => onOpenFullFinancialModal(currentPartner.id)}
              className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              title={isBn ? '৩-হিসাব লেজার ও রশিদ বিবরণী খুলুন' : 'Open 3-account ledger & receipts'}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isBn ? '৩-হিসাব লেজার' : '3-Account Ledger'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAgreementModal(true)}
            className="px-3.5 py-2 bg-[#14532d] hover:bg-[#0f3f22] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={
              isBn
                ? '২ পৃষ্ঠার অফিশিয়াল অংশীদার সদস্যপদ ও অঙ্গীকারনামা দেখুন ও প্রিন্ট করুন'
                : 'View and print the official 2-page partnership agreement'
            }
          >
            <FileText className="w-3.5 h-3.5 text-emerald-200" />
            <span>{isBn ? 'অঙ্গীকারনামা' : 'Agreement'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenCertificate()}
            className="px-4 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={
              isBn
                ? 'এই পার্টনারের অফিসিয়াল পার্টনারশিপ সনদপত্র দেখুন বা ইস্যু করুন'
                : 'View or issue official partnership certificate'
            }
          >
            <Award className="w-3.5 h-3.5 text-amber-200" />
            <span>{isBn ? 'অংশীদারিত্ব সনদপত্র' : 'Partnership Certificate'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDepositModal && onOpenDepositModal(currentPartner)}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={isBn ? 'এই পার্টনারের একাউন্টে সরাসরি মূলধন জমা দিন' : 'Record direct capital deposit'}
          >
            <Coins className="w-3.5 h-3.5" />
            <span>{isBn ? '+ মূলধন ডিপোজিট' : '+ Capital Deposit'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenWithdrawModal}
            className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={isBn ? 'মূলধন বা অতিরিক্ত ব্যালেন্স থেকে সরাসরি উত্তোলন ও অনুমোদন' : 'Capital or balance withdrawal'}
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>{isBn ? 'উত্তোলন / ফেরত' : 'Withdraw / Return'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenProfitModal}
            className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={isBn ? 'পার্টনারকে মুনাফা বরাদ্দ বা পরিশোধ করুন' : 'Allocate or payout partner profit'}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{isBn ? 'মুনাফা বরাদ্দ / পরিশোধ' : 'Profit Allocate / Payout'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCredentialsModal}
            className="px-3.5 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={isBn ? 'পার্টনার পোর্টালের ইউজার আইডি ও পাসওয়ার্ড নিয়ন্ত্রণ' : 'Manage portal login & password'}
          >
            <Key className="w-3.5 h-3.5 text-amber-300" />
            <span>{isBn ? 'পাসওয়ার্ড / লগইন' : 'Login & Password'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenEdit}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>{isBn ? 'তথ্য এডিট' : 'Edit Profile'}</span>
          </button>
        </div>
      </div>

      {/* Live Action Feedback */}
      {actionFeedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionFeedback.text}</span>
          </div>
          <button type="button" onClick={() => setActionFeedback(null)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Full 7-Card Financial Summary directly on Partner Profile */}
      <div className="p-4 sm:p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs">
        <PartnerSevenFinancialCards key={`${currentPartner.id}-${refreshNonce}`} partnerId={currentPartner.id} lang={lang} />
      </div>

      {/* Main Profile Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Column: ID Card & Key Badges */}
        <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-5 text-center flex flex-col items-center">
          {currentPartner.photoUrl ? (
            <img
              src={currentPartner.photoUrl}
              alt={currentPartner.partnerName}
              className="w-28 h-32 rounded-2xl object-cover border-4 border-white shadow-md ring-2 ring-blue-100"
            />
          ) : (
            <div className="w-28 h-32 rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-800 text-white flex items-center justify-center font-extrabold text-2xl shadow-md">
              {currentPartner.partnerName.slice(0, 2)}
            </div>
          )}

          <div className="space-y-1">
            <h3 className="text-lg font-extrabold text-slate-900">
              {isBn ? currentPartner.partnerName : currentPartner.partnerNameEn || currentPartner.partnerName}
            </h3>
            {currentPartner.partnerNameEn && isBn && (
              <p className="text-xs font-mono text-slate-500 uppercase font-bold">{currentPartner.partnerNameEn}</p>
            )}
            <span className="inline-block px-3 py-1 bg-blue-50 text-blue-800 border border-blue-200 rounded-full text-xs font-bold">
              {currentPartner.designation || (isBn ? 'সাধারণ অংশীদার' : 'General Partner')}
            </span>
          </div>

          <div className="w-full p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2 text-xs text-left">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5">
              <span className="text-slate-500">{isBn ? 'পার্টনার আইডি' : 'Partner ID'}</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-black text-blue-700">{currentPartner.id}</span>
                <button
                  type="button"
                  onClick={handleOpenChangeIdModal}
                  className="px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold cursor-pointer"
                  title={isBn ? 'পার্টনার আইডি পরিবর্তন করুন' : 'Change Partner ID'}
                >
                  {isBn ? 'বদলান' : 'Change'}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5">
              <span className="text-slate-500">{isBn ? 'অংশীদার কোড' : 'Partner Code'}</span>
              <span className="font-mono font-bold text-slate-800">{currentPartner.partnerCode}</span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5">
              <span className="text-slate-500">{isBn ? 'লগইন ইউজার আইডি' : 'Login User ID'}</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-slate-700">
                  {currentPartner.loginUserId || (isBn ? 'নেই' : 'None')}
                </span>
                <button
                  type="button"
                  onClick={handleOpenCredentialsModal}
                  className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                >
                  {isBn ? 'সেট' : 'Set'}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5">
              <span className="text-slate-500">{isBn ? 'যোগদানের তারিখ' : 'Joined Date'}</span>
              <span className="font-mono text-slate-700">{currentPartner.joinedDate || '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">{isBn ? 'অ্যাকাউন্ট স্ট্যাটাস' : 'Account Status'}</span>
              <select
                value={currentPartner.status}
                onChange={(e) => handleStatusToggle(e.target.value as PartnerStatus)}
                className={`px-2 py-1 rounded-lg font-mono text-xs font-bold border cursor-pointer ${
                  currentPartner.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : currentPartner.status === 'SUSPENDED'
                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                    : 'bg-slate-100 text-slate-700 border-slate-300'
                }`}
              >
                <option value="ACTIVE">{isBn ? 'সক্রিয়' : 'ACTIVE'}</option>
                <option value="SUSPENDED">{isBn ? 'স্থগিত' : 'SUSPENDED'}</option>
                <option value="INACTIVE">{isBn ? 'নিষ্ক্রিয়' : 'INACTIVE'}</option>
              </select>
            </div>
          </div>

          {/* Live Auto Capital-Weighted Share % Card */}
          {shareCalc && (
            <div className="w-full p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-200 text-left space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-indigo-800">
                  {isBn ? 'মূলধনভিত্তিক অটো শেয়ার %' : 'Auto Capital Share %'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-mono font-bold">
                  {isBn ? `র‍্যাংক #${shareCalc.rank}` : `Rank #${shareCalc.rank}`}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black font-mono text-indigo-950">
                  {shareCalc.calculatedSharePercent.toFixed(2)}%
                </span>
                <span className="text-[11px] font-mono text-indigo-700 font-bold">
                  {formatCurrency(shareCalc.shareEligibleCapital, lang)} / {formatCurrency(shareCalc.totalSocietyEligibleCapital, lang)}
                </span>
              </div>
              <p className="text-[11px] text-indigo-700 leading-snug">
                {isBn
                  ? shareCalc.formulaTextBn
                  : `Share ratio calculated strictly on net deposited capital (${shareCalc.calculatedSharePercent.toFixed(2)}%).`}
              </p>
            </div>
          )}
        </div>

        {/* Right 2 Columns: Detailed Information Sections */}
        <div className="lg:col-span-2 space-y-4">
          {/* Section 1: Personal Details */}
          <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-3">
            <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
              <User className="w-4 h-4 text-blue-600" />
              <span>{isBn ? '১. ব্যক্তিগত ও পরিচয় সংক্রান্ত তথ্য' : '1. Personal & Identity Information'}</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 text-xs block">
                  {isBn ? 'জাতীয় পরিচয়পত্র নম্বর' : 'National ID (NID)'}
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {currentPartner.nid || (isBn ? 'তথ্য নেই' : 'Not Provided')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}</span>
                <span className="font-mono font-bold text-slate-900">{currentPartner.mobileNumber}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'পিতার নাম' : "Father's Name"}</span>
                <span className="font-bold text-slate-800">{currentPartner.fatherName || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'মাতার নাম' : "Mother's Name"}</span>
                <span className="font-bold text-slate-800">{currentPartner.motherName || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}</span>
                <span className="font-mono text-slate-700">{currentPartner.email || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'বর্তমান ঠিকানা' : 'Current Address'}</span>
                <span className="text-slate-800">{currentPartner.presentAddress || currentPartner.address || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}</span>
                <span className="text-slate-800">{currentPartner.permanentAddress || currentPartner.address || '—'}</span>
              </div>
            </div>
          </div>

          {/* Section 2: Bank & Financial Payout Info */}
          <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-3">
            <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-600" />
              <span>{isBn ? '২. ব্যাংক ও মোবাইল ফিন্যান্সিয়াল চ্যানেল' : '2. Bank & Mobile Payout Channels'}</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'ব্যাংকের নাম' : 'Bank Name'}</span>
                <span className="font-bold text-slate-900">
                  {currentPartner.bankName || (isBn ? 'ব্যাংক তথ্য নেই' : 'No Bank Info')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'হিসাব নম্বর' : 'Account Number'}</span>
                <span className="font-mono font-bold text-slate-900">{currentPartner.accountNumber || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'শাখা ও রাউটিং' : 'Branch & Routing'}</span>
                <span className="text-slate-800">
                  {currentPartner.bankBranch || '—'} {currentPartner.routingNumber ? `(${currentPartner.routingNumber})` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'বিকাশ / নগদ নম্বর' : 'bKash / Nagad Number'}</span>
                <span className="font-mono text-slate-700">
                  {currentPartner.bkashNumber || currentPartner.nagadNumber || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Nominee Info */}
          <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-3">
            <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
              <Shield className="w-4 h-4 text-purple-600" />
              <span>{isBn ? '৩. মনোনীত নমিনি বিবরণ' : '3. Designated Nominee Details'}</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'নমিনির নাম' : 'Nominee Name'}</span>
                <span className="font-bold text-slate-900">{currentPartner.nominee || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'নমিনির পিতার নাম' : "Nominee's Father"}</span>
                <span className="text-slate-800">{currentPartner.nomineeFatherName || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'সম্পর্ক' : 'Relationship'}</span>
                <span className="text-slate-800">{currentPartner.nomineeRelation || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'নমিনির মোবাইল' : 'Nominee Mobile'}</span>
                <span className="font-mono text-slate-800">{currentPartner.nomineePhone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 text-xs block">{isBn ? 'নমিনির জাতীয় পরিচয়পত্র' : 'Nominee NID'}</span>
                <span className="font-mono text-slate-800">{currentPartner.nomineeNid || '—'}</span>
              </div>
            </div>
          </div>

          {/* Section 3B: Unified KYC & Admission Documents Manager */}
          <PartnerDocumentsPanel
            partner={currentPartner}
            lang={lang}
            actorLabel={isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'}
            onUpdated={onRefresh}
            compact
          />

          {/* Section 4: Monthly Contribution Ledger & Excess Balance Adjustment */}
          <div className="p-5 bg-white rounded-3xl border border-teal-200/90 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-teal-700" />
                <span>
                  {isBn
                    ? '৪. অংশীদারের মাসিক চাঁদা ও অতিরিক্ত ব্যালেন্স সমন্বয়'
                    : '4. Monthly Contributions & Additional Balance Settlement'}
                </span>
              </h4>
              <span className="px-2.5 py-1 bg-teal-50 text-teal-800 border border-teal-200 rounded-lg text-[11px] font-bold">
                {isBn ? 'অতিরিক্ত ব্যালেন্স থেকেই সমন্বয়' : 'Settled From Additional Balance'}
              </span>
            </div>

            <div className="p-2.5 bg-blue-50/70 rounded-xl border border-blue-200 text-xs text-blue-900 space-y-1">
              <p>
                {isBn
                  ? 'মাসিক চাঁদার জন্য আলাদা রসিদ তৈরি হয় না; প্রাথমিক জমা (৳ ১০,০০০) শতভাগ পূর্ণ হওয়ার পর অতিরিক্ত ব্যালেন্স থাকলে সেখান থেকে মাসিক চাঁদা সমন্বয় করা যায়।'
                  : 'Monthly contributions do not generate separate receipts; they can only be settled from Additional Balance after the Initial Deposit target is 100% completed.'}
              </p>
              {(partnerBreakdown?.remainingInitialDeposit || 0) > 0 && (
                <p className="text-rose-700 font-bold">
                  {isBn
                    ? `প্রাথমিক জমা এখনো পূর্ণ হয়নি (বাকি: ${formatCurrency(partnerBreakdown?.remainingInitialDeposit || 0, lang)}) — আগে প্রাথমিক জমা পূর্ণ হলে অতিরিক্ত ব্যালেন্স ও মাসিক চাঁদা সমন্বয় সক্রিয় হবে।`
                    : `Initial Deposit is incomplete (Remaining: ${formatCurrency(partnerBreakdown?.remainingInitialDeposit || 0, lang)}) — monthly deduction is locked until Initial Deposit reaches 100%.`}
                </p>
              )}
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-2 p-2.5 bg-teal-50/50 rounded-2xl border border-teal-100 text-xs text-center">
              <div>
                <span className="text-xs text-slate-500 block">
                  {isBn ? 'মোট আদায়কৃত চাঁদা' : 'Total Monthly Paid'}
                </span>
                <span className="font-mono font-bold text-teal-800 text-sm">
                  {formatCurrency(partnerBreakdown?.totalMonthlyContributionsPaid || 0, lang)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">{isBn ? 'বকেয়া মাস' : 'Due Months'}</span>
                <span className="font-mono font-bold text-rose-700 text-sm">
                  {partnerBreakdown?.unpaidMonthsCount || 0} {isBn ? 'মাস' : 'Months'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">
                  {isBn ? 'বর্তমান অতিরিক্ত ব্যালেন্স' : 'Additional Balance'}
                </span>
                <span className="font-mono font-bold text-indigo-700 text-sm">
                  {formatCurrency(partnerBreakdown?.currentAdditionalBalance || 0, lang)}
                </span>
              </div>
            </div>

            {/* Action Alert if any */}
            {monthlyMessage && (
              <div
                className={`p-2.5 rounded-xl text-xs font-bold ${
                  monthlyMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {monthlyMessage.text}
              </div>
            )}

            {/* Monthly Schedule Table */}
            <div className="border border-slate-200 rounded-xl overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2 px-2.5">{isBn ? 'মাস' : 'Month'}</th>
                    <th className="py-2 px-2.5">{isBn ? 'নির্ধারিত' : 'Target'}</th>
                    <th className="py-2 px-2.5">{isBn ? 'আদায়' : 'Paid'}</th>
                    <th className="py-2 px-2.5">{isBn ? 'বকেয়া' : 'Due'}</th>
                    <th className="py-2 px-2.5">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-2 px-2.5 text-right">{isBn ? 'কার্যক্রম' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {monthlySchedule.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 font-sans font-bold text-slate-900">
                        {partnerFinancialService.formatMonthKey(m.monthKey, lang)}
                      </td>
                      <td className="py-2 px-2.5">{formatCurrency(m.targetAmount, lang)}</td>
                      <td className="py-2 px-2.5 font-bold text-emerald-700">{formatCurrency(m.paidAmount, lang)}</td>
                      <td className="py-2 px-2.5 text-rose-700">
                        {m.outstandingAmount > 0 ? formatCurrency(m.outstandingAmount, lang) : formatCurrency(0, lang)}
                      </td>
                      <td className="py-2 px-2.5 font-sans">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold ${
                            m.status === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : m.status === 'PARTIALLY_PAID'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {m.status === 'PAID'
                            ? isBn ? 'পরিশোধিত' : 'Paid'
                            : m.status === 'PARTIALLY_PAID'
                            ? isBn ? 'আংশিক' : 'Partial'
                            : isBn ? 'বকেয়া' : 'Due'}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right font-sans">
                        <div className="flex items-center justify-end gap-1">
                          {m.status !== 'PAID' ? (
                            (() => {
                              const canDeduct =
                                (partnerBreakdown?.remainingInitialDeposit || 0) <= 0 &&
                                (partnerBreakdown?.currentAdditionalBalance || 0) > 0;
                              return (
                                <button
                                  type="button"
                                  disabled={!canDeduct}
                                  onClick={() => handleDeductFromBalance(m.monthKey)}
                                  className={`px-2.5 py-1 rounded text-xs font-bold border ${
                                    canDeduct
                                      ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200 cursor-pointer'
                                      : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  }`}
                                  title={
                                    (partnerBreakdown?.remainingInitialDeposit || 0) > 0
                                      ? isBn
                                        ? 'আগে প্রাথমিক জমা পূর্ণ হতে হবে'
                                        : 'Complete Initial Deposit first'
                                      : (partnerBreakdown?.currentAdditionalBalance || 0) <= 0
                                      ? isBn
                                        ? 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ নেই'
                                        : 'Insufficient Additional Balance'
                                      : isBn
                                      ? 'অতিরিক্ত ব্যালেন্স থেকে কর্তন'
                                      : 'Deduct from Additional Balance'
                                  }
                                >
                                  {isBn ? 'ব্যালেন্স সমন্বয়' : 'Settle Balance'}
                                </button>
                              );
                            })()
                          ) : (
                            <span className="text-emerald-700 font-bold text-xs">
                              {isBn ? '✓ পরিশোধিত (সমন্বয়)' : '✓ Settled'}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 5: Partner Receipts Ledger (All Deposits & Contributions) */}
          <div className="p-5 bg-white rounded-3xl border border-blue-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-blue-700" />
                <span>
                  {isBn
                    ? `৫. পার্টনারের সকল ডিপোজিট, চাঁদা ও মুনাফার রশিদ তালিকা (${partnerReceipts.length})`
                    : `5. All Capital, Monthly & Profit Receipts (${partnerReceipts.length})`}
                </span>
              </h4>
              <button
                type="button"
                onClick={() => setShowFullReportModal(true)}
                className="px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isBn ? 'পূর্ণাঙ্গ রিপোর্ট প্রিন্ট' : 'Print Full Report'}</span>
              </button>
            </div>
            {partnerReceipts.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">
                {isBn ? 'এখনো কোনো রশিদ তৈরি হয়নি।' : 'No receipts issued yet.'}
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-x-auto text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-2.5">{isBn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2 px-2.5">{isBn ? 'রসিদ নং' : 'Receipt No.'}</th>
                      <th className="py-2 px-2.5">{isBn ? 'বিবরণ' : 'Description'}</th>
                      <th className="py-2 px-2.5">{isBn ? 'মাধ্যম' : 'Method'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'সাবেক জমা' : 'Previous'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'এখনকার জমা' : 'Current'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'মোট জমা' : 'Total After'}</th>
                      <th className="py-2 px-2.5 text-center">{isBn ? 'রসিদ' : 'Receipt'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {partnerReceipts.map((r) => (
                      <tr key={r.receiptNumber} className="hover:bg-slate-50/80">
                        <td className="py-2 px-2.5 text-slate-700">{r.paymentDate}</td>
                        <td className="py-2 px-2.5 font-bold text-blue-700">{r.receiptNumber}</td>
                        <td className="py-2 px-2.5 font-sans text-slate-800">
                          {r.detailsNote || (isBn ? 'ডিপোজিট' : 'Deposit')}
                          {r.postedStatus === 'REVERSED' && (
                            <span className="ml-1.5 text-[10px] font-bold text-rose-600">
                              ({isBn ? 'বাতিল' : 'Reversed'})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600">{r.paymentMethod}</td>
                        <td className="py-2 px-2.5 text-right text-slate-600">
                          {typeof r.previousDeposit === 'number' ? formatCurrency(r.previousDeposit, lang) : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-emerald-700">
                          {formatCurrency(r.amount, lang)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-slate-900">
                          {typeof r.totalDepositAfter === 'number' ? formatCurrency(r.totalDepositAfter, lang) : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-center font-sans">
                          {onViewReceipt && (
                            <button
                              type="button"
                              onClick={() => onViewReceipt(r.receiptNumber)}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                            >
                              {isBn ? 'রসিদ দেখুন' : 'View Receipt'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 6: Unified Chronological Financial Ledger & Statement */}
          <div className="p-5 bg-white rounded-3xl border border-indigo-200/90 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-indigo-700" />
                <span>
                  {isBn
                    ? `৬. সম্পূর্ণ তারিখভিত্তিক আর্থিক লেনদেন লেজার ও স্টেটমেন্ট (${filteredStatementItems.length})`
                    : `6. Chronological Financial Ledger & Statement (${filteredStatementItems.length})`}
                </span>
              </h4>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={stmtStartDate}
                  onChange={(e) => setStmtStartDate(e.target.value)}
                  className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg font-mono text-xs"
                  title={isBn ? 'শুরুর তারিখ' : 'Start Date'}
                />
                <span className="text-slate-400">—</span>
                <input
                  type="date"
                  value={stmtEndDate}
                  onChange={(e) => setStmtEndDate(e.target.value)}
                  className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg font-mono text-xs"
                  title={isBn ? 'শেষের তারিখ' : 'End Date'}
                />
                <select
                  value={stmtCategory}
                  onChange={(e) => setStmtCategory(e.target.value as 'ALL' | 'CAPITAL' | 'PROFIT')}
                  className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg font-bold text-xs cursor-pointer"
                >
                  <option value="ALL">{isBn ? 'সকল খাত' : 'All Categories'}</option>
                  <option value="CAPITAL">{isBn ? 'শুধু মূলধন' : 'Capital Only'}</option>
                  <option value="PROFIT">{isBn ? 'শুধু মুনাফা' : 'Profit Only'}</option>
                </select>
                {(stmtStartDate || stmtEndDate || stmtCategory !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setStmtStartDate('');
                      setStmtEndDate('');
                      setStmtCategory('ALL');
                    }}
                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 font-bold cursor-pointer"
                  >
                    {isBn ? 'রিসেট' : 'Reset'}
                  </button>
                )}
              </div>
            </div>

            {statementData && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <span className="text-[11px] text-emerald-700 block">
                    {isBn ? 'মোট মূলধন জমা' : 'Total Capital Deposited'}
                  </span>
                  <strong className="font-mono text-emerald-900 text-sm">{formatCurrency(statementData.totalInvested, lang)}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
                  <span className="text-[11px] text-rose-700 block">
                    {isBn ? 'মূলধন উত্তোলন / ফেরত' : 'Capital Withdrawn'}
                  </span>
                  <strong className="font-mono text-rose-900 text-sm">{formatCurrency(statementData.totalCapitalReturned, lang)}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-200">
                  <span className="text-[11px] text-teal-700 block">
                    {isBn ? 'মোট মুনাফা বরাদ্দ' : 'Total Profit Allocated'}
                  </span>
                  <strong className="font-mono text-teal-900 text-sm">{formatCurrency(statementData.totalProfitAllocated, lang)}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                  <span className="text-[11px] text-indigo-700 block">
                    {isBn ? 'মোট মুনাফা পরিশোধ' : 'Total Profit Paid'}
                  </span>
                  <strong className="font-mono text-indigo-900 text-sm">{formatCurrency(statementData.totalProfitPaid, lang)}</strong>
                </div>
              </div>
            )}

            {filteredStatementItems.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-5">
                {isBn ? 'নির্বাচিত সময়সীমায় কোনো লেনদেন পাওয়া যায়নি।' : 'No transactions found in the selected range.'}
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-x-auto text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-2.5">{isBn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2 px-2.5">{isBn ? 'ধরন ও বিবরণ' : 'Type & Description'}</th>
                      <th className="py-2 px-2.5">{isBn ? 'রসিদ / রেফারেন্স' : 'Receipt / Ref'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'জমা (+)' : 'Credit (+)'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'উত্তোলন / পরিশোধ (-)' : 'Debit (-)'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'চলমান মূলধন' : 'Capital Bal.'}</th>
                      <th className="py-2 px-2.5 text-right">{isBn ? 'চলমান মুনাফা' : 'Profit Bal.'}</th>
                      <th className="py-2 px-2.5 text-center">{isBn ? 'নিয়ন্ত্রণ' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {filteredStatementItems.map((item) => (
                      <tr key={`${item.type}-${item.id}`} className="hover:bg-slate-50/80">
                        <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">{item.date}</td>
                        <td className="py-2 px-2.5 font-sans">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold mr-1.5 ${
                              item.type === 'CAPITAL_DEPOSIT'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.type === 'CAPITAL_RETURN'
                                ? 'bg-rose-100 text-rose-800'
                                : item.type === 'PROFIT_ALLOCATION'
                                ? 'bg-teal-100 text-teal-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {item.type === 'CAPITAL_DEPOSIT'
                              ? isBn ? 'মূলধন জমা' : 'Capital Deposit'
                              : item.type === 'CAPITAL_RETURN'
                              ? isBn ? 'মূলধন উত্তোলন' : 'Capital Return'
                              : item.type === 'PROFIT_ALLOCATION'
                              ? isBn ? 'মুনাফা বরাদ্দ' : 'Profit Allocated'
                              : isBn ? 'মুনাফা পরিশোধ' : 'Profit Payout'}
                          </span>
                          <span className="text-slate-800 font-semibold">{item.description}</span>
                        </td>
                        <td className="py-2 px-2.5 text-slate-600">
                          {item.receiptNo ? (
                            <span className="font-bold text-blue-700">#{item.receiptNo}</span>
                          ) : (
                            <span>{item.reference || item.id}</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-emerald-700">
                          {item.credit > 0 ? `+${formatCurrency(item.credit, lang)}` : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-rose-700">
                          {item.debit > 0 ? `-${formatCurrency(item.debit, lang)}` : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-slate-900">
                          {formatCurrency(item.runningCapitalBalance, lang)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-indigo-700">
                          {formatCurrency(item.runningProfitBalance, lang)}
                        </td>
                        <td className="py-2 px-2.5 text-center font-sans whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            {item.receiptNo && onViewReceipt && (
                              <button
                                type="button"
                                onClick={() => onViewReceipt(item.receiptNo!)}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-bold cursor-pointer"
                              >
                                {isBn ? 'রসিদ' : 'Receipt'}
                              </button>
                            )}
                            {item.type === 'CAPITAL_DEPOSIT' && (
                              <button
                                type="button"
                                onClick={() => handleOpenDepositEdit(item.id || item.receiptNo || '')}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-[11px] font-bold cursor-pointer"
                                title={isBn ? 'ডিপোজিট এডিট বা বাতিল করুন' : 'Edit or reverse deposit'}
                              >
                                {isBn ? 'সংশোধন / বাতিল' : 'Edit / Reverse'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Profile Modification Audit History Table (Priority 8 & 9) */}
      <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-700" />
            <h4 className="font-bold text-sm text-slate-900">
              {isBn ? 'প্রোফাইল পরিবর্তন ও অডিট হিস্টোরি' : 'Profile Change Audit Trail'}
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-400 font-bold">
            {isBn ? `মোট লগ: ${auditLogs.length} টি` : `Total Logs: ${auditLogs.length}`}
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">
            {isBn
              ? 'এই পার্টনারের প্রোফাইলে এখনো কোনো দাপ্তরিক সংশোধন রেকর্ড নেই।'
              : 'No profile audit logs recorded for this partner yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs">
                <tr>
                  <th className="p-2.5">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                  <th className="p-2.5">{isBn ? 'সংশোধনকারী কর্মকর্তা' : 'Modified By'}</th>
                  <th className="p-2.5">{isBn ? 'ক্ষেত্র' : 'Field'}</th>
                  <th className="p-2.5">{isBn ? 'পূর্বের মান' : 'Old Value'}</th>
                  <th className="p-2.5">{isBn ? 'নতুন মান' : 'New Value'}</th>
                  <th className="p-2.5">{isBn ? 'সংশোধনের কারণ' : 'Reason'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="p-2.5 font-mono text-slate-500 text-xs">
                      {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                    </td>
                    <td className="p-2.5 font-mono font-bold text-blue-700">{sanitizeAuthorityLabel(log.adminId)}</td>
                    <td className="p-2.5 font-mono font-bold text-slate-700">{log.field}</td>
                    <td className="p-2.5 text-slate-500 font-mono">{String(log.oldValue || '—')}</td>
                    <td className="p-2.5 text-emerald-700 font-bold font-mono">{String(log.newValue || '—')}</td>
                    <td className="p-2.5 text-slate-700">{sanitizeAuthorityLabel(log.reason, isBn ? 'অফিস আপডেট' : 'Office Update')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className={`bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto ${isBn ? 'font-bengali' : ''}`}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="font-extrabold text-sm sm:text-base text-slate-900">
                  {isBn ? `অংশীদার প্রোফাইল সংশোধন (${currentPartner.id})` : `Edit Partner Profile (${currentPartner.id})`}
                </h4>
                <p className="text-xs text-slate-500">
                  {isBn ? 'সকল পরিবর্তন অডিট লগে লিপিবদ্ধ হবে।' : 'All changes will be recorded in the audit log.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {saveMessage && (
              <div
                className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  saveMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {saveMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{saveMessage.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name (Bengali) *'}</label>
                  <input
                    type="text"
                    required
                    value={editForm.partnerName || ''}
                    onChange={(e) => setEditForm({ ...editForm, partnerName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পূর্ণ নাম (ইংরেজি)' : 'Full Name (English)'}</label>
                  <input
                    type="text"
                    value={editForm.partnerNameEn || ''}
                    onChange={(e) => setEditForm({ ...editForm, partnerNameEn: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পদবী *' : 'Designation *'}</label>
                  <input
                    type="text"
                    required
                    value={editForm.designation || ''}
                    onChange={(e) => setEditForm({ ...editForm, designation: e.target.value as any })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'যোগদানের / ভর্তির তারিখ *' : 'Admission / Join Date *'}</label>
                  <input
                    type="date"
                    required
                    value={editForm.joinedDate || '2026-06-01'}
                    onChange={(e) => setEditForm({ ...editForm, joinedDate: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                  <span className="text-xs text-slate-500 block mt-0.5">
                    {isBn
                      ? '(মাসিক চাঁদা গণনা এই তারিখের পরবর্তী মাস থেকে শুরু হবে)'
                      : '(Monthly contributions start from the following month)'}
                  </span>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {isBn ? 'মালিকানা শেয়ার শতকরা হার (স্বয়ংক্রিয়)' : 'Ownership Share % (Auto)'}
                  </label>
                  <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between">
                    <span className="font-mono font-black text-indigo-900 text-sm">
                      {shareCalc ? `${shareCalc.calculatedSharePercent.toFixed(2)}%` : '0.00%'}
                    </span>
                    <span className="text-[11px] text-indigo-700 font-bold">
                      {isBn ? 'মোট মূলধন জমার ওপর স্বয়ংক্রিয় হিসাব' : 'Auto-calculated on total capital'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}</label>
                  <input
                    type="tel"
                    required
                    value={editForm.mobileNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'জাতীয় পরিচয়পত্র নম্বর' : 'National ID (NID)'}</label>
                  <input
                    type="text"
                    value={editForm.nid || ''}
                    onChange={(e) => setEditForm({ ...editForm, nid: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পিতার নাম' : "Father's Name"}</label>
                  <input
                    type="text"
                    value={editForm.fatherName || ''}
                    onChange={(e) => setEditForm({ ...editForm, fatherName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মাতার নাম' : "Mother's Name"}</label>
                  <input
                    type="text"
                    value={editForm.motherName || ''}
                    onChange={(e) => setEditForm({ ...editForm, motherName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}</label>
                  <input
                    type="email"
                    value={editForm.linkedGoogleEmail ?? editForm.email ?? ''}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        linkedGoogleEmail: e.target.value.trim().toLowerCase(),
                        email: e.target.value.trim().toLowerCase(),
                      })
                    }
                    placeholder="partner@gmail.com"
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বর্তমান ঠিকানা' : 'Present Address'}</label>
                  <input
                    type="text"
                    value={editForm.presentAddress ?? editForm.address ?? ''}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        presentAddress: e.target.value,
                        address: e.target.value,
                      })
                    }
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}</label>
                  <input
                    type="text"
                    value={editForm.permanentAddress || ''}
                    onChange={(e) => setEditForm({ ...editForm, permanentAddress: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির নাম' : 'Nominee Name'}</label>
                  <input
                    type="text"
                    value={editForm.nominee || ''}
                    onChange={(e) => setEditForm({ ...editForm, nominee: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির পিতার নাম' : "Nominee's Father Name"}</label>
                  <input
                    type="text"
                    value={editForm.nomineeFatherName || ''}
                    onChange={(e) => setEditForm({ ...editForm, nomineeFatherName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির সাথে সম্পর্ক' : 'Nominee Relation'}</label>
                  <input
                    type="text"
                    value={editForm.nomineeRelation || ''}
                    onChange={(e) => setEditForm({ ...editForm, nomineeRelation: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির মোবাইল' : 'Nominee Mobile'}</label>
                  <input
                    type="tel"
                    value={editForm.nomineePhone || ''}
                    onChange={(e) => setEditForm({ ...editForm, nomineePhone: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির জাতীয় পরিচয়পত্র' : 'Nominee NID'}</label>
                  <input
                    type="text"
                    value={editForm.nomineeNid || ''}
                    onChange={(e) => setEditForm({ ...editForm, nomineeNid: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংকের নাম' : 'Bank Name'}</label>
                  <input
                    type="text"
                    value={editForm.bankName || ''}
                    onChange={(e) => setEditForm({ ...editForm, bankName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংক একাউন্ট নম্বর' : 'Bank Account Number'}</label>
                  <input
                    type="text"
                    value={editForm.accountNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, accountNumber: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংক শাখা' : 'Bank Branch'}</label>
                  <input
                    type="text"
                    value={editForm.bankBranch || ''}
                    onChange={(e) => setEditForm({ ...editForm, bankBranch: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রাউটিং নম্বর' : 'Routing Number'}</label>
                  <input
                    type="text"
                    value={editForm.routingNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, routingNumber: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বিকাশ নম্বর' : 'bKash Number'}</label>
                  <input
                    type="tel"
                    value={editForm.bkashNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, bkashNumber: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নগদ নম্বর' : 'Nagad Number'}</label>
                  <input
                    type="tel"
                    value={editForm.nagadNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, nagadNumber: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'অ্যাকাউন্ট স্ট্যাটাস *' : 'Account Status *'}</label>
                  <select
                    value={editForm.status || 'ACTIVE'}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold font-mono"
                  >
                    <option value="ACTIVE">{isBn ? 'সক্রিয়' : 'ACTIVE'}</option>
                    <option value="SUSPENDED">{isBn ? 'স্থগিত' : 'SUSPENDED'}</option>
                    <option value="INACTIVE">{isBn ? 'নিষ্ক্রিয়' : 'INACTIVE'}</option>
                  </select>
                </div>
              </div>

              {/* Compulsory Audit Reason */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-1">
                <label className="font-extrabold text-amber-900 block text-xs">
                  {isBn ? 'সংশোধনের দাপ্তরিক কারণ (বাধ্যতামূলক) *' : 'Official Change Reason (Required) *'}
                </label>
                <input
                  type="text"
                  required
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder={
                    isBn
                      ? 'যেমন: আবেদনকারীর অনুরোধে মোবাইল নম্বর ও নমিনির নাম সংশোধন...'
                      : 'e.g., Updated mobile number and nominee upon request...'
                  }
                  className="w-full p-2.5 bg-white border border-amber-300 rounded-xl text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  {isBn ? 'সংরক্ষণ ও অডিট লগ তৈরি করুন' : 'Save & Log Audit'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Withdrawal Modal */}
      {showWithdrawModal && currentPartner && partnerBreakdown && (
        <ModalPortal>
          <div className="fixed inset-0 z-[85] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className={`bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs ${isBn ? 'font-bengali' : ''}`}>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h4 className="font-extrabold text-sm text-slate-900">
                  {isBn ? `মূলধন উত্তোলন ও অনুমোদন (${currentPartner.partnerName})` : `Capital Withdrawal (${currentPartner.partnerName})`}
                </h4>
                <button type="button" onClick={() => setShowWithdrawModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleWithdrawSubmit} className="space-y-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {isBn ? 'কোন হিসাব থেকে উত্তোলন? *' : 'Withdraw From Account *'}
                  </label>
                  <select
                    value={withdrawAccount}
                    onChange={(e) => setWithdrawAccount(e.target.value as 'ADDITIONAL_BALANCE' | 'INITIAL_DEPOSIT')}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  >
                    <option value="ADDITIONAL_BALANCE">
                      {isBn
                        ? `হিসাব ২: অতিরিক্ত ব্যালেন্স (উপলব্ধ: ${formatCurrency(partnerBreakdown.currentAdditionalBalance, lang)})`
                        : `Account 2: Additional Balance (Avail: ${formatCurrency(partnerBreakdown.currentAdditionalBalance, lang)})`}
                    </option>
                    <option value="INITIAL_DEPOSIT">
                      {isBn
                        ? `হিসাব ১: প্রাথমিক মূলধন (উপলব্ধ: ${formatCurrency(partnerBreakdown.currentInitialDeposit, lang)})`
                        : `Account 1: Initial Capital (Avail: ${formatCurrency(partnerBreakdown.currentInitialDeposit, lang)})`}
                    </option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিমাণ (টাকা) *' : 'Amount (BDT) *'}</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিশোধ মাধ্যম' : 'Payment Method'}</label>
                    <select
                      value={withdrawMethod}
                      onChange={(e) => setWithdrawMethod(e.target.value as PaymentMethod)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                    >
                      <option value="BANK">{isBn ? 'ব্যাংক ট্রান্সফার' : 'Bank Transfer'}</option>
                      <option value="CASH">{isBn ? 'নগদ ক্যাশ' : 'Cash'}</option>
                      <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                      <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'উত্তোলনের কারণ / বিবরণ *' : 'Withdrawal Reason / Note *'}</label>
                  <input
                    type="text"
                    required
                    value={withdrawReason}
                    onChange={(e) => setWithdrawReason(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={withdrawInstantApprove}
                    onChange={(e) => setWithdrawInstantApprove(e.target.checked)}
                    className="rounded"
                  />
                  <span className="font-bold text-emerald-900">
                    {isBn ? 'তাৎক্ষণিক অফিস অনুমোদনসহ লেজার সমন্বয় করুন' : 'Approve & update ledger immediately'}
                  </span>
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button type="button" onClick={() => setShowWithdrawModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button type="submit" className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer">
                    {isBn ? 'নিশ্চিত করুন' : 'Confirm Withdrawal'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Profit Allocation & Payout Modal */}
      {showProfitModal && currentPartner && (
        <ModalPortal>
          <div className="fixed inset-0 z-[85] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className={`bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs ${isBn ? 'font-bengali' : ''}`}>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h4 className="font-extrabold text-sm text-slate-900">
                  {isBn ? `মুনাফা বরাদ্দ / পরিশোধ (${currentPartner.partnerName})` : `Profit Allocate / Payout (${currentPartner.partnerName})`}
                </h4>
                <button type="button" onClick={() => setShowProfitModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between">
                <span>{isBn ? 'বর্তমান প্রাপ্য মুনাফা ব্যালেন্স:' : 'Current Profit Balance:'}</span>
                <strong className="font-mono text-sm text-teal-900">{formatCurrency(currentPartner.currentProfitBalance || 0, lang)}</strong>
              </div>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl font-bold">
                <button
                  type="button"
                  onClick={() => setProfitMode('ALLOCATE')}
                  className={`py-1.5 rounded-lg cursor-pointer ${profitMode === 'ALLOCATE' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'}`}
                >
                  {isBn ? 'মুনাফা বরাদ্দ যোগ' : 'Allocate Profit'}
                </button>
                <button
                  type="button"
                  onClick={() => setProfitMode('PAYOUT')}
                  className={`py-1.5 rounded-lg cursor-pointer ${profitMode === 'PAYOUT' ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'}`}
                >
                  {isBn ? 'মুনাফা পরিশোধ' : 'Payout Profit'}
                </button>
              </div>
              <form onSubmit={handleProfitSubmit} className="space-y-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'টাকার পরিমাণ *' : 'Amount *'}</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={profitAmount || ''}
                    onChange={(e) => setProfitAmount(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-sm"
                  />
                </div>
                {profitMode === 'ALLOCATE' ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">{isBn ? 'সময়কাল' : 'Period'}</label>
                        <input
                          type="text"
                          value={profitPeriod}
                          onChange={(e) => setProfitPeriod(e.target.value)}
                          className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">{isBn ? 'কারণ / খাত' : 'Reason / Category'}</label>
                        <input
                          type="text"
                          value={profitReason}
                          onChange={(e) => setProfitReason(e.target.value)}
                          className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বিস্তারিত নোট' : 'Detailed Note'}</label>
                      <input
                        type="text"
                        value={profitDescription}
                        onChange={(e) => setProfitDescription(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিশোধ মাধ্যম' : 'Payout Method'}</label>
                        <select
                          value={profitPayMethod}
                          onChange={(e) => setProfitPayMethod(e.target.value as PaymentMethod)}
                          className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        >
                          <option value="BANK">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                          <option value="CASH">{isBn ? 'ক্যাশ' : 'Cash'}</option>
                          <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                          <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রেফারেন্স নং' : 'Reference No.'}</label>
                        <input
                          type="text"
                          value={profitPayRef}
                          onChange={(e) => setProfitPayRef(e.target.value)}
                          placeholder={isBn ? 'ঐচ্ছিক' : 'Optional'}
                          className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিশোধ নোট' : 'Payout Note'}</label>
                      <input
                        type="text"
                        value={profitDescription}
                        onChange={(e) => setProfitDescription(e.target.value)}
                        className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                  </>
                )}
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button type="button" onClick={() => setShowProfitModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button type="submit" className="px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold cursor-pointer">
                    {profitMode === 'ALLOCATE'
                      ? isBn ? 'মুনাফা যোগ করুন' : 'Add Profit'
                      : isBn ? 'মুনাফা পরিশোধ করুন' : 'Pay Profit'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Change Partner ID Modal */}
      {showChangeIdModal && currentPartner && (
        <ModalPortal>
          <div className="fixed inset-0 z-[85] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className={`bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs ${isBn ? 'font-bengali' : ''}`}>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                  <Hash className="w-4 h-4 text-blue-700" />
                  <span>{isBn ? `পার্টনার আইডি সংশোধন (${currentPartner.id})` : `Update Partner ID (${currentPartner.id})`}</span>
                </h4>
                <button type="button" onClick={() => setShowChangeIdModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleChangeIdSubmit} className="space-y-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নতুন পার্টনার আইডি *' : 'New Partner ID *'}</label>
                  <input
                    type="text"
                    required
                    value={newPartnerIdInput}
                    onChange={(e) => setNewPartnerIdInput(e.target.value.toUpperCase())}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিবর্তনের কারণ *' : 'Reason for Change *'}</label>
                  <input
                    type="text"
                    required
                    value={idChangeReason}
                    onChange={(e) => setIdChangeReason(e.target.value)}
                    placeholder={isBn ? 'যেমন: ক্রমিক নম্বর সংশোধন' : 'e.g., Serial number adjustment'}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2 rounded-lg">
                  {isBn
                    ? 'আইডি পরিবর্তনের সাথে সাথে এই পার্টনারের সকল রসিদ, লেনদেন, মাসিক চাঁদা, সনদ ও ক্লাউড ডিরেক্টরি স্বয়ংক্রিয়ভাবে আপডেট হবে।'
                    : 'All receipts, transactions, monthly schedule, certificates, and directory entries will update automatically.'}
                </p>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button type="button" onClick={() => setShowChangeIdModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer">
                    {isBn ? 'আইডি পরিবর্তন করুন' : 'Update Partner ID'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Credentials Modal */}
      {showCredentialsModal && currentPartner && (
        <ModalPortal>
          <div className="fixed inset-0 z-[85] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className={`bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs ${isBn ? 'font-bengali' : ''}`}>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                  <Key className="w-4 h-4 text-amber-600" />
                  <span>{isBn ? `লগইন আইডি ও পাসওয়ার্ড নিয়ন্ত্রণ (${currentPartner.partnerName})` : `Login & Password (${currentPartner.partnerName})`}</span>
                </h4>
                <button type="button" onClick={() => setShowCredentialsModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCredentialsSubmit} className="space-y-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পোর্টাল লগইন ইউজার আইডি' : 'Portal Login User ID'}</label>
                  <input
                    type="text"
                    required
                    value={credLoginUserId}
                    onChange={(e) => setCredLoginUserId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {isBn ? 'নতুন পাসওয়ার্ড (পরিবর্তন না করলে খালি রাখুন)' : 'New Password (leave blank to keep current)'}
                  </label>
                  <input
                    type="text"
                    minLength={6}
                    value={credNewPassword}
                    onChange={(e) => setCredNewPassword(e.target.value)}
                    placeholder={isBn ? 'ন্যূনতম ৬ অক্ষর' : 'Minimum 6 characters'}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={credForceChange}
                    onChange={(e) => setCredForceChange(e.target.checked)}
                  />
                  <span>{isBn ? 'পরবর্তী লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যতামূলক করুন' : 'Require password change on next login'}</span>
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button type="button" onClick={() => setShowCredentialsModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={credSaving}
                    className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl font-bold cursor-pointer"
                  >
                    {credSaving
                      ? isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'
                      : isBn ? 'লগইন তথ্য সংরক্ষণ' : 'Save Login Credentials'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Deposit Correction / Reversal Modal */}
      {editingDepositKey && (
        <ModalPortal>
          <div className="fixed inset-0 z-[85] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className={`bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs ${isBn ? 'font-bengali' : ''}`}>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h4 className="font-extrabold text-sm text-slate-900">
                  {isBn ? 'মূলধন ডিপোজিট সংশোধন বা বাতিল করুন' : 'Correct or Reverse Capital Deposit'}
                </h4>
                <button type="button" onClick={() => setEditingDepositKey(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveDepositEdit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'সংশোধিত পরিমাণ (৳) *' : 'Corrected Amount (৳) *'}</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={editDepAmount}
                      onChange={(e) => setEditDepAmount(Number(e.target.value))}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'জমার তারিখ *' : 'Deposit Date *'}</label>
                    <input
                      type="date"
                      required
                      value={editDepDate}
                      onChange={(e) => setEditDepDate(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মাধ্যম' : 'Method'}</label>
                    <select
                      value={editDepMethod}
                      onChange={(e) => setEditDepMethod(e.target.value as PaymentMethod)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                    >
                      <option value="CASH">{isBn ? 'ক্যাশ' : 'Cash'}</option>
                      <option value="BANK">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                      <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                      <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রসিদ নম্বর' : 'Receipt No.'}</label>
                    <input
                      type="text"
                      value={editDepReceiptNo}
                      onChange={(e) => setEditDepReceiptNo(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রেফারেন্স' : 'Reference'}</label>
                    <input
                      type="text"
                      value={editDepRef}
                      onChange={(e) => setEditDepRef(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বিবরণ / খাত' : 'Purpose / Note'}</label>
                    <input
                      type="text"
                      value={editDepPurpose}
                      onChange={(e) => setEditDepPurpose(e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-amber-900 block mb-1">{isBn ? 'সংশোধন / বাতিলের কারণ *' : 'Reason for Correction / Reversal *'}</label>
                  <input
                    type="text"
                    required
                    value={editDepReason}
                    onChange={(e) => setEditDepReason(e.target.value)}
                    placeholder={isBn ? 'যেমন: ভুল অংক বা তারিখ সংশোধন' : 'e.g., Fix typo in amount or date'}
                    className="w-full p-2 bg-amber-50 border border-amber-300 rounded-xl"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleReverseDeposit}
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isBn ? 'স্থায়ীভাবে ডিলিট ও বাতিল' : 'Delete Permanently'}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setEditingDepositKey(null)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                      {isBn ? 'বন্ধ' : 'Close'}
                    </button>
                    <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer">
                      {isBn ? 'সংশোধন সংরক্ষণ' : 'Save Correction'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Partner Certificate Modal */}
      {certificateModalRecord && (
        <PartnerCertificateModal
          certificate={certificateModalRecord}
          lang={lang}
          onClose={() => setCertificateModalRecord(null)}
          isAdmin={true}
          onRefresh={onRefresh}
        />
      )}

      {/* Full Partner Individual Financial Report Modal (Banking Statement) */}
      {showFullReportModal && currentPartner && (
        <PartnerBankingReportModal
          partnerId={currentPartner.id}
          lang={lang}
          onClose={() => setShowFullReportModal(false)}
          onViewReceipt={onViewReceipt}
        />
      )}

      {showAgreementModal && currentPartner && (
        <PartnerAgreementPrintModal
          partner={currentPartner}
          lang={lang}
          onClose={() => setShowAgreementModal(false)}
        />
      )}
    </div>
  );
};
