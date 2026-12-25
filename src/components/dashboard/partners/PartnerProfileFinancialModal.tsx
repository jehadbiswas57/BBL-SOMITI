import React, { useState, useMemo, useEffect, useRef } from 'react';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { partnerService } from '../../../services/partnerService';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../../data/defaultSettings';
import { PartnerRecord, PartnerStatus } from '../../../types/partner';
import { Language } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { printIsolatedElement } from '../../../utils/isolatedPrintUtils';
import { OfficialReceipt, PaymentMethod } from '../../../types/member';
import { cloudSyncService } from '../../../services/cloudSyncService';
import { emitLocalStorageMutation } from '../../../utils/cloudSyncBus';
import { compareInvestmentsChronological } from '../../../utils/partnerIdentityHelper';
import {
  X,
  User,
  PlusCircle,
  ArrowDownLeft,
  Printer,
  FileText,
  Edit,
  TrendingUp,
  Key,
  Hash,
  Trash2,
  Filter,
  Wallet,
} from 'lucide-react';
import { DepositAllocationModal } from './DepositAllocationModal';
import { PartnerSevenFinancialCards } from '../../partner/PartnerSevenFinancialCards';
import { PartnerDocumentsPanel } from '../../partner/PartnerDocumentsPanel';
import { PartnerBankingReportModal } from '../../partner/PartnerBankingReportModal';
import { PartnerAgreementPrintModal } from '../../partner/PartnerAgreementPrintModal';
import { sanitizeAuthorityLabel } from '../../../utils/authorityLabel';
import { ModalPortal } from '../../common/ModalPortal';

interface PartnerProfileFinancialModalProps {
  partnerId: string;
  lang: Language;
  onClose: () => void;
  onViewReceipt?: (receipt: OfficialReceipt) => void;
  onRefresh?: () => void;
}

export const PartnerProfileFinancialModal: React.FC<PartnerProfileFinancialModalProps> = ({
  partnerId,
  lang,
  onClose,
  onViewReceipt,
  onRefresh,
}) => {
  const [currentPartnerId, setCurrentPartnerId] = useState(partnerId);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [partner, setPartner] = useState<PartnerRecord | undefined>(() =>
    partnerService.getPartnerById(partnerId)
  );

  const isBn = lang === 'bn';
  const [activeTab, setActiveTab] = useState<
    'OVERVIEW' | 'DOCUMENTS' | 'LEDGER' | 'ACCOUNT_1' | 'ACCOUNT_2' | 'ACCOUNT_3' | 'DESIGNATION_AUDIT'
  >('OVERVIEW');

  const [showDepositModal, setShowDepositModal] = useState<boolean>(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState<boolean>(false);
  const [showDesignationModal, setShowDesignationModal] = useState<boolean>(false);
  const [showEditModal, setShowEditModal] = useState<boolean>(false);
  const [showFullReportModal, setShowFullReportModal] = useState<boolean>(false);
  const [showAgreementModal, setShowAgreementModal] = useState<boolean>(false);
  const printableContentRef = useRef<HTMLDivElement | null>(null);

  // Additional Management Modals State
  const [showProfitModal, setShowProfitModal] = useState(false);
  const [profitMode, setProfitMode] = useState<'ALLOCATE' | 'PAYOUT'>('ALLOCATE');
  const [profitAmount, setProfitAmount] = useState<number>(0);
  const [profitPeriod, setProfitPeriod] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [profitReason, setProfitReason] = useState(
    isBn ? 'মাসিক / ত্রৈমাসিক মুনাফা বণ্টন' : 'Monthly / Quarterly Profit Distribution'
  );
  const [profitDescription, setProfitDescription] = useState(
    isBn ? 'সমিতির ব্যবসায়িক লভ্যাংশ থেকে বরাদ্দ' : 'Allocated from society business profit'
  );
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

  // Ledger Statement Filters
  const [stmtStartDate, setStmtStartDate] = useState('');
  const [stmtEndDate, setStmtEndDate] = useState('');
  const [stmtCategory, setStmtCategory] = useState<'ALL' | 'CAPITAL' | 'PROFIT'>('ALL');

  // Partner Full Edit State
  const [editForm, setEditForm] = useState<Partial<PartnerRecord>>({});
  const [editReason, setEditReason] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);

  // Designation Change State
  const designations = useMemo(() => partnerFinancialService.getCustomDesignations(), []);
  const [selectedDesignation, setSelectedDesignation] = useState(
    partner?.designationTitle || (partner?.designation as string) || (isBn ? 'সাধারণ পার্টনার' : 'General Partner')
  );
  const [designationReason, setDesignationReason] = useState('');

  // Withdrawal Request State
  const [withdrawAccount, setWithdrawAccount] = useState<'ADDITIONAL_BALANCE' | 'INITIAL_DEPOSIT'>('ADDITIONAL_BALANCE');
  const [withdrawAmount, setWithdrawAmount] = useState<number>(5000);
  const [withdrawMethod, setWithdrawMethod] = useState<PaymentMethod>('BANK');
  const [withdrawReason, setWithdrawReason] = useState(
    isBn ? 'ব্যক্তিগত জরুরি প্রয়োজন' : 'Personal urgent requirement'
  );
  const [withdrawInstantApprove, setWithdrawInstantApprove] = useState<boolean>(true);

  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reload partner and breakdown
  const refreshPartnerData = (targetId = currentPartnerId) => {
    const updated = partnerService.getPartnerById(targetId);
    setPartner(updated ? { ...updated } : undefined);
    setRefreshNonce((n) => n + 1);
    void cloudSyncService.flushDirtyDomainsNow();
    if (onRefresh) onRefresh();
  };

  useEffect(() => {
    const handleSync = () => {
      const updated = partnerService.getPartnerById(currentPartnerId);
      setPartner(updated ? { ...updated } : undefined);
      setRefreshNonce((n) => n + 1);
    };
    window.addEventListener('bbl_receipts_updated', handleSync);
    window.addEventListener('bbl_partners_updated', handleSync);
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    return () => {
      window.removeEventListener('bbl_receipts_updated', handleSync);
      window.removeEventListener('bbl_partners_updated', handleSync);
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
    };
  }, [currentPartnerId]);

  const breakdown = useMemo(() => {
    return partnerFinancialService.getPartnerAccountBreakdown(currentPartnerId);
  }, [currentPartnerId, partner, refreshNonce]);

  const shareCalc = useMemo(() => {
    return partnerFinancialService.getPartnerShareCalculation(currentPartnerId);
  }, [currentPartnerId, partner, refreshNonce]);

  // Deterministic Account 1 vs Account 2 split matching PartnerFinancialService rules
  const { initialInvestments, additionalInvestments } = useMemo(() => {
    const approved = partnerService
      .getInvestmentsByPartner(currentPartnerId)
      .filter((i) => i.approvalStatus === 'APPROVED');

    const chronological = [...approved].sort(compareInvestmentsChronological);

    const target = breakdown.initialDepositTarget;
    let runningInit = 0;
    const initList: typeof approved = [];
    const addList: typeof approved = [];

    for (const inv of chronological) {
      const needed = Math.max(0, target - runningInit);
      const toInit = Math.min(inv.amount, needed);
      const toAdd = Math.max(0, inv.amount - toInit);
      runningInit += toInit;
      const enriched = {
        ...inv,
        allocatedToInitial: toInit,
        allocatedToAdditional: toAdd,
      };
      if (toInit > 0) initList.push(enriched);
      if (toAdd > 0) addList.push(enriched);
    }

    return {
      initialInvestments: initList.reverse(),
      additionalInvestments: addList.reverse(),
    };
  }, [currentPartnerId, partner, breakdown.initialDepositTarget, refreshNonce]);

  const withdrawals = useMemo(() => {
    return partnerService.getWithdrawalsByPartner(currentPartnerId);
  }, [currentPartnerId, partner, refreshNonce]);

  // Account 3: Monthly Contributions
  const monthlyContributions = useMemo(() => {
    return partnerFinancialService.getMonthlyContributions(currentPartnerId);
  }, [currentPartnerId, partner, refreshNonce]);

  const statementData = useMemo(() => {
    return partnerService.getPartnerFinancialStatement(
      currentPartnerId,
      stmtStartDate || undefined,
      stmtEndDate || undefined
    );
  }, [currentPartnerId, stmtStartDate, stmtEndDate, partner, refreshNonce]);

  const filteredStatementItems = useMemo(() => {
    const list =
      stmtCategory === 'ALL'
        ? statementData.items
        : statementData.items.filter((i) => i.category === stmtCategory);
    return list.slice().reverse();
  }, [statementData, stmtCategory]);

  if (!partner) {
    return (
      <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 text-center max-w-sm w-full space-y-3">
            <p className="text-sm font-bold text-slate-800">
              {isBn ? 'অংশীদার রেকর্ড পাওয়া যায়নি।' : 'Partner record not found.'}
            </p>
            <button onClick={onClose} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">
              {isBn ? 'বন্ধ করুন' : 'Close'}
            </button>
          </div>
        </div>
      </ModalPortal>
    );
  }

  // Handle Designation Change
  const handleSaveDesignation = (e: React.FormEvent) => {
    e.preventDefault();
    const res = partnerFinancialService.assignPartnerDesignation(
      partner.id,
      selectedDesignation,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      designationReason
    );

    if (res.success) {
      setShowDesignationModal(false);
      setActionMessage({ type: 'success', text: res.message });
      refreshPartnerData();
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  // Handle Withdrawal Request (with optional Instant Authority Approval)
  const handleWithdrawalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const avail =
      withdrawAccount === 'ADDITIONAL_BALANCE'
        ? breakdown.currentAdditionalBalance
        : breakdown.currentInitialDeposit;
    if (Number(withdrawAmount) <= 0) {
      setActionMessage({
        type: 'error',
        text: isBn ? 'উত্তোলনের পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Withdrawal amount must be greater than 0.',
      });
      return;
    }
    if (Number(withdrawAmount) > avail) {
      setActionMessage({
        type: 'error',
        text: isBn
          ? `নির্বাচিত হিসাবের উপলব্ধ ব্যালেন্স (${formatCurrency(avail, lang)})-এর বেশি উত্তোলন করা যাবে না।`
          : `Cannot withdraw more than the selected account's available balance (${formatCurrency(avail, lang)}).`,
      });
      return;
    }

    const res = partnerService.requestCapitalWithdrawal({
      partnerId: partner.id,
      amount: Number(withdrawAmount),
      reason: withdrawReason,
      paymentMethod: withdrawMethod,
    });

    if (!res.success || !res.record) {
      setActionMessage({ type: 'error', text: res.message });
      return;
    }

    if (withdrawInstantApprove) {
      const appRes = partnerService.approveCapitalWithdrawal(
        res.record.id,
        isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
        withdrawReason || (isBn ? 'অফিস প্রোফাইল মডাল থেকে তাৎক্ষণিক অনুমোদন' : 'Instant approval from office profile modal')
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
      setActionMessage({ type: appRes.success ? 'success' : 'error', text: appRes.message });
    } else {
      setActionMessage({ type: 'success', text: res.message });
    }

    setShowWithdrawModal(false);
    refreshPartnerData();
  };

  const handleStatusChange = (nextStatus: PartnerStatus) => {
    if (partner.status === nextStatus) return;
    const res = partnerService.updatePartnerStatus(
      partner.id,
      nextStatus,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    setActionMessage({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) refreshPartnerData();
  };

  const handleOpenProfitModal = () => {
    setProfitMode('ALLOCATE');
    setProfitAmount(0);
    setProfitReason(isBn ? 'ব্যবসায়িক মুনাফা বণ্টন' : 'Business Profit Distribution');
    setProfitDescription(isBn ? 'সমিতির ব্যবসায়িক লভ্যাংশ থেকে বরাদ্দ' : 'Allocated from society business profit');
    setProfitPayMethod('BANK');
    setProfitPayRef('');
    setShowProfitModal(true);
  };

  const handleProfitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (profitAmount <= 0) {
      setActionMessage({
        type: 'error',
        text: isBn ? 'টাকার পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Amount must be greater than 0.',
      });
      return;
    }
    if (profitMode === 'ALLOCATE') {
      const res = partnerService.allocatePartnerProfits({
        allocations: [{ partnerId: partner.id, amount: Number(profitAmount) }],
        period: profitPeriod.trim() || new Date().toISOString().slice(0, 7),
        reason: profitReason.trim() || (isBn ? 'ব্যবসায়িক মুনাফা বণ্টন' : 'Business Profit Distribution'),
        description: profitDescription.trim() || (isBn ? 'সরাসরি মুনাফা বরাদ্দ' : 'Direct profit allocation'),
        actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      });
      setActionMessage({ type: res.success ? 'success' : 'error', text: res.message });
      if (res.success) {
        setShowProfitModal(false);
        refreshPartnerData();
      }
    } else {
      const res = partnerService.recordProfitPayment({
        partnerId: partner.id,
        amount: Number(profitAmount),
        paymentMethod: profitPayMethod,
        transactionRef: profitPayRef.trim() || undefined,
        notes: profitDescription.trim() || (isBn ? 'মুনাফা পরিশোধ' : 'Profit payout'),
        actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      });
      setActionMessage({ type: res.success ? 'success' : 'error', text: res.message });
      if (res.success) {
        setShowProfitModal(false);
        refreshPartnerData();
        if (res.record?.receiptNumber && onViewReceipt) {
          const rcp = partnerFinancialService.getReceiptByNumber(res.record.receiptNumber, partner.id);
          if (rcp) onViewReceipt(rcp);
        }
      }
    }
  };

  const handleOpenChangeIdModal = () => {
    setNewPartnerIdInput(partner.id);
    setIdChangeReason('');
    setShowChangeIdModal(true);
  };

  const handleChangeIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartnerIdInput.trim()) return;
    const cleanNew = newPartnerIdInput.trim().toUpperCase();
    const res = partnerService.updatePartnerId(
      partner.id,
      cleanNew,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      idChangeReason.trim() || (isBn ? 'অফিস কর্তৃক পার্টনার আইডি সংশোধন' : 'Partner ID updated by office')
    );
    setActionMessage({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      setShowChangeIdModal(false);
      setCurrentPartnerId(cleanNew);
      refreshPartnerData(cleanNew);
    }
  };

  const handleOpenCredentialsModal = () => {
    setCredLoginUserId(partner.loginUserId || partner.id);
    setCredNewPassword('');
    setCredForceChange(Boolean(partner.forcePasswordChange));
    setShowCredentialsModal(true);
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (credSaving) return;
    setCredSaving(true);
    try {
      const res = await partnerService.adminUpdatePartnerCredentials({
        partnerId: partner.id,
        newLoginUserId: credLoginUserId.trim() || undefined,
        newPlainPassword: credNewPassword.trim() || undefined,
        forcePasswordChange: credForceChange,
        actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      });
      setActionMessage({
        type: res.success && res.cloudSynced !== false ? 'success' : 'error',
        text: res.message,
      });
      if (res.success) {
        setShowCredentialsModal(false);
        refreshPartnerData();
      }
    } finally {
      setCredSaving(false);
    }
  };

  const handleOpenDepositEdit = (invKey: string) => {
    const inv = partnerService.getInvestmentByIdOrReceipt(invKey);
    if (!inv) {
      setActionMessage({
        type: 'error',
        text: isBn ? 'সংশ্লিষ্ট ডিপোজিট রেকর্ড পাওয়া যায়নি।' : 'Matching deposit record not found.',
      });
      return;
    }
    setEditingDepositKey(inv.id);
    setEditDepAmount(inv.amount);
    setEditDepDate(inv.date);
    setEditDepMethod(inv.paymentMethod);
    setEditDepRef(inv.transactionReference || '');
    setEditDepPurpose(inv.purpose || (isBn ? 'অংশীদার মূলধন জমা' : 'Partner Capital Deposit'));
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
      actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
    });
    setActionMessage({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      setEditingDepositKey(null);
      refreshPartnerData();
    }
  };

  const handleReverseDeposit = () => {
    if (!editingDepositKey) return;
    const res = partnerFinancialService.reversePartnerDepositRecord(
      editingDepositKey,
      editDepReason.trim() || (isBn ? 'অ্যাডমিন কর্তৃক স্থায়ীভাবে ডিলিট' : 'Permanently deleted by Admin'),
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    setActionMessage({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      setEditingDepositKey(null);
      refreshPartnerData();
    }
  };

  const handleOpenEditModal = () => {
    setEditForm({
      partnerName: partner.partnerName,
      partnerNameEn: partner.partnerNameEn || '',
      designation: partner.designation,
      status: partner.status,
      fatherName: partner.fatherName || '',
      motherName: partner.motherName || '',
      nid: partner.nid || '',
      mobileNumber: partner.mobileNumber,
      email: partner.email || '',
      linkedGoogleEmail: partner.linkedGoogleEmail || '',
      address: partner.address || '',
      presentAddress: partner.presentAddress || partner.address || '',
      permanentAddress: partner.permanentAddress || partner.address || '',
      nominee: partner.nominee || '',
      nomineeFatherName: partner.nomineeFatherName || '',
      nomineeRelation: partner.nomineeRelation || '',
      nomineePhone: partner.nomineePhone || '',
      nomineeNid: partner.nomineeNid || '',
      bankName: partner.bankName || '',
      accountNumber: partner.accountNumber || '',
      bankBranch: partner.bankBranch || '',
      routingNumber: partner.routingNumber || '',
      bkashNumber: partner.bkashNumber || '',
      nagadNumber: partner.nagadNumber || '',
      joinedDate: partner.joinedDate || '2026-06-01',
    });
    setEditReason('');
    setEditError(null);
    setShowEditModal(true);
  };

  const handleSavePartnerEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editReason.trim()) {
      setEditError(
        isBn
          ? 'সংশোধনের দাপ্তরিক কারণ উল্লেখ করা বাধ্যতামূলক।'
          : 'Providing an official reason for modification is required.'
      );
      return;
    }
    const res = partnerService.updatePartnerDetails(
      partner.id,
      editForm,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      editReason.trim()
    );
    if (res.success) {
      setShowEditModal(false);
      setActionMessage({ type: 'success', text: res.message });
      refreshPartnerData();
    } else {
      setEditError(res.message);
    }
  };

  const handlePrint = () => {
    if (!partner) return;
    printIsolatedElement(printableContentRef.current, {
      orientation: 'portrait',
      documentTitle: `${partner.id}-${partner.partnerName}-Statement`,
    });
  };

  return (
    <ModalPortal>
      <div className={`fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn print:p-0 print:bg-white ${showFullReportModal || showAgreementModal ? 'print:hidden' : ''}`}>
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full p-3.5 sm:p-7 shadow-2xl border border-slate-200 space-y-4 sm:space-y-5 my-2 sm:my-6 max-h-[94dvh] overflow-y-auto print:max-h-none print:shadow-none print:border-none print:p-0">
        {/* Modal Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-blue-100 text-blue-800">
              {partner.id}
            </span>
            <button
              type="button"
              onClick={handleOpenChangeIdModal}
              className="px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold font-bengali cursor-pointer"
              title={isBn ? 'পার্টনার আইডি পরিবর্তন করুন' : 'Change Partner ID'}
            >
              {isBn ? 'আইডি বদলান' : 'Change ID'}
            </button>
            <span className="text-xs text-slate-500 font-mono">· {partner.partnerCode}</span>
            <select
              value={partner.status}
              onChange={(e) => handleStatusChange(e.target.value as PartnerStatus)}
              className={`px-2 py-0.5 rounded-full text-xs font-bold font-mono border cursor-pointer ${
                partner.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : partner.status === 'SUSPENDED'
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
            >
              <option value="ACTIVE">{isBn ? 'সক্রিয়' : 'ACTIVE'}</option>
              <option value="SUSPENDED">{isBn ? 'স্থগিত' : 'SUSPENDED'}</option>
              <option value="INACTIVE">{isBn ? 'নিষ্ক্রিয়' : 'INACTIVE'}</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenEditModal}
              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>{isBn ? 'তথ্য এডিট' : 'Edit Info'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCredentialsModal}
              className="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <Key className="w-3.5 h-3.5 text-amber-300" />
              <span>{isBn ? 'পাসওয়ার্ড' : 'Password'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAgreementModal(true)}
              className="px-2.5 py-1.5 bg-[#14532d] hover:bg-[#0f3f22] text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-200" />
              <span>{isBn ? 'অঙ্গীকারনামা' : 'Agreement'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFullReportModal(true)}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-300" />
              <span>{isBn ? 'রিপোর্ট' : 'Report'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDepositModal(true)}
              className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{isBn ? '+ ডিপোজিট' : '+ Deposit'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowWithdrawModal(true)}
              className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>{isBn ? 'উত্তোলন' : 'Withdraw'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenProfitModal}
              className="px-2.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors font-bengali"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{isBn ? 'মুনাফা' : 'Profit'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
              title={isBn ? 'স্টেটমেন্ট প্রিন্ট' : 'Print Statement'}
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Action Message */}
        {actionMessage && (
          <div
            className={`p-3 rounded-xl text-xs font-bengali font-bold flex items-center justify-between print:hidden ${
              actionMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            <span>{actionMessage.text}</span>
            <button onClick={() => setActionMessage(null)}>✕</button>
          </div>
        )}

        <div ref={printableContentRef} className="space-y-4 sm:space-y-5">
        {(() => {
          const branding = getActiveBranding();
          return (
            <div className="hidden print:block pb-3 border-b-2 border-slate-800">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    {isBn ? sanitizeSomitiName(branding.banglaName) : branding.englishName || 'BBL SOMITI'}
                  </h2>
                  <p className="text-[11px] text-slate-600">{normalizeSomitiAddress(branding.address)}</p>
                  <p className="text-xs font-extrabold text-blue-900 mt-1">
                    {isBn ? 'অংশীদার আর্থিক স্টেটমেন্ট ও বিবরণী' : 'Partner Financial Statement & Ledger'}
                  </p>
                </div>
                <div className="text-right text-[11px] font-mono text-slate-600">
                  <div>{partner.id}</div>
                  <div>{isBn ? 'তারিখ:' : 'Date:'} {new Date().toISOString().split('T')[0]}</div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* PARTNER IDENTITY PROFILE CARD */}
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-blue-900 to-indigo-900 text-white shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:shadow-none">
          <div className="flex items-center gap-3.5">
            {partner.photoUrl ? (
              <img
                src={partner.photoUrl}
                alt={partner.partnerName}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-white/20 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-white shrink-0">
                <User className="w-7 h-7" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base font-display">
                  {isBn ? partner.partnerName : partner.partnerNameEn || partner.partnerName}
                </h3>
                {isBn && partner.partnerNameEn && (
                  <span className="text-xs text-blue-200 font-sans hidden sm:inline">({partner.partnerNameEn})</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-blue-100/80 mt-1 font-mono">
                <span>{isBn ? 'মোবাইল' : 'Mobile'}: {partner.mobileNumber}</span>
                <span>· NID: {partner.nid || (isBn ? 'যাচাইকৃত' : 'Verified')}</span>
                <span>· {isBn ? 'যোগদান' : 'Joined'}: {partner.joinedDate}</span>
              </div>
              <div className="flex items-center gap-2 mt-1.5">
                <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold text-xs font-bengali border border-emerald-500/30">
                  {isBn ? 'পদবী' : 'Designation'}: {partner.designationTitle || partner.designation}
                </span>
                <button
                  onClick={() => setShowDesignationModal(true)}
                  className="text-xs text-blue-200 hover:text-white underline font-bengali cursor-pointer print:hidden"
                >
                  [{isBn ? 'পদবী পরিবর্তন' : 'Change Designation'}]
                </button>
              </div>
            </div>
          </div>

          <div className="text-right sm:border-l sm:border-white/10 sm:pl-4 space-y-1 shrink-0">
            <span className="text-xs text-blue-200 block">
              {isBn ? 'নিট ডিপোজিট / মূলধন (শেয়ারের ভিত্তি)' : 'Net Deposit / Capital (Share Basis)'}
            </span>
            <span className="text-xl font-black font-mono text-emerald-300 block">
              {formatCurrency(Math.max(0, breakdown.totalExternalDeposits - breakdown.totalWithdrawals), lang)}
            </span>
            <span className="text-xs text-blue-200/80 block">
              {isBn ? 'স্থিতি (চাঁদা বাদে)' : 'Net Balance'}: {formatCurrency(breakdown.currentTotalFinancialBalance, lang)}
              {' · '}
              {isBn ? 'প্রাথমিক' : 'Initial'}: {formatCurrency(breakdown.currentInitialDeposit, lang)} +{' '}
              {isBn ? 'অতিরিক্ত' : 'Additional'}: {formatCurrency(breakdown.currentAdditionalBalance, lang)}
            </span>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-amber-200 text-[11px] font-mono font-bold mt-1">
              <span>{isBn ? 'অটো শেয়ার' : 'Auto Share'}: {shareCalc.calculatedSharePercent.toFixed(2)}%</span>
              <span>· {isBn ? 'র‍্যাংক' : 'Rank'} #{shareCalc.rank}</span>
            </div>
          </div>
        </div>

        {/* 7 UNIFORM FINANCIAL SUMMARY CARDS (SECTION 6 REQUIREMENT) */}
        <PartnerSevenFinancialCards key={`${partner.id}-${refreshNonce}`} partnerId={partner.id} lang={lang} />

        {/* CALCULATION RULES CARD (Strict Verification) */}
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 font-bengali text-slate-700 print:hidden">
          <span className="font-bold text-slate-900 block text-xs uppercase tracking-wide">
            {isBn ? 'হিসাবরক্ষণ সূত্র ও নীতিমালা:' : 'Accounting Formula & Verification:'}
          </span>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs font-mono">
            <div className="p-2 bg-white rounded-xl border border-slate-200">
              <span className="text-slate-500 block">{isBn ? 'মোট বহিঃজমা =' : 'Total External Deposit ='}</span>
              <span className="font-bold text-slate-900">
                {isBn ? 'প্রাথমিক জমা + অতিরিক্ত বহিঃজমা' : 'Initial Deposit + Additional Deposits'}
              </span>
            </div>
            <div className="p-2 bg-white rounded-xl border border-slate-200">
              <span className="text-slate-500 block">{isBn ? 'অতিরিক্ত ব্যালেন্স =' : 'Additional Balance ='}</span>
              <span className="font-bold text-slate-900">
                {isBn ? 'অতিরিক্ত জমা - চাঁদা কর্তন - উত্তোলন' : 'Additional - Monthly Deductions - Withdrawals'}
              </span>
            </div>
            <div className="p-2 bg-white rounded-xl border border-slate-200">
              <span className="text-slate-500 block">{isBn ? 'মোট আর্থিক স্থিতি =' : 'Total Financial Balance ='}</span>
              <span className="font-bold text-slate-900">
                {isBn ? 'বর্তমান প্রাথমিক + অতিরিক্ত ব্যালেন্স' : 'Current Initial + Additional Balance'}
              </span>
            </div>
          </div>
        </div>

        {/* TABS: 3 SEPARATE ACCOUNTS & AUDIT */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl text-xs font-bold font-bengali print:hidden">
            <button
              onClick={() => setActiveTab('OVERVIEW')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'OVERVIEW' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isBn ? 'প্রোফাইল বিবরণ' : 'Profile Overview'}
            </button>
            <button
              onClick={() => setActiveTab('DOCUMENTS')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeTab === 'DOCUMENTS' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isBn ? 'কাগজপত্র ও নথি' : 'Documents & KYC'}</span>
            </button>
            <button
              onClick={() => setActiveTab('LEDGER')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeTab === 'LEDGER' ? 'bg-white text-indigo-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{isBn ? `সম্পূর্ণ লেজার (${statementData.items.length})` : `Full Ledger (${statementData.items.length})`}</span>
            </button>
            <button
              onClick={() => setActiveTab('ACCOUNT_1')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeTab === 'ACCOUNT_1' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{isBn ? `হিসাব ১: প্রাথমিক মূলধন (${initialInvestments.length})` : `Account 1: Initial Capital (${initialInvestments.length})`}</span>
            </button>
            <button
              onClick={() => setActiveTab('ACCOUNT_2')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeTab === 'ACCOUNT_2' ? 'bg-white text-purple-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{isBn ? `হিসাব ২: অতিরিক্ত ব্যালেন্স (${additionalInvestments.length})` : `Account 2: Additional Balance (${additionalInvestments.length})`}</span>
            </button>
            <button
              onClick={() => setActiveTab('ACCOUNT_3')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeTab === 'ACCOUNT_3' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{isBn ? `হিসাব ৩: মাসিক চাঁদা (${monthlyContributions.length})` : `Account 3: Monthly Contributions (${monthlyContributions.length})`}</span>
            </button>
            <button
              onClick={() => setActiveTab('DESIGNATION_AUDIT')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeTab === 'DESIGNATION_AUDIT' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{isBn ? `পদবী ইতিহাস (${partner.designationHistory?.length || 0})` : `Designation Log (${partner.designationHistory?.length || 0})`}</span>
            </button>
          </div>

          {/* TAB 0: OVERVIEW */}
          {activeTab === 'OVERVIEW' && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 font-bengali text-xs print:hidden">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h5 className="font-extrabold text-slate-900 text-sm">
                  {isBn ? 'পূর্ণাঙ্গ ব্যক্তিগত, ব্যাংক ও নমিনি তথ্য' : 'Complete Personal, Bank & Nominee Details'}
                </h5>
                <button
                  type="button"
                  onClick={handleOpenEditModal}
                  className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Edit className="w-3 h-3" />
                  <span>{isBn ? 'তথ্য আপডেট করুন' : 'Update Info'}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-slate-700">
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'পিতার নাম:' : "Father's Name:"}</span>
                  <span className="font-bold text-slate-900">{partner.fatherName || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'মাতার নাম:' : "Mother's Name:"}</span>
                  <span className="font-bold text-slate-900">{partner.motherName || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'NID নম্বর:' : 'NID Number:'}</span>
                  <span className="font-bold text-slate-900 font-mono">{partner.nid || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'বর্তমান ঠিকানা:' : 'Present Address:'}</span>
                  <span className="font-bold text-slate-900">{partner.presentAddress || partner.address || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'স্থায়ী ঠিকানা:' : 'Permanent Address:'}</span>
                  <span className="font-bold text-slate-900">{partner.permanentAddress || partner.address || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'ইমেইল / ডিজিটাল লগইন:' : 'Email / Digital Login:'}</span>
                  <span className="font-bold text-slate-900 font-mono">{partner.email || partner.linkedGoogleEmail || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'লগইন ইউজার আইডি ও অটো শেয়ার %:' : 'Login ID & Auto Share %:'}</span>
                  <span className="font-bold text-blue-700 font-mono">
                    {partner.loginUserId || '—'} · {shareCalc.calculatedSharePercent.toFixed(2)}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'ব্যাংক হিসাব ও শাখা:' : 'Bank Account & Branch:'}</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {partner.bankName || '—'} ({partner.accountNumber || '—'}) {partner.bankBranch ? `· ${partner.bankBranch}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'বিকাশ / নগদ:' : 'bKash / Nagad:'}</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {partner.bkashNumber || '—'} / {partner.nagadNumber || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'মনোনীত নমিনী:' : 'Designated Nominee:'}</span>
                  <span className="font-bold text-slate-900">
                    {partner.nominee || '—'} {partner.nomineeRelation ? `(${partner.nomineeRelation})` : ''} · {partner.nomineePhone || '—'} {partner.nomineeNid ? `· NID: ${partner.nomineeNid}` : ''}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 1B: FULL CHRONOLOGICAL LEDGER */}
          {activeTab === 'LEDGER' && (
            <div className="space-y-3 font-bengali">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs print:hidden">
                <div>
                  <span className="font-bold text-indigo-950 block">
                    {isBn ? 'তারিখভিত্তিক পূর্ণাঙ্গ আর্থিক স্টেটমেন্ট ও সংশোধন নিয়ন্ত্রণ' : 'Chronological Financial Statement & Adjustments'}
                  </span>
                  <span className="text-[11px] text-indigo-700">
                    {isBn
                      ? 'প্রতিটি জমার তারিখ, রসিদ, উত্তোলন, মুনাফা ও চলমান ব্যালেন্স এখানে দৃশ্যমান'
                      : 'Every deposit date, receipt, withdrawal, profit, and running balance is shown here'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={stmtStartDate}
                    onChange={(e) => setStmtStartDate(e.target.value)}
                    className="px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                  />
                  <span>—</span>
                  <input
                    type="date"
                    value={stmtEndDate}
                    onChange={(e) => setStmtEndDate(e.target.value)}
                    className="px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                  />
                  <select
                    value={stmtCategory}
                    onChange={(e) => setStmtCategory(e.target.value as 'ALL' | 'CAPITAL' | 'PROFIT')}
                    className="px-2 py-1 bg-white border border-slate-300 rounded-lg font-bold text-xs cursor-pointer"
                  >
                    <option value="ALL">{isBn ? 'সকল খাত' : 'All Categories'}</option>
                    <option value="CAPITAL">{isBn ? 'শুধু মূলধন' : 'Capital Only'}</option>
                    <option value="PROFIT">{isBn ? 'শুধু মুনাফা' : 'Profit Only'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[11px] text-emerald-700 block">{isBn ? 'মোট মূলধন জমা' : 'Total Capital Deposited'}</span>
                  <strong className="font-mono text-emerald-900">{formatCurrency(statementData.totalInvested, lang)}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                  <span className="text-[11px] text-rose-700 block">{isBn ? 'মূলধন উত্তোলন' : 'Capital Withdrawn'}</span>
                  <strong className="font-mono text-rose-900">{formatCurrency(statementData.totalCapitalReturned, lang)}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
                  <span className="text-[11px] text-teal-700 block">{isBn ? 'মুনাফা বরাদ্দ' : 'Profit Allocated'}</span>
                  <strong className="font-mono text-teal-900">{formatCurrency(statementData.totalProfitAllocated, lang)}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-[11px] text-indigo-700 block">{isBn ? 'মুনাফা পরিশোধ' : 'Profit Paid'}</span>
                  <strong className="font-mono text-indigo-900">{formatCurrency(statementData.totalProfitPaid, lang)}</strong>
                </div>
              </div>

              {filteredStatementItems.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-2.5">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2 px-2.5">{isBn ? 'বিবরণ' : 'Description'}</th>
                        <th className="py-2 px-2.5">{isBn ? 'রসিদ' : 'Receipt'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'জমা (+)' : 'Credit (+)'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'কর্তন (-)' : 'Debit (-)'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'চলমান মূলধন' : 'Running Capital'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'চলমান মুনাফা' : 'Running Profit'}</th>
                        <th className="py-2 px-2.5 text-center print:hidden">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {filteredStatementItems.map((item) => (
                        <tr key={`${item.type}-${item.id}`} className="hover:bg-slate-50/80">
                          <td className="py-2 px-2.5 whitespace-nowrap">{item.date}</td>
                          <td className="py-2 px-2.5 font-bengali">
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
                                ? isBn ? 'মূলধন উত্তোলন' : 'Capital Withdrawal'
                                : item.type === 'PROFIT_ALLOCATION'
                                ? isBn ? 'মুনাফা বরাদ্দ' : 'Profit Allocated'
                                : isBn ? 'মুনাফা পরিশোধ' : 'Profit Payout'}
                            </span>
                            {item.description}
                          </td>
                          <td className="py-2 px-2.5 font-bold text-blue-700">{item.receiptNo ? `#${item.receiptNo}` : item.reference}</td>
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
                          <td className="py-2 px-2.5 text-center font-bengali whitespace-nowrap print:hidden">
                            <div className="flex items-center justify-center gap-1">
                              {item.receiptNo && onViewReceipt && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const rcp = partnerFinancialService.getReceiptByNumber(item.receiptNo!, partner.id);
                                    if (rcp) onViewReceipt(rcp);
                                  }}
                                  className="px-2 py-0.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-bold cursor-pointer"
                                >
                                  {isBn ? 'রসিদ' : 'Receipt'}
                                </button>
                              )}
                              {item.type === 'CAPITAL_DEPOSIT' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenDepositEdit(item.receiptNo || item.id)}
                                  className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-[11px] font-bold cursor-pointer"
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
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {isBn ? 'কোনো লেনদেন পাওয়া যায়নি।' : 'No transactions found.'}
                </p>
              )}
            </div>
          )}

          {/* TAB 1: ACCOUNT 1 - INITIAL DEPOSIT LEDGER */}
          {activeTab === 'ACCOUNT_1' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs font-bengali flex items-center justify-between">
                <div>
                  <span className="font-bold text-blue-900 block">
                    {isBn ? 'হিসাব ১: প্রাথমিক মূলধন জমার খতিয়ান' : 'Account 1: Initial Capital Deposit Ledger'}
                  </span>
                  <span className="text-xs text-blue-700">
                    {isBn ? 'টার্গেট' : 'Target'}: {formatCurrency(breakdown.initialDepositTarget, lang)} ·{' '}
                    {isBn ? 'জমা' : 'Deposited'}: {formatCurrency(breakdown.currentInitialDeposit, lang)} ·{' '}
                    {isBn ? 'ঘাটতি' : 'Remaining'}: {formatCurrency(breakdown.remainingInitialDeposit, lang)}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold font-mono bg-blue-600 text-white">
                  {breakdown.initialDepositStatus === 'COMPLETED'
                    ? isBn ? 'সম্পূর্ণ' : 'COMPLETED'
                    : isBn ? 'চলমান' : breakdown.initialDepositStatus}
                </span>
              </div>

              {initialInvestments.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left text-xs font-sans">
                    <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'রসিদ নং' : 'Receipt No'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'বিবরণ / উদ্দেশ্য' : 'Description / Purpose'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'মাধ্যম' : 'Method'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'বরাদ্দকৃত জমা' : 'Allocated Deposit'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {initialInvestments.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 text-slate-600">{inv.date}</td>
                          <td className="py-2.5 px-3 font-bold text-blue-700">
                            {inv.noReceipt ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-medium font-bengali">
                                {isBn ? 'রসিদ নেই' : 'No Receipt'}
                              </span>
                            ) : onViewReceipt ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const stored = inv.generatedReceiptNumber
                                    ? partnerFinancialService.getReceiptByNumber(inv.generatedReceiptNumber, partner.id)
                                    : undefined;
                                  if (stored) {
                                    onViewReceipt(stored);
                                    return;
                                  }
                                  const chrono = initialInvestments.slice().reverse();
                                  const cIdx = chrono.findIndex((x) => x.id === inv.id);
                                  const prev =
                                    typeof inv.previousDeposit === 'number'
                                      ? inv.previousDeposit
                                      : cIdx >= 0
                                      ? chrono.slice(0, cIdx).reduce((s, x) => s + x.amount, 0)
                                      : 0;
                                  onViewReceipt({
                                    variant: 'PARTNER',
                                    receiptNumber: inv.generatedReceiptNumber || inv.id,
                                    transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
                                    memberId: partner.id,
                                    memberName: partner.partnerName,
                                    memberMobile: partner.mobileNumber,
                                    type: 'SAVINGS_DEPOSIT',
                                    amount: inv.amount,
                                    previousDeposit: prev,
                                    totalDepositAfter: inv.totalDepositAfter ?? (prev + inv.amount),
                                    paymentMethod: inv.paymentMethod,
                                    paymentDate: inv.date,
                                    paymentTime: undefined,
                                    transactionReference: inv.transactionReference || undefined,
                                    receivedBy: isBn ? 'BBL SOMITI ক্যাশিয়ার' : 'BBL SOMITI Cashier',
                                    postedStatus: 'POSTED',
                                    detailsNote: inv.allocationNote || inv.purpose || (isBn ? 'পার্টনার মূলধন জমা' : 'Partner Capital Deposit'),
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold cursor-pointer font-bengali"
                              >
                                <span className="font-mono">{inv.generatedReceiptNumber || inv.id}</span>
                                <span className="text-[10px]">({isBn ? 'রসিদ' : 'Receipt'})</span>
                              </button>
                            ) : (
                              inv.generatedReceiptNumber || inv.id
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-sans text-slate-800 font-bold">{inv.purpose}</td>
                          <td className="py-2.5 px-3 font-sans">{inv.paymentMethod}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                            {formatCurrency(inv.allocatedToInitial !== undefined ? inv.allocatedToInitial : inv.amount, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center font-bengali">
                  {isBn ? 'এখনো কোনো প্রাথমিক জমা পোস্ট করা হয়নি।' : 'No initial deposit posted yet.'}
                </p>
              )}
            </div>
          )}

          {/* TAB 2: ACCOUNT 2 - ADDITIONAL BALANCE LEDGER */}
          {activeTab === 'ACCOUNT_2' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-200 text-xs font-bengali flex items-center justify-between">
                <div>
                  <span className="font-bold text-purple-900 block">
                    {isBn ? 'হিসাব ২: অতিরিক্ত ব্যালেন্স খতিয়ান' : 'Account 2: Additional Balance Ledger'}
                  </span>
                  <span className="text-xs text-purple-700">
                    {isBn ? 'মোট অতিরিক্ত জমা' : 'Total Additional'}: {formatCurrency(breakdown.totalAdditionalDeposits, lang)} ·{' '}
                    {isBn ? 'চাঁদা কর্তন' : 'Monthly Deductions'}: -{formatCurrency(breakdown.totalMonthlyDeductions, lang)} ·{' '}
                    {isBn ? 'উত্তোলন' : 'Withdrawals'}: -{formatCurrency(breakdown.totalWithdrawals, lang)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs text-purple-600 block">
                    {isBn ? 'বর্তমান অবশিষ্ট' : 'Current Balance'}
                  </span>
                  <span className="text-sm font-black font-mono text-purple-900">
                    {formatCurrency(breakdown.currentAdditionalBalance, lang)}
                  </span>
                </div>
              </div>

              {additionalInvestments.length > 0 || withdrawals.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left text-xs font-sans">
                    <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'লেনদেন আইডি' : 'Transaction ID'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'বিবরণ' : 'Description'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'জমা (Cr)' : 'Credit (Cr)'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'কর্তন/উত্তোলন (Dr)' : 'Debit (Dr)'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {additionalInvestments.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 text-slate-600">{inv.date}</td>
                          <td className="py-2.5 px-3 font-bold text-blue-700">
                            {inv.noReceipt ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-medium font-bengali">
                                {isBn ? 'রসিদ নেই' : 'No Receipt'}
                              </span>
                            ) : onViewReceipt ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const stored = inv.generatedReceiptNumber
                                    ? partnerFinancialService.getReceiptByNumber(inv.generatedReceiptNumber, partner.id)
                                    : undefined;
                                  if (stored) {
                                    onViewReceipt(stored);
                                    return;
                                  }
                                  const prev = typeof inv.previousDeposit === 'number' ? inv.previousDeposit : 0;
                                  onViewReceipt({
                                    variant: 'PARTNER',
                                    receiptNumber: inv.generatedReceiptNumber || inv.id,
                                    transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
                                    memberId: partner.id,
                                    memberName: partner.partnerName,
                                    memberMobile: partner.mobileNumber,
                                    type: 'SAVINGS_DEPOSIT',
                                    amount: inv.amount,
                                    previousDeposit: prev,
                                    totalDepositAfter: inv.totalDepositAfter ?? (prev + inv.amount),
                                    paymentMethod: inv.paymentMethod,
                                    paymentDate: inv.date,
                                    transactionReference: inv.transactionReference || undefined,
                                    receivedBy: isBn ? 'BBL SOMITI ক্যাশিয়ার' : 'BBL SOMITI Cashier',
                                    postedStatus: 'POSTED',
                                    detailsNote: inv.allocationNote || inv.purpose || (isBn ? 'অতিরিক্ত মূলধন জমা' : 'Additional Capital Deposit'),
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold cursor-pointer font-bengali"
                              >
                                <span className="font-mono">{inv.generatedReceiptNumber || inv.id}</span>
                                <span className="text-[10px]">({isBn ? 'রসিদ' : 'Receipt'})</span>
                              </button>
                            ) : (
                              inv.generatedReceiptNumber || inv.id
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-sans text-slate-800">
                            {inv.allocationNote || (isBn ? 'অতিরিক্ত মূলধন বহিঃজমা' : 'Additional External Capital Deposit')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                            {formatCurrency(inv.allocatedToAdditional ?? 0, lang)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-400">—</td>
                        </tr>
                      ))}
                      {withdrawals.map((w) => (
                        <tr key={w.id} className="hover:bg-slate-50/70 bg-rose-50/30">
                          <td className="py-2.5 px-3 text-slate-600">{w.date}</td>
                          <td className="py-2.5 px-3 font-bold text-rose-700">
                            {w.generatedReceiptNumber && onViewReceipt ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const stored = partnerFinancialService.getReceiptByNumber(w.generatedReceiptNumber!, partner.id);
                                  if (stored) onViewReceipt(stored);
                                }}
                                className="hover:underline cursor-pointer"
                              >
                                {w.generatedReceiptNumber}
                              </button>
                            ) : (
                              w.generatedReceiptNumber || w.id
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-sans text-slate-800">{w.reason} ({w.status})</td>
                          <td className="py-2.5 px-3 text-right text-slate-400">—</td>
                          <td className="py-2.5 px-3 text-right font-bold text-rose-700">
                            {formatCurrency(w.requestedAmount, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center font-bengali">
                  {isBn ? 'এখনো কোনো অতিরিক্ত ব্যালেন্স লেনদেন হয়নি।' : 'No additional balance transactions yet.'}
                </p>
              )}
            </div>
          )}

          {/* TAB 3: ACCOUNT 3 - MONTHLY CONTRIBUTION SCHEDULE */}
          {activeTab === 'ACCOUNT_3' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs font-bengali flex items-center justify-between">
                <div>
                  <span className="font-bold text-emerald-900 block">
                    {isBn ? 'হিসাব ৩: মাসিক চাঁদা কিস্তি বিবরণী' : 'Account 3: Monthly Contribution Schedule'}
                  </span>
                  <span className="text-xs text-emerald-700">
                    {isBn ? 'মোট প্রদেয়' : 'Total Due'}: {formatCurrency(breakdown.totalMonthlyContributionsDue, lang)} ·{' '}
                    {isBn ? 'পরিশোধিত' : 'Paid'}: {formatCurrency(breakdown.totalMonthlyContributionsPaid, lang)} ·{' '}
                    {isBn ? 'বকেয়া' : 'Outstanding'}: {formatCurrency(breakdown.totalMonthlyContributionsOutstanding, lang)}
                  </span>
                </div>
                <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-full bg-emerald-700 text-white">
                  {isBn ? `বকেয়া কিস্তি: ${breakdown.unpaidMonthsCount}টি` : `Unpaid Months: ${breakdown.unpaidMonthsCount}`}
                </span>
              </div>

              {monthlyContributions.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left text-xs font-sans">
                    <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'মাস' : 'Month'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'প্রদেয় তারিখ' : 'Due Date'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'প্রদেয় পরিমাণ' : 'Target'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'বকেয়া' : 'Due'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'উৎস' : 'Source'}</th>
                        <th className="py-2.5 px-3 text-center">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {monthlyContributions.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-sans font-bold text-slate-800">
                            {partnerFinancialService.formatMonthKey(m.monthKey, lang)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">{m.dueDate}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-800">{formatCurrency(m.targetAmount, lang)}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatCurrency(m.paidAmount, lang)}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-rose-700">
                            {m.outstandingAmount > 0 ? formatCurrency(m.outstandingAmount, lang) : formatCurrency(0, lang)}
                          </td>
                          <td className="py-2.5 px-3 font-sans text-xs">
                            {m.paymentSource === 'ADDITIONAL_BALANCE'
                              ? isBn ? 'অতিরিক্ত ব্যালেন্স' : 'Additional Balance'
                              : m.paymentSource || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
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
                                ? isBn ? 'পরিশোধিত (ব্যালেন্স সমন্বয়)' : 'Paid (Balance Settled)'
                                : m.status === 'PARTIALLY_PAID'
                                ? isBn ? 'আংশিক' : 'Partial'
                                : isBn ? 'বকেয়া' : 'Unpaid'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center font-bengali">
                  {isBn ? 'এখনো কোনো মাসিক চাঁদার রেকর্ড তৈরি হয়নি।' : 'No monthly contribution records created yet.'}
                </p>
              )}
            </div>
          )}

          {/* TAB 3B: DOCUMENTS & KYC */}
          {activeTab === 'DOCUMENTS' && (
            <div className="print:hidden">
              <PartnerDocumentsPanel
                partner={partner}
                lang={lang}
                actorLabel={isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'}
                onUpdated={() => refreshPartnerData()}
                compact
              />
            </div>
          )}

          {/* TAB 4: DESIGNATION AUDIT */}
          {activeTab === 'DESIGNATION_AUDIT' && (
            <div className="space-y-3 font-bengali text-xs print:hidden">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-bold text-slate-900">
                  {isBn ? 'সাংগঠনিক পদবী পরিবর্তনের ইতিহাস' : 'Organizational Designation Change History'}
                </span>
                <button
                  onClick={() => setShowDesignationModal(true)}
                  className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'নতুন পদবী নির্ধারণ' : 'Assign New Designation'}
                </button>
              </div>

              {partner.designationHistory && partner.designationHistory.length > 0 ? (
                <div className="space-y-2">
                  {partner.designationHistory.map((dh) => (
                    <div key={dh.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500 line-through">{dh.oldDesignation}</span>
                          <span className="text-slate-400">→</span>
                          <span className="font-bold text-emerald-700">{dh.newDesignation}</span>
                        </div>
                        <span className="text-xs text-slate-400 font-mono mt-0.5 block">
                          {isBn ? 'তারিখ' : 'Date'}: {dh.changedAt.split('T')[0]} · {isBn ? 'পরিবর্তনকারী' : 'Updated By'}:{' '}
                          {sanitizeAuthorityLabel(dh.changedBy, lang)}
                        </span>
                        {dh.reason && <p className="text-xs text-slate-600 mt-0.5">{dh.reason}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {isBn ? 'পূর্বে কোনো পদবী পরিবর্তন করা হয়নি।' : 'No prior designation changes recorded.'}
                </p>
              )}
            </div>
          )}

          {/* When printing from Overview / Documents / Designation tabs, print clean chronological statement */}
          {(activeTab === 'OVERVIEW' || activeTab === 'DOCUMENTS' || activeTab === 'DESIGNATION_AUDIT') && (
            <div className="hidden print:block space-y-3 pt-2 font-bengali">
              <h4 className="font-bold text-sm text-slate-900">
                {isBn ? 'তারিখভিত্তিক আর্থিক লেনদেন স্টেটমেন্ট' : 'Chronological Financial Statement'}
              </h4>
              {filteredStatementItems.length > 0 ? (
                <div className="rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-2.5">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2 px-2.5">{isBn ? 'বিবরণ' : 'Description'}</th>
                        <th className="py-2 px-2.5">{isBn ? 'রসিদ' : 'Receipt'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'জমা (+)' : 'Credit (+)'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'কর্তন (-)' : 'Debit (-)'}</th>
                        <th className="py-2 px-2.5 text-right">{isBn ? 'চলমান মূলধন' : 'Running Capital'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {filteredStatementItems.map((item) => (
                        <tr key={`prt-${item.type}-${item.id}`}>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{item.date}</td>
                          <td className="py-1.5 px-2.5 font-bengali">{item.description}</td>
                          <td className="py-1.5 px-2.5">{item.receiptNo ? `#${item.receiptNo}` : item.reference}</td>
                          <td className="py-1.5 px-2.5 text-right font-bold text-emerald-700">
                            {item.credit > 0 ? `+${formatCurrency(item.credit, lang)}` : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold text-rose-700">
                            {item.debit > 0 ? `-${formatCurrency(item.debit, lang)}` : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold text-slate-900">
                            {formatCurrency(item.runningCapitalBalance, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500">{isBn ? 'কোনো লেনদেন পাওয়া যায়নি।' : 'No transactions found.'}</p>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Modal Footnote */}
        <div className="pt-3 border-t border-slate-100 text-right print:hidden">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer font-bengali"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
      </div>

      {/* Sub-Modal: Deposit Allocation */}
      {showDepositModal && (
        <DepositAllocationModal
          partner={partner}
          lang={lang}
          onClose={() => setShowDepositModal(false)}
          onSuccess={(rcp) => {
            setShowDepositModal(false);
            refreshPartnerData();
            if (onViewReceipt) onViewReceipt(rcp);
          }}
        />
      )}

      {/* Sub-Modal: Designation Assignment */}
      {showDesignationModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-2xl border border-slate-200 font-bengali text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-bold text-sm text-slate-900">
                {isBn ? 'পদবী নির্ধারণ / পরিবর্তন' : 'Assign / Change Designation'}
              </h4>
              <button onClick={() => setShowDesignationModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSaveDesignation} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'পদবী নির্বাচন করুন *' : 'Select Designation *'}
                </label>
                <select
                  value={selectedDesignation}
                  onChange={(e) => setSelectedDesignation(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  {designations.map((d) => (
                    <option key={d.id} value={d.titleBn}>
                      {isBn ? d.titleBn : (d.titleEn || d.titleBn)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'পরিবর্তনের কারণ / রেজুলেশন নোট:' : 'Change Reason / Resolution Note:'}
                </label>
                <input
                  type="text"
                  value={designationReason}
                  onChange={(e) => setDesignationReason(e.target.value)}
                  placeholder={isBn ? 'যেমন: বার্ষিক সাধারণ সভার সিদ্ধান্ত মোতাবেক' : 'e.g., As per annual general meeting resolution'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  required
                />
              </div>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'বিজ্ঞপ্তি: পদবী পরিবর্তন কোনো সিস্টেম পারমিশন পরিবর্তন করবে না।'
                  : 'Notice: Changing designation does not alter system access permissions.'}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDesignationModal(false)}
                  className="px-4 py-2 bg-slate-100 rounded-xl font-bold"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold"
                >
                  {isBn ? 'সংরক্ষণ করুন' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Withdrawal Request */}
      {showWithdrawModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-2xl border border-slate-200 font-bengali text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-bold text-sm text-slate-900">
                {isBn ? 'মূলধন উত্তোলন আবেদন' : 'Capital Withdrawal Request'}
              </h4>
              <button onClick={() => setShowWithdrawModal(false)}>✕</button>
            </div>
            <form onSubmit={handleWithdrawalSubmit} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'কোন হিসাব হতে উত্তোলন? *' : 'Withdraw From Which Account? *'}
                </label>
                <select
                  value={withdrawAccount}
                  onChange={(e) => setWithdrawAccount(e.target.value as any)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="ADDITIONAL_BALANCE">
                    {isBn
                      ? `হিসাব ২: অতিরিক্ত ব্যালেন্স (উপলব্ধ: ${formatCurrency(breakdown.currentAdditionalBalance, lang)})`
                      : `Account 2: Additional Balance (Available: ${formatCurrency(breakdown.currentAdditionalBalance, lang)})`}
                  </option>
                  <option value="INITIAL_DEPOSIT">
                    {isBn
                      ? `হিসাব ১: প্রাথমিক মূলধন (উপলব্ধ: ${formatCurrency(breakdown.currentInitialDeposit, lang)} - বিশেষ অনুমোদন সাপেক্ষ)`
                      : `Account 1: Initial Capital (Available: ${formatCurrency(breakdown.currentInitialDeposit, lang)} - Requires Special Approval)`}
                  </option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'পরিশোধ মাধ্যম' : 'Payment Method'}
                </label>
                <select
                  value={withdrawMethod}
                  onChange={(e) => setWithdrawMethod(e.target.value as PaymentMethod)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="BANK">{isBn ? 'ব্যাংক ট্রান্সফার' : 'Bank Transfer'}</option>
                  <option value="CASH">{isBn ? 'নগদ ক্যাশ' : 'Cash'}</option>
                  <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                  <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'উত্তোলনের পরিমাণ (টাকা) *' : 'Withdrawal Amount (BDT) *'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm font-bold"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'উত্তোলনের কারণ *' : 'Withdrawal Reason *'}
                </label>
                <input
                  type="text"
                  value={withdrawReason}
                  onChange={(e) => setWithdrawReason(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={withdrawInstantApprove}
                  onChange={(e) => setWithdrawInstantApprove(e.target.checked)}
                />
                <span className="font-bold text-emerald-900">
                  {isBn ? 'তাৎক্ষণিক অফিস অনুমোদনসহ লেজার আপডেট করুন' : 'Update ledger with instant office approval'}
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWithdrawModal(false)}
                  className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'উত্তোলন সম্পন্ন করুন' : 'Complete Withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Complete Partner Edit */}
      {showEditModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full p-4 sm:p-6 space-y-4 shadow-2xl border border-slate-200 max-h-[92dvh] overflow-y-auto font-bengali text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-black text-sm text-slate-900">
                {isBn
                  ? `পার্টনারের সকল তথ্য এডিট ও আপডেট (${partner.id})`
                  : `Edit & Update All Partner Info (${partner.id})`}
              </h4>
              <button type="button" onClick={() => setShowEditModal(false)} className="p-1 text-slate-400 hover:text-slate-700">✕</button>
            </div>
            {editError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">{editError}</div>
            )}
            <form onSubmit={handleSavePartnerEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name (Bengali) *'}</label>
                  <input type="text" required value={editForm.partnerName || ''} onChange={(e) => setEditForm({ ...editForm, partnerName: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পূর্ণ নাম (ইংরেজি)' : 'Full Name (English)'}</label>
                  <input type="text" value={editForm.partnerNameEn || ''} onChange={(e) => setEditForm({ ...editForm, partnerNameEn: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono uppercase" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পদবী' : 'Designation'}</label>
                  <input type="text" value={editForm.designation || ''} onChange={(e) => setEditForm({ ...editForm, designation: e.target.value as any })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'স্ট্যাটাস' : 'Status'}</label>
                  <select value={editForm.status || 'ACTIVE'} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold">
                    <option value="ACTIVE">{isBn ? 'সক্রিয়' : 'Active'}</option>
                    <option value="SUSPENDED">{isBn ? 'স্থগিত' : 'Suspended'}</option>
                    <option value="INACTIVE">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}</label>
                  <input type="tel" required value={editForm.mobileNumber || ''} onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'NID নম্বর' : 'NID Number'}</label>
                  <input type="text" value={editForm.nid || ''} onChange={(e) => setEditForm({ ...editForm, nid: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পিতার নাম' : 'Father Name'}</label>
                  <input type="text" value={editForm.fatherName || ''} onChange={(e) => setEditForm({ ...editForm, fatherName: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মাতার নাম' : 'Mother Name'}</label>
                  <input type="text" value={editForm.motherName || ''} onChange={(e) => setEditForm({ ...editForm, motherName: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'যোগদানের তারিখ' : 'Joining Date'}</label>
                  <input type="date" value={editForm.joinedDate || ''} onChange={(e) => setEditForm({ ...editForm, joinedDate: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'শেয়ার % (স্বয়ংক্রিয়)' : 'Share % (Auto)'}</label>
                  <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-xl font-mono font-bold text-indigo-900 flex items-center justify-between">
                    <span>{shareCalc.calculatedSharePercent.toFixed(2)}%</span>
                    <span className="text-[10px] font-bengali text-indigo-700">
                      {isBn ? 'মূলধন থেকে স্বয়ংক্রিয় হিসাব' : 'Auto-calculated from capital'}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ইমেইল' : 'Email'}</label>
                  <input type="email" value={editForm.email || ''} onChange={(e) => setEditForm({ ...editForm, email: e.target.value.trim().toLowerCase(), linkedGoogleEmail: e.target.value.trim().toLowerCase() })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বর্তমান ঠিকানা' : 'Present Address'}</label>
                  <input type="text" value={editForm.presentAddress ?? editForm.address ?? ''} onChange={(e) => setEditForm({ ...editForm, presentAddress: e.target.value, address: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}</label>
                  <input type="text" value={editForm.permanentAddress || ''} onChange={(e) => setEditForm({ ...editForm, permanentAddress: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংকের নাম' : 'Bank Name'}</label>
                  <input type="text" value={editForm.bankName || ''} onChange={(e) => setEditForm({ ...editForm, bankName: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংক একাউন্ট নং' : 'Bank Account No.'}</label>
                  <input type="text" value={editForm.accountNumber || ''} onChange={(e) => setEditForm({ ...editForm, accountNumber: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংক শাখা' : 'Bank Branch'}</label>
                  <input type="text" value={editForm.bankBranch || ''} onChange={(e) => setEditForm({ ...editForm, bankBranch: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রাউটিং নম্বর' : 'Routing Number'}</label>
                  <input type="text" value={editForm.routingNumber || ''} onChange={(e) => setEditForm({ ...editForm, routingNumber: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বিকাশ নম্বর' : 'bKash Number'}</label>
                  <input type="tel" value={editForm.bkashNumber || ''} onChange={(e) => setEditForm({ ...editForm, bkashNumber: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নগদ নম্বর' : 'Nagad Number'}</label>
                  <input type="tel" value={editForm.nagadNumber || ''} onChange={(e) => setEditForm({ ...editForm, nagadNumber: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির নাম' : 'Nominee Name'}</label>
                  <input type="text" value={editForm.nominee || ''} onChange={(e) => setEditForm({ ...editForm, nominee: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির পিতার নাম' : "Nominee's Father Name"}</label>
                  <input type="text" value={editForm.nomineeFatherName || ''} onChange={(e) => setEditForm({ ...editForm, nomineeFatherName: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির সাথে সম্পর্ক' : 'Nominee Relation'}</label>
                  <input type="text" value={editForm.nomineeRelation || ''} onChange={(e) => setEditForm({ ...editForm, nomineeRelation: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির মোবাইল' : 'Nominee Mobile'}</label>
                  <input type="tel" value={editForm.nomineePhone || ''} onChange={(e) => setEditForm({ ...editForm, nomineePhone: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নমিনির NID' : 'Nominee NID'}</label>
                  <input type="text" value={editForm.nomineeNid || ''} onChange={(e) => setEditForm({ ...editForm, nomineeNid: e.target.value })} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
              </div>
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                <label className="font-bold text-amber-900 block mb-1">{isBn ? 'সংশোধনের কারণ (বাধ্যতামূলক) *' : 'Reason for Update (Required) *'}</label>
                <input type="text" required value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder={isBn ? 'যেমন: পার্টনারের তথ্য হালনাগাদ ও ব্যাংক নং সংযোজন' : 'e.g., Updated partner details and bank account'} className="w-full p-2 bg-white border border-amber-300 rounded-xl" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowEditModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold">{isBn ? 'বাতিল' : 'Cancel'}</button>
                <button type="submit" className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold">{isBn ? 'আপডেট সংরক্ষণ করুন' : 'Save Update'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Colorful Banking Partner Report */}
      {showFullReportModal && (
        <PartnerBankingReportModal
          partnerId={partner.id}
          lang={lang}
          onClose={() => setShowFullReportModal(false)}
          onViewReceipt={
            onViewReceipt
              ? (rcpNo) => {
                  const found = partnerFinancialService.getReceiptByNumber(rcpNo, partner.id);
                  if (found) onViewReceipt(found);
                }
              : undefined
          }
        />
      )}

      {/* Sub-Modal: Profit Allocation & Payout */}
      {showProfitModal && (
        <div className="fixed inset-0 z-[95] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200 font-bengali text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="font-extrabold text-sm text-slate-900">
                {isBn ? `মুনাফা বরাদ্দ / পরিশোধ (${partner.partnerName})` : `Profit Allocation / Payout (${partner.partnerNameEn || partner.partnerName})`}
              </h4>
              <button type="button" onClick={() => setShowProfitModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">✕</button>
            </div>
            <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between">
              <span>{isBn ? 'বর্তমান প্রাপ্য মুনাফা:' : 'Current Profit Payable:'}</span>
              <strong className="font-mono text-sm text-teal-900">{formatCurrency(partner.currentProfitBalance || 0, lang)}</strong>
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl font-bold">
              <button type="button" onClick={() => setProfitMode('ALLOCATE')} className={`py-1.5 rounded-lg cursor-pointer ${profitMode === 'ALLOCATE' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'}`}>
                {isBn ? 'মুনাফা বরাদ্দ যোগ' : 'Allocate Profit'}
              </button>
              <button type="button" onClick={() => setProfitMode('PAYOUT')} className={`py-1.5 rounded-lg cursor-pointer ${profitMode === 'PAYOUT' ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'}`}>
                {isBn ? 'মুনাফা পরিশোধ' : 'Profit Payout'}
              </button>
            </div>
            <form onSubmit={handleProfitSubmit} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'টাকার পরিমাণ *' : 'Amount (BDT) *'}</label>
                <input type="number" min={1} required value={profitAmount || ''} onChange={(e) => setProfitAmount(Number(e.target.value))} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-sm" />
              </div>
              {profitMode === 'ALLOCATE' ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">{isBn ? 'সময়কাল' : 'Period'}</label>
                      <input type="text" value={profitPeriod} onChange={(e) => setProfitPeriod(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">{isBn ? 'কারণ / খাত' : 'Reason / Category'}</label>
                      <input type="text" value={profitReason} onChange={(e) => setProfitReason(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বিস্তারিত নোট' : 'Detailed Note'}</label>
                    <input type="text" value={profitDescription} onChange={(e) => setProfitDescription(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মাধ্যম' : 'Method'}</label>
                      <select value={profitPayMethod} onChange={(e) => setProfitPayMethod(e.target.value as PaymentMethod)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold">
                        <option value="BANK">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                        <option value="CASH">{isBn ? 'ক্যাশ' : 'Cash'}</option>
                        <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                        <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রেফারেন্স' : 'Reference'}</label>
                      <input type="text" value={profitPayRef} onChange={(e) => setProfitPayRef(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                    </div>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিশোধ নোট' : 'Payout Note'}</label>
                    <input type="text" value={profitDescription} onChange={(e) => setProfitDescription(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowProfitModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" className="px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold cursor-pointer">
                  {profitMode === 'ALLOCATE'
                    ? (isBn ? 'মুনাফা যোগ করুন' : 'Allocate Profit')
                    : (isBn ? 'মুনাফা পরিশোধ করুন' : 'Pay Out Profit')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Change Partner ID */}
      {showChangeIdModal && (
        <div className="fixed inset-0 z-[95] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200 font-bengali text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                <Hash className="w-4 h-4 text-blue-700" />
                <span>{isBn ? `পার্টনার আইডি সংশোধন (${partner.id})` : `Update Partner ID (${partner.id})`}</span>
              </h4>
              <button type="button" onClick={() => setShowChangeIdModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleChangeIdSubmit} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'নতুন পার্টনার আইডি *' : 'New Partner ID *'}</label>
                <input type="text" required value={newPartnerIdInput} onChange={(e) => setNewPartnerIdInput(e.target.value.toUpperCase())} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold uppercase" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পরিবর্তনের কারণ *' : 'Reason for Change *'}</label>
                <input type="text" required value={idChangeReason} onChange={(e) => setIdChangeReason(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowChangeIdModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer">
                  {isBn ? 'সংরক্ষণ করুন' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Credentials Management */}
      {showCredentialsModal && (
        <div className="fixed inset-0 z-[95] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200 font-bengali text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                <Key className="w-4 h-4 text-amber-600" />
                <span>
                  {isBn
                    ? `লগইন আইডি ও পাসওয়ার্ড নিয়ন্ত্রণ (${partner.partnerName})`
                    : `Login ID & Password Control (${partner.partnerNameEn || partner.partnerName})`}
                </span>
              </h4>
              <button type="button" onClick={() => setShowCredentialsModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleCredentialsSubmit} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পোর্টাল লগইন ইউজার আইডি' : 'Portal Login User ID'}</label>
                <input type="text" required value={credLoginUserId} onChange={(e) => setCredLoginUserId(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'নতুন পাসওয়ার্ড (পরিবর্তন না করলে খালি রাখুন)' : 'New Password (leave empty to keep unchanged)'}
                </label>
                <input type="text" minLength={6} value={credNewPassword} onChange={(e) => setCredNewPassword(e.target.value)} placeholder={isBn ? 'ন্যূনতম ৬ অক্ষর' : 'Minimum 6 characters'} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
              </div>
              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input type="checkbox" checked={credForceChange} onChange={(e) => setCredForceChange(e.target.checked)} />
                <span>{isBn ? 'পরবর্তী লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যতামূলক করুন' : 'Require password change on next login'}</span>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowCredentialsModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" disabled={credSaving} className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl font-bold cursor-pointer">
                  {credSaving ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : (isBn ? 'লগইন তথ্য সংরক্ষণ' : 'Save Login Details')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Deposit Correction / Reversal */}
      {editingDepositKey && (
        <div className="fixed inset-0 z-[95] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-2xl border border-slate-200 font-bengali text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="font-extrabold text-sm text-slate-900">
                {isBn ? 'মূলধন ডিপোজিট সংশোধন বা বাতিল করুন' : 'Edit or Reverse Capital Deposit'}
              </h4>
              <button type="button" onClick={() => setEditingDepositKey(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleSaveDepositEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'সংশোধিত পরিমাণ (৳) *' : 'Updated Amount (৳) *'}</label>
                  <input type="number" min={1} required value={editDepAmount} onChange={(e) => setEditDepAmount(Number(e.target.value))} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'জমার তারিখ *' : 'Deposit Date *'}</label>
                  <input type="date" required value={editDepDate} onChange={(e) => setEditDepDate(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মাধ্যম' : 'Method'}</label>
                  <select value={editDepMethod} onChange={(e) => setEditDepMethod(e.target.value as PaymentMethod)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold">
                    <option value="CASH">{isBn ? 'ক্যাশ' : 'Cash'}</option>
                    <option value="BANK">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                    <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                    <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রসিদ নম্বর' : 'Receipt No.'}</label>
                  <input type="text" value={editDepReceiptNo} onChange={(e) => setEditDepReceiptNo(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'রেফারেন্স' : 'Reference'}</label>
                  <input type="text" value={editDepRef} onChange={(e) => setEditDepRef(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বিবরণ / খাত' : 'Description / Category'}</label>
                  <input type="text" value={editDepPurpose} onChange={(e) => setEditDepPurpose(e.target.value)} className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl" />
                </div>
              </div>
              <div>
                <label className="font-bold text-amber-900 block mb-1">{isBn ? 'সংশোধন / বাতিলের কারণ *' : 'Reason for Edit / Reversal *'}</label>
                <input type="text" required value={editDepReason} onChange={(e) => setEditDepReason(e.target.value)} placeholder={isBn ? 'যেমন: ভুল অংক বা তারিখ সংশোধন' : 'e.g., Fixed incorrect amount or date'} className="w-full p-2 bg-amber-50 border border-amber-300 rounded-xl" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={handleReverseDeposit} className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold flex items-center gap-1 cursor-pointer">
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
      )}
    {showAgreementModal && (
      <PartnerAgreementPrintModal
        partner={partner}
        lang={lang}
        onClose={() => setShowAgreementModal(false)}
      />
    )}
    </div>
    </ModalPortal>
  );
};
