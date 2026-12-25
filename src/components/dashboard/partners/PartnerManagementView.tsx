import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  partnerService,
  PartnerPaymentRequest,
} from '../../../services/partnerService';
import {
  PartnerRecord,
  PartnerInvestmentRecord,
  PartnerCapitalWithdrawalRecord,
  PartnerProfitDistributionRecord,
  PartnerProfitAllocationRecord,
  PartnerProfitPaymentRecord,
  PartnerProfileUpdateRequest,
  PartnerSupportTicket,
  SocietyNotice,
  PartnerStatementItem,
  PartnerDocument,
  PartnerDesignation,
  PartnerStatus,
  PartnerVisibilityPermissions,
  DEFAULT_PARTNER_PERMISSIONS,
} from '../../../types/partner';
import { Language, Role, TransactionRecord } from '../../../types/dashboard';
import { formatCurrency, formatNumber } from '../../../utils/formatters';
import { printIsolatedElement } from '../../../utils/isolatedPrintUtils';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../../data/defaultSettings';
import { businessService } from '../../../services/businessService';
import { PaymentMethod } from '../../../types/member';
import { hashPassword } from '../../../services/memberService';
import { PartnerAdmissionDashboard } from './PartnerAdmissionDashboard';
import { PartnerApplicationFormModal } from '../../partner/PartnerApplicationFormModal';
import { partnerApplicationService } from '../../../services/partnerApplicationService';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { deduplicatePartnerList } from '../../../utils/partnerIdentityHelper';
import { cloudSyncService } from '../../../services/cloudSyncService';
import { PartnerFinancialSettingsView } from './PartnerFinancialSettingsView';
import { MonthlyContributionManagementView } from './MonthlyContributionManagementView';
import { PartnerProfileFinancialModal } from './PartnerProfileFinancialModal';
import { DepositAllocationModal } from './DepositAllocationModal';
import { PartnerSpreadsheetReconcileModal } from './PartnerSpreadsheetReconcileModal';
import { PartnerFinancialReportsView } from './PartnerFinancialReportsView';
import { PartnerDirectoryTab } from './tabs/PartnerDirectoryTab';
import { PartnerAccountDetailsTab } from './tabs/PartnerAccountDetailsTab';
import { PartnerFinancialOverviewTab } from './tabs/PartnerFinancialOverviewTab';
import { PartnerDesignationsTab } from './tabs/PartnerDesignationsTab';
import { PartnerPermissionsTab } from './tabs/PartnerPermissionsTab';
import { PartnerSecurityTab } from './tabs/PartnerSecurityTab';
import { PartnerAuditHistoryTab } from './tabs/PartnerAuditHistoryTab';
import { PartnerCertificateManagementView } from './PartnerCertificateManagementView';
import {
  Briefcase,
  Coins,
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  PlusCircle,
  Search,
  Filter,
  DollarSign,
  Printer,
  Calendar,
  Eye,
  HandCoins,
  ArrowUpRight,
  TrendingUp,
  FileSpreadsheet,
  Building2,
  PieChart,
  User,
  ShieldAlert,
  Edit,
  ArrowDownLeft,
  FileText,
  History,
  Check,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  ChevronRight,
  ArrowLeft,
  Shield,
  Lock,
  Unlock,
  X,
  Key,
  RotateCcw,
  MessageSquare,
  HelpCircle,
  SlidersHorizontal,
  UserCheck,
  Layers,
  BarChart3,
  Trophy,
} from 'lucide-react';
import { ModalPortal } from '../../common/ModalPortal';

interface PartnerManagementViewProps {
  lang: Language;
  onViewReceipt?: (receiptNo: string) => void;
  onAddTransaction?: (trx: TransactionRecord) => void;
  onNavigateToProfit?: () => void;
}

const MONTH_KEYS = [
  { key: '2026-06', labelBn: 'জুন ২৬', labelEn: 'Jun 26' },
  { key: '2026-07', labelBn: 'জুলাই ২৬', labelEn: 'Jul 26' },
  { key: '2026-08', labelBn: 'আগস্ট ২৬', labelEn: 'Aug 26' },
  { key: '2026-09', labelBn: 'সেপ্টেম্বর ২৬', labelEn: 'Sep 26' },
  { key: '2026-10', labelBn: 'অক্টোবর ২৬', labelEn: 'Oct 26' },
  { key: '2026-11', labelBn: 'নভেম্বর ২৬', labelEn: 'Nov 26' },
  { key: '2026-12', labelBn: 'ডিসেম্বর ২৬', labelEn: 'Dec 26' },
];

export const PartnerManagementView: React.FC<PartnerManagementViewProps> = ({
  lang,
  onViewReceipt,
  onAddTransaction,
  onNavigateToProfit,
}) => {
  const isBn = lang === 'bn';
  const [partners, setPartners] = useState<PartnerRecord[]>(() => partnerService.getAllPartners());
  const [investments, setInvestments] = useState<PartnerInvestmentRecord[]>(() => partnerService.getAllInvestments());
  const [withdrawals, setWithdrawals] = useState<PartnerCapitalWithdrawalRecord[]>(() => partnerService.getAllWithdrawals());
  const [distributions, setDistributions] = useState<PartnerProfitDistributionRecord[]>(() => partnerService.getAllDistributions());
  const [profitAllocations, setProfitAllocations] = useState<PartnerProfitAllocationRecord[]>(() => partnerService.getAllProfitAllocations());
  const [profitPayments, setProfitPayments] = useState<PartnerProfitPaymentRecord[]>(() => partnerService.getAllProfitPayments());
  const [paymentRequests, setPaymentRequests] = useState<PartnerPaymentRequest[]>(() => partnerService.getAllPartnerPaymentRequests());
  const [profileRequests, setProfileRequests] = useState<PartnerProfileUpdateRequest[]>(() => partnerService.getAllProfileUpdateRequests());
  const [supportTickets, setSupportTickets] = useState<PartnerSupportTicket[]>(() => partnerService.getAllSupportTickets());

  const [activeTab, setActiveTab] = useState<
    | 'directory'
    | 'admission'
    | 'details'
    | 'financials'
    | 'monthly_contributions'
    | 'certificates'
    | 'designations'
    | 'permissions'
    | 'security'
    | 'reports_audit'
  >('directory');

  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [applicationsCount, setApplicationsCount] = useState<number>(() => partnerApplicationService.getAllApplications().length);
  const [selectedAdmissionAppId, setSelectedAdmissionAppId] = useState<string | null>(null);

  const handleSelectPartnerFromDirectory = (
    partnerId: string,
    action?: 'details' | 'financials' | 'permissions' | 'security' | 'designations' | 'monthly_contributions' | 'certificates'
  ) => {
    setSelectedPartnerId(partnerId);
    if (action === 'details') setActiveTab('details');
    else if (action === 'financials') setActiveTab('financials');
    else if (action === 'monthly_contributions') setActiveTab('monthly_contributions');
    else if (action === 'certificates') setActiveTab('certificates');
    else if (action === 'permissions') setActiveTab('permissions');
    else if (action === 'security') setActiveTab('security');
    else if (action === 'designations') setActiveTab('designations');
    else setActiveTab('details');
  };
  const [profileFinancialPartnerId, setProfileFinancialPartnerId] = useState<string | null>(null);
  const [allocationTargetPartner, setAllocationTargetPartner] = useState<PartnerRecord | null>(null);

  const [toastFeedback, setToastFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const submittingRef = useRef<boolean>(false);
  const [showCleanSlateConfirmModal, setShowCleanSlateConfirmModal] = useState(false);
  const [showSpreadsheetReconcileModal, setShowSpreadsheetReconcileModal] = useState(false);
  const [reasonPromptModal, setReasonPromptModal] = useState<{
    title: string;
    placeholder: string;
    confirmLabel: string;
    onConfirm: (val: string) => void;
  } | null>(null);
  const [reasonPromptValue, setReasonPromptValue] = useState('');

  const showToastFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setToastFeedback({ type, text });
    setTimeout(() => setToastFeedback(null), 4000);
  };

  // Search and filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals
  const [showApplicationWizardModal, setShowApplicationWizardModal] = useState(false);
  const [showAddPartnerModal, setShowAddPartnerModal] = useState(false);
  const [showAddInvestmentModal, setShowAddInvestmentModal] = useState(false);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [showUpdateIdModal, setShowUpdateIdModal] = useState(false);
  const [showDistributionModal, setShowDistributionModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [showStatementModal, setShowStatementModal] = useState(false);
  const [statementPartner, setStatementPartner] = useState<PartnerRecord | null>(null);
  const statementPrintRef = useRef<HTMLDivElement | null>(null);

  const [permPartner, setPermPartner] = useState<PartnerRecord | null>(null);
  const [permDraft, setPermDraft] = useState<PartnerVisibilityPermissions>(DEFAULT_PARTNER_PERMISSIONS);
  const [permNote, setPermNote] = useState('');

  // Password reset state
  const [targetPartnerForPass, setTargetPartnerForPass] = useState<PartnerRecord | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('partner123');

  // ID update state
  const [targetPartnerForId, setTargetPartnerForId] = useState<PartnerRecord | null>(null);
  const [newPartnerIdInput, setNewPartnerIdInput] = useState('');
  const [idChangeReason, setIdChangeReason] = useState('');

  // Selected partner for direct action
  const [actionPartner, setActionPartner] = useState<PartnerRecord | null>(null);

  // Direct Investment Form State
  const [invAmount, setInvAmount] = useState<number>(50000);
  const [invDate, setInvDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [invMethod, setInvMethod] = useState<PaymentMethod>('BANK');
  const [invPurpose, setInvPurpose] = useState(isBn ? 'অতিরিক্ত মূলধন বিনিয়োগ' : 'Additional capital investment');
  const [invBusinessId, setInvBusinessId] = useState('MAIN_SOMITI');
  const [invTrxRef, setInvTrxRef] = useState('');

  // Direct Profit Payout State
  const [payoutAmount, setPayoutAmount] = useState<number>(5000);
  const [payoutMethod, setPayoutMethod] = useState<PaymentMethod>('BANK');
  const [payoutNote, setPayoutNote] = useState(
    isBn ? 'প্রাপ্য লভ্যাংশ ব্যাংক একাউন্টে ট্রান্সফার' : 'Payable dividend transferred to bank account'
  );

  // Profit Distribution Wizard Form State
  const [distPeriod, setDistPeriod] = useState(isBn ? 'জুলাই ২০২৬ - সেপ্টেম্বর ২০২৬' : 'July 2026 - September 2026');
  const [distStartDate, setDistStartDate] = useState('2026-07-01');
  const [distEndDate, setDistEndDate] = useState('2026-09-30');
  const [distBusinessId, setDistBusinessId] = useState('MAIN_SOMITI');
  const [distRevenue, setDistRevenue] = useState<number>(300000);
  const [distCostAndExpense, setDistCostAndExpense] = useState<number>(180000);
  const [distReservePercent, setDistReservePercent] = useState<number>(10);
  const [distPayoutMode, setDistPayoutMode] = useState<'PAYOUT_IMMEDIATE' | 'ALLOCATE_TO_BALANCE'>('ALLOCATE_TO_BALANCE');
  const [distPaymentMethod, setDistPaymentMethod] = useState<PaymentMethod>('BANK');

  // Custom Profit Allocation Suite State
  const [allocPeriod, setAllocPeriod] = useState(
    isBn ? '২০২৬ ৩য় প্রান্তিক (জুলাই-সেপ্টেম্বর)' : '2026 Q3 (Jul-Sep)'
  );
  const [allocReason, setAllocReason] = useState(
    isBn ? 'ব্যবসায়িক নিট মুনাফা অনুমোদন ও বরাদ্দ' : 'Net business profit approval & allocation'
  );
  const [allocDescription, setAllocDescription] = useState(
    isBn
      ? 'অনুমোদিত বাণিজ্যিক প্রকল্পসমূহ হতে সমিতি কর্তৃপক্ষ দ্বারা বরাদ্দকৃত লভ্যাংশ।'
      : 'Profit dividends allocated by Managing Authority from approved commercial projects.'
  );
  const [selectedPartnerAllocAmounts, setSelectedPartnerAllocAmounts] = useState<Record<string, number>>({});

  // Support Ticket Reply State
  const [replyTicketTarget, setReplyTicketTarget] = useState<PartnerSupportTicket | null>(null);
  const [ticketReplyText, setTicketReplyText] = useState('');

  // New Partner Registration Form State
  const [newPartnerForm, setNewPartnerForm] = useState<Partial<PartnerRecord>>({
    id: partnerService.generateNextPartnerId(),
    partnerName: '',
    partnerNameEn: '',
    designation: 'GENERAL_PARTNER',
    mobileNumber: '',
    email: '',
    linkedGoogleEmail: '',
    address: isBn ? 'পাংশা, রাজবাড়ী' : 'Pangsha, Rajbari',
    initialInvestmentAmount: 200000,
    agreedProfitSharePercent: 10,
    lossShareTerms: isBn
      ? 'চুক্তি অনুযায়ী মূলধনের আনুপাতিক হারে ব্যবসায়িক লোকসান সমন্বয়যোগ্য।'
      : 'Business losses adjustable proportionally to capital as per agreement.',
    bankName: isBn ? 'ইসলামী ব্যাংক বাংলাদেশ লিঃ' : 'Islami Bank Bangladesh Ltd.',
    accountNumber: '',
    bankBranch: isBn ? 'পাংশা শাখা' : 'Pangsha Branch',
    bkashNumber: '',
    nominee: '',
    nomineeRelation: isBn ? 'স্ত্রী' : 'Spouse',
    nomineePhone: '',
    loginUserId: '',
  });
  const [newPartnerInitialPassword, setNewPartnerInitialPassword] = useState('');
  const [partnerRegNotice, setPartnerRegNotice] = useState<string | null>(null);

  const refreshAll = () => {
    const allInvs = partnerService.getAllInvestments();
    setPartners(deduplicatePartnerList(partnerService.getAllPartners(), allInvs).partners);
    setInvestments(allInvs);
    setWithdrawals(partnerService.getAllWithdrawals());
    setDistributions(partnerService.getAllDistributions());
    setProfitAllocations(partnerService.getAllProfitAllocations());
    setProfitPayments(partnerService.getAllProfitPayments());
    setPaymentRequests(partnerService.getAllPartnerPaymentRequests());
    setProfileRequests(partnerService.getAllProfileUpdateRequests());
    setSupportTickets(partnerService.getAllSupportTickets());
    setApplicationsCount(partnerApplicationService.getAllApplications().length);
  };

  useEffect(() => {
    refreshAll();
    const handleRefresh = () => {
      refreshAll();
    };
    window.addEventListener('bbl_partners_wiped', handleRefresh);
    window.addEventListener('bbl_partners_updated', handleRefresh);
    window.addEventListener('bbl_partner_applications_updated', handleRefresh);
    window.addEventListener('bbl_receipts_updated', handleRefresh);
    window.addEventListener('bbl_cloud_sync_updated', handleRefresh);
    return () => {
      window.removeEventListener('bbl_partners_wiped', handleRefresh);
      window.removeEventListener('bbl_partners_updated', handleRefresh);
      window.removeEventListener('bbl_partner_applications_updated', handleRefresh);
      window.removeEventListener('bbl_receipts_updated', handleRefresh);
      window.removeEventListener('bbl_cloud_sync_updated', handleRefresh);
    };
  }, []);

  // Aggregated KPIs (aligned 1:1 with authoritative partnerFinancialService dashboard stats)
  const partnerDashStats = useMemo(
    () => partnerFinancialService.getDashboardStatistics(),
    [partners, investments, withdrawals]
  );
  const totalPartners = partners.length;
  const activePartners = partners.filter((p) => p.status === 'ACTIVE').length;
  const totalInvestment = partnerDashStats.totalActualDeposits;
  const totalCapitalReturned = partnerDashStats.totalApprovedWithdrawals;
  const currentPartnerCapital = Math.max(0, totalInvestment - totalCapitalReturned);

  const totalAllocatedProfit = profitAllocations
    .filter((a) => a.status === 'POSTED')
    .reduce((sum, a) => sum + a.allocatedAmount, 0);
  const totalProfitPaid = profitPayments
    .filter((p) => p.status === 'POSTED')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalRemainingPayable = Math.max(0, totalAllocatedProfit - totalProfitPaid);

  const filteredPartners = useMemo(() => {
    return partners.filter((p) => {
      const matchSearch =
        p.partnerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.partnerNameEn && p.partnerNameEn.toLowerCase().includes(searchTerm.toLowerCase())) ||
        p.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.partnerCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.mobileNumber.includes(searchTerm);

      if (!matchSearch) return false;
      if (statusFilter === 'ALL') return true;
      return p.status === statusFilter;
    });
  }, [partners, searchTerm, statusFilter]);

  const selectedPartner = useMemo(() => {
    return partners.find((p) => p.id === selectedPartnerId);
  }, [partners, selectedPartnerId]);

  // ID Update Handler
  const handleUpdateIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPartnerForId || !newPartnerIdInput.trim()) return;

    const res = partnerService.updatePartnerId(
      targetPartnerForId.id,
      newPartnerIdInput,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      idChangeReason || (isBn ? 'অফিস কর্তৃক আইডি সংশোধন' : 'ID updated by authority')
    );

    if (res.success) {
      void cloudSyncService.flushDirtyDomainsNow();
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowUpdateIdModal(false);
      if (selectedPartnerId === targetPartnerForId.id) {
        setSelectedPartnerId(newPartnerIdInput.trim().toUpperCase());
      }
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  // Password Reset Handler
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPartnerForPass) return;

    const res = await partnerService.adminResetPartnerPassword(
      targetPartnerForPass.id,
      newResetPassword,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );

    showToastFeedback(res.message, !res.success || res.cloudSynced === false ? 'error' : 'success');
    if (res.success) {
      refreshAll();
      setShowResetPasswordModal(false);
      setNewResetPassword('partner123');
    }
  };

  const handleCleanSlateReset = () => {
    setShowCleanSlateConfirmModal(true);
  };

  const confirmCleanSlateReset = () => {
    setShowCleanSlateConfirmModal(false);
    partnerApplicationService.clearAllApplications();
    const res = partnerService.resetAllPartnersCleanSlate();
    setSelectedPartnerId(null);
    refreshAll();
    showToastFeedback(res.message, 'success');
  };

  // Designation Change Handler
  const handleDesignationChange = (partnerId: string, desig: PartnerDesignation) => {
    const res = partnerService.updatePartnerDesignation(
      partnerId,
      desig,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    showToastFeedback(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      refreshAll();
    }
  };

  // Status Change Handler
  const handleStatusChange = (partnerId: string, status: PartnerStatus) => {
    const res = partnerService.updatePartnerStatus(
      partnerId,
      status,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    showToastFeedback(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      refreshAll();
    }
  };

  // Direct Investment Submission (Cascading Auto-Allocation)
  const handleAddInvestmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || !actionPartner || invAmount <= 0) return;
    submittingRef.current = true;
    try {
      const res = partnerFinancialService.allocateAndRecordDeposit({
        partnerId: actionPartner.id,
        amount: invAmount,
        paymentMethod: invMethod,
        depositDate: invDate,
        transactionReference: invTrxRef.trim() || undefined,
        purpose: invPurpose || (isBn ? 'অংশীদার মূলধন ও তহবিল জমা' : 'Partner capital and fund deposit'),
        actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
        notes: isBn
          ? 'অংশীদার মডিউল থেকে অফিস কর্তৃক বিনিয়োগ ও অটো-বণ্টন রেকর্ড।'
          : 'Investment & auto-allocation recorded by Managing Authority.',
      });

      if (res.success) {
        showToastFeedback(res.message, 'success');
        if (res.transaction && onAddTransaction) {
          onAddTransaction(res.transaction);
        }
        if (res.result?.receiptNumber && onViewReceipt) {
          onViewReceipt(res.result.receiptNumber);
        }
        refreshAll();
        setShowAddInvestmentModal(false);
        setInvAmount(50000);
        setInvTrxRef('');
      } else {
        showToastFeedback(res.message, 'error');
      }
    } finally {
      submittingRef.current = false;
    }
  };

  // Direct Profit Payout Handler
  const handleProfitPayoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || !actionPartner || payoutAmount <= 0) return;
    submittingRef.current = true;
    try {
      const res = partnerService.recordProfitPayment({
        partnerId: actionPartner.id,
        amount: payoutAmount,
        paymentMethod: payoutMethod,
        notes: payoutNote,
        actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      });

      if (res.success) {
        showToastFeedback(res.message, 'success');
        if (res.record?.receiptNumber && onViewReceipt) {
          onViewReceipt(res.record.receiptNumber);
        }
        refreshAll();
        setShowPayoutModal(false);
      } else {
        showToastFeedback(res.message, 'error');
      }
    } finally {
      submittingRef.current = false;
    }
  };

  // Batch Profit Allocation Handler
  const handleBatchProfitAllocation = (e: React.FormEvent) => {
    e.preventDefault();
    const allocationsToPost = Object.entries(selectedPartnerAllocAmounts)
      .filter(([_, amt]) => amt > 0)
      .map(([partnerId, amount]) => ({ partnerId, amount }));

    if (allocationsToPost.length === 0) {
      showToastFeedback(
        isBn ? 'কমপক্ষে একজন পার্টনারের জন্য মুনাফার পরিমাণ লিখুন।' : 'Enter a profit amount for at least one partner.',
        'error'
      );
      return;
    }

    const res = partnerService.allocatePartnerProfits({
      allocations: allocationsToPost,
      period: allocPeriod,
      reason: allocReason,
      description: allocDescription,
      actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
    });

    showToastFeedback(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      refreshAll();
      setSelectedPartnerAllocAmounts({});
    }
  };

  // Reversal of Profit Allocation
  const handleReverseAllocation = (allocationId: string) => {
    setReasonPromptValue('');
    setReasonPromptModal({
      title: isBn ? 'মুনাফা বণ্টন রিভার্স / বাতিল করুন' : 'Reverse / Cancel Profit Allocation',
      placeholder: isBn ? 'রিভার্স বা বাতিলের কারণ লিখুন...' : 'Enter reason for reversal...',
      confirmLabel: isBn ? 'রিভার্স নিশ্চিত করুন' : 'Confirm Reversal',
      onConfirm: (reason) => {
        const res = partnerService.reverseProfitAllocation(
          allocationId,
          reason.trim() || (isBn ? 'দাপ্তরিক রিভার্স' : 'Official reversal'),
          isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
        );
        showToastFeedback(res.message, res.success ? 'success' : 'error');
        if (res.success) {
          refreshAll();
        }
      },
    });
  };

  // Reversal of Profit Payment
  const handleReversePayment = (paymentId: string) => {
    setReasonPromptValue('');
    setReasonPromptModal({
      title: isBn ? 'মুনাফা পেমেন্ট রিভার্স করুন' : 'Reverse Profit Payment',
      placeholder: isBn ? 'পেমেন্ট রিভার্স করার কারণ লিখুন...' : 'Enter reason for payment reversal...',
      confirmLabel: isBn ? 'রিভার্স নিশ্চিত করুন' : 'Confirm Reversal',
      onConfirm: (reason) => {
        const res = partnerService.reverseProfitPayment(
          paymentId,
          reason.trim() || (isBn ? 'দাপ্তরিক রিভার্স' : 'Official reversal'),
          isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
        );
        showToastFeedback(res.message, res.success ? 'success' : 'error');
        if (res.success) {
          refreshAll();
        }
      },
    });
  };

  // Review Profile Update Request
  const handleReviewProfileRequest = (reqId: string, status: 'APPROVED' | 'REJECTED') => {
    setReasonPromptValue(status === 'APPROVED' ? (isBn ? 'তথ্য যাচাই ও অনুমোদন সম্পন্ন' : 'Verified and approved') : '');
    setReasonPromptModal({
      title:
        status === 'APPROVED'
          ? (isBn ? 'প্রোফাইল সংশোধন অনুমোদন নোট' : 'Profile Update Approval Note')
          : (isBn ? 'প্রোফাইল আবেদন বাতিলের কারণ' : 'Reason for Rejecting Profile Request'),
      placeholder:
        status === 'APPROVED'
          ? (isBn ? 'অনুমোদন নোট লিখুন...' : 'Enter approval note...')
          : (isBn ? 'বাতিলের কারণ লিখুন...' : 'Enter rejection reason...'),
      confirmLabel: status === 'APPROVED' ? (isBn ? 'অনুমোদন করুন' : 'Approve') : (isBn ? 'বাতিল করুন' : 'Reject'),
      onConfirm: (note) => {
        const res = partnerService.reviewProfileUpdateRequest(
          reqId,
          status,
          note.trim() || (status === 'APPROVED' ? (isBn ? 'অনুমোদিত' : 'Approved') : (isBn ? 'বাতিলকৃত' : 'Rejected')),
          isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
        );
        showToastFeedback(res.message, res.success ? 'success' : 'error');
        if (res.success) {
          refreshAll();
        }
      },
    });
  };

  // Reply Support Ticket
  const handleReplyTicketSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTicketTarget || !ticketReplyText.trim()) return;

    const res = partnerService.replySupportTicket(
      replyTicketTarget.id,
      ticketReplyText,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    showToastFeedback(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      refreshAll();
      setReplyTicketTarget(null);
      setTicketReplyText('');
    }
  };

  const handleOpenPermissions = (p: PartnerRecord) => {
    setPermPartner(p);
    setPermDraft(p.permissions || { ...DEFAULT_PARTNER_PERMISSIONS });
    setPermNote('');
    setShowPermissionsModal(true);
  };

  const handleSavePermissions = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permPartner) return;
    const res = partnerService.updatePartnerPermissions(
      permPartner.id,
      permDraft,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      permNote || (isBn ? 'সমিতি কর্তৃপক্ষ কর্তৃক পার্টনার ভিউ পারমিশন আপডেট' : 'Partner view permissions updated by Managing Authority')
    );
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowPermissionsModal(false);
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleRegisterPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartnerForm.partnerName || !newPartnerForm.mobileNumber) {
      return;
    }

    const nidClean = (newPartnerForm.nid || '').trim();
    if (nidClean) {
      const nidDup = partnerApplicationService.checkNidDuplicate(nidClean);
      if (nidDup.isDuplicate) {
        showToastFeedback(
          nidDup.message ||
            (isBn
              ? `এই NID নম্বর (${nidClean}) দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট বা আবেদন রয়েছে!`
              : `An account or application with NID (${nidClean}) already exists!`),
          'error'
        );
        return;
      }
    }

    const pId = newPartnerForm.id ? newPartnerForm.id.trim().toUpperCase() : partnerService.generateNextPartnerId();
    if (!pId || pId.length < 3 || /\s/.test(pId)) {
      showToastFeedback(
        isBn
          ? 'পার্টনার আইডি কমপক্ষে ৩ অক্ষরের হতে হবে এবং কোনো স্পেস থাকা যাবে না।'
          : 'Partner ID must be at least 3 characters with no spaces.',
        'error'
      );
      return;
    }
    const existingIdMatch = partnerService.getAllPartners().some(
      (p) =>
        p.id.toUpperCase() === pId ||
        (p.previousIds || []).some((log) => String(log?.oldId || '').toUpperCase() === pId)
    );
    if (existingIdMatch) {
      showToastFeedback(
        isBn
          ? `পার্টনার আইডি "${pId}" ইতিমধ্যেই সিস্টেমে বিদ্যমান। অনুগ্রহ করে ভিন্ন আইডি ব্যবহার করুন।`
          : `Partner ID "${pId}" already exists. Please use a different ID.`,
        'error'
      );
      return;
    }

    const { findMatchingExistingPartner } = await import('../../../utils/partnerIdentityHelper');
    const existingPersonDup = findMatchingExistingPartner(partnerService.getAllPartners(), {
      partnerName: newPartnerForm.partnerName,
      mobileNumber: newPartnerForm.mobileNumber,
      nid: nidClean,
    });
    if (existingPersonDup) {
      showToastFeedback(
        isBn
          ? `এই অংশীদার (${existingPersonDup.partnerName} - ${existingPersonDup.id}) ইতিমধ্যেই সিস্টেমে নিবন্ধিত রয়েছেন! ডুপ্লিকেট পার্টনার যোগ করা যাবে না।`
          : `Partner (${existingPersonDup.partnerName} - ${existingPersonDup.id}) is already registered! Duplicate partners are not allowed.`,
        'error'
      );
      return;
    }

    const code = partnerService.generateNextPartnerCode();
    const initAmt = Math.max(0, Number(newPartnerForm.initialInvestmentAmount) || 0);
    const customPass = newPartnerInitialPassword.trim();
    const defaultInitPass = customPass || newPartnerForm.mobileNumber.slice(-6).padStart(6, '0');
    const hashedInitPass = await hashPassword(defaultInitPass);
    const chosenLoginId = (newPartnerForm.loginUserId || '').trim() || newPartnerForm.mobileNumber.trim();
    if (!partnerService.isLoginUserIdAvailable(chosenLoginId)) {
      showToastFeedback(
        isBn
          ? `লগইন ইউজার আইডি "${chosenLoginId}" ইতিমধ্যে ব্যবহৃত হয়েছে। অনুগ্রহ করে ভিন্ন ইউজার আইডি দিন।`
          : `Login User ID "${chosenLoginId}" is already taken. Please choose another.`,
        'error'
      );
      return;
    }
    const emailInput = (newPartnerForm.email || '').trim().toLowerCase();
    const googleEmailInput = (newPartnerForm.linkedGoogleEmail || '').trim().toLowerCase();

    const newPartner: PartnerRecord = {
      id: pId,
      previousIds: [],
      partnerCode: code,
      partnerName: newPartnerForm.partnerName,
      partnerNameEn: newPartnerForm.partnerNameEn || newPartnerForm.partnerName,
      designation: (newPartnerForm.designation as PartnerDesignation) || 'GENERAL_PARTNER',
      mobileNumber: newPartnerForm.mobileNumber,
      nid: newPartnerForm.nid || '',
      email: emailInput || googleEmailInput || `${pId.toLowerCase()}@somiti.org`,
      linkedGoogleEmail: googleEmailInput || (emailInput && !emailInput.endsWith('@somiti.org') ? emailInput : ''),
      address: newPartnerForm.address || (isBn ? 'পাংশা, রাজবাড়ী' : 'Pangsha, Rajbari'),
      status: 'ACTIVE',
      joinedDate: newPartnerForm.joinedDate || '2026-06-01',
      initialInvestmentAmount: initAmt,
      sharePercent: 0, // Auto-calculated strictly from actual deposited capital
      agreedProfitSharePercent: 0,
      equityCapital: 0, // Credited atomically via allocateAndRecordDeposit below
      totalAdditionalInvestment: 0,
      totalCapitalReturned: 0,
      totalProfitEarned: 0,
      totalProfitWithdrawn: 0,
      currentProfitBalance: 0,
      lossShareTerms: newPartnerForm.lossShareTerms,
      loginUserId: chosenLoginId,
      passwordHash: hashedInitPass,
      forcePasswordChange: true,
      hasLoginAccount: true,
      bankName: newPartnerForm.bankName || (isBn ? 'ইসলামী ব্যাংক বাংলাদেশ লিঃ' : 'Islami Bank Bangladesh Ltd.'),
      accountNumber: newPartnerForm.accountNumber || '',
      bankBranch: newPartnerForm.bankBranch || (isBn ? 'পাংশা শাখা' : 'Pangsha Branch'),
      bkashNumber: newPartnerForm.bkashNumber || newPartnerForm.mobileNumber,
      nominee: newPartnerForm.nominee || '',
      nomineeRelation: newPartnerForm.nomineeRelation || (isBn ? 'স্ত্রী' : 'Spouse'),
      nomineePhone: newPartnerForm.nomineePhone || '',
      documents: [],
      initialDepositAmount: 10000,
      initialDepositStatus: initAmt >= 10000 ? 'PAID' : 'DUE',
      monthlyDepositAmount: 2500,
      monthlyDeposits: {},
      agentFloatBalance: 0,
      lastTransactionDate: newPartnerForm.joinedDate || new Date().toISOString().split('T')[0],
    };

    const prov = await cloudSyncService.provisionPartnerPortalCredentials(newPartner, defaultInitPass);
    newPartner.portalAuthEmail = prov.portalAuthEmail;
    if (prov.cloudSynced && prov.portalUid) {
      newPartner.portalUid = prov.portalUid;
    }

    partnerService.savePartner(newPartner);
    if (initAmt > 0) {
      partnerFinancialService.allocateAndRecordDeposit({
        partnerId: pId,
        amount: initAmt,
        paymentMethod: 'BANK',
        depositDate: newPartner.joinedDate,
        purpose: isBn ? 'প্রারম্ভিক মূলধন বিনিয়োগ' : 'Initial Capital Investment',
        actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      });
    } else {
      partnerFinancialService.calculateAutomaticSharePercentages(
        'NEW_PARTNER',
        isBn
          ? `নতুন অংশীদার ${newPartner.partnerName} (${pId}) নিবন্ধন`
          : `New partner ${newPartner.partnerNameEn || newPartner.partnerName} (${pId}) registered`
      );
    }
    void cloudSyncService.flushDirtyDomainsNow();

    refreshAll();
    setNewPartnerInitialPassword('');
    setShowAddPartnerModal(false);
    setPartnerRegNotice(
      isBn
        ? `পার্টনার "${newPartner.partnerName}" (${pId}) নিবন্ধিত! লগইন আইডি: ${chosenLoginId} · পাসওয়ার্ড: ${defaultInitPass}${
            prov.cloudSynced
              ? ' (ক্লাউডে সিঙ্কড — যেকোনো ফোন থেকে লগইন করতে পারবেন)'
              : ' (ক্লাউড সিঙ্ক বাকি — Google ক্লাউড সিঙ্ক যুক্ত অবস্থায় সিকিউরিটি ট্যাব থেকে পাসওয়ার্ড সেভ করুন)'
          }`
        : `Partner "${newPartner.partnerNameEn || newPartner.partnerName}" (${pId}) registered! Login ID: ${chosenLoginId} · Password: ${defaultInitPass}${
            prov.cloudSynced
              ? ' (Synced to cloud — can log in from any device)'
              : ' (Pending cloud sync — save password from the Security tab while cloud sync is active)'
          }`
    );
  };

  const financialStats = useMemo(() => {
    return partnerFinancialService.getDashboardStatistics();
  }, [partners, investments, withdrawals]);

  const partnerRankingGraphData = useMemo(() => {
    const shareCalcs = partnerFinancialService.getAllPartnersShareCalculations();
    const shareCalcMap = new Map(shareCalcs.map((sc) => [sc.partnerId, sc]));

    const rows = partners.map((p) => {
      const breakdown = partnerFinancialService.getPartnerAccountBreakdown(p.id);
      const totalCash = Math.max(
        0,
        (breakdown?.totalExternalDeposits ?? p.equityCapital ?? 0) - (breakdown?.totalWithdrawals ?? 0)
      );
      const calcShare = shareCalcMap.get(p.id)?.calculatedSharePercent ?? p.sharePercent ?? p.agreedProfitSharePercent ?? 0;
      const profit = Math.max(0, p.totalProfitEarned || p.currentProfitBalance || 0);
      return {
        id: p.id,
        name: p.partnerName,
        designation: p.designation,
        status: p.status,
        totalDeposit: breakdown?.totalExternalDeposits ?? p.equityCapital ?? 0,
        totalCash,
        sharePercent: calcShare,
        profit,
      };
    });

    rows.sort((a, b) => b.totalCash - a.totalCash || b.totalDeposit - a.totalDeposit);

    const maxCash = rows.reduce((max, r) => Math.max(max, r.totalCash), 0);
    const totalProfitAll = rows.reduce((sum, r) => sum + r.profit, 0);

    return rows.map((r, idx) => ({
      ...r,
      rank: idx + 1,
      cashBarPct: maxCash > 0 ? Math.max(4, Math.round((r.totalCash / maxCash) * 100)) : 0,
      profitSharePct:
        totalProfitAll > 0
          ? Number(((r.profit / totalProfitAll) * 100).toFixed(2))
          : Number(r.sharePercent.toFixed(2)),
    }));
  }, [partners, investments, withdrawals]);

  return (
    <div className="space-y-6 animate-fadeIn font-bengali">
      {partnerRegNotice && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{partnerRegNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPartnerRegNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      {/* Top Banner */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-blue-700 font-bold uppercase tracking-widest block">
            {isBn ? 'বিবিএল সমিতি · পার্টনার ব্যবস্থাপনা মডিউল' : 'BBL SOMITI · PARTNER MANAGEMENT MODULE'}
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 font-display mt-0.5">
            {isBn ? 'অংশীদার ও বিনিয়োগকারী পূর্ণাঙ্গ পরিচালনা কেন্দ্র' : 'Partner & Investor Management Center'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBn
              ? '৩-হিসাব ব্যবস্থাপনা, স্বয়ংক্রিয় ডিপোজিট বণ্টন, মাসিক চাঁদা সমন্বয় ও আইনি পদবী নিয়ন্ত্রণ।'
              : 'Complete administration of 3-account ledger, deposit allocation, monthly contributions, and governance.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowApplicationWizardModal(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isBn ? '+ নতুন আবেদন' : '+ New Application'}</span>
          </button>

          <button
            onClick={() => {
              if (partners.length === 0) {
                showToastFeedback(
                  isBn
                    ? 'কোনো অংশীদার পাওয়া যায়নি। প্রথমে অংশীদার আবেদন বা নিবন্ধন করুন।'
                    : 'No partners found. Please submit a partner application or register first.',
                  'error'
                );
                return;
              }
              const target = selectedPartnerId ? (partners.find((p) => p.id === selectedPartnerId) || partners[0]) : partners[0];
              setAllocationTargetPartner(target);
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            title={
              isBn
                ? 'পার্টনার একাউন্টে সরাসরি মূলধন জমা ও স্বয়ংক্রিয় ৩-ধাপের বণ্টন'
                : 'Direct capital deposit and automatic 3-step allocation to partner account'
            }
          >
            <Coins className="w-3.5 h-3.5" />
            <span>{isBn ? '+ মূলধন ডিপোজিট' : '+ Partner Deposit'}</span>
          </button>

          <button
            onClick={() => {
              setNewPartnerForm({
                ...newPartnerForm,
                id: partnerService.generateNextPartnerId(),
              });
              setShowAddPartnerModal(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{isBn ? '+ দ্রুত নিবন্ধন' : '+ Quick Register'}</span>
          </button>

          <button
            onClick={() => setActiveTab('certificates')}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <Award className="w-3.5 h-3.5" />
            <span>{isBn ? 'চুক্তিনামা ও সনদ সেটিংস' : 'Agreements & Certificates'}</span>
          </button>

          <button
            onClick={() => setShowSpreadsheetReconcileModal(true)}
            className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            title={
              isBn
                ? 'বাকি ৬ জন পার্টনারের (P02–P07) ডিপোজিট ও রসিদ অডিট করে ঠিক করুন'
                : 'Audit & reconcile live deposits and receipts for P02–P07 partners'
            }
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isBn ? 'রসিদ ও হিসাব অডিট' : 'Audit & Reconcile'}</span>
          </button>

          <button
            onClick={() => setShowSpreadsheetReconcileModal(true)}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            title={
              isBn
                ? 'সজল ও হাফিজুলের সকল পুরোনো রশিদ ও জমার রেকর্ড সার্ভার থেকে মুছে নতুন করে এন্ট্রি করুন'
                : 'Permanently remove all receipts and deposit records for Sajal & Hafijul from the server'
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isBn ? 'সজল ও হাফিজুল রিসেট' : 'Reset Sajal & Hafijul'}</span>
          </button>

          <button
            onClick={handleCleanSlateReset}
            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            title={
              isBn
                ? 'সকল ডেমো অ্যাকাউন্ট মুছে ফেলে সম্পূর্ণ নতুন করে শুরু করুন'
                : 'Delete all demo accounts and start completely fresh'
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isBn ? 'রিসেট' : 'Reset All'}</span>
          </button>
        </div>
      </div>

      {/* 4 Clear Executive Real-Data Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Total, Active, Inactive Partners & Pending Applications */}
        <div
          onClick={() => setActiveTab('directory')}
          className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs cursor-pointer hover:border-blue-400 transition-all"
          title={isBn ? 'পার্টনার তালিকা দেখতে ক্লিক করুন' : 'Click to view partner directory'}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 block">
              {isBn ? 'মোট পার্টনার ও অবস্থান' : 'Partners & Status'}
            </span>
            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
              {isBn ? `আবেদন: ${formatNumber(financialStats.pendingApplications, lang)} টি` : `Apps: ${formatNumber(financialStats.pendingApplications, lang)}`}
            </span>
          </div>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-xl font-black text-slate-900 font-mono">
              {isBn ? `মোট ${formatNumber(financialStats.totalPartners, lang)} জন` : `${formatNumber(financialStats.totalPartners, lang)} Partners`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[11px] font-bold">
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
              {isBn ? `সক্রিয়: ${formatNumber(financialStats.activePartners, lang)} জন` : `Active: ${formatNumber(financialStats.activePartners, lang)}`}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
              {isBn ? `ইন-অ্যাক্টিভ: ${formatNumber(financialStats.inactivePartners, lang)} জন` : `Inactive: ${formatNumber(financialStats.inactivePartners, lang)}`}
            </span>
          </div>
        </div>

        {/* 2. Total Deposit (Main Cash) */}
        <div
          onClick={() => setActiveTab('financials')}
          className="p-4 rounded-2xl bg-white border border-blue-200 shadow-2xs cursor-pointer hover:border-blue-400 transition-all"
        >
          <span className="text-xs font-bold text-blue-800 block">
            {isBn ? 'টোটাল ডিপোজিট (মেইন ক্যাশ)' : 'Total Deposit (Main Cash)'}
          </span>
          <span className="text-xl font-black text-blue-950 font-mono mt-1 block">
            {formatCurrency(financialStats.totalActualDeposits, lang)}
          </span>
          <span className="text-[11px] text-slate-600 block mt-1.5 font-mono">
            {isBn ? 'প্রাথমিক:' : 'Initial:'} {formatCurrency(financialStats.totalInitialDeposits, lang)} • {isBn ? 'অতিরিক্ত:' : 'Additional:'} {formatCurrency(financialStats.totalAdditionalBalances, lang)}
          </span>
          <span className="text-[10px] text-blue-700 font-bold block mt-0.5">
            {isBn ? '* মোট ডিপোজিট থেকেই শেয়ার % গণনা হয়' : '* Share % is calculated from total deposits'}
          </span>
        </div>

        {/* 3. Monthly Contributions & Total Outstanding Monthly Due */}
        <div
          onClick={() => setActiveTab('monthly_contributions')}
          className="p-4 rounded-2xl bg-white border border-teal-200 shadow-2xs cursor-pointer hover:border-teal-500 transition-all"
          title={isBn ? 'মাসিক চাঁদা কেন্দ্রে যেতে ক্লিক করুন' : 'Click to open Monthly Contributions'}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-teal-800 block">
              {isBn ? 'মাসিক চাঁদা (সংগৃহীত ও বকেয়া)' : 'Monthly Contribution (Paid & Due)'}
            </span>
            <Calendar className="w-3.5 h-3.5 text-teal-600" />
          </div>
          <span className="text-xl font-black text-teal-900 font-mono mt-1 block">
            {formatCurrency(financialStats.totalMonthlyContributions, lang)}
          </span>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold">
            <span className="text-rose-700 font-mono">
              {isBn ? 'মোট মাসিক বকেয়া:' : 'Total Monthly Due:'} {formatCurrency(financialStats.totalOutstandingMonthlyDue, lang)}
            </span>
            <span className="text-slate-500">
              ({isBn ? `${formatNumber(financialStats.partnersWithUnpaidMonthly, lang)} জন` : `${formatNumber(financialStats.partnersWithUnpaidMonthly, lang)} partners`})
            </span>
          </div>
        </div>

        {/* 4. Withdrawals & Initial Shortfall */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
          <span className="text-xs font-bold text-slate-500 block">
            {isBn ? 'উত্তোলন ও প্রাথমিক ঘাটতি' : 'Withdrawals & Initial Shortfall'}
          </span>
          <span className="text-xl font-black text-rose-700 font-mono mt-1 block">
            {formatCurrency(financialStats.totalApprovedWithdrawals, lang)}
          </span>
          <span className="text-[11px] text-amber-700 font-bold block mt-1.5 font-mono">
            {isBn ? 'প্রাথমিক মূলধন বাকি:' : 'Initial Capital Due:'} {formatCurrency(financialStats.totalOutstandingInitialDeposits, lang)}
          </span>
        </div>
      </div>

      {/* Colorful Partner Ranking, Total Cash, Share % & Profit Graph Chart */}
      {partnerRankingGraphData.length > 0 && (
        <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
                  <span>
                    {isBn
                      ? 'পার্টনার র‍্যাংকিং, মেইন ক্যাশ, শেয়ার ও লাভের গ্রাফ চার্ট'
                      : 'Partner Ranking, Main Cash, Share & Profit Chart'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'পার্টনারদের মোট ক্যাশ (ডিপোজিট) এর উপর ভিত্তি করে লেভেল (#১, #২...), শেয়ার % ও মুনাফার তুলনামূলক রঙিন চার্ট'
                    : 'Comparative chart of partner ranks (#1, #2...), share %, and profit based on total cash deposits'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
                {isBn ? 'মোট ক্যাশভিত্তিক শেয়ার' : 'Cash-Based Share'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                {isBn ? 'লাভ ও শতাংশ' : 'Profit & Percentage'}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {partnerRankingGraphData.map((row, idx) => {
              const barGradients = [
                'from-emerald-500 to-teal-500',
                'from-blue-600 to-indigo-500',
                'from-violet-600 to-purple-500',
                'from-amber-500 to-orange-500',
                'from-rose-500 to-pink-500',
                'from-cyan-500 to-sky-500',
              ];
              const badgeColors = [
                'bg-emerald-100 text-emerald-900 border-emerald-300',
                'bg-blue-100 text-blue-900 border-blue-300',
                'bg-violet-100 text-violet-900 border-violet-300',
                'bg-amber-100 text-amber-900 border-amber-300',
                'bg-rose-100 text-rose-900 border-rose-300',
                'bg-cyan-100 text-cyan-900 border-cyan-300',
              ];
              const gradientClass = barGradients[idx % barGradients.length];
              const badgeClass = badgeColors[idx % badgeColors.length];

              return (
                <div
                  key={row.id}
                  onClick={() => {
                    setSelectedPartnerId(row.id);
                    setActiveTab('details');
                  }}
                  className="p-3 rounded-2xl bg-slate-50/70 hover:bg-slate-100/80 border border-slate-200/80 transition-all cursor-pointer space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-xs font-black font-mono border shrink-0 inline-flex items-center gap-1 ${badgeClass}`}
                      >
                        {row.rank === 1 && <Trophy className="w-3 h-3" />}
                        <span>{isBn ? `লেভেল #${formatNumber(row.rank, lang)}` : `Rank #${row.rank}`}</span>
                      </span>
                      <span className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                        {row.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                        ({row.id})
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          row.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {row.status === 'ACTIVE' ? (isBn ? 'সক্রিয়' : 'Active') : (isBn ? 'ইন-অ্যাক্টিভ' : 'Inactive')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-mono">
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 font-bengali block">
                          {isBn ? 'মোট ক্যাশ' : 'Total Cash'}
                        </span>
                        <span className="font-black text-slate-900">{formatCurrency(row.totalCash, lang)}</span>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-center">
                        <span className="text-[10px] text-blue-700 font-bengali block">
                          {isBn ? 'শেয়ার' : 'Share'}
                        </span>
                        <span className="font-black text-blue-900">{row.sharePercent.toFixed(2)}%</span>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-center">
                        <span className="text-[10px] text-emerald-700 font-bengali block">
                          {isBn ? 'অর্জিত লাভ' : 'Profit Earned'}
                        </span>
                        <span className="font-black text-emerald-900">
                          {formatCurrency(row.profit, lang)}{' '}
                          <span className="text-[10px] font-bold text-emerald-700">
                            ({row.profitSharePct.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Colorful Bar */}
                  <div className="w-full h-3 bg-slate-200/80 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${gradientClass} transition-all duration-500`}
                      style={{ width: `${row.cashBarPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Unified Navigation Bar */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl text-xs font-bold font-bengali">
        <button
          onClick={() => setActiveTab('directory')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'directory' ? 'bg-white text-blue-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5 text-blue-700" />
          <span>{isBn ? `পার্টনার ডিরেক্টরি (${formatNumber(partners.length, lang)})` : `Partner Directory (${partners.length})`}</span>
        </button>

        <button
          onClick={() => setActiveTab('admission')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'admission' ? 'bg-white text-emerald-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5 text-emerald-700" />
          <span>{isBn ? `ভর্তি ও আবেদন (${formatNumber(applicationsCount, lang)})` : `Admissions (${applicationsCount})`}</span>
        </button>

        <button
          onClick={() => setActiveTab('details')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'details' ? 'bg-white text-indigo-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <User className="w-3.5 h-3.5 text-indigo-700" />
          <span>{isBn ? 'প্রোফাইল ও ৩-হিসাব' : 'Profile & 3-Accounts'}</span>
        </button>

        <button
          onClick={() => setActiveTab('financials')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'financials' ? 'bg-white text-emerald-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <DollarSign className="w-3.5 h-3.5 text-emerald-700" />
          <span>{isBn ? 'আর্থিক ওভারভিউ' : 'Financial Overview'}</span>
        </button>

        <button
          onClick={() => setActiveTab('monthly_contributions')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'monthly_contributions' ? 'bg-white text-teal-900 shadow-xs font-extrabold ring-1 ring-teal-300' : 'text-teal-700 hover:bg-teal-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 text-teal-700" />
          <span>{isBn ? 'মাসিক চাঁদা' : 'Monthly Contributions'}</span>
        </button>

        <button
          onClick={() => setActiveTab('certificates')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'certificates'
              ? 'bg-white text-amber-950 shadow-xs font-extrabold ring-1 ring-amber-400'
              : 'text-amber-800 hover:bg-amber-50'
          }`}
        >
          <Award className="w-3.5 h-3.5 text-amber-700" />
          <span>{isBn ? 'চুক্তিনামা ও সনদ' : 'Agreements & Certificates'}</span>
        </button>

        <button
          onClick={() => setActiveTab('designations')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'designations' ? 'bg-white text-purple-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-purple-700" />
          <span>{isBn ? 'পদবী' : 'Designations'}</span>
        </button>

        <button
          onClick={() => setActiveTab('permissions')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'permissions' ? 'bg-white text-blue-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Shield className="w-3.5 h-3.5 text-blue-700" />
          <span>{isBn ? 'পারমিশন' : 'Permissions'}</span>
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'security' ? 'bg-white text-amber-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Key className="w-3.5 h-3.5 text-amber-700" />
          <span>{isBn ? 'সিকিউরিটি' : 'Security'}</span>
        </button>

        <button
          onClick={() => setActiveTab('reports_audit')}
          className={`px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'reports_audit' ? 'bg-white text-purple-900 shadow-xs font-extrabold' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5 text-purple-700" />
          <span>{isBn ? 'অডিট রিপোর্ট' : 'Audit Reports'}</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 8 UNIFIED TABS                                                            */}
      {/* ========================================================================= */}
      {activeTab === 'directory' && (
        <PartnerDirectoryTab
          lang={lang}
          partners={partners}
          onSelectPartner={(partnerId, action) => {
            setSelectedPartnerId(partnerId);
            setActiveTab(action || 'details');
          }}
          onRefresh={refreshAll}
          onOpenNewApplication={() => setShowApplicationWizardModal(true)}
          onOpenAdmissionTab={(appId) => {
            setSelectedAdmissionAppId(appId || null);
            setActiveTab('admission');
          }}
          onOpenDepositModal={(p) => setAllocationTargetPartner(p)}
          onOpenProfileFinancialModal={(pId) => setProfileFinancialPartnerId(pId)}
        />
      )}

      {activeTab === 'admission' && (
        <PartnerAdmissionDashboard
          lang={lang}
          onOpenNewApplicationModal={() => setShowApplicationWizardModal(true)}
          onRefreshPartners={refreshAll}
          initialSelectedAppId={selectedAdmissionAppId}
          onClearInitialSelectedApp={() => setSelectedAdmissionAppId(null)}
        />
      )}

      {activeTab === 'details' && (
        <PartnerAccountDetailsTab
          lang={lang}
          partners={partners}
          selectedPartnerId={selectedPartnerId}
          onSelectPartnerId={setSelectedPartnerId}
          onRefresh={refreshAll}
          onOpenDepositModal={(p) => setAllocationTargetPartner(p)}
          onViewReceipt={onViewReceipt}
          onOpenFullFinancialModal={(pId) => setProfileFinancialPartnerId(pId)}
        />
      )}

      {activeTab === 'financials' && (
        <PartnerFinancialOverviewTab
          lang={lang}
          partners={partners}
          investments={investments}
          withdrawals={withdrawals}
          profitAllocations={profitAllocations}
          profitPayments={profitPayments}
          onOpenAddInvestment={() => setShowAddInvestmentModal(true)}
          onOpenPayout={() => {
            if (partners.length > 0 && !actionPartner) setActionPartner(partners[0]);
            setShowPayoutModal(true);
          }}
          onOpenDistribution={() => {
            if (onNavigateToProfit) onNavigateToProfit();
            else setShowDistributionModal(true);
          }}
          onOpenAllocationModal={(p) => setAllocationTargetPartner(p)}
          onOpenProfileFinancialModal={(pId) => setProfileFinancialPartnerId(pId)}
          onViewReceipt={onViewReceipt}
          onRefresh={refreshAll}
        />
      )}

      {activeTab === 'monthly_contributions' && (
        <MonthlyContributionManagementView
          lang={lang}
          onViewReceipt={(rcp) => {
            if (onViewReceipt) onViewReceipt(rcp.receiptNumber);
          }}
          onRefreshPartners={refreshAll}
        />
      )}

      {activeTab === 'designations' && (
        <PartnerDesignationsTab
          lang={lang}
          partners={partners}
          onRefresh={refreshAll}
        />
      )}

      {activeTab === 'permissions' && (
        <PartnerPermissionsTab
          lang={lang}
          partners={partners}
          selectedPartnerId={selectedPartnerId}
          onRefresh={refreshAll}
        />
      )}

      {activeTab === 'security' && (
        <PartnerSecurityTab
          lang={lang}
          partners={partners}
          onRefresh={refreshAll}
        />
      )}

      {activeTab === 'reports_audit' && (
        <PartnerAuditHistoryTab
          lang={lang}
          partners={partners}
        />
      )}

      {activeTab === 'certificates' && (
        <PartnerCertificateManagementView
          lang={lang}
          onSelectPartner={(partnerId) => {
            setSelectedPartnerId(partnerId);
            setActiveTab('details');
          }}
        />
      )}


      {/* ========================================================================= */}
      {/* MODAL: RESET PARTNER PASSWORD                                             */}
      {/* ========================================================================= */}
      {showResetPasswordModal && targetPartnerForPass && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900 font-display">
                {isBn ? `পার্টনার পাসওয়ার্ড রিসেট (${targetPartnerForPass.id})` : `Reset Partner Password (${targetPartnerForPass.id})`}
              </h3>
              <button onClick={() => setShowResetPasswordModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResetPasswordSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'অংশীদারের নাম:' : 'Partner Name:'}</label>
                <input
                  type="text"
                  disabled
                  value={targetPartnerForPass.partnerName}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 font-bold"
                />
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'নতুন পাসওয়ার্ড:' : 'New Password:'}</label>
                <input
                  type="text"
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                  minLength={6}
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetPasswordModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'পাসওয়ার্ড রিসেট নিশ্চিত করুন' : 'Confirm Password Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: PARTNER FINANCIAL STATEMENT                                        */}
      {/* ========================================================================= */}
      {showStatementModal && statementPartner && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full p-4 sm:p-6 space-y-4 shadow-2xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 print:hidden">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">
                  {statementPartner.partnerName} ({statementPartner.id}) — {isBn ? 'আর্থিক স্টেটমেন্ট' : 'Financial Statement'}
                </h3>
                <span className="text-xs text-slate-500 font-mono">
                  {isBn ? 'BBL SOMITI অফিশিয়াল অডিট বিবরণী' : 'BBL SOMITI Official Audit Statement'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    printIsolatedElement(statementPrintRef.current, {
                      orientation: 'portrait',
                      documentTitle: `${statementPartner.id}-${statementPartner.partnerName}-Statement`,
                    })
                  }
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isBn ? 'প্রিন্ট / PDF' : 'Print / PDF'}</span>
                </button>
                <button onClick={() => setShowStatementModal(false)} className="p-1 rounded-lg hover:bg-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Statement Content */}
            {(() => {
              const stmt = partnerService.getPartnerFinancialStatement(statementPartner.id);
              const branding = getActiveBranding();
              return (
                <div ref={statementPrintRef} className="space-y-4">
                  <div className="hidden print:block pb-3 border-b-2 border-slate-800">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-black text-slate-900">
                          {isBn ? sanitizeSomitiName(branding.banglaName) : branding.englishName || 'BBL SOMITI'}
                        </h2>
                        <p className="text-[11px] text-slate-600">{normalizeSomitiAddress(branding.address)}</p>
                        <p className="text-xs font-extrabold text-blue-900 mt-1">
                          {statementPartner.partnerName} ({statementPartner.id}) — {isBn ? 'আর্থিক স্টেটমেন্ট' : 'Financial Statement'}
                        </p>
                      </div>
                      <div className="text-right text-[11px] font-mono text-slate-600">
                        <div>{isBn ? 'তারিখ:' : 'Date:'} {new Date().toISOString().split('T')[0]}</div>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                    <div className="p-3 bg-slate-50 rounded-xl">
                      <span className="text-xs text-slate-400 block font-sans">{isBn ? 'মোট মূলধন জমা' : 'Total Capital Deposited'}</span>
                      <span className="font-bold text-emerald-700">+{formatCurrency(stmt.totalInvested, lang)}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl">
                      <span className="text-xs text-slate-400 block font-sans">{isBn ? 'মূলধন ফেরত' : 'Capital Returned'}</span>
                      <span className="font-bold text-rose-700">-{formatCurrency(stmt.totalCapitalReturned, lang)}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl">
                      <span className="text-xs text-slate-400 block font-sans">{isBn ? 'অনুমোদিত লভ্যাংশ' : 'Approved Profit'}</span>
                      <span className="font-bold text-blue-700">+{formatCurrency(stmt.totalProfitAllocated, lang)}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl">
                      <span className="text-xs text-slate-400 block font-sans">{isBn ? 'পরিশোধিত লভ্যাংশ' : 'Profit Paid'}</span>
                      <span className="font-bold text-purple-700">-{formatCurrency(stmt.totalProfitPaid, lang)}</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-200">
                    <table className="w-full text-left text-xs font-sans">
                      <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'ধরন' : 'Type'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'বিবরণ' : 'Description'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'রেফারেন্স' : 'Reference'}</th>
                          <th className="py-2.5 px-3 text-right">{isBn ? 'ডেবিট' : 'Debit'}</th>
                          <th className="py-2.5 px-3 text-right">{isBn ? 'ক্রেডিট' : 'Credit'}</th>
                          <th className="py-2.5 px-3 text-right">{isBn ? 'ব্যালেন্স' : 'Balance'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {stmt.items.map((i) => (
                          <tr key={i.id} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 text-slate-500">{i.date}</td>
                            <td className="py-2 px-3 font-sans font-bold text-slate-700">{i.type}</td>
                            <td className="py-2 px-3 font-sans text-slate-800">{i.description}</td>
                            <td className="py-2 px-3 text-slate-400 text-xs">{i.reference}</td>
                            <td className="py-2 px-3 text-right text-rose-600 font-bold">
                              {i.debit > 0 ? formatCurrency(i.debit, lang) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right text-emerald-700 font-bold">
                              {i.credit > 0 ? formatCurrency(i.credit, lang) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-black text-blue-900">
                              {formatCurrency(i.runningBalance, lang)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DIRECT INVESTMENT MODAL                                            */}
      {/* ========================================================================= */}
      {showAddInvestmentModal && actionPartner && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900 font-display">
                {isBn ? `মূলধন বিনিয়োগ পোস্টিং (${actionPartner.partnerName})` : `Post Capital Investment (${actionPartner.partnerNameEn || actionPartner.partnerName})`}
              </h3>
              <button onClick={() => setShowAddInvestmentModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddInvestmentSubmit} className="space-y-3 font-sans text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-600 block mb-1">{isBn ? 'বিনিয়োগের পরিমাণ (টাকা):' : 'Investment Amount (৳):'}</label>
                  <input
                    type="number"
                    value={invAmount}
                    onChange={(e) => setInvAmount(Number(e.target.value))}
                    min={1}
                    step="any"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="text-slate-600 block mb-1">{isBn ? 'জমার তারিখ:' : 'Deposit Date:'}</label>
                  <input
                    type="date"
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'পদ্ধতি:' : 'Method:'}</label>
                <select
                  value={invMethod}
                  onChange={(e) => setInvMethod(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <option value="BANK">{isBn ? 'ব্যাংক একাউন্ট' : 'Bank Transfer'}</option>
                  <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                  <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                  <option value="CASH">{isBn ? 'ক্যাশ কাউন্টার' : 'Cash Counter'}</option>
                </select>
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'প্রকল্প / তহবিল:' : 'Project / Fund:'}</label>
                <select
                  value={invBusinessId}
                  onChange={(e) => setInvBusinessId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <option value="MAIN_SOMITI">{isBn ? 'BBL SOMITI মূল তহবিল' : 'BBL SOMITI Main Fund'}</option>
                  {businessService.getAllBusinesses().map((b) => (
                    <option key={b.id} value={b.id}>{isBn ? b.nameBn : (b.nameEn || b.nameBn)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'উদ্দেশ্য / বিবরণ:' : 'Purpose / Note:'}</label>
                <input
                  type="text"
                  value={invPurpose}
                  onChange={(e) => setInvPurpose(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddInvestmentModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বিনিয়োগ জমা সম্পন্ন করুন' : 'Complete Investment Deposit'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DIRECT PROFIT PAYOUT MODAL                                         */}
      {/* ========================================================================= */}
      {showPayoutModal && actionPartner && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900 font-display">
                {isBn ? `মুনাফা পরিশোধ পোস্টিং (${actionPartner.partnerName})` : `Post Profit Payout (${actionPartner.partnerNameEn || actionPartner.partnerName})`}
              </h3>
              <button onClick={() => setShowPayoutModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-purple-50 rounded-xl text-xs text-purple-900 font-mono">
              {isBn ? 'প্রাপ্য অবশিষ্ট মুনাফা:' : 'Available Profit Balance:'} <strong>{formatCurrency(actionPartner.currentProfitBalance || 0, lang)}</strong>
            </div>

            <form onSubmit={handleProfitPayoutSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'পরিশোধের পরিমাণ (টাকা):' : 'Payout Amount (৳):'}</label>
                <input
                  type="number"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(Number(e.target.value))}
                  min={100}
                  max={actionPartner.currentProfitBalance || 0}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono font-bold"
                  required
                />
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'পদ্ধতি:' : 'Method:'}</label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <option value="BANK">{isBn ? 'ব্যাংক ট্রান্সফার' : 'Bank Transfer'}</option>
                  <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                  <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                  <option value="CASH">{isBn ? 'ক্যাশ কাউন্টার' : 'Cash Counter'}</option>
                </select>
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'নোট / বিবরণ:' : 'Note / Details:'}</label>
                <input
                  type="text"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPayoutModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'পরিশোধ ও রসিদ তৈরি করুন' : 'Complete Payout & Generate Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: UPDATE PARTNER ID MODAL                                            */}
      {/* ========================================================================= */}
      {showUpdateIdModal && targetPartnerForId && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900 font-display">
                {isBn ? 'পার্টনার দৃশ্যমান আইডি পরিবর্তন' : 'Change Partner Display ID'}
              </h3>
              <button onClick={() => setShowUpdateIdModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateIdSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'বর্তমান আইডি:' : 'Current ID:'}</label>
                <input
                  type="text"
                  disabled
                  value={targetPartnerForId.id}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'নতুন পার্টনার আইডি (যেমন: BBL1005):' : 'New Partner ID (e.g. BBL1005):'}</label>
                <input
                  type="text"
                  value={newPartnerIdInput}
                  onChange={(e) => setNewPartnerIdInput(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold uppercase"
                  required
                />
              </div>

              <div>
                <label className="text-slate-600 block mb-1">{isBn ? 'পরিবর্তনের কারণ:' : 'Audit Reason:'}</label>
                <input
                  type="text"
                  value={idChangeReason}
                  onChange={(e) => setIdChangeReason(e.target.value)}
                  placeholder={isBn ? 'যেমন: প্রাতিষ্ঠানিক আইডি নম্বর পুনর্বিন্যাস' : 'e.g. Official ID renumbering'}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUpdateIdModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'আইডি আপডেট করুন' : 'Update ID'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: NEW PARTNER REGISTRATION                                           */}
      {/* ========================================================================= */}
      {showAddPartnerModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 font-display">
                  {isBn ? 'নতুন পার্টনার ও বিনিয়োগকারী নিবন্ধন' : 'Register New Partner & Investor'}
                </h3>
                <span className="text-xs text-blue-700 font-mono font-bold">
                  {isBn ? 'স্বয়ংক্রিয় আইডি:' : 'Auto ID:'} {newPartnerForm.id}
                </span>
              </div>
              <button onClick={() => setShowAddPartnerModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterPartner} className="p-4 sm:p-6 space-y-4 font-sans text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পার্টনার আইডি *' : 'Partner ID *'}</label>
                  <input
                    type="text"
                    required
                    value={newPartnerForm.id}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, id: e.target.value.toUpperCase() })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono uppercase font-bold"
                  />
                  <span className="text-xs text-slate-400 block mt-0.5">{isBn ? 'অটো-জেনারেটেড (পরিবর্তনযোগ্য)' : 'Auto-generated (editable)'}</span>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পদবি / ক্যাটাগরি *' : 'Designation / Category *'}</label>
                  <select
                    value={newPartnerForm.designation}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, designation: e.target.value as any })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <option value="FOUNDING_PARTNER">{isBn ? 'প্রতিষ্ঠাতা অংশীদার' : 'Founding Partner'}</option>
                    <option value="SENIOR_INVESTOR">{isBn ? 'সিনিয়র বিনিয়োগকারী' : 'Senior Investor'}</option>
                    <option value="EXECUTIVE_PARTNER">{isBn ? 'নির্বাহী অংশীদার' : 'Executive Partner'}</option>
                    <option value="GENERAL_PARTNER">{isBn ? 'সাধারণ অংশীদার' : 'General Partner'}</option>
                    <option value="SILENT_PARTNER">{isBn ? 'নীরব বিনিয়োগকারী' : 'Silent Investor'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'যোগদানের / ভর্তির তারিখ *' : 'Admission Date *'}</label>
                  <input
                    type="date"
                    required
                    value={newPartnerForm.joinedDate || '2026-06-01'}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, joinedDate: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                  />
                  <span className="text-xs text-slate-400 block mt-0.5">{isBn ? 'ভর্তির তারিখ (ডিফল্ট: ০১ জুন ২০২৬)' : 'Default: 2026-06-01'}</span>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}</label>
                  <input
                    type="text"
                    required
                    value={newPartnerForm.mobileNumber}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, mobileNumber: e.target.value })}
                    placeholder="01712-000000"
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name *'}</label>
                  <input
                    type="text"
                    required
                    value={newPartnerForm.partnerName}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, partnerName: e.target.value })}
                    placeholder={isBn ? 'উদাঃ মোঃ সেলিম হোসেন' : 'e.g. Md. Selim Hossain'}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'জাতীয় পরিচয়পত্র নম্বর (NID) *' : 'National ID Number (NID) *'}</label>
                  <input
                    type="text"
                    required
                    value={newPartnerForm.nid || ''}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, nid: e.target.value })}
                    placeholder="199... / 505..."
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'প্রারম্ভিক বিনিয়োগ (টাকা) *' : 'Initial Investment (৳) *'}</label>
                  <input
                    type="number"
                    required
                    value={newPartnerForm.initialInvestmentAmount}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, initialInvestmentAmount: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'মালিকানা শেয়ার (স্বয়ংক্রিয়)' : 'Ownership Share (Auto)'}</label>
                  <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-[11px] text-indigo-900 font-bold leading-snug">
                    {isBn ? 'মোট মূলধনের অনুপাতে অটোমেটিক নির্ধারিত হবে' : 'Calculated automatically by capital ratio'}
                    <span className="block font-normal text-indigo-700 mt-0.5">
                      {isBn
                        ? '(জমা দেওয়ার পর সবার মোট জমার তুলনায় শেয়ার % স্বয়ংক্রিয়ভাবে হিসাব হবে)'
                        : '(Share % recalculates automatically across all partners after deposit)'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ব্যাংক নাম ও শাখা' : 'Bank Name & Branch'}</label>
                  <input
                    type="text"
                    value={newPartnerForm.bankName}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, bankName: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'একাউন্ট নম্বর' : 'Account Number'}</label>
                  <input
                    type="text"
                    value={newPartnerForm.accountNumber}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, accountNumber: e.target.value })}
                    placeholder="20501188..."
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/80">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'লগইন ইউজার আইডি (ঐচ্ছিক)' : 'Login User ID (Optional)'}</label>
                  <input
                    type="text"
                    value={newPartnerForm.loginUserId || ''}
                    onChange={(e) => setNewPartnerForm({ ...newPartnerForm, loginUserId: e.target.value })}
                    placeholder={isBn ? 'যেমন: rahim123 বা মোবাইল নম্বর' : 'e.g. rahim123 or mobile number'}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isBn ? 'লগইন পাসওয়ার্ড (ঐচ্ছিক, ≥ ৬ অক্ষর)' : 'Login Password (Optional, ≥ 6 chars)'}</label>
                  <input
                    type="text"
                    value={newPartnerInitialPassword}
                    onChange={(e) => setNewPartnerInitialPassword(e.target.value)}
                    placeholder={isBn ? 'খালি রাখলে মোবাইলের শেষ ৬ সংখ্যা' : 'Blank = last 6 digits of mobile'}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'অংশীদারের Gmail / ইমেইল (১-ক্লিক লগইনের জন্য - ঐচ্ছিক)' : 'Partner Gmail / Email (1-click sign-in - Optional)'}</label>
                <input
                  type="email"
                  value={newPartnerForm.linkedGoogleEmail || ''}
                  onChange={(e) => setNewPartnerForm({ ...newPartnerForm, linkedGoogleEmail: e.target.value, email: e.target.value })}
                  placeholder="partner@gmail.com"
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'লোকসান সমন্বয় চুক্তি' : 'Loss Share Terms'}</label>
                <input
                  type="text"
                  value={newPartnerForm.lossShareTerms}
                  onChange={(e) => setNewPartnerForm({ ...newPartnerForm, lossShareTerms: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddPartnerModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'নিবন্ধন সম্পন্ন করুন' : 'Complete Registration'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REPLY SUPPORT TICKET MODAL                                         */}
      {/* ========================================================================= */}
      {replyTicketTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 space-y-4 shadow-xl border border-slate-200 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900 font-display">
                {isBn ? `সহায়তা বার্তার উত্তর দিন (${replyTicketTarget.id})` : `Reply to Support Ticket (${replyTicketTarget.id})`}
              </h3>
              <button onClick={() => setReplyTicketTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl text-xs space-y-1">
              <span className="font-bold text-slate-900 block">{replyTicketTarget.subject}</span>
              <p className="text-slate-600">{replyTicketTarget.message}</p>
            </div>

            <form onSubmit={handleReplyTicketSubmit} className="space-y-3 font-sans text-xs">
              <div>
                <label className="text-slate-600 block mb-1 font-bold">{isBn ? 'কর্তৃপক্ষের উত্তর:' : 'Authority Reply:'}</label>
                <textarea
                  value={ticketReplyText}
                  onChange={(e) => setTicketReplyText(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                  placeholder={isBn ? 'উত্তর লিখুন যা পার্টনার তার পোর্টালে দেখতে পাবে...' : 'Write a response visible to the partner in their portal...'}
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReplyTicketTarget(null)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'উত্তর পাঠান ও সমাধান চিহ্নিত করুন' : 'Send Reply & Mark Resolved'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Partner Admission Wizard Modal */}
      {showApplicationWizardModal && (
        <PartnerApplicationFormModal
          lang={lang}
          isAdminMode={true}
          onClose={() => setShowApplicationWizardModal(false)}
          onSubmitted={() => {
            refreshAll();
          }}
          onOpenAdmissionApp={(appId) => {
            setShowApplicationWizardModal(false);
            setSelectedAdmissionAppId(appId);
            setActiveTab('admission');
          }}
        />
      )}

      {/* Partner Profile & 3 Financial Accounts Ledger Modal */}
      {profileFinancialPartnerId && (
        <PartnerProfileFinancialModal
          partnerId={profileFinancialPartnerId}
          lang={lang}
          onClose={() => setProfileFinancialPartnerId(null)}
          onViewReceipt={onViewReceipt ? (rcp) => onViewReceipt(rcp.receiptNumber) : undefined}
          onRefresh={refreshAll}
        />
      )}

      {/* Automatic Deposit Allocation Engine Modal */}
      {allocationTargetPartner && (
        <DepositAllocationModal
          partner={allocationTargetPartner}
          allPartners={partners}
          lang={lang}
          onClose={() => setAllocationTargetPartner(null)}
          onSuccess={(rcp) => {
            setAllocationTargetPartner(null);
            refreshAll();
            if (onViewReceipt && rcp?.receiptNumber) {
              onViewReceipt(rcp.receiptNumber);
            }
          }}
        />
      )}

      {/* Clean Slate Reset Confirmation Modal */}
      {showCleanSlateConfirmModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-2xl bg-rose-100 text-rose-700 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-rose-900">
                  {isBn ? 'সতর্কবার্তা: পার্টনার ডাটা রিসেট' : 'Warning: Reset Partner Data'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {isBn
                    ? 'আপনি কি নিশ্চিত যে সকল ডেমো ও বর্তমান পার্টনার অ্যাকাউন্ট ও আবেদন মুছে ফেলতে চান? এটি সম্পন্ন হলে সমস্ত পার্টনার তালিকা খালি (০টি একাউন্ট) হবে এবং নতুন করে BBL1001 থেকে রিয়েল অ্যাকাউন্ট তৈরি করতে পারবেন।'
                    : 'Are you sure you want to delete all demo and current partner accounts and applications? All partner records will be cleared so you can start fresh from BBL1001.'}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCleanSlateConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={confirmCleanSlateReset}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                {isBn ? 'হ্যাঁ, সব মুছে ফেলুন' : 'Yes, Delete All'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Shared Reason Prompt Modal */}
      {reasonPromptModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cb = reasonPromptModal.onConfirm;
              setReasonPromptModal(null);
              cb(reasonPromptValue);
            }}
            className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <h3 className="text-base font-black text-slate-900">{reasonPromptModal.title}</h3>
            <textarea
              rows={3}
              required
              value={reasonPromptValue}
              onChange={(e) => setReasonPromptValue(e.target.value)}
              placeholder={reasonPromptModal.placeholder}
              className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-xs focus:bg-white focus:border-blue-600 focus:outline-none"
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReasonPromptModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                {reasonPromptModal.confirmLabel}
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {/* Spreadsheet Audit & Receipt Reconciliation Modal */}
      {showSpreadsheetReconcileModal && (
        <PartnerSpreadsheetReconcileModal
          lang={lang}
          onClose={() => setShowSpreadsheetReconcileModal(false)}
          onCompleted={(msg) => {
            refreshAll();
            showToastFeedback(msg, 'success');
          }}
        />
      )}

      {/* Toast Feedback Banner */}
      {toastFeedback && (
        <div
          className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-[75] px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-white font-bold text-xs shadow-2xl border flex items-center gap-2.5 max-w-[90vw] sm:max-w-md ${
            toastFeedback.type === 'error'
              ? 'bg-rose-900 border-rose-700'
              : 'bg-slate-900 border-slate-700'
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
