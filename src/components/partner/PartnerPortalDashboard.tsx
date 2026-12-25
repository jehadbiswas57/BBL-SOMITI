import React, { useState, useMemo, useEffect, useRef } from 'react';
import { partnerService, PartnerPaymentRequest } from '../../services/partnerService';
import { memberService } from '../../services/memberService';
import { noticeService } from '../../services/noticeService';
import { businessService, BusinessEntity } from '../../services/businessService';
import { sanitizeSomitiName, getActiveBranding, normalizeSomitiAddress } from '../../data/defaultSettings';
import { printIsolatedElement } from '../../utils/isolatedPrintUtils';
import { LiveNoticeToast } from '../common/LiveNoticeToast';
import { BrandedNoticeCard } from '../common/BrandedNoticeCard';
import {
  MobileDrawerProvider,
  MobileDrawerPortal,
  useMobileDrawer,
} from '../common/MobileDrawerPortal';
import { cloudSyncService, CloudSyncState } from '../../services/cloudSyncService';
import { compareInvestmentsChronological, deduplicatePartnerList } from '../../utils/partnerIdentityHelper';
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
  DEFAULT_PARTNER_PERMISSIONS,
} from '../../types/partner';
import { Language } from '../../types';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { OfficialReceipt, PaymentMethod, MemberRecord, MemberLoan } from '../../types/member';
import { ReceiptModal } from '../common/ReceiptModal';
import { PortalAiAssistant, PortalAiAction } from '../common/PortalAiAssistant';
import { StaffPartnerLiveChatDesk } from '../common/StaffPartnerLiveChatDesk';
import { customerCareService } from '../../services/customerCareService';
import { PartnerAgreementPrintModal } from './PartnerAgreementPrintModal';
import { ShareCertificateModal } from './ShareCertificateModal';
import { VipPartnerCardModal } from './VipPartnerCardModal';
import { PartnerCertificateModal } from './PartnerCertificateModal';
import { PartnerDocumentsPanel } from './PartnerDocumentsPanel';
import { PartnerBankingReportModal } from './PartnerBankingReportModal';
import { CertificateVerificationModal } from '../common/CertificateVerificationModal';
import { partnerCertificateService } from '../../services/partnerCertificateService';
import { PartnerCertificateRecord } from '../../types/partnerCertificate';
import { MemberDetailReadOnlyModal } from './MemberDetailReadOnlyModal';
import { sanitizeAuthorityLabel } from '../../utils/authorityLabel';
import { LoanDetailReadOnlyModal } from './LoanDetailReadOnlyModal';
import { PartnerProxyRequestModal, ProxyRequestTab } from './PartnerProxyRequestModal';
import { PartnerApplicationFormModal } from './PartnerApplicationFormModal';
import { partnerApplicationService } from '../../services/partnerApplicationService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { PartnerApplicationRecord } from '../../types/partnerApplication';
import { MemberProfitInsightCard } from '../dashboard/members/MemberProfitInsightCard';
import { getSomitiAvailableFundSummary, buildLiveFinancialState } from '../../utils/somitiFundHelper';
import { EMPTY_FINANCIAL_STATE } from '../../data/mockFinancialData';
import { FinancialState } from '../../types/dashboard';
import { ModalPortal } from '../common/ModalPortal';
import { SegmentedProgressBar } from '../common/SegmentedProgressBar';
import { buildMemberPartnerSnapshot, MemberPartnerSnapshot } from '../../utils/memberOverviewSnapshot';
import { buildAgreementApplicationForPartner } from '../../utils/partnerAgreementHelper';
import { usePortalUsageGuard } from '../common/PortalUsageGuard';
import {
  Briefcase,
  Coins,
  TrendingUp,
  Receipt,
  FileText,
  Send,
  Printer,
  LogOut,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  AlertTriangle,
  Building2,
  PieChart,
  DollarSign,
  Download,
  CreditCard,
  User,
  ShieldCheck,
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
  Info,
  PlusCircle,
  X,
  Users,
  Search,
  Filter,
  Eye,
  Lock,
  Unlock,
  Shield,
  Layers,
  FileSpreadsheet,
  Wallet,
  FileCheck,
  HelpCircle,
  ExternalLink,
  ChevronDown,
  Menu,
  Key,
  Bell,
  MessageSquare,
  RefreshCw,
  SlidersHorizontal,
  Award,
  QrCode,
  Sparkles,
  Scale,
  BookOpen,
  FileCheck2,
  CloudOff,
  UploadCloud,
  MessageCircle,
  Edit,
  UserPlus,
  BarChart3,
  Trophy,
  Landmark,
  Banknote,
  Activity,
} from 'lucide-react';

interface PartnerPortalDashboardProps {
  partnerId: string;
  lang: Language;
  onLogout: () => void;
  somitiNameBn?: string;
  somitiNameEn?: string;
  logoUrl?: string | null;
}

const PartnerMobileHeaderTrigger: React.FC<{ isBn: boolean }> = ({ isBn }) => {
  const { isOpen, toggleDrawer } = useMobileDrawer();
  return (
    <button
      type="button"
      onClick={toggleDrawer}
      aria-expanded={isOpen}
      aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
      className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center bg-white/10 hover:bg-white/20 border border-white/15 text-white active:scale-95 rounded-xl cursor-pointer shrink-0 transition-all touch-manipulation"
      title={isBn ? 'মেনু' : 'Menu'}
    >
      <Menu className="w-5 h-5" />
    </button>
  );
};

const PartnerMobileBottomMenuBtn: React.FC<{ isBn: boolean }> = ({ isBn }) => {
  const { isOpen, openDrawer } = useMobileDrawer();
  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-expanded={isOpen}
      className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
        isOpen ? 'bg-[#0d6c49] text-white font-bold shadow-sm' : 'text-white/75 hover:text-white'
      }`}
    >
      <Menu className="w-5 h-5" />
      <span className="text-[11px] leading-tight">{isBn ? 'মেনু' : 'Menu'}</span>
    </button>
  );
};

const PartnerMobileDrawerShell: React.FC<{
  isBn: boolean;
  partnerName: string;
  partnerId: string;
  renderSidebar: (closeDrawer: () => void) => React.ReactNode;
}> = ({ isBn, partnerName, partnerId, renderSidebar }) => {
  const { closeDrawer } = useMobileDrawer();
  return (
    <MobileDrawerPortal
      drawerBgClass="bg-[#f4fbf7]"
      hideBelowClass="md:hidden"
      ariaLabel={isBn ? 'ভিআইপি পার্টনার মেনু' : 'VIP Partner Menu'}
    >
      <div className="px-4 py-4 bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <span className="font-extrabold text-sm text-white block truncate">{partnerName}</span>
          <span className="text-xs text-emerald-200 font-mono block">
            {isBn ? 'ভিআইপি মেনু' : 'VIP Menu'} · ID: {partnerId}
          </span>
        </div>
        <button
          type="button"
          onClick={closeDrawer}
          aria-label={isBn ? 'মেনু বন্ধ করুন' : 'Close menu'}
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 active:scale-95 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-1 flex flex-col">
        {renderSidebar(closeDrawer)}
      </div>
    </MobileDrawerPortal>
  );
};

// 16 EXACT VIP PARTNER ACCOUNT MENUS
export type PartnerPortalTab =
  | 'DASHBOARD'             // 1. Partner Dashboard
  | 'MY_PROFILE'            // 2. My Profile
  | 'CAPITAL_INVESTMENT'    // 3. My Capital & Investment
  | 'SHARE_PERCENTAGE'      // 4. My Share Percentage
  | 'MONTHLY_CONTRIBUTION'  // 5. Monthly Contribution
  | 'DEPOSIT_LEDGER'        // 6. Deposit Ledger
  | 'WITHDRAWAL_REQUEST'    // 7. Withdrawal Request
  | 'PROFIT_HISTORY'        // 8. Profit & Payment History
  | 'MEMBERS_DIRECTORY'     // 9. All Members Directory
  | 'LOAN_ACCOUNTS'         // 10. Member Loan Accounts
  | 'ALL_PARTNERS'          // Delegated All Partners Directory
  | 'BUSINESS_PROJECTS'     // 11. Business Projects
  | 'FINANCIAL_STATEMENTS'  // 12. Financial Statements
  | 'RECEIPTS_AGREEMENTS'   // 13. Receipts & Agreements
  | 'NOTICE_BOARD'          // 14. Notice Board
  | 'SUPPORT_CENTER'        // 15. Support Center
  | 'SECURITY';             // 16. Password & Security

export const PartnerPortalDashboard: React.FC<PartnerPortalDashboardProps> = ({
  partnerId,
  lang,
  onLogout,
  somitiNameBn = 'BBL SOMITI',
  somitiNameEn = 'BBL SOMITI',
  logoUrl,
}) => {
  const isBn = lang === 'bn';
  const [partner, setPartner] = useState<PartnerRecord | undefined>(() => {
    if (partnerId) return partnerService.getPartnerById(partnerId);
    const all = partnerService.getAllPartners();
    return all.find((x) => x.status === 'ACTIVE') || all[0];
  });

  // Keep partner in sync when partnerId prop changes
  useEffect(() => {
    if (partnerId) {
      setPartner(partnerService.getPartnerById(partnerId));
    } else {
      const all = partnerService.getAllPartners();
      setPartner(all.find((x) => x.status === 'ACTIVE') || all[0]);
    }
  }, [partnerId]);

  // Sync state whenever actions occur
  const [refreshKey, setRefreshKey] = useState(0);
  const activePartnerIdRef = React.useRef<string | undefined>(partner?.id || partnerId);
  activePartnerIdRef.current = partner?.id || partnerId;

  const reloadData = () => {
    const targetId = activePartnerIdRef.current || partnerId;
    let p = targetId ? partnerService.getPartnerById(targetId) : undefined;
    if (!p && partnerId) {
      p = partnerService.getPartnerById(partnerId);
    }
    if (!p && !partnerId) {
      const all = partnerService.getAllPartners();
      p = all.find((x) => x.status === 'ACTIVE') || all[0];
    }
    setPartner(p);
    setRefreshKey((k) => k + 1);
  };

  useEffect(() => {
    const handleSync = () => reloadData();
    const handleLocalMutated = (ev: Event) => {
      const key = (ev as CustomEvent<{ key?: string }>).detail?.key;
      if (key && key !== 'bbl_partner_share_snapshots_v1') {
        reloadData();
      }
    };
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_partners_wiped', handleSync);
    window.addEventListener('bbl_transactions_updated', handleSync);
    window.addEventListener('bbl_partners_updated', handleSync);
    window.addEventListener('bbl_members_updated', handleSync);
    window.addEventListener('bbl_loans_updated', handleSync);
    window.addEventListener('bbl_receipts_updated', handleSync);
    window.addEventListener('bbl_local_storage_mutated', handleLocalMutated);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_partners_wiped', handleSync);
      window.removeEventListener('bbl_transactions_updated', handleSync);
      window.removeEventListener('bbl_partners_updated', handleSync);
      window.removeEventListener('bbl_members_updated', handleSync);
      window.removeEventListener('bbl_loans_updated', handleSync);
      window.removeEventListener('bbl_receipts_updated', handleSync);
      window.removeEventListener('bbl_local_storage_mutated', handleLocalMutated);
      window.removeEventListener('storage', handleSync);
    };
  }, [partnerId]);

  const [cloudState, setCloudState] = useState<CloudSyncState>(() => cloudSyncService.getState());
  const [cloudConnecting, setCloudConnecting] = useState(false);

  useEffect(() => {
    return cloudSyncService.subscribe(setCloudState);
  }, []);

  usePortalUsageGuard(
    'PARTNER',
    partner?.id || partnerId || '',
    cloudState.userUid,
    cloudState.isCloudAdmin
  );

  const handleConnectAndFlushCloud = async () => {
    setCloudConnecting(true);
    try {
      if (!cloudState.userEmail) {
        const res = await cloudSyncService.connectGoogleCloud();
        if (!res.success) {
          setMessage({ type: 'error', text: res.message });
          return;
        }
        await cloudSyncService.waitForSyncReady(15000);
      }
      const flushRes = await cloudSyncService.flushPendingScopedRequests();
      if (flushRes.errors.length > 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? `ক্লাউডে পাঠাতে সমস্যা হয়েছে: ${flushRes.errors[0]}`
            : `Failed to sync to cloud: ${flushRes.errors[0]}`,
        });
      } else {
        setMessage({
          type: 'success',
          text:
            flushRes.pushedCount > 0
              ? isBn
                ? `সফল! আপনার ${formatNumber(flushRes.pushedCount, lang)}টি অপেক্ষমাণ রিকোয়েস্ট এখন সমিতির মূল হিসাবে যুক্ত হয়েছে।`
                : `Success! Your ${flushRes.pushedCount} pending request(s) have been synced to the society ledger.`
              : isBn
              ? 'Google ক্লাউড লাইভ সিঙ্ক সক্রিয় আছে — আপনার সব রিকোয়েস্ট সমিতির মূল সার্ভারের সাথে সিঙ্ক হচ্ছে।'
              : 'Live cloud sync is active — all your requests are syncing with the central server.',
        });
      }
      reloadData();
    } finally {
      setCloudConnecting(false);
    }
  };

  // Active navigation tab (16-item menu)
  const [activeTab, setActiveTab] = useState<PartnerPortalTab>('DASHBOARD');

  const handleSelectPartnerTab = (tab: PartnerPortalTab, closeDrawer?: () => void) => {
    setActiveTab(tab);
    closeDrawer?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Modals & Selected View Records
  const [selectedMemberForDetail, setSelectedMemberForDetail] = useState<MemberRecord | null>(null);
  const [selectedLoanForDetail, setSelectedLoanForDetail] = useState<MemberLoan | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<OfficialReceipt | null>(null);
  const [showShareCertModal, setShowShareCertModal] = useState(false);
  const [showPartnerCertModal, setShowPartnerCertModal] = useState(false);
  const [showVerifyCertModal, setShowVerifyCertModal] = useState(false);
  const [showVipCardModal, setShowVipCardModal] = useState(false);
  const [showAgreementModal, setShowAgreementModal] = useState(false);
  const [showBankingReportModal, setShowBankingReportModal] = useState(false);
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showProfileUpdateModal, setShowProfileUpdateModal] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [mistakeTarget, setMistakeTarget] = useState<{
    receiptNumber: string;
    invId?: string;
    date: string;
    amount: number;
    purpose?: string;
  } | null>(null);
  const [mistakeType, setMistakeType] = useState<string>('অ্যামাউন্ট বেশি লেখা হয়েছে');
  const [proposedAmount, setProposedAmount] = useState<string>('');
  const [proposedDate, setProposedDate] = useState<string>('');
  const [mistakeNote, setMistakeNote] = useState<string>('');
  const [submittingMistake, setSubmittingMistake] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [careUnreadCount, setCareUnreadCount] = useState<number>(0);

  useEffect(() => {
    if (!partner?.id) return;
    let active = true;
    const syncUnread = () => {
      void customerCareService
        .fetchThreads({ role: 'PARTNER', actorId: partner.id })
        .then((res) => {
          if (!active) return;
          const unread = (res.threads || []).reduce(
            (sum, t) => sum + (t.status !== 'RESOLVED' ? t.unreadForResponders || 0 : 0),
            0
          );
          setCareUnreadCount(unread);
        })
        .catch(() => {});
    };
    syncUnread();
    const unsub = customerCareService.subscribeCustomerCareEvents({
      role: 'PARTNER',
      actorId: partner.id,
      onEvent: (ev) => {
        if (ev.type === 'thread_created' || ev.type === 'thread_updated' || ev.type === 'message_added') {
          syncUnread();
        }
      },
    });
    return () => {
      active = false;
      unsub();
    };
  }, [partner?.id]);
  const [myCertificate, setMyCertificate] = useState<PartnerCertificateRecord | null>(() => {
    let p = partnerId ? partnerService.getPartnerById(partnerId) : undefined;
    if (!p) {
      const all = partnerService.getAllPartners();
      p = all.find((x) => x.status === 'ACTIVE') || all[0];
    }
    if (p && p.status === 'ACTIVE') {
      return partnerCertificateService.getCertificateByPartnerId(p.id);
    }
    return null;
  });

  // Search & Filters in Member Directory
  const [memberSearchTerm, setMemberSearchTerm] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState<
    'ALL' | 'PENDING' | 'LOAN_READY' | 'HAS_LOAN' | 'ACTIVE' | 'INACTIVE'
  >('ALL');

  // Search & Filters in Member Financial Statements (inside FINANCIAL_STATEMENTS tab)
  const [stmtMemberSearch, setStmtMemberSearch] = useState('');
  const [stmtMemberFilter, setStmtMemberFilter] = useState<'ALL' | 'PENDING' | 'LOAN_READY' | 'HAS_LOAN'>('ALL');

  // Search & Filters in Loan Accounts
  const [loanSearchTerm, setLoanSearchTerm] = useState('');
  const [loanStatusFilter, setLoanStatusFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED' | 'OVERDUE'>('ALL');

  // Financial Statement Filters
  const [statementPreset, setStatementPreset] = useState<'ALL' | 'THIS_MONTH' | 'THIS_YEAR' | 'CUSTOM'>('ALL');
  const [statementStartDate, setStatementStartDate] = useState('');
  const [statementEndDate, setStatementEndDate] = useState('');

  // Deposit Form State (Capital Deposit)
  const [depositAmount, setDepositAmount] = useState<number>(10000);
  const [depositDate, setDepositDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [depositMode, setDepositMode] = useState<'DIRECT' | 'REQUEST'>('DIRECT');
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('BANK');
  const [depositPurpose, setDepositPurpose] = useState(
    lang === 'bn' ? 'অংশীদার মূলধন জমা' : 'Partner Capital Deposit'
  );
  const [depositTrxRef, setDepositTrxRef] = useState('');
  const [depositSubmitting, setDepositSubmitting] = useState(false);
  const portalActionLockRef = useRef<boolean>(false);

  // Delegated Member Registration Modal State
  const [showRegisterMemberModal, setShowRegisterMemberModal] = useState(false);
  const [regMemberForm, setRegMemberForm] = useState({
    fullNameBn: '',
    fullNameEn: '',
    fatherOrHusbandName: '',
    motherName: '',
    dateOfBirth: '1992-01-01',
    mobileNumber: '',
    nidNumber: '',
    occupation: lang === 'bn' ? 'ব্যবসা' : 'Business',
    presentAddress: '',
    nomineeName: '',
    nomineeRelation: '',
    nomineeMobile: '',
    nomineeNid: '',
    requestedLoanAmount: 0,
  });
  const [regMemberSubmitting, setRegMemberSubmitting] = useState(false);

  // Read-Only All Partners Detail Modal State
  const [selectedAllPartner, setSelectedAllPartner] = useState<PartnerRecord | null>(null);

  // Unified Proxy Request Modal (Member/Partner Deposit & New Member/Partner Admission Requests)
  const [proxyRequestConfig, setProxyRequestConfig] = useState<{
    tab: ProxyRequestTab;
    memberId?: string;
    partnerId?: string;
  } | null>(null);
  const [showFullPartnerAppModal, setShowFullPartnerAppModal] = useState(false);

  const openProxyRequest = (
    tab: ProxyRequestTab,
    opts?: { memberId?: string; partnerId?: string }
  ) => {
    setProxyRequestConfig({
      tab,
      memberId: opts?.memberId,
      partnerId: opts?.partnerId,
    });
  };

  // Withdrawal Form State
  const [withdrawAccountType, setWithdrawAccountType] = useState<'ADDITIONAL_BALANCE' | 'INITIAL_DEPOSIT'>('ADDITIONAL_BALANCE');
  const [withdrawAmount, setWithdrawAmount] = useState<number>(5000);
  const [withdrawReason, setWithdrawReason] = useState(
    lang === 'bn' ? 'ব্যক্তিগত প্রয়োজন' : 'Personal Need'
  );
  const [withdrawMethod, setWithdrawMethod] = useState<PaymentMethod>('BANK');
  const [withdrawAccount, setWithdrawAccount] = useState('');

  // Profile Update Form State
  const [editMobile, setEditMobile] = useState(partner?.mobileNumber || '');
  const [editEmail, setEditEmail] = useState(partner?.email || '');
  const [editAddress, setEditAddress] = useState(partner?.address || '');
  const [editBankName, setEditBankName] = useState(partner?.bankName || '');
  const [editAccountNumber, setEditAccountNumber] = useState(partner?.accountNumber || '');
  const [editBkashNumber, setEditBkashNumber] = useState(partner?.bkashNumber || '');
  const [editNominee, setEditNominee] = useState(partner?.nominee || '');
  const [editNomineePhone, setEditNomineePhone] = useState(partner?.nomineePhone || '');

  // Support Ticket Form State
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<'INVESTMENT' | 'PROFIT' | 'ACCOUNT' | 'PROJECT' | 'OTHER'>('INVESTMENT');
  const [ticketPriority, setTicketPriority] = useState<'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL');
  const [ticketMessage, setTicketMessage] = useState('');

  // Password Change Form State
  const [currPassword, setCurrPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string; whatsappUrl?: string } | null>(null);
  const partnerStatementPrintRef = useRef<HTMLDivElement | null>(null);

  const buildAdminWhatsappUrl = (text: string): string | undefined => {
    const rawNum = getActiveBranding().whatsappNumber || '';
    const digits = rawNum.replace(/\D/g, '');
    if (!digits) return undefined;
    const normalized = digits.startsWith('01') ? `88${digits}` : digits;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  };

  // Sync Partner Certificate
  useEffect(() => {
    if (partner && partner.status === 'ACTIVE') {
      const existing = partnerCertificateService.getCertificateByPartnerId(partner.id);
      if (existing) {
        setMyCertificate(existing);
      } else {
        partnerCertificateService
          .generateCertificate({
            partnerId: partner.id,
            actor: isBn ? `${partner.partnerName} (অংশীদার)` : `${partner.partnerName} (Partner)`,
          })
          .then((res) => {
            if (res.success && res.certificate) {
              setMyCertificate(res.certificate);
            }
          });
      }
    } else {
      setMyCertificate(null);
    }
  }, [partner, refreshKey]);

  // Calculations & Live Data
  const accountBreakdown = useMemo(() => {
    return partner ? partnerFinancialService.getPartnerAccountBreakdown(partner.id) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const shareCalc = useMemo(() => {
    return partner ? partnerFinancialService.getPartnerShareCalculation(partner.id) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const allShareCalcs = useMemo(() => {
    return partnerFinancialService.getAllPartnersShareCalculations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const shareSnapshots = useMemo(() => {
    return partner ? partnerFinancialService.getShareHistorySnapshots(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const monthlySchedule = useMemo(() => {
    return partner ? partnerFinancialService.getMonthlyContributions(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const agreementTemplate = useMemo(() => {
    void refreshKey;
    return partnerFinancialService.getAgreementTemplate();
  }, [refreshKey]);

  const financialSettings = useMemo(() => {
    void refreshKey;
    return partnerFinancialService.getFinancialSettings();
  }, [refreshKey]);

  const storedSocietyFinancialState = useMemo<FinancialState>(() => {
    void refreshKey;
    try {
      const raw = localStorage.getItem('bbl_user_financial_state');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...EMPTY_FINANCIAL_STATE, ...parsed };
        }
      }
    } catch {}
    return EMPTY_FINANCIAL_STATE;
  }, [refreshKey]);

  const hasSyncedTransactions = useMemo(() => {
    void refreshKey;
    try {
      const raw = localStorage.getItem('bbl_transactions_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.length > 0;
      }
    } catch {}
    return false;
  }, [refreshKey]);

  const preferExpenseFallback = cloudState.status !== 'CONNECTED' && !hasSyncedTransactions;

  const societyFundSummary = useMemo(() => {
    void refreshKey;
    return getSomitiAvailableFundSummary(undefined, {
      generalExpensesFallback: storedSocietyFinancialState.totalApprovedExpenses,
      preferGeneralExpensesFallback: preferExpenseFallback,
    });
  }, [refreshKey, storedSocietyFinancialState.totalApprovedExpenses, preferExpenseFallback]);

  const societyLiveState = useMemo(() => {
    void refreshKey;
    return buildLiveFinancialState(storedSocietyFinancialState, undefined, {
      generalExpensesFallback: storedSocietyFinancialState.totalApprovedExpenses,
      preferGeneralExpensesFallback: preferExpenseFallback,
    });
  }, [refreshKey, storedSocietyFinancialState, preferExpenseFallback]);

  const perms = useMemo(() => {
    return { ...DEFAULT_PARTNER_PERMISSIONS, ...(partner?.permissions || {}) };
  }, [partner]);

  // Application Record for official 2-page agreement printing ("অংশীদার সদস্যপদ ও অঙ্গীকারনামা")
  const applicationForAgreement = useMemo<PartnerApplicationRecord | null>(() => {
    if (!partner) return null;
    return buildAgreementApplicationForPartner(partner);
  }, [partner, refreshKey]);

  // Live Core Data from Member and Business Repositories
  const allMembers = useMemo(() => memberService.getAllMembers(), [refreshKey]);
  const allLoans = useMemo(() => memberService.getAllLoans(), [refreshKey]);
  const allLoanRequests = useMemo(() => memberService.getAllLoanRequests(), [refreshKey]);
  const allPaymentRequests = useMemo(() => memberService.getAllPaymentRequests(), [refreshKey]);
  const allReceipts = useMemo(() => memberService.getAllReceipts(), [refreshKey]);

  const memberSnapshotsById = useMemo(() => {
    const map = new Map<string, MemberPartnerSnapshot>();
    allMembers.forEach((m) => {
      map.set(
        m.id,
        buildMemberPartnerSnapshot(m, allLoans, allLoanRequests, allPaymentRequests, allReceipts)
      );
    });
    return map;
  }, [allMembers, allLoans, allLoanRequests, allPaymentRequests, allReceipts]);

  const memberCategoryCounts = useMemo(() => {
    let active = 0;
    let pending = 0;
    let loanReady = 0;
    let hasLoan = 0;
    let inactive = 0;
    memberSnapshotsById.forEach((snap) => {
      if (snap.member.status === 'ACTIVE') active += 1;
      else inactive += 1;
      if (snap.isPending) pending += 1;
      if (snap.isReadyForNewLoan) loanReady += 1;
      if (snap.activeLoans.length > 0) hasLoan += 1;
    });
    return { total: allMembers.length, active, pending, loanReady, hasLoan, inactive };
  }, [allMembers.length, memberSnapshotsById]);
  const activeLoanMonthlyProfitByMember = useMemo(() => {
    const map = new Map<string, { monthlyInstallment: number; monthlyProfit: number }>();
    for (const l of allLoans) {
      if (l.loanStatus !== 'ACTIVE' && l.loanStatus !== 'OVERDUE') continue;
      const instCount = Number(l.installmentCount || l.totalInstallments || 1);
      const instAmt =
        Number(l.monthlyInstallmentAmount || l.regularInstallmentAmount || 0) > 0
          ? Number(l.monthlyInstallmentAmount || l.regularInstallmentAmount)
          : Math.round((l.totalPayableAmount || 0) / Math.max(1, instCount));
      const profitPerInst = instCount > 0 ? (l.totalProfitAmount || 0) / instCount : 0;
      const mult = l.repaymentFrequency === 'WEEKLY' ? 4 : 1;
      const prev = map.get(l.memberId) || { monthlyInstallment: 0, monthlyProfit: 0 };
      map.set(l.memberId, {
        monthlyInstallment: prev.monthlyInstallment + Math.round(instAmt * mult),
        monthlyProfit: prev.monthlyProfit + Math.round(profitPerInst * mult),
      });
    }
    return map;
  }, [allLoans]);
  const memberDashboardMetrics = useMemo(() => memberService.getDashboardMetrics(), [refreshKey]);
  const allBusinesses = useMemo(() => businessService.getAllBusinesses(), [refreshKey]);
  const allPartnersDirectory = useMemo(
    () =>
      deduplicatePartnerList(
        partnerService.getAllPartners(),
        partnerService.getAllInvestments()
      ).partners,
    [refreshKey]
  );
  const allPartnersDashboardStats = useMemo(() => partnerFinancialService.getDashboardStatistics(), [refreshKey]);
  const allPartnersRankingGraphData = useMemo(() => {
    const shareCalcMap = new Map(allShareCalcs.map((sc) => [sc.partnerId, sc]));
    const rows = allPartnersDirectory.map((p) => {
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
  }, [allPartnersDirectory, allShareCalcs]);

  // Partner's strictly private data (with deterministic chronological waterfall allocation)
  const partnerInvestments = useMemo(() => {
    if (!partner) return [];
    const raw = partnerService.getInvestmentsByPartner(partner.id);
    const target = partner.initialDepositAmount || financialSettings.initialDepositTarget || 10000;
    const chronological = [...raw].sort(compareInvestmentsChronological);
    let runningInit = 0;
    const allocMap = new Map<string, { toInit: number; toAdd: number }>();
    for (const inv of chronological) {
      if (inv.approvalStatus === 'APPROVED') {
        const needed = Math.max(0, target - runningInit);
        const toInit = Math.min(inv.amount, needed);
        const toAdd = Math.max(0, inv.amount - toInit);
        runningInit += toInit;
        allocMap.set(inv.id, { toInit, toAdd });
      } else {
        allocMap.set(inv.id, { toInit: 0, toAdd: 0 });
      }
    }
    return raw.map((inv) => {
      const alloc = allocMap.get(inv.id);
      return alloc
        ? { ...inv, allocatedToInitial: alloc.toInit, allocatedToAdditional: alloc.toAdd }
        : inv;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey, financialSettings.initialDepositTarget]);

  const partnerWithdrawals = useMemo(() => {
    return partner ? partnerService.getWithdrawalsByPartner(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const partnerRequests = useMemo(() => {
    return partner ? partnerService.getPartnerPaymentRequests(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const partnerAllocations = useMemo(() => {
    return partner ? partnerService.getProfitAllocationsByPartner(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const partnerPayments = useMemo(() => {
    return partner ? partnerService.getProfitPaymentsByPartner(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const partnerProfileRequests = useMemo(() => {
    return partner ? partnerService.getProfileUpdateRequestsByPartner(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const partnerTickets = useMemo(() => {
    return partner ? partnerService.getSupportTicketsByPartner(partner.id) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, refreshKey]);

  const partnerActorIds = useMemo(
    () =>
      partner
        ? [partner.id, partner.partnerCode].filter((x): x is string => Boolean(x))
        : [],
    [partner]
  );

  const allNotices = useMemo(() => {
    const legacy = partnerService.getAllNotices().map((l) => ({
      id: l.id,
      title: l.title,
      content: l.content,
      date: l.date,
      publishedBy: l.publishedBy,
      priority: 'NORMAL' as const,
      cardHeading: 'বিশেষ বিজ্ঞপ্তি',
      closingLine: 'ধন্যবাদান্তে,',
      authorityLabel: `${getActiveBranding().englishName || 'BBL SOMITI'} কর্তৃপক্ষ`,
      targetRecipientIds: undefined as string[] | undefined,
    }));
    const central = noticeService.getPublishedNotices('PARTNERS', partnerActorIds).map((n) => ({
      id: n.id,
      title: n.title,
      content: n.content,
      date: n.publishedDate,
      publishedBy: n.author,
      priority: n.priority,
      cardHeading: n.cardHeading,
      closingLine: n.closingLine,
      authorityLabel: n.authorityLabel,
      targetRecipientIds: n.targetRecipientIds,
    }));
    const seen = new Set(central.map((c) => c.id));
    return [...central, ...legacy.filter((l) => !seen.has(l.id))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, partnerActorIds]);

  // Filtered members for Menu 9
  const filteredMembers = useMemo(() => {
    return allMembers.filter((m) => {
      const q = memberSearchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        m.fullNameBn.toLowerCase().includes(q) ||
        m.fullNameEn.toLowerCase().includes(q) ||
        m.mobileNumber.includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.userId && m.userId.toLowerCase().includes(q));

      if (!matchSearch) return false;

      const snap = memberSnapshotsById.get(m.id);
      if (memberStatusFilter === 'ACTIVE') return m.status === 'ACTIVE';
      if (memberStatusFilter === 'INACTIVE') return m.status !== 'ACTIVE';
      if (memberStatusFilter === 'PENDING') return Boolean(snap?.isPending);
      if (memberStatusFilter === 'LOAN_READY') return Boolean(snap?.isReadyForNewLoan);
      if (memberStatusFilter === 'HAS_LOAN') return Boolean(snap && snap.activeLoans.length > 0);
      return true;
    });
  }, [allMembers, memberSearchTerm, memberStatusFilter, memberSnapshotsById]);

  const filteredStatementMembers = useMemo(() => {
    return allMembers.filter((m) => {
      const q = stmtMemberSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        m.fullNameBn.toLowerCase().includes(q) ||
        m.fullNameEn.toLowerCase().includes(q) ||
        m.mobileNumber.includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.userId && m.userId.toLowerCase().includes(q));
      if (!matchSearch) return false;
      const snap = memberSnapshotsById.get(m.id);
      if (stmtMemberFilter === 'PENDING') return Boolean(snap?.isPending);
      if (stmtMemberFilter === 'LOAN_READY') return Boolean(snap?.isReadyForNewLoan);
      if (stmtMemberFilter === 'HAS_LOAN') return Boolean(snap && snap.activeLoans.length > 0);
      return true;
    });
  }, [allMembers, stmtMemberSearch, stmtMemberFilter, memberSnapshotsById]);

  // Filtered loans for Menu 10
  const filteredLoans = useMemo(() => {
    return allLoans.filter((l) => {
      const q = loanSearchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        l.id.toLowerCase().includes(q) ||
        l.memberName.toLowerCase().includes(q) ||
        l.memberId.toLowerCase().includes(q);

      if (!matchSearch) return false;

      if (loanStatusFilter === 'ACTIVE') return l.loanStatus === 'ACTIVE';
      if (loanStatusFilter === 'COMPLETED') return l.loanStatus === 'COMPLETED';
      if (loanStatusFilter === 'OVERDUE') return l.loanStatus === 'OVERDUE';
      return true;
    });
  }, [allLoans, loanSearchTerm, loanStatusFilter]);

  // Financial Statement Ledger
  const statementData = useMemo(() => {
    if (!partner) {
      return {
        items: [],
        openingCapital: 0,
        openingProfit: 0,
        closingCapital: 0,
        closingProfit: 0,
        totalInvested: 0,
        totalCapitalReturned: 0,
        totalProfitAllocated: 0,
        totalProfitPaid: 0,
      };
    }

    let start = statementStartDate;
    let end = statementEndDate;

    if (statementPreset === 'THIS_MONTH') {
      const now = new Date();
      start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    } else if (statementPreset === 'THIS_YEAR') {
      const now = new Date();
      start = `${now.getFullYear()}-01-01`;
    }

    return partnerService.getPartnerFinancialStatement(partner.id, start || undefined, end || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, statementPreset, statementStartDate, statementEndDate, refreshKey]);

  if (!partner) {
    const allPartners = partnerService.getAllPartners();
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#E2F1F8] via-[#F4F9FD] to-[#D9EDF7] flex items-center justify-center p-4">
        <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-2xl max-w-lg w-full text-center space-y-5 border border-slate-200">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-200 text-blue-700 mx-auto flex items-center justify-center shadow-inner">
            <Building2 className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-800 font-bengali">
              {allPartners.length > 0
                ? isBn ? 'অংশীদার একাউন্ট নির্বাচন করুন' : 'Select Partner Account'
                : isBn ? 'কোনো অংশীদার একাউন্ট পাওয়া যায়নি' : 'No Partner Account Found'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 font-bengali mt-1.5 leading-relaxed">
              {allPartners.length > 0
                ? isBn
                  ? 'অনুরোধকৃত অংশীদার অ্যাকাউন্টটি সরাসরি চিহ্নিত করা যায়নি। নিচের তালিকা থেকে অ্যাকাউন্ট নির্বাচন করুন অথবা পুনরায় লগইন করুন।'
                  : 'The requested partner account could not be identified directly. Please select an account below or sign in again.'
                : isBn
                ? 'ডাটাবেসে বর্তমানে কোনো সক্রিয় অংশীদার নিবন্ধিত নেই। মূল অফিস প্যানেল থেকে অংশীদার আবেদন অনুমোদন করুন।'
                : 'No active partners are currently registered in the database. Please approve a partner application from the main office panel.'}
            </p>
          </div>

          {allPartners.length > 0 && (
            <div className="space-y-2 text-left bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <span className="text-xs font-bold text-slate-500 font-bengali block mb-1">
                {isBn ? 'বিদ্যমান পার্টনার অ্যাকাউন্টসমূহ:' : 'Existing Partner Accounts:'}
              </span>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {allPartners.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setPartner(p);
                      try {
                        localStorage.setItem('bbl_logged_partner_id', p.id);
                      } catch {}
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 transition-all flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-800 font-bengali">{p.partnerName}</div>
                      <div className="text-xs text-slate-400 font-mono">ID: {p.id} · {p.mobileNumber}</div>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono">
                      {p.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              onClick={onLogout}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-bold font-bengali cursor-pointer transition-all shadow-md shadow-blue-600/20"
            >
              {isBn ? 'লগইন পেজে ফিরে যান' : 'Return to Login Page'}
            </button>
            <button
              onClick={() => {
                try {
                  localStorage.setItem('bbl_active_view', 'DASHBOARD');
                  window.location.reload();
                } catch {}
              }}
              className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-bold font-bengali cursor-pointer transition-all border border-slate-200"
            >
              {isBn ? 'মূল ড্যাশবোর্ডে যান' : 'Go to Main Dashboard'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- ACTIONS ---

  // Live simulation for deposit modal
  const depositModalPreview = useMemo(() => {
    const amt = Number(depositAmount) || 0;
    const target = accountBreakdown?.initialDepositTarget || 10000;
    const currentInit = accountBreakdown?.currentInitialDeposit || 0;
    const remainingInit = accountBreakdown?.remainingInitialDeposit || 0;

    const toInitial = Math.min(amt, remainingInit);
    const toAdditional = Math.max(0, amt - toInitial);
    const newInitial = currentInit + toInitial;
    const isTargetMet = newInitial >= target;

    const unpaidMonthlyTotal = (monthlySchedule || [])
      .filter((m) => m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID')
      .reduce((sum, m) => sum + m.outstandingAmount, 0);

    const availableAdditional = (accountBreakdown?.currentAdditionalBalance || 0) + toAdditional;
    const autoDeductibleMonthly = Math.min(toAdditional > 0 ? availableAdditional : 0, unpaidMonthlyTotal);
    const remainingAdditionalAfterMonthly = Math.max(0, availableAdditional - autoDeductibleMonthly);
    const newTotalDeposits = (accountBreakdown?.totalExternalDeposits || 0) + amt;

    return {
      toInitial,
      toAdditional,
      newInitial,
      isTargetMet,
      remainingAfter: Math.max(0, target - newInitial),
      autoDeductibleMonthly,
      remainingAdditionalAfterMonthly,
      newTotalDeposits,
    };
  }, [depositAmount, accountBreakdown, monthlySchedule]);

  // Handle Capital Deposit (Always submits an Office Payment Request & syncs to Firestore)
  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (portalActionLockRef.current || depositSubmitting) return;
    portalActionLockRef.current = true;
    setDepositSubmitting(true);

    try {
      if (depositAmount <= 0) {
        setMessage({
          type: 'error',
          text: isBn ? 'জমার পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Deposit amount must be greater than 0.',
        });
        return;
      }

      const effectiveDate = depositDate || new Date().toISOString().split('T')[0];
      const reqRes = partnerService.submitPartnerPaymentRequest({
        partnerId: partner.id,
        type: 'PARTNER_CAPITAL_DEPOSIT',
        requestedAmount: depositAmount,
        paymentMethod: depositMethod,
        depositDate: depositDate || undefined,
        transactionReference: depositTrxRef.trim() || undefined,
        notes: depositPurpose
          ? isBn
            ? `${depositPurpose} (তারিখ: ${effectiveDate})`
            : `${depositPurpose} (Date: ${effectiveDate})`
          : isBn
          ? `ডিপোজিট তারিখ: ${effectiveDate}`
          : `Deposit Date: ${effectiveDate}`,
      });

      if (reqRes.success) {
        const flushRes = await cloudSyncService.flushPendingScopedRequests();
        setShowDepositModal(false);
        setDepositTrxRef('');
        reloadData();

        if (flushRes.needsGoogleAuth) {
          const waText = isBn
            ? `BBL SOMITI — পার্টনার মূলধন জমা অনুরোধ\nপার্টনার: ${partner.partnerName} (${partner.id})\nপরিমাণ: ৳ ${depositAmount.toLocaleString()}\nমাধ্যম: ${depositMethod}${depositTrxRef ? `\nTrxID: ${depositTrxRef}` : ''}\nতারিখ: ${depositDate}\nউদ্দেশ্য: ${depositPurpose || 'মূলধন জমা'}`
            : `BBL SOMITI — Partner Capital Deposit Request\nPartner: ${partner.partnerName} (${partner.id})\nAmount: ৳ ${depositAmount.toLocaleString()}\nMethod: ${depositMethod}${depositTrxRef ? `\nTrxID: ${depositTrxRef}` : ''}\nDate: ${depositDate}\nPurpose: ${depositPurpose || 'Capital Deposit'}`;
          setMessage({
            type: 'error',
            text: isBn
              ? `৳ ${depositAmount.toLocaleString()} রিকোয়েস্ট আপনার ফোনে সেভ হয়েছে। সমিতির অফিস ড্যাশবোর্ডে সরাসরি পাঠাতে "অনলাইনে যুক্ত হোন" অথবা WhatsApp বাটনে চাপ দিন।`
              : `৳ ${depositAmount.toLocaleString()} request saved on this device. Connect online or tap WhatsApp to notify the office.`,
            whatsappUrl: buildAdminWhatsappUrl(waText),
          });
        } else if (flushRes.errors.length > 0) {
          setMessage({
            type: 'success',
            text: isBn
              ? `৳ ${depositAmount.toLocaleString()} মূলধন ডিপোজিট রিকোয়েস্ট সফলভাবে জমা হয়েছে এবং অফিস যাচাইয়ের অপেক্ষায় রয়েছে।`
              : `৳ ${depositAmount.toLocaleString()} capital deposit request submitted and pending office verification.`,
          });
        } else {
          setMessage({
            type: 'success',
            text: isBn
              ? `৳ ${depositAmount.toLocaleString()} মূলধন ডিপোজিট রিকোয়েস্ট সরাসরি সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে। অনুমোদন করলেই আপনার হিসাবে যুক্ত হবে।`
              : `৳ ${depositAmount.toLocaleString()} capital deposit request sent directly to the approval center. It will be credited once approved.`,
          });
        }
      } else {
        setMessage({ type: 'error', text: reqRes.message });
      }
    } finally {
      setDepositSubmitting(false);
      portalActionLockRef.current = false;
    }
  };

  // Handle Delegated Member Registration Submit
  const handleRegisterMemberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner || !perms.canRegisterMembers) return;
    if (!regMemberForm.fullNameBn.trim() || !regMemberForm.mobileNumber.trim()) {
      setMessage({
        type: 'error',
        text: isBn
          ? 'সদস্যের বাংলা নাম ও মোবাইল নম্বর প্রদান করা আবশ্যক।'
          : 'Member name and mobile number are required.',
      });
      return;
    }

    setRegMemberSubmitting(true);
    try {
      const fees = memberService.calculateInitialFees(Number(regMemberForm.requestedLoanAmount) || 0);
      const created = memberService.createMember(
        {
          hasLoginAccount: false,
          fullNameBn: regMemberForm.fullNameBn.trim(),
          fullNameEn: regMemberForm.fullNameEn.trim() || regMemberForm.fullNameBn.trim(),
          fatherOrHusbandName: regMemberForm.fatherOrHusbandName.trim() || 'তথ্য সংরক্ষিত',
          motherName: regMemberForm.motherName.trim() || 'তথ্য সংরক্ষিত',
          dateOfBirth: regMemberForm.dateOfBirth || '1992-01-01',
          mobileNumber: regMemberForm.mobileNumber.trim(),
          nidNumber: regMemberForm.nidNumber.trim() || 'PENDING-NID',
          address: regMemberForm.presentAddress.trim() || 'ঢাকা, বাংলাদেশ',
          presentAddress: regMemberForm.presentAddress.trim() || 'ঢাকা, বাংলাদেশ',
          occupation: regMemberForm.occupation.trim() || 'ব্যবসা',
          admissionDate: new Date().toISOString().split('T')[0],
          status: 'ACTIVE',
          requestedInitialLoanAmount: Number(regMemberForm.requestedLoanAmount) || 0,
          admissionFeeRequired: fees.admissionFee,
          admissionFeePaid: 0,
          admissionFeeStatus: 'PENDING',
          insuranceFeeRequired: fees.insuranceFee,
          insuranceFeePaid: 0,
          insuranceStatus: 'PENDING',
          initialSavingsRequired: fees.initialSavings,
          initialSavingsPaid: 0,
          initialSavingsStatus: 'PENDING',
          nominee: regMemberForm.nomineeName.trim()
            ? {
                name: regMemberForm.nomineeName.trim(),
                relation: regMemberForm.nomineeRelation.trim() || 'আত্মীয়',
                mobile: regMemberForm.nomineeMobile.trim(),
                nid: regMemberForm.nomineeNid.trim(),
                sharePercent: 100,
              }
            : undefined,
          documents: [],
          totalLoansTakenCount: 0,
          totalLoanDisbursedAmount: 0,
          totalLoanPrincipalPaid: 0,
          totalLoanProfitPaid: 0,
          currentLoanOutstanding: 0,
          totalSavingsDeposits: 0,
          totalSavingsWithdrawals: 0,
          currentSavingsBalance: 0,
        },
        `${partner.partnerName} (${partner.id})`
      );

      setShowRegisterMemberModal(false);
      setRegMemberForm({
        fullNameBn: '',
        fullNameEn: '',
        fatherOrHusbandName: '',
        motherName: '',
        dateOfBirth: '1992-01-01',
        mobileNumber: '',
        nidNumber: '',
        occupation: isBn ? 'ব্যবসা' : 'Business',
        presentAddress: '',
        nomineeName: '',
        nomineeRelation: '',
        nomineeMobile: '',
        nomineeNid: '',
        requestedLoanAmount: 0,
      });
      reloadData();
      setMessage({
        type: 'success',
        text: isBn
          ? `নতুন সদস্য ${created.fullNameBn} (${created.id}) সফলভাবে নিবন্ধিত হয়েছে।`
          : `New member ${created.fullNameEn || created.fullNameBn} (${created.id}) registered successfully.`,
      });
    } finally {
      setRegMemberSubmitting(false);
    }
  };

  // Handle Capital Withdrawal Request
  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (portalActionLockRef.current) return;
    portalActionLockRef.current = true;
    try {
      if (withdrawAmount <= 0) {
        setMessage({
          type: 'error',
          text: isBn ? 'উত্তোলনের পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Withdrawal amount must be greater than 0.',
        });
        return;
      }

      const res = partnerFinancialService.requestWithdrawal({
        partnerId: partner.id,
        fromAccount: withdrawAccountType,
        amount: withdrawAmount,
        reason: withdrawReason,
        paymentMethod: withdrawMethod,
        bankAccountOrWallet: withdrawAccount || undefined,
      });

      if (res.success) {
        const flushRes = await cloudSyncService.flushPendingScopedRequests();
        setShowWithdrawModal(false);
        setWithdrawAccount('');
        reloadData();
        if (flushRes.needsGoogleAuth) {
          const waText = isBn
            ? `BBL SOMITI — পার্টনার উত্তোলন অনুরোধ\nপার্টনার: ${partner.partnerName} (${partner.id})\nপরিমাণ: ৳ ${withdrawAmount.toLocaleString()}\nমাধ্যম: ${withdrawMethod}\nকারণ: ${withdrawReason}`
            : `BBL SOMITI — Partner Withdrawal Request\nPartner: ${partner.partnerName} (${partner.id})\nAmount: ৳ ${withdrawAmount.toLocaleString()}\nMethod: ${withdrawMethod}\nReason: ${withdrawReason}`;
          setMessage({
            type: 'error',
            text: isBn
              ? 'উত্তোলন রিকোয়েস্ট আপনার ফোনে সেভ হয়েছে। অফিসের কাছে পাঠাতে "অনলাইনে যুক্ত হোন" অথবা WhatsApp বাটনে চাপ দিন।'
              : 'Withdrawal request saved on this device. Connect online or tap WhatsApp to notify the office.',
            whatsappUrl: buildAdminWhatsappUrl(waText),
          });
        } else {
          setMessage({ type: 'success', text: res.message });
        }
      } else {
        setMessage({ type: 'error', text: res.message });
      }
    } finally {
      portalActionLockRef.current = false;
    }
  };

  // Handle Monthly Contribution Balance-Adjustment Request (Requires Initial Deposit 100% + Verification)
  const handleMonthlyAutoDeduction = async (monthKey: string) => {
    if (!partner || portalActionLockRef.current) return;
    portalActionLockRef.current = true;
    try {
      const remInit = accountBreakdown?.remainingInitialDeposit || 0;
      if (remInit > 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? `আপনার প্রাথমিক জমা (৳ ${(accountBreakdown?.initialDepositTarget || 10000).toLocaleString()}) এখনো পূর্ণ হয়নি (বাকি: ৳ ${remInit.toLocaleString()})। প্রাথমিক জমা ১০০% পূর্ণ হলে তবেই অতিরিক্ত ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয় করা যাবে।`
            : `Your Initial Deposit target is incomplete (Remaining: ৳ ${remInit.toLocaleString()}). Monthly settlement is unlocked only after Initial Deposit reaches 100%.`,
        });
        return;
      }

      const avail = accountBreakdown?.currentAdditionalBalance || 0;
      if (avail <= 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ নেই। অনুগ্রহ করে মূলধন ডিপোজিট করুন।'
            : 'Insufficient Additional Balance. Please make a capital deposit first.',
        });
        return;
      }

      const existingPending = partnerRequests.find(
        (r) =>
          r.status === 'PENDING' &&
          (r.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION' || r.type === 'PARTNER_MONTHLY_CONTRIBUTION') &&
          (r.monthKey === monthKey || r.monthKeys?.includes(monthKey))
      );
      if (existingPending) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'এই মাসের চাঁদা সমন্বয় বা জমার একটি রিকোয়েস্ট ইতিমধ্যেই যাচাইয়ের অপেক্ষায় রয়েছে।'
            : 'A settlement request for this month is already pending review.',
        });
        return;
      }

      const rec = monthlySchedule.find((m) => m.monthKey === monthKey);
      const needed = rec ? Math.max(0, rec.outstandingAmount) : 0;
      const adjustAmount = Math.min(avail, needed > 0 ? needed : financialSettings.monthlyContributionAmount || 2500);

      if (adjustAmount <= 0) {
        setMessage({
          type: 'error',
          text: isBn ? 'সমন্বয়ের জন্য বকেয়া পরিমাণ পাওয়া যায়নি।' : 'No due amount found to settle.',
        });
        return;
      }

      const monthLabelDisplay = partnerFinancialService.formatMonthKey(monthKey, lang);
      const reqRes = partnerService.submitPartnerPaymentRequest({
        partnerId: partner.id,
        type: 'PARTNER_MONTHLY_BALANCE_DEDUCTION',
        requestedAmount: adjustAmount,
        paymentMethod: 'CASH',
        monthKey,
        monthKeys: [monthKey],
        notes: isBn
          ? `${monthLabelDisplay} মাসের চাঁদা অতিরিক্ত ব্যালেন্স থেকে সমন্বয়ের অনুরোধ`
          : `Request to settle ${monthLabelDisplay} monthly fee from Additional Balance`,
      });

      if (reqRes.success) {
        const flushRes = await cloudSyncService.flushPendingScopedRequests();
        reloadData();
        if (flushRes.needsGoogleAuth) {
          const waText = isBn
            ? `BBL SOMITI — পার্টনার ব্যালেন্স সমন্বয় অনুরোধ\nপার্টনার: ${partner.partnerName} (${partner.id})\nমাস: ${monthLabelDisplay}\nপরিমাণ: ৳ ${adjustAmount.toLocaleString()}`
            : `BBL SOMITI — Partner Balance Settlement Request\nPartner: ${partner.partnerName} (${partner.id})\nMonth: ${monthLabelDisplay}\nAmount: ৳ ${adjustAmount.toLocaleString()}`;
          setMessage({
            type: 'error',
            text: isBn
              ? 'সমন্বয় রিকোয়েস্ট ফোনে সেভ হয়েছে। অফিসে সরাসরি পাঠাতে "অনলাইনে যুক্ত হোন" অথবা WhatsApp বাটনে চাপ দিন।'
              : 'Settlement request saved on device. Connect online or tap WhatsApp to notify the office.',
            whatsappUrl: buildAdminWhatsappUrl(waText),
          });
        } else {
          setMessage({
            type: 'success',
            text: isBn
              ? `${monthLabelDisplay} মাসের ৳${adjustAmount.toLocaleString()} অতিরিক্ত ব্যালেন্স থেকে সমন্বয়ের রিকোয়েস্ট সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে। অনুমোদন করলেই তা কার্যকর হবে।`
              : `Settlement request for ${monthLabelDisplay} (৳${adjustAmount.toLocaleString()}) has been submitted for verification.`,
          });
        }
      } else {
        setMessage({ type: 'error', text: reqRes.message });
      }
    } finally {
      portalActionLockRef.current = false;
    }
  };

  // Handle Monthly Balance-Adjustment Request for all unpaid months (Requires Initial Deposit 100% + Verification)
  const handleDeductAllUnpaid = async () => {
    if (!partner || portalActionLockRef.current) return;
    portalActionLockRef.current = true;
    try {
      const unpaid = monthlySchedule.filter((m) => m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID');
      if (unpaid.length === 0) {
        setMessage({ type: 'success', text: isBn ? 'কোনো বকেয়া চাঁদা নেই।' : 'No unpaid monthly contributions.' });
        return;
      }

      const remInit = accountBreakdown?.remainingInitialDeposit || 0;
      if (remInit > 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? `আপনার প্রাথমিক জমা (৳ ${(accountBreakdown?.initialDepositTarget || 10000).toLocaleString()}) এখনো পূর্ণ হয়নি (বাকি: ৳ ${remInit.toLocaleString()})। আগে প্রাথমিক জমা পূর্ণ হলে অতিরিক্ত ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয় করা যাবে।`
            : `Initial Deposit target is incomplete (Remaining: ৳ ${remInit.toLocaleString()}). Monthly settlement is locked until Initial Deposit reaches 100%.`,
        });
        return;
      }

      const avail = accountBreakdown?.currentAdditionalBalance || 0;
      if (avail <= 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ না থাকায় সমন্বয় রিকোয়েস্ট পাঠানো সম্ভব হয়নি। অনুগ্রহ করে মূলধন জমা দিন।'
            : 'Insufficient Additional Balance to settle monthly contributions. Please submit a capital deposit first.',
        });
        return;
      }

      const pendingMonthKeys = new Set<string>();
      partnerRequests
        .filter(
          (r) =>
            r.status === 'PENDING' &&
            (r.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION' || r.type === 'PARTNER_MONTHLY_CONTRIBUTION')
        )
        .forEach((r) => {
          if (r.monthKey) pendingMonthKeys.add(r.monthKey);
          if (r.monthKeys) r.monthKeys.forEach((k) => pendingMonthKeys.add(k));
        });

      const eligibleUnpaid = unpaid.filter((m) => !pendingMonthKeys.has(m.monthKey));
      if (eligibleUnpaid.length === 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'বকেয়া মাসগুলোর সমন্বয় রিকোয়েস্ট ইতিমধ্যেই যাচাইয়ের অপেক্ষায় রয়েছে।'
            : 'Settlement requests for the unpaid months are already pending review.',
        });
        return;
      }

      let remaining = avail;
      const selectedMonths: typeof eligibleUnpaid = [];
      let totalReqAmount = 0;

      for (const m of eligibleUnpaid) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, m.outstandingAmount);
        if (take > 0) {
          selectedMonths.push(m);
          totalReqAmount += take;
          remaining -= take;
        }
      }

      if (selectedMonths.length === 0 || totalReqAmount <= 0) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ না থাকায় সমন্বয় রিকোয়েস্ট পাঠানো সম্ভব হয়নি।'
            : 'Insufficient Additional Balance to submit settlement request.',
        });
        return;
      }

      const monthKeys = selectedMonths.map((m) => m.monthKey);
      const monthLabels = selectedMonths
        .map((m) => partnerFinancialService.formatMonthKey(m.monthKey, lang))
        .join(', ');
      const reqRes = partnerService.submitPartnerPaymentRequest({
        partnerId: partner.id,
        type: 'PARTNER_MONTHLY_BALANCE_DEDUCTION',
        requestedAmount: totalReqAmount,
        paymentMethod: 'CASH',
        monthKey: monthKeys[0],
        monthKeys,
        notes: isBn
          ? `${selectedMonths.length} টি মাসের (${monthLabels}) চাঁদা অতিরিক্ত ব্যালেন্স থেকে সমন্বয়ের অনুরোধ`
          : `Request to settle ${selectedMonths.length} month(s) (${monthLabels}) from Additional Balance`,
      });

      if (reqRes.success) {
        const flushRes = await cloudSyncService.flushPendingScopedRequests();
        reloadData();
        if (flushRes.needsGoogleAuth) {
          const waText = isBn
            ? `BBL SOMITI — পার্টনার ব্যালেন্স সমন্বয় অনুরোধ\nপার্টনার: ${partner.partnerName} (${partner.id})\nমাসসমূহ: ${monthLabels}\nমোট পরিমাণ: ৳ ${totalReqAmount.toLocaleString()}`
            : `BBL SOMITI — Partner Balance Settlement Request\nPartner: ${partner.partnerName} (${partner.id})\nMonths: ${monthLabels}\nTotal Amount: ৳ ${totalReqAmount.toLocaleString()}`;
          setMessage({
            type: 'error',
            text: isBn
              ? 'সমন্বয় রিকোয়েস্ট ফোনে সেভ হয়েছে। অফিসে সরাসরি পাঠাতে "অনলাইনে যুক্ত হোন" অথবা WhatsApp বাটনে চাপ দিন।'
              : 'Settlement request saved on device. Connect online or tap WhatsApp to notify the office.',
            whatsappUrl: buildAdminWhatsappUrl(waText),
          });
        } else {
          setMessage({
            type: 'success',
            text: isBn
              ? `${formatNumber(selectedMonths.length, lang)} টি মাসের (৳${totalReqAmount.toLocaleString()}) অতিরিক্ত ব্যালেন্স থেকে সমন্বয়ের রিকোয়েস্ট সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে। যাচাই করে একসেপ্ট করলে চাঁদা সমন্বয় হবে।`
              : `Settlement request for ${selectedMonths.length} month(s) (৳${totalReqAmount.toLocaleString()}) has been sent for verification.`,
          });
        }
      } else {
        setMessage({ type: 'error', text: reqRes.message });
      }
    } finally {
      portalActionLockRef.current = false;
    }
  };

  // Handle Support Ticket Submit
  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMessage.trim()) {
      setMessage({
        type: 'error',
        text: isBn ? 'বিষয় ও বার্তা উভয়ই পূরণ করুন।' : 'Please enter both subject and message.',
      });
      return;
    }

    const res = partnerService.submitSupportTicket({
      partnerId: partner.id,
      subject: ticketSubject.trim(),
      category: ticketCategory,
      priority: ticketPriority,
      message: ticketMessage.trim(),
    });

    if (res.success) {
      await cloudSyncService.flushPendingScopedRequests();
      setMessage({ type: 'success', text: res.message });
      setShowTicketModal(false);
      setTicketSubject('');
      setTicketMessage('');
      reloadData();
    } else {
      setMessage({ type: 'error', text: res.message });
    }
  };

  const openMistakeModalFromInv = (inv: PartnerInvestmentRecord) => {
    setMistakeTarget({
      receiptNumber: inv.generatedReceiptNumber || '',
      invId: inv.id,
      date: inv.date,
      amount: inv.amount,
      purpose: inv.purpose,
    });
    setMistakeType('অ্যামাউন্ট বেশি লেখা হয়েছে');
    setProposedAmount(String(inv.amount));
    setProposedDate(inv.date);
    setMistakeNote('');
  };

  const openMistakeModalFromReceipt = (r: OfficialReceipt) => {
    setMistakeTarget({
      receiptNumber: r.receiptNumber,
      invId: undefined,
      date: r.paymentDate,
      amount: r.amount,
      purpose: r.detailsNote,
    });
    setMistakeType('অ্যামাউন্ট বেশি লেখা হয়েছে');
    setProposedAmount(String(r.amount));
    setProposedDate(r.paymentDate);
    setMistakeNote('');
  };

  const handleSubmitMistakeComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner || !mistakeTarget || submittingMistake) return;
    setSubmittingMistake(true);
    try {
      const details = [
        isBn
          ? `রসিদ / আইডি: ${mistakeTarget.receiptNumber}${mistakeTarget.invId && mistakeTarget.invId !== mistakeTarget.receiptNumber ? ` (${mistakeTarget.invId})` : ''}`
          : `Receipt / ID: ${mistakeTarget.receiptNumber}${mistakeTarget.invId && mistakeTarget.invId !== mistakeTarget.receiptNumber ? ` (${mistakeTarget.invId})` : ''}`,
        isBn
          ? `বর্তমান পোস্টকৃত অ্যামাউন্ট: ৳${mistakeTarget.amount.toLocaleString('en-US')}`
          : `Current Posted Amount: ৳${mistakeTarget.amount.toLocaleString('en-US')}`,
        isBn ? `বর্তমান তারিখ: ${mistakeTarget.date}` : `Current Date: ${mistakeTarget.date}`,
        isBn ? `ভুলের ধরন: ${mistakeType}` : `Mistake Type: ${mistakeType}`,
        proposedAmount.trim()
          ? isBn
            ? `সঠিক অ্যামাউন্ট হওয়া উচিত: ৳${proposedAmount.trim()}`
            : `Correct Amount Should Be: ৳${proposedAmount.trim()}`
          : '',
        proposedDate.trim()
          ? isBn
            ? `সঠিক তারিখ হওয়া উচিত: ${proposedDate.trim()}`
            : `Correct Date Should Be: ${proposedDate.trim()}`
          : '',
        mistakeNote.trim()
          ? isBn
            ? `পার্টনারের মন্তব্য: ${mistakeNote.trim()}`
            : `Partner Note: ${mistakeNote.trim()}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const res = partnerService.submitSupportTicket({
        partnerId: partner.id,
        subject: isBn
          ? `[জমা সংশোধন অভিযোগ] রসিদ #${mistakeTarget.receiptNumber} (৳${mistakeTarget.amount.toLocaleString('en-US')})`
          : `[Deposit Correction Request] Receipt #${mistakeTarget.receiptNumber} (৳${mistakeTarget.amount.toLocaleString('en-US')})`,
        category: 'INVESTMENT',
        priority: 'HIGH',
        message: details,
      });

      if (res.success) {
        await cloudSyncService.flushPendingScopedRequests();
        setMessage({
          type: 'success',
          text: isBn
            ? `রসিদ #${mistakeTarget.receiptNumber} সংশোধনের অভিযোগ সফলভাবে সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে।`
            : `Correction complaint for Receipt #${mistakeTarget.receiptNumber} has been sent to the approval center.`,
        });
        setMistakeTarget(null);
        reloadData();
      } else {
        setMessage({ type: 'error', text: res.message });
      }
    } finally {
      setSubmittingMistake(false);
    }
  };

  // Handle Profile Update Request
  const handleProfileUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const changes = [
      { field: 'mobileNumber', fieldLabel: isBn ? 'মোবাইল নম্বর' : 'Mobile Number', oldValue: partner.mobileNumber || '', newValue: editMobile },
      { field: 'email', fieldLabel: isBn ? 'ইমেইল' : 'Email', oldValue: partner.email || '', newValue: editEmail },
      { field: 'address', fieldLabel: isBn ? 'ঠিকানা' : 'Address', oldValue: partner.address || '', newValue: editAddress },
      { field: 'bankName', fieldLabel: isBn ? 'ব্যাংক নাম' : 'Bank Name', oldValue: partner.bankName || '', newValue: editBankName },
      { field: 'accountNumber', fieldLabel: isBn ? 'হিসাব নম্বর' : 'Account Number', oldValue: partner.accountNumber || '', newValue: editAccountNumber },
      { field: 'bkashNumber', fieldLabel: isBn ? 'বিকাশ নম্বর' : 'bKash Number', oldValue: partner.bkashNumber || '', newValue: editBkashNumber },
      { field: 'nominee', fieldLabel: isBn ? 'নমিনীর নাম' : 'Nominee Name', oldValue: partner.nominee || '', newValue: editNominee },
      { field: 'nomineePhone', fieldLabel: isBn ? 'নমিনী মোবাইল' : 'Nominee Mobile', oldValue: partner.nomineePhone || '', newValue: editNomineePhone },
    ].filter((f) => f.newValue.trim() !== '');

    const res = partnerService.submitProfileUpdateRequest(partner.id, changes);

    if (res.success) {
      await cloudSyncService.flushPendingScopedRequests();
      setMessage({ type: 'success', text: res.message });
      setShowProfileUpdateModal(false);
      reloadData();
    } else {
      setMessage({ type: 'error', text: res.message });
    }
  };

  // Handle Password Change
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setMessage({
        type: 'error',
        text: isBn ? 'নতুন পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না।' : 'New password and confirm password do not match.',
      });
      return;
    }
    if (newPassword.length < 6) {
      setMessage({
        type: 'error',
        text: isBn ? 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'New password must be at least 6 characters long.',
      });
      return;
    }

    const res = await partnerService.changePartnerPassword(partner.id, currPassword, newPassword);
    if (res.success) {
      setMessage({ type: 'success', text: res.message });
      setCurrPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setMessage({ type: 'error', text: res.message });
    }
  };

  const cleanSomitiBn = sanitizeSomitiName(somitiNameBn);
  const pendingLocalSyncCount = useMemo(
    () => cloudSyncService.getPendingLocalSyncCount(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cloudState, refreshKey]
  );

  // Build uniform Partner Money Receipt with exact সাবেক জমা (previousDeposit) + বর্তমান জমা + মোট জমা
  const buildPartnerDepositReceipt = (inv: PartnerInvestmentRecord): OfficialReceipt | null => {
    if (inv.noReceipt) return null;
    const cleanRcpNo = String(inv.generatedReceiptNumber || '').trim();
    if (!cleanRcpNo || /^(RCP-MC-|RCP-ST-|ADJ-|BAL-ADJ-|TRX-CONTRA-)/i.test(cleanRcpNo)) {
      return null;
    }

    const stored = partnerFinancialService.getReceiptByNumber(cleanRcpNo, partner.id);
    if (stored) return stored;

    const chrono = partnerInvestments
      .filter((i) => i.approvalStatus === 'APPROVED')
      .sort(compareInvestmentsChronological);
    const idx = chrono.findIndex((i) => i.id === inv.id);
    const prev =
      typeof inv.previousDeposit === 'number'
        ? inv.previousDeposit
        : idx >= 0
        ? chrono.slice(0, idx).reduce((s, i) => s + i.amount, 0)
        : 0;
    const totalAfter =
      typeof inv.totalDepositAfter === 'number' ? inv.totalDepositAfter : prev + inv.amount;

    return {
      variant: 'PARTNER',
      receiptNumber: cleanRcpNo,
      transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
      memberId: partner.id,
      memberName: partner.partnerName,
      memberMobile: partner.mobileNumber,
      type: 'SAVINGS_DEPOSIT',
      amount: inv.amount,
      previousDeposit: prev,
      totalDepositAfter: totalAfter,
      paymentMethod: inv.paymentMethod,
      paymentDate: inv.date,
      paymentTime: undefined,
      transactionReference: inv.transactionReference || undefined,
      receivedBy: isBn ? 'BBL SOMITI ক্যাশিয়ার' : 'BBL SOMITI Cashier',
      postedStatus: 'POSTED',
      detailsNote: sanitizeAuthorityLabel(
        inv.allocationNote || inv.purpose,
        isBn ? 'পার্টনার মূলধন জমা' : 'Partner Capital Deposit',
        lang
      ),
    };
  };

  const findPartnerStatementReceipt = (item: PartnerStatementItem): OfficialReceipt | null => {
    const cleanRcpNo = String(item.receiptNo || '').trim();
    if (
      !cleanRcpNo ||
      item.type === 'PROFIT_ALLOCATION' ||
      item.type === 'ADJUSTMENT' ||
      /^(RCP-MC-|RCP-ST-|ADJ-|BAL-ADJ-|TRX-CONTRA-)/i.test(cleanRcpNo)
    ) {
      return null;
    }

    const stored = partnerFinancialService.getReceiptByNumber(cleanRcpNo, partner.id);
    if (stored) return stored;

    const matchedInv = partnerInvestments.find(
      (i) => i.generatedReceiptNumber === cleanRcpNo || i.id === cleanRcpNo
    );
    return matchedInv ? buildPartnerDepositReceipt(matchedInv) : null;
  };

  const partnerAiSnapshot = useMemo(() => {
    const unpaidMonths = monthlySchedule
      .filter((m) => m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID')
      .map((m) => ({
        monthKey: m.monthKey,
        monthLabel: partnerFinancialService.formatMonthKey(m.monthKey, lang),
        outstandingAmount: m.outstandingAmount,
        dueDate: m.dueDate,
      }));
    return {
      partnerId: partner.id,
      partnerName: partner.partnerName,
      mobileNumber: partner.mobileNumber,
      email: partner.email,
      address: partner.address,
      bankName: partner.bankName,
      accountNumber: partner.accountNumber,
      bkashNumber: partner.bkashNumber,
      nominee: partner.nominee,
      nomineePhone: partner.nomineePhone,
      designation: shareCalc?.designationTitle || partner.designation,
      status: partner.status,
      accountBreakdown,
      sharePercent: shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? 0,
      unpaidMonthsCount: unpaidMonths.length,
      unpaidMonths: unpaidMonths.slice(0, 6),
      recentDeposits: partnerInvestments.slice(0, 8).map((i) => ({
        id: i.id,
        date: i.date,
        amount: i.amount,
        purpose: i.purpose,
        method: i.paymentMethod,
        receiptNumber: i.generatedReceiptNumber || '',
      })),
      pendingPaymentRequestsCount: partnerRequests.filter((r) => r.status === 'PENDING').length,
      pendingWithdrawalsCount: partnerWithdrawals.filter((w) => w.status === 'PENDING').length,
      openTicketsCount: partnerTickets.filter((t) => t.status === 'OPEN').length,
      pendingLocalSyncCount,
      cloudConnected: !!cloudState.userEmail,
      societyLiveSummary: {
        presentBalance: societyFundSummary.availableFundBalance,
        totalBalance: societyFundSummary.totalFundBalance,
        totalMembers: societyLiveState.totalMembersCount,
        activeMembers: societyLiveState.activeMembersCount,
        activeLoans: societyLiveState.activeLoansCount,
        overdueLoans: societyLiveState.overdueLoansCount,
        outstandingLoanPrincipal: societyLiveState.totalOutstandingLoanPrincipal,
        memberSavingsLiability: societyLiveState.memberSavingsLiability,
        netPartnerCapital: Math.max(0, societyFundSummary.partnerDeposits - societyFundSummary.partnerWithdrawals),
        businessCapitalAllocated: societyFundSummary.businessCapitalAllocated,
        businessNetProfit: societyFundSummary.businessNetProfit,
        generalExpenses: societyFundSummary.somitiGeneralExpenses,
        somitiNetProfit: societyLiveState.somitiNetProfit,
      },
    };
  }, [
    partner,
    shareCalc,
    accountBreakdown,
    monthlySchedule,
    lang,
    partnerInvestments,
    partnerRequests,
    partnerWithdrawals,
    partnerTickets,
    pendingLocalSyncCount,
    cloudState.userEmail,
    societyFundSummary,
    societyLiveState,
  ]);

  const handlePartnerAiAction = async (
    action: PortalAiAction
  ): Promise<{ success: boolean; message: string }> => {
    const VALID_TABS: PartnerPortalTab[] = [
      'DASHBOARD',
      'MY_PROFILE',
      'CAPITAL_INVESTMENT',
      'SHARE_PERCENTAGE',
      'MONTHLY_CONTRIBUTION',
      'DEPOSIT_LEDGER',
      'WITHDRAWAL_REQUEST',
      'PROFIT_HISTORY',
      'MEMBERS_DIRECTORY',
      'LOAN_ACCOUNTS',
      'ALL_PARTNERS',
      'BUSINESS_PROJECTS',
      'FINANCIAL_STATEMENTS',
      'RECEIPTS_AGREEMENTS',
      'NOTICE_BOARD',
      'SUPPORT_CENTER',
      'SECURITY',
    ];

    switch (action.actionType) {
      case 'NAVIGATE_TAB': {
        const target = action.actionTab as PartnerPortalTab;
        if (target && VALID_TABS.includes(target)) {
          handleSelectPartnerTab(target);
          return { success: true, message: isBn ? 'সংশ্লিষ্ট মেনু খোলা হয়েছে।' : 'Requested menu opened.' };
        }
        return { success: false, message: isBn ? 'নির্ধারিত ট্যাব খুঁজে পাওয়া যায়নি।' : 'Requested tab could not be found.' };
      }
      case 'OPEN_DEPOSIT_MODAL': {
        if (typeof action.amount === 'number' && action.amount > 0) {
          setDepositAmount(action.amount);
        }
        setShowDepositModal(true);
        return { success: true, message: isBn ? 'মূলধন জমার ফর্ম খোলা হয়েছে।' : 'Capital deposit form opened.' };
      }
      case 'OPEN_MONTHLY_PAY_MODAL': {
        setShowDepositModal(true);
        return {
          success: true,
          message: isBn
            ? 'মাসিক চাঁদার জন্য আলাদা জমা বা রসিদ নেই। মূলধন ডিপোজিট ফর্ম খোলা হয়েছে—অতিরিক্ত ব্যালেন্স থেকেই স্বয়ংক্রিয়ভাবে মাসিক চাঁদা সমন্বয় হবে।'
            : 'There is no separate payment for monthly contribution. The capital deposit form is open — monthly fees are settled from Additional Balance.',
        };
      }
      case 'OPEN_WITHDRAW_MODAL': {
        if (typeof action.amount === 'number' && action.amount > 0) {
          setWithdrawAmount(action.amount);
        }
        setShowWithdrawModal(true);
        return { success: true, message: isBn ? 'উত্তোলনের আবেদন ফর্ম খোলা হয়েছে।' : 'Withdrawal request form opened.' };
      }
      case 'OPEN_LATEST_RECEIPT': {
        const latestWithReceipt = partnerInvestments
          .map((inv) => buildPartnerDepositReceipt(inv))
          .find((r): r is OfficialReceipt => Boolean(r));
        if (latestWithReceipt) {
          setSelectedReceipt(latestWithReceipt);
          return { success: true, message: isBn ? 'আপনার সর্বশেষ ডিপোজিটের মানি রসিদ খোলা হয়েছে।' : 'Your latest deposit money receipt has been opened.' };
        }
        return { success: false, message: isBn ? 'এখনো কোনো ডিপোজিট রসিদ পাওয়া যায়নি।' : 'No deposit receipt found yet.' };
      }
      case 'SUBMIT_PROFILE_UPDATE': {
        const fieldMap: Record<string, { label: string; oldVal: string }> = {
          mobileNumber: { label: isBn ? 'মোবাইল নম্বর' : 'Mobile Number', oldVal: partner.mobileNumber || '' },
          email: { label: isBn ? 'ইমেইল' : 'Email', oldVal: partner.email || '' },
          address: { label: isBn ? 'ঠিকানা' : 'Address', oldVal: partner.address || '' },
          bankName: { label: isBn ? 'ব্যাংক নাম' : 'Bank Name', oldVal: partner.bankName || '' },
          accountNumber: { label: isBn ? 'হিসাব নম্বর' : 'Account Number', oldVal: partner.accountNumber || '' },
          bkashNumber: { label: isBn ? 'বিকাশ নম্বর' : 'bKash Number', oldVal: partner.bkashNumber || '' },
          nominee: { label: isBn ? 'নমিনীর নাম' : 'Nominee Name', oldVal: partner.nominee || '' },
          nomineePhone: { label: isBn ? 'নমিনী মোবাইল' : 'Nominee Mobile', oldVal: partner.nomineePhone || '' },
        };
        const fieldKey = action.profileField || '';
        const newValue = (action.proposedValue || '').trim();
        if (!fieldKey || !fieldMap[fieldKey] || !newValue) {
          setShowProfileUpdateModal(true);
          return {
            success: true,
            message: isBn
              ? 'প্রোফাইল সংশোধন ফর্ম খোলা হয়েছে। সঠিক মান লিখে জমা দিন।'
              : 'Profile update form opened. Please enter the correct details and submit.',
          };
        }
        const res = partnerService.submitProfileUpdateRequest(partner.id, [
          {
            field: fieldKey,
            fieldLabel: fieldMap[fieldKey].label,
            oldValue: fieldMap[fieldKey].oldVal,
            newValue,
          },
        ]);
        if (res.success) {
          await cloudSyncService.flushPendingScopedRequests();
          reloadData();
        }
        return { success: res.success, message: res.message };
      }
      case 'SUBMIT_PAYMENT_REQUEST': {
        const amt = Number(action.amount) || 0;
        if (amt <= 0) {
          setShowDepositModal(true);
          return {
            success: true,
            message: isBn
              ? 'সঠিক টাকার পরিমাণ দিতে ডিপোজিট ফর্ম খোলা হয়েছে।'
              : 'Deposit form opened to specify the exact amount.',
          };
        }
        const reqType = 'PARTNER_CAPITAL_DEPOSIT';
        const method = (['BKASH', 'NAGAD', 'ROCKET', 'BANK', 'CASH'].includes(
          (action.paymentMethod || '').toUpperCase()
        )
          ? (action.paymentMethod || '').toUpperCase()
          : 'BKASH') as PaymentMethod;
        const res = partnerService.submitPartnerPaymentRequest({
          partnerId: partner.id,
          type: reqType,
          requestedAmount: amt,
          paymentMethod: method,
          monthKey: action.monthKey,
          transactionReference: action.transactionReference,
          notes: isBn ? 'AI সহায়তায় মূলধন ডিপোজিটের অনুরোধ' : 'Capital deposit request via AI assistant',
        });
        if (res.success) {
          await cloudSyncService.flushPendingScopedRequests();
          reloadData();
        }
        return { success: res.success, message: res.message };
      }
      case 'SUBMIT_SUPPORT_TICKET':
      case 'SEND_SOMITI_EMAIL':
      case 'SUBMIT_CORRECTION_TO_CARE':
      case 'ESCALATE_URGENT_HUMAN': {
        const isUrgent = action.actionType === 'ESCALATE_URGENT_HUMAN';
        const isCorrection = action.actionType === 'SUBMIT_CORRECTION_TO_CARE';
        const isEmail = action.actionType === 'SEND_SOMITI_EMAIL';
        const subj = (
          action.ticketSubject ||
          (isUrgent
            ? isBn
              ? 'জরুরি: পরিচালনা পর্ষদ বা ম্যানেজারের সরাসরি সহায়তা প্রয়োজন'
              : 'Urgent: Direct Board / Manager Assistance Needed'
            : isCorrection
            ? isBn
              ? 'হিসাব / রসিদ সংশোধন অভিযোগ ও অনুরোধ'
              : 'Ledger / Receipt Correction Request'
            : isEmail
            ? isBn
              ? 'সমিতির অফিসিয়াল ইমেইল ও তথ্য সহায়তা'
              : 'Official Society Email & Information Help'
            : isBn
            ? 'একাউন্ট সংক্রান্ত সহায়তা'
            : 'Account Support Request')
        ).trim();
        const msgText = (
          action.ticketMessage ||
          (action.proposedValue
            ? `${subj}: ${action.proposedValue}`
            : isUrgent
            ? isBn
              ? 'জরুরি ভিত্তিতে পরিচালনা পর্ষদ / ম্যানেজারের সরাসরি হস্তক্ষেপ অনুরোধ করা হলো।'
              : 'Urgent direct intervention by Managing Authority / Manager requested.'
            : subj)
        ).trim();
        const cat = (['INVESTMENT', 'PROFIT', 'ACCOUNT', 'PROJECT', 'OTHER'].includes(
          action.ticketCategory || ''
        )
          ? action.ticketCategory
          : isCorrection
          ? 'INVESTMENT'
          : 'ACCOUNT') as 'INVESTMENT' | 'PROFIT' | 'ACCOUNT' | 'PROJECT' | 'OTHER';
        const res = partnerService.submitSupportTicket({
          partnerId: partner.id,
          subject: subj,
          category: cat,
          priority: isUrgent ? 'URGENT' : 'HIGH',
          message: msgText,
        });
        if (res.success) {
          await cloudSyncService.flushPendingScopedRequests();
          reloadData();
          handleSelectPartnerTab('SUPPORT_CENTER');
        }
        return {
          success: res.success,
          message: res.success
            ? isUrgent
              ? isBn
                ? 'জরুরি সহায়তার অনুরোধ সাপোর্ট ও অফিস কেন্দ্রে পাঠানো হয়েছে।'
                : 'Urgent assistance request sent to support and office desk.'
              : isBn
              ? 'আপনার বার্তা/টিকিট সফলভাবে সাপোর্ট সেন্টার ও অফিসে পাঠানো হয়েছে।'
              : 'Your message/ticket has been successfully sent to Support Center.'
            : res.message,
        };
      }
      case 'SYNC_CLOUD': {
        await handleConnectAndFlushCloud();
        return { success: true, message: isBn ? 'ক্লাউড সিঙ্ক সম্পন্ন হয়েছে।' : 'Cloud sync completed.' };
      }
      case 'MARK_RESOLVED': {
        return { success: true, message: isBn ? 'সমস্যাটি সমাধানকৃত হিসেবে চিহ্নিত হয়েছে।' : 'Issue marked as resolved.' };
      }
      default:
        return { success: false, message: isBn ? 'এই অ্যাকশনটি সাপোর্টেড নয়।' : 'This action is not supported.' };
    }
  };

  const renderSidebarMenuButtons = (closeDrawer?: () => void) => (
    <>
      <div className="px-3 py-1 text-xs font-mono font-bold text-[#5d806f] uppercase flex items-center justify-between">
        <span>{isBn ? 'ভিআইপি পার্টনার একাউন্ট' : 'VIP Partner Account'}</span>
        <span className="px-1.5 py-0.5 bg-[#e2f3ea] text-[#064e34] rounded font-black text-xs">
          {perms.canViewAllPartners || perms.canEditAllPartners ? 17 : 16}
        </span>
      </div>

      {/* 1. Partner Dashboard */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('DASHBOARD', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'DASHBOARD'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Briefcase className="w-4 h-4 shrink-0" />
          <span>1. {isBn ? 'পার্টনার ড্যাশবোর্ড' : 'Partner Dashboard'}</span>
        </div>
        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
      </button>

      {/* 2. My Profile */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('MY_PROFILE', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'MY_PROFILE'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <User className="w-4 h-4 shrink-0" />
          <span>2. {isBn ? 'আমার প্রোফাইল' : 'My Profile'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#e9f5ef] text-[#064e34]">
          {partner.id}
        </span>
      </button>

      {/* 3. My Capital & Investment */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('CAPITAL_INVESTMENT', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'CAPITAL_INVESTMENT'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <CreditCard className="w-4 h-4 shrink-0" />
          <span>3. {isBn ? 'মূলধন ও বিনিয়োগ' : 'My Capital'}</span>
        </div>
        <span className="font-mono text-xs font-bold text-[#064e34] bg-[#e2f3ea] px-1.5 py-0.5 rounded tabular-nums">
          ৳{formatNumber(
            accountBreakdown
              ? Math.max(0, accountBreakdown.totalExternalDeposits - accountBreakdown.totalWithdrawals)
              : partner.equityCapital ?? 0,
            lang
          )}
        </span>
      </button>

      {/* 4. My Share Percentage */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('SHARE_PERCENTAGE', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'SHARE_PERCENTAGE'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <PieChart className="w-4 h-4 shrink-0 text-amber-500" />
          <span>4. {isBn ? 'শেয়ার শতকরা হার' : 'Share Percentage'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-black tabular-nums">
          {formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%
        </span>
      </button>

      {/* 5. Monthly Contribution */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('MONTHLY_CONTRIBUTION', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'MONTHLY_CONTRIBUTION'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Calendar className="w-4 h-4 shrink-0" />
          <span>5. {isBn ? 'মাসিক চাঁদা' : 'Monthly Contribution'}</span>
        </div>
        {accountBreakdown && accountBreakdown.unpaidMonthsCount > 0 ? (
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black">
            {isBn ? 'বকেয়া' : 'Due'} {formatNumber(accountBreakdown.unpaidMonthsCount, lang)}
          </span>
        ) : (
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
            {isBn ? 'পরিশোধিত' : 'Paid'}
          </span>
        )}
      </button>

      {/* 6. Deposit Ledger */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('DEPOSIT_LEDGER', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'DEPOSIT_LEDGER'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Layers className="w-4 h-4 shrink-0" />
          <span>6. {isBn ? 'জমার খতিয়ান' : 'Deposit Ledger'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#e2f3ea] text-[#064e34] font-extrabold">
          {formatNumber(partnerInvestments.length, lang)}
        </span>
      </button>

      {/* 7. Withdrawal Request */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('WITHDRAWAL_REQUEST', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'WITHDRAWAL_REQUEST'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <ArrowDownLeft className="w-4 h-4 shrink-0" />
          <span>7. {isBn ? 'উত্তোলন আবেদন' : 'Withdrawal Request'}</span>
        </div>
        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
      </button>

      {/* 8. Profit & Payment History */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('PROFIT_HISTORY', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'PROFIT_HISTORY'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Coins className="w-4 h-4 shrink-0" />
          <span>8. {isBn ? 'মুনাফা ও পেমেন্ট' : 'Profit History'}</span>
        </div>
        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
      </button>

      <div className="pt-2 pb-1 border-t border-[#e8f3ed]">
        <span className="px-3 py-0.5 text-xs font-mono font-bold text-[#5d806f] uppercase block">
          {isBn ? 'সমিতি ডিরেক্টরি ও প্রকল্প' : 'Directory & Business'}
        </span>
      </div>

      {/* 9. All Members Directory */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('MEMBERS_DIRECTORY', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'MEMBERS_DIRECTORY'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Users className="w-4 h-4 shrink-0" />
          <span>9. {isBn ? 'সদস্য ব্যবস্থাপনা' : 'Member Management'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#e2f3ea] text-[#064e34] font-bold">
          {formatNumber(allMembers.length, lang)}
        </span>
      </button>

      {/* 10. Member Loan Accounts */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('LOAN_ACCOUNTS', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'LOAN_ACCOUNTS'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span>10. {isBn ? 'সদস্য ঋণ ও লাভ' : 'Loan Accounts'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#e2f3ea] text-[#064e34] font-bold">
          {formatNumber(allLoans.length, lang)}
        </span>
      </button>

      {/* All Partners Management (Read-Only for All Partners) */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('ALL_PARTNERS', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'ALL_PARTNERS'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Briefcase className="w-4 h-4 shrink-0 text-amber-500" />
          <span>{isBn ? 'সকল পার্টনার ব্যবস্থাপনা' : 'All Partners View'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
          {formatNumber(allPartnersDirectory.length, lang)}
        </span>
      </button>

      {/* 11. Business Projects */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('BUSINESS_PROJECTS', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'BUSINESS_PROJECTS'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Building2 className="w-4 h-4 shrink-0" />
          <span>11. {isBn ? 'বাণিজ্যিক প্রকল্প' : 'Business Projects'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#e2f3ea] text-[#064e34] font-extrabold">
          {formatNumber(allBusinesses.length, lang)}
        </span>
      </button>

      {/* 12. Financial Statements */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('FINANCIAL_STATEMENTS', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'FINANCIAL_STATEMENTS'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Scale className="w-4 h-4 shrink-0" />
          <span>12. {isBn ? 'আর্থিক স্টেটমেন্ট' : 'Statements'}</span>
        </div>
        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
      </button>

      {/* 13. Receipts & Agreements */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('RECEIPTS_AGREEMENTS', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'RECEIPTS_AGREEMENTS'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Receipt className="w-4 h-4 shrink-0 text-amber-500" />
          <span>13. {isBn ? 'রসিদ ও চুক্তিপত্র' : 'Receipts & Docs'}</span>
        </div>
        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
      </button>

      {/* 14. Notice Board */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('NOTICE_BOARD', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'NOTICE_BOARD'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Bell className="w-4 h-4 shrink-0" />
          <span>14. {isBn ? 'নোটিশ বোর্ড' : 'Notice Board'}</span>
        </div>
        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-extrabold">
          {formatNumber(allNotices.length, lang)}
        </span>
      </button>

      {/* 15. Support Center & Customer Care Live Chat */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('SUPPORT_CENTER', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'SUPPORT_CENTER'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span>15. {isBn ? 'সহায়তা ও লাইভ চ্যাট' : 'Support & Live Chat'}</span>
        </div>
        {(partnerTickets.filter((t) => t.status === 'OPEN').length + careUnreadCount) > 0 && (
          <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-extrabold">
            {formatNumber(partnerTickets.filter((t) => t.status === 'OPEN').length + careUnreadCount, lang)}
          </span>
        )}
      </button>

      {/* 16. Password & Security */}
      <button
        type="button"
        onClick={() => handleSelectPartnerTab('SECURITY', closeDrawer)}
        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-2xl text-sm md:text-xs font-bold transition-all cursor-pointer ${
          activeTab === 'SECURITY'
            ? 'bg-[#064e34] text-white shadow-sm'
            : 'text-[#0b3828] hover:bg-[#e2f3ea] hover:text-[#043b27]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" />
          <span>16. {isBn ? 'পাসওয়ার্ড ও নিরাপত্তা' : 'Security'}</span>
        </div>
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
      </button>
    </>
  );

  return (
    <MobileDrawerProvider desktopBreakpointPx={768}>
    <div className="min-h-screen bg-[#f1faf5] text-[#07261b] font-sans flex flex-col antialiased font-bengali">
      <LiveNoticeToast
        lang={lang}
        audienceFilter={['ALL', 'PARTNERS']}
        recipientIds={partnerActorIds}
        onNoticeReceived={() => reloadData()}
        onActionClick={() => setActiveTab('NOTICE_BOARD')}
      />
      {/* ========================================================================= */}
      {/* DEEP FOREST EMERALD CURVED INSTITUTIONAL HERO HEADER                      */}
      {/* ========================================================================= */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white pb-10 sm:pb-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(141,246,192,0.18),transparent_55%)]" />

        {/* Top Bar */}
        <div className="relative z-10 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-3 flex items-center justify-between gap-2 sm:gap-4 border-b border-white/10">
          {/* Brand + Mobile Menu Button */}
          <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
            <PartnerMobileHeaderTrigger isBn={isBn} />

            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <img
                src={logoUrl || '/bbl-logo.png'}
                alt="BBL Logo"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-contain border border-emerald-200/50 bg-white p-0.5 shrink-0 shadow-xs"
              />
              <div className="leading-tight min-w-0">
                <span className="font-extrabold text-sm sm:text-base text-white tracking-tight block truncate">
                  {isBn ? cleanSomitiBn : somitiNameEn}
                </span>
                <span className="text-xs text-[#b9f7d7] font-semibold flex items-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8df6c0] shrink-0" />
                  <span className="truncate">{isBn ? 'ভিআইপি পার্টনার পোর্টাল' : 'VIP Partner System'}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Partner Utility Controls, Identity & Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {cloudState.userEmail && (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-emerald-100 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-[#7beab3]" />
                <span>{isBn ? 'লাইভ সংযুক্ত' : 'Live Connected'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAiAssistant(true)}
              title={isBn ? 'AI সমস্যা সমাধান' : 'AI Support'}
              className="min-w-[42px] min-h-[42px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#a7f3cd] shrink-0" />
              <span className="hidden sm:inline">{isBn ? 'AI সমাধান' : 'AI Help'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectPartnerTab('NOTICE_BOARD')}
              title={isBn ? 'নোটিশ বোর্ড' : 'Notice Board'}
              className="relative min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer transition-colors"
            >
              <Bell className="w-4 h-4 text-emerald-100" />
              {allNotices.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                  {formatNumber(allNotices.length, lang)}
                </span>
              )}
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-white/15">
              <div className="relative">
                {partner.photoUrl ? (
                  <img
                    src={partner.photoUrl}
                    alt={partner.partnerName}
                    className="w-9 h-9 rounded-full object-cover border-2 border-[#8df6c0] shadow-xs"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-white/15 text-[#b9f7d7] font-extrabold flex items-center justify-center text-xs border border-[#8df6c0]/60">
                    {partner.partnerName.slice(0, 2)}
                  </div>
                )}
              </div>

              <div className="text-left">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs text-white">{partner.partnerName}</span>
                  <span className="font-mono text-xs font-extrabold text-[#b9f7d7] bg-white/10 px-1.5 py-0.5 rounded border border-white/15">
                    {partner.id}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-100/80 flex items-center gap-1.5">
                  <span>{shareCalc?.designationTitle || partner.designation}</span>
                  <span>•</span>
                  <span className="text-[#a7f3cd] font-mono font-bold tabular-nums">
                    {isBn ? 'শেয়ার:' : 'Share:'} {formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="flex items-center justify-center gap-1.5 min-w-[42px] min-h-[42px] sm:min-w-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/80 text-white border border-white/15 text-xs font-bold cursor-pointer transition-all"
              title={isBn ? 'লগআউট' : 'Logout'}
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">{isBn ? 'লগআউট' : 'Logout'}</span>
            </button>
          </div>
        </div>

        {/* Hero Greeting, Balance & Action Buttons */}
        <div className="relative z-10 max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-4 sm:pt-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5 sm:space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-300 text-[#033624] text-xs font-black font-mono tracking-widest uppercase">
                  ★ VIP PARTNER
                </span>
                <span className="text-emerald-100/85 text-xs font-mono">
                  {isBn ? 'আইডি:' : 'ID:'} {partner.id}
                </span>
                <span className="text-white/30 hidden sm:inline">·</span>
                <span className="text-xs text-[#b9f7d7] font-mono hidden sm:inline">
                  {shareCalc?.designationTitle || partner.designation}
                </span>
              </div>
              <h2 className="text-xl sm:text-3xl font-black font-bengali text-white">
                {isBn ? `স্বাগতম, ${partner.partnerName}!` : `Welcome, ${partner.partnerName}!`}
              </h2>
              <p className="text-xs text-emerald-100/85 font-bengali max-w-xl leading-relaxed">
                {isBn
                  ? `${cleanSomitiBn}-এর সম্মানীয় অংশীদার হিসেবে আপনার আর্থিক হিসাব, মূলধন অবস্থান, মাসিক চাঁদা এবং স্বয়ংক্রিয় ইকুইটি শেয়ারের পূর্ণাঙ্গ রিয়েল-টাইম ওভারভিউ।`
                  : `Real-time overview of your financial ledger, capital position, monthly contributions, and automated equity share as an honored partner of ${somitiNameEn}.`}
              </p>
            </div>

            {/* Right: Hero Partner Balance */}
            <div className="lg:text-right space-y-1 bg-white/8 lg:bg-transparent p-3.5 lg:p-0 rounded-2xl border border-white/10 lg:border-0">
              <span className="text-xs font-bold text-emerald-100/80 block">
                {isBn ? 'নিট ডিপোজিট / মূলধন (শেয়ারের ভিত্তি)' : 'Net Deposit / Capital (Share Basis)'}
              </span>
              <div className="text-3xl sm:text-4xl font-black text-white font-mono tabular-nums tracking-tight">
                {formatCurrency(
                  accountBreakdown
                    ? Math.max(0, accountBreakdown.totalExternalDeposits - accountBreakdown.totalWithdrawals)
                    : 0,
                  lang
                )}
              </div>
              <div className="flex flex-wrap lg:justify-end items-center gap-2 text-[11px] text-emerald-100/85 font-mono tabular-nums pt-0.5">
                <span>
                  {isBn ? 'শেয়ার:' : 'Share:'}{' '}
                  <strong className="text-[#b9f7d7]">
                    {formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%
                  </strong>
                </span>
                <span className="text-white/30">·</span>
                <span>
                  {isBn ? 'স্থিতি (চাঁদা বাদে):' : 'Net Balance:'}{' '}
                  <strong className="text-emerald-200">
                    {formatCurrency(accountBreakdown?.currentTotalFinancialBalance || 0, lang)}
                  </strong>
                </span>
                <span className="text-white/30">·</span>
                <span>
                  {isBn ? 'অতিরিক্ত ব্যালেন্স:' : 'Additional Balance:'}{' '}
                  <strong className="text-amber-200">
                    {formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-2.5">
            <button
              onClick={() => setShowDepositModal(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#d4f8e5] via-[#a7f3cd] to-[#7beab3] hover:brightness-105 text-[#033624] text-xs font-extrabold font-bengali flex items-center justify-center gap-1.5 shadow-[0_8px_22px_-6px_rgba(123,234,179,0.55)] cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>{isBn ? 'মূলধন জমা দিন' : 'Deposit Capital'}</span>
            </button>
            <button
              type="button"
              onClick={() => openProxyRequest('MEMBER_DEPOSIT')}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/18 hover:bg-white/26 text-white text-xs font-extrabold font-bengali flex items-center justify-center gap-1.5 border border-[#a7f3cd]/45 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4 text-[#a7f3cd] shrink-0" />
              <span>{isBn ? 'সদস্য / পার্টনার রিকোয়েস্ট' : 'Member / Partner Request'}</span>
            </button>
            <button
              onClick={() => setShowVipCardModal(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/14 hover:bg-white/22 text-white text-xs font-bold font-bengali flex items-center justify-center gap-1.5 border border-white/20 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <Shield className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isBn ? 'ডিজিটাল কার্ড' : 'Digital Card'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAiAssistant(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold font-bengali flex items-center justify-center gap-1.5 border border-white/15 cursor-pointer transition-all whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-[#a7f3cd] shrink-0" />
              <span>{isBn ? 'AI সমস্যা সমাধান' : 'AI Help Desk'}</span>
            </button>
          </div>
        </div>
      </header>

      <PartnerMobileDrawerShell
        isBn={isBn}
        partnerName={partner.partnerName}
        partnerId={partner.id}
        renderSidebar={(closeDrawer) => renderSidebarMenuButtons(closeDrawer)}
      />

      {/* ========================================================================= */}
      {/* CURVED MINT-MIST SHEET + 16-ITEM VIP SIDEBAR + WORKSPACE                  */}
      {/* ========================================================================= */}
      <section className="relative z-10 -mt-5 rounded-t-[28px] sm:rounded-t-[32px] bg-[#f1faf5] border-t border-[#cce6d7]/70 flex-1">
        {/* Easy Direct Send Banner (Shown only when user logged in via password-only or has unpushed requests) */}
        {(!cloudState.userEmail || pendingLocalSyncCount > 0) && (() => {
          const pendingCount = pendingLocalSyncCount;
          const bannerWaUrl = buildAdminWhatsappUrl(
            isBn
              ? `BBL SOMITI — পার্টনার রিকোয়েস্ট আপডেট\nপার্টনার: ${partner.partnerName} (${partner.id})\nফোন: ${partner.mobileNumber || ''}\nআমি পোর্টাল থেকে রিকোয়েস্ট দিয়েছি — অনুগ্রহ করে যাচাই করুন।`
              : `BBL SOMITI — Partner Request Update\nPartner: ${partner.partnerName} (${partner.id})\nPhone: ${partner.mobileNumber || ''}\nI submitted a request from the portal — please verify.`
          );
          return (
            <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 w-full">
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs">
                <div className="flex items-start gap-2.5">
                  <CloudOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {!cloudState.userEmail
                        ? isBn
                          ? 'অনলাইন লাইভ সিঙ্ক সংযুক্ত নয় — WhatsApp-এ সরাসরি পাঠাতে পারেন'
                          : 'Online live sync not connected — you can send directly via WhatsApp'
                        : isBn
                        ? `${formatNumber(pendingCount, lang)}টি অপেক্ষমাণ রিকোয়েস্ট অনুমোদন কেন্দ্রে পাঠানোর অপেক্ষায় আছে`
                        : `${formatNumber(pendingCount, lang)} pending request(s) waiting to sync to the approval center`}
                    </p>
                    <p className="text-xs text-amber-800 mt-0.5">
                      {!cloudState.userEmail
                        ? isBn
                          ? 'সরাসরি অফিসের ড্যাশবোর্ডে পাঠাতে একবার লগআউট করে ইউজার আইডি ও পাসওয়ার্ড দিয়ে আবার লগইন করুন—অথবা WhatsApp বাটনে পাঠান।'
                          : 'To sync directly with the office dashboard, log out and sign in with your User ID & Password — or use the WhatsApp button.'
                        : isBn
                        ? 'নিচের বাটনে চাপ দিয়ে এখনই অফিসের অনুমোদন কেন্দ্রে পাঠিয়ে দিন।'
                        : 'Click the button below to send pending requests to the office approval center now.'}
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
                      <span>{isBn ? 'WhatsApp-এ পাঠান' : 'Send via WhatsApp'}</span>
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
                        ? isBn ? 'যুক্ত হচ্ছে...' : 'Connecting...'
                        : !cloudState.userEmail
                        ? isBn ? 'অনলাইনে যুক্ত হোন' : 'Connect Online'
                        : isBn ? 'এখনই অফিসে পাঠান' : 'Send to Office Now'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Global Alert Notification */}
        {message && (
          <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 w-full animate-fadeIn">
            <div
              className={`p-3.5 rounded-2xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border ${
                message.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2">
                {message.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="font-medium font-bengali">{message.text}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                {message.whatsappUrl && (
                  <a
                    href={message.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs flex items-center gap-1 shadow-2xs"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{isBn ? 'WhatsApp-এ পাঠান' : 'Send via WhatsApp'}</span>
                  </a>
                )}
                <button
                  onClick={() => setMessage(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

      <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-5 pb-28 md:py-7 flex flex-col md:flex-row gap-6">
        {/* DESKTOP SIDEBAR NAVIGATION - 16 VIP MENUS */}
        <aside className="hidden md:block md:w-64 shrink-0">
          <div className="bg-white rounded-3xl border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] p-3 space-y-1 md:sticky md:top-6 max-h-[calc(100vh-3rem)] overflow-y-auto">
            {renderSidebarMenuButtons()}
          </div>
        </aside>

        {/* WORKSPACE AREA */}
        <main className="flex-1 min-w-0 space-y-6">
          {/* ================================================================= */}
          {/* TAB 1: PARTNER DASHBOARD                                          */}
          {/* ================================================================= */}
          {activeTab === 'DASHBOARD' && (
            <div className="space-y-4 sm:space-y-6 animate-fadeIn">
              {/* Soft Mint Category Tile Grid (Quick Access to Key Partner Services) */}
              <div className="grid grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-2.5">
                {[
                  { id: 'CAPITAL_INVESTMENT', label: isBn ? 'মূলধন ও বিনিয়োগ' : 'Capital', icon: CreditCard },
                  { id: 'SHARE_PERCENTAGE', label: isBn ? 'শেয়ার হার' : 'Share %', icon: PieChart },
                  { id: 'MONTHLY_CONTRIBUTION', label: isBn ? 'মাসিক চাঁদা' : 'Monthly Fee', icon: Calendar },
                  { id: 'DEPOSIT_LEDGER', label: isBn ? 'জমার খতিয়ান' : 'Deposit Ledger', icon: Layers },
                  { id: 'WITHDRAWAL_REQUEST', label: isBn ? 'উত্তোলন আবেদন' : 'Withdraw', icon: ArrowDownLeft },
                  { id: 'PROFIT_HISTORY', label: isBn ? 'মুনাফা ও পেমেন্ট' : 'Profit', icon: Coins },
                  { id: 'MEMBERS_DIRECTORY', label: isBn ? 'সদস্য ব্যবস্থাপনা' : 'Members', icon: Users },
                  { id: 'SUPPORT_CENTER', label: isBn ? 'সহায়তা ও লাইভ চ্যাট' : 'Support & Chat', icon: MessageCircle },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      type="button"
                      key={tile.id}
                      onClick={() => handleSelectPartnerTab(tile.id as PartnerPortalTab)}
                      className="min-h-[68px] sm:min-h-[74px] p-2 sm:p-2.5 rounded-2xl bg-[#e2f3ea] hover:bg-[#d3ece0] text-[#053b27] border border-[#cde6d8] flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer touch-manipulation"
                    >
                      <span className="w-8 h-8 rounded-xl bg-white text-[#064e34] flex items-center justify-center shadow-2xs shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="text-[11px] font-bold leading-tight line-clamp-2">{tile.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* LIVE SOMITI FINANCIAL STATUS & BALANCES (AUTO-SYNCED ACROSS ALL ACCOUNTS) */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-4 sm:p-6 shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4 font-bengali">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#e9f5ef] border border-[#cde6d8] text-[#064e34] flex items-center justify-center shrink-0">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-black text-[#043b27]">
                        {isBn ? 'সমিতির বর্তমান অবস্থান ও লাইভ ব্যালেন্স' : 'Live Somiti Status & Fund Balances'}
                      </h3>
                      <p className="text-xs text-[#4a6f5d]">
                        {isBn
                          ? 'অফিস ও সকল অংশীদার অ্যাকাউন্ট থেকে স্বয়ংক্রিয়ভাবে তাৎক্ষণিক আপডেট হয়'
                          : 'Automatically synced in real time across Office & all Partner accounts'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {cloudState.status === 'ERROR' ? (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        title={cloudState.errorMessage || undefined}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 text-xs font-bold cursor-pointer transition-colors"
                      >
                        <span className="w-2 h-2 rounded-full bg-rose-600" />
                        <span>
                          {isBn ? 'সিঙ্ক হয়নি · রিফ্রেশ করুন' : 'Not Synced · Refresh'}
                        </span>
                      </button>
                    ) : cloudState.status === 'SYNCING' || cloudState.status === 'CONNECTING' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                        <span>{isBn ? 'সিঙ্ক হচ্ছে...' : 'Syncing...'}</span>
                      </span>
                    ) : cloudState.status === 'CONNECTED' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e9f5ef] border border-[#cde6d8] text-[#064e34] text-xs font-bold">
                        <span className="w-2 h-2 rounded-full bg-[#15803d]" />
                        <span>
                          {isBn
                            ? `লাইভ সিঙ্ক${cloudState.lastSyncedAt ? ` · ${cloudState.lastSyncedAt}` : ''}`
                            : `Live Sync${cloudState.lastSyncedAt ? ` · ${cloudState.lastSyncedAt}` : ''}`}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold">
                        <span className="w-2 h-2 rounded-full bg-slate-400" />
                        <span>{isBn ? 'ক্লাউড সংযোগ অপেক্ষমাণ' : 'Waiting for cloud sync'}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* 2 Hero Cards: Present Balance vs Total Balance (Main Fund) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Card 1: বর্তমান ব্যালেন্স (Present Liquid Balance) */}
                  <div className="rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white shadow-[0_10px_26px_-10px_rgba(4,59,39,0.45)] border border-[#0b6847] flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0 border border-white/20">
                          <Banknote className="w-5 h-5 text-[#a7f3cd]" />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold text-[#a7f3cd] font-mono uppercase tracking-wider block">
                            {isBn ? 'PRESENT BALANCE · সূত্র ১' : 'PRESENT BALANCE · FORMULA 1'}
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-white block">
                            {isBn ? 'সমিতির বর্তমান ব্যালেন্স (হাতে নগদ ও ব্যাংক)' : 'Society Present Balance (Cash & Bank)'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3.5 pt-3 border-t border-white/15">
                      <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums tracking-tight text-white block">
                        {formatCurrency(societyFundSummary.availableFundBalance, lang)}
                      </span>
                      <p className="text-xs text-emerald-100/90 mt-1 leading-relaxed">
                        {isBn
                          ? 'পার্টনার জমা − উত্তোলন + ভর্তি ফি + বীমা + কিস্তি + সঞ্চয় জমা − লোন বিতরণ − খরচ − সঞ্চয় উত্তোলন + ব্যবসা লাভ − ব্যবসার মূলধন'
                          : 'Partner Net + Fees + Installments + Net Savings - Loan Disbursed - Expenses + Business Net'}
                      </p>
                    </div>
                  </div>

                  {/* Card 2: টোটাল ব্যালেন্স / মেইন ফান্ড (Main Fund) */}
                  <div className="rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[#0f2e24] via-[#174234] to-[#205946] text-white shadow-[0_10px_26px_-10px_rgba(15,46,36,0.4)] border border-[#205946] flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0 border border-white/20">
                          <Landmark className="w-5 h-5 text-[#b9f7d7]" />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold text-[#b9f7d7] font-mono uppercase tracking-wider block">
                            {isBn ? 'TOTAL BALANCE / MAIN FUND · সূত্র ২' : 'TOTAL BALANCE / MAIN FUND · FORMULA 2'}
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-white block">
                            {isBn ? 'সমিতির টোটাল ব্যালেন্স (মেইন ফান্ড ও মোট সম্পদ)' : 'Society Total Balance (Main Fund)'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3.5 pt-3 border-t border-white/15">
                      <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums tracking-tight text-white block">
                        {formatCurrency(societyFundSummary.totalFundBalance, lang)}
                      </span>
                      <p className="text-xs text-emerald-100/90 mt-1 leading-relaxed">
                        {isBn
                          ? 'পার্টনারদের জমা − পার্টনার উত্তোলন + সদস্য সঞ্চয় জমা + বীমা + ভর্তি ফি + ব্যবসায়িক লাভ − ব্যবসার মূলধন − সঞ্চয় উত্তোলন'
                          : 'Partner Net + Savings Net + Insurance + Admission + Business Profit - Business Capital'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 6 Society Operational Health Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                    <span className="text-xs text-[#4a6f5d] block font-semibold">
                      {isBn ? 'সদস্য ও পার্টনার' : 'Members & Partners'}
                    </span>
                    <span className="text-sm sm:text-base font-black font-mono text-[#043b27] block tabular-nums">
                      {formatNumber(societyLiveState.activeMembersCount, lang)} / {formatNumber(societyLiveState.activePartnersCount, lang)}{isBn ? ' জন' : ''}
                    </span>
                    <span className="text-[11px] text-[#5d806f] block">
                      {isBn ? 'সক্রিয় সদস্য / সক্রিয় পার্টনার' : 'Active Members / Active Partners'}
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                    <span className="text-xs text-[#064e34] block font-semibold">
                      {isBn ? 'সম্মিলিত পার্টনার মূলধন' : 'Combined Partner Capital'}
                    </span>
                    <span className="text-sm sm:text-base font-black font-mono text-[#043b27] block truncate tabular-nums">
                      {formatCurrency(Math.max(0, societyFundSummary.partnerDeposits - societyFundSummary.partnerWithdrawals), lang)}
                    </span>
                    <span className="text-[11px] text-[#4a6f5d] block truncate tabular-nums">
                      {shareCalc &&
                      Math.abs(
                        shareCalc.totalSocietyEligibleCapital -
                          Math.max(0, societyFundSummary.partnerDeposits - societyFundSummary.partnerWithdrawals)
                      ) > 0.5
                        ? isBn
                          ? `সক্রিয় শেয়ার ভিত্তি ${formatCurrency(shareCalc.totalSocietyEligibleCapital, lang)}`
                          : `Active share base ${formatCurrency(shareCalc.totalSocietyEligibleCapital, lang)}`
                        : `${isBn ? 'জমা' : 'Deposit'} ${formatCurrency(societyFundSummary.partnerDeposits, lang)}`}
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-1">
                    <span className="text-xs text-amber-800 block font-semibold">
                      {isBn ? 'মাঠে পাওনা ঋণ আসল' : 'Outstanding Loan Principal'}
                    </span>
                    <span className="text-sm sm:text-base font-black font-mono text-amber-950 block truncate tabular-nums">
                      {formatCurrency(societyLiveState.totalOutstandingLoanPrincipal, lang)}
                    </span>
                    <span className="text-[11px] text-amber-800 block truncate tabular-nums">
                      {isBn ? 'চলমান' : 'Active'} {formatNumber(societyLiveState.activeLoansCount + societyLiveState.overdueLoansCount, lang)}{isBn ? 'টি' : ''}
                      {societyLiveState.overdueLoansCount > 0
                        ? isBn
                          ? ` (${formatNumber(societyLiveState.overdueLoansCount, lang)} বকেয়া)`
                          : ` (${formatNumber(societyLiveState.overdueLoansCount, lang)} overdue)`
                        : ''}
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                    <span className="text-xs text-[#064e34] block font-semibold">
                      {isBn ? 'সদস্য সঞ্চয় স্থিতি' : 'Member Savings Liability'}
                    </span>
                    <span className="text-sm sm:text-base font-black font-mono text-[#043b27] block truncate tabular-nums">
                      {formatCurrency(societyLiveState.memberSavingsLiability, lang)}
                    </span>
                    <span className="text-[11px] text-[#4a6f5d] block truncate tabular-nums">
                      {isBn ? 'জমা' : 'Deposited'} {formatCurrency(societyFundSummary.savingsDeposited, lang)}
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4] space-y-1">
                    <span className="text-xs text-[#064e34] block font-semibold">
                      {isBn ? 'ব্যবসায়িক লাভ / মূলধন' : 'Business Profit / Capital'}
                    </span>
                    <span className="text-sm sm:text-base font-black font-mono text-[#043b27] block truncate tabular-nums">
                      {formatCurrency(societyFundSummary.businessNetProfit, lang)}
                    </span>
                    <span className="text-[11px] text-[#4a6f5d] block truncate tabular-nums">
                      {isBn ? 'বিনিয়োগ' : 'Invested'} {formatCurrency(societyFundSummary.businessCapitalAllocated, lang)}
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#e9f5ef] border border-[#cde6d8] space-y-1">
                    <span className="text-xs text-[#064e34] block font-semibold">
                      {isBn ? 'সমিতির নিট লাভ' : 'Society Net Profit'}
                    </span>
                    <span className="text-sm sm:text-base font-black font-mono text-[#043b27] block truncate tabular-nums">
                      {formatCurrency(societyLiveState.somitiNetProfit, lang)}
                    </span>
                    <span className="text-[11px] text-[#4a6f5d] block truncate tabular-nums">
                      {isBn ? 'সাধারণ খরচ' : 'Expenses'} {formatCurrency(societyFundSummary.somitiGeneralExpenses, lang)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 CORE FINANCIAL CATEGORIES SUMMARY CARDS (SECTION 2) */}
              <div className="space-y-2.5 sm:space-y-3 font-bengali">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#043b27] font-mono flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0b6847]" />
                    <span>
                      {isBn
                        ? 'মূল আর্থিক হিসাব (টোটাল ডিপোজিটই মেইন ক্যাশ)'
                        : 'Core Financial Ledger (Total Deposit is Main Cash)'}
                    </span>
                  </h3>
                  <span className="text-[11px] text-[#064e34] font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    {isBn
                      ? 'B, C, D অভ্যন্তরীণ খাত — শেয়ার % মোট ডিপোজিট অনুযায়ী'
                      : 'B, C, D are internal allocations — Share % follows Total Deposit'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  {/* CATEGORY A: TOTAL DEPOSIT (MAIN CASH) */}
                  <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white border border-[#0b6847] shadow-[0_10px_26px_-10px_rgba(4,59,39,0.45)] space-y-1.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-[#b9f7d7] font-mono">
                        {isBn ? 'A. টোটাল ডিপোজিট (মেইন ক্যাশ)' : 'A. Total Deposit (Main Cash)'}
                      </span>
                      <CreditCard className="w-4 h-4 text-[#a7f3cd]" />
                    </div>
                    <div>
                      <span className="text-xl sm:text-2xl font-black font-mono text-white block truncate tabular-nums">
                        {formatCurrency(
                          accountBreakdown
                            ? Math.max(0, accountBreakdown.totalExternalDeposits - accountBreakdown.totalWithdrawals)
                            : 0,
                          lang
                        )}
                      </span>
                      <p className="text-xs text-[#a7f3cd] font-semibold mt-1 truncate">
                        {accountBreakdown && accountBreakdown.totalWithdrawals > 0
                          ? isBn
                            ? `মোট জমা ${formatCurrency(accountBreakdown.totalExternalDeposits, lang)} − উত্তোলন ${formatCurrency(accountBreakdown.totalWithdrawals, lang)}`
                            : `Deposit ${formatCurrency(accountBreakdown.totalExternalDeposits, lang)} − Withdrawn ${formatCurrency(accountBreakdown.totalWithdrawals, lang)}`
                          : isBn
                          ? 'এটিই মেইন ক্যাশ — শেয়ার % নির্ধারক'
                          : 'Primary cash — determines Share %'}
                      </p>
                    </div>
                  </div>

                  {/* CATEGORY B: INITIAL CAPITAL */}
                  <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-[#064e34] font-mono">
                        {isBn ? 'B. প্রাথমিক মূলধন' : 'B. Initial Capital'}
                      </span>
                      <CheckCircle2 className="w-4 h-4 text-[#0b6847]" />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl sm:text-2xl font-black font-mono text-[#043b27] truncate tabular-nums">
                          {formatCurrency(accountBreakdown?.currentInitialDeposit || 0, lang)}
                        </span>
                        <span className="text-xs font-mono font-bold text-[#5d806f]">
                          {isBn ? '/১০হাজার' : '/10k'}
                        </span>
                      </div>
                      <SegmentedProgressBar
                        percent={Math.min(
                          100,
                          Math.round(
                            ((accountBreakdown?.currentInitialDeposit || 0) /
                              (accountBreakdown?.initialDepositTarget || 10000)) *
                              100
                          )
                        )}
                        segments={3}
                      />
                      <p className="text-xs text-[#4a6f5d]">
                        {isBn ? 'অবস্থা:' : 'Status:'}{' '}
                        <strong className="text-[#064e34]">
                          {accountBreakdown?.initialDepositStatus === 'COMPLETED'
                            ? isBn ? 'অর্জিত' : 'Completed'
                            : isBn ? 'চলমান' : 'In Progress'}
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* CATEGORY C: MONTHLY CONTRIBUTION */}
                  <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-amber-900 font-mono">
                        {isBn ? 'C. মাসিক চাঁদা' : 'C. Monthly Fee'}
                      </span>
                      <Calendar className="w-4 h-4 text-amber-600" />
                    </div>
                    <div>
                      <span className="text-xl sm:text-2xl font-black font-mono text-[#043b27] block truncate tabular-nums">
                        {formatCurrency(accountBreakdown?.totalMonthlyContributionsPaid || 0, lang)}
                      </span>
                      <div className="flex items-center justify-between text-xs mt-1.5 tabular-nums">
                        <span className="text-[#4a6f5d]">
                          {formatNumber(accountBreakdown?.paidMonthsCount || 0, lang)} {isBn ? 'মাস পরিশোধ' : 'mo paid'}
                        </span>
                        <span className="text-rose-600 font-bold">
                          {formatNumber(accountBreakdown?.unpaidMonthsCount || 0, lang)} {isBn ? 'বকেয়া' : 'due'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* CATEGORY D: ADDITIONAL BALANCE */}
                  <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] hover:border-[#7ecfa6] transition-all space-y-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-[#064e34] font-mono">
                        {isBn ? 'D. অতিরিক্ত ব্যালেন্স' : 'D. Additional Balance'}
                      </span>
                      <Wallet className="w-4 h-4 text-[#0b6847]" />
                    </div>
                    <div>
                      <span className="text-xl sm:text-2xl font-black font-mono text-[#064e34] block truncate tabular-nums">
                        {formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)}
                      </span>
                      <p className="text-xs text-[#4a6f5d] mt-1 truncate">
                        {isBn ? 'ব্যবহারযোগ্য ব্যালেন্স' : 'Available balance'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* AUTOMATIC LIVE SHARE PERCENTAGE CARD BANNER */}
              <div className="p-4 sm:p-6 bg-white rounded-3xl border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sm:gap-6 font-bengali">
                <div className="space-y-1 sm:space-y-1.5 text-left">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-xs font-black font-mono uppercase tracking-wider inline-block">
                    {isBn
                      ? '★ স্বয়ংক্রিয় মূলধনভিত্তিক গণনাকৃত ইকুইটি শেয়ার'
                      : '★ Automated Capital-Based Equity Share'}
                  </span>
                  <h3 className="text-base sm:text-xl font-black text-[#043b27]">
                    {isBn ? 'আপনার প্রত্যয়িত লাইভ অংশীদারিত্ব শেয়ার:' : 'Your Certified Live Partnership Share:'}{' '}
                    <span className="text-[#064e34] font-mono text-xl sm:text-2xl font-black tabular-nums">
                      {formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%
                    </span>
                  </h3>
                  <p className="text-xs text-[#4a6f5d] max-w-xl font-mono">
                    {isBn ? 'গাণিতিক সূত্র:' : 'Formula:'}{' '}
                    {isBn
                      ? shareCalc?.formulaTextBn || 'লাইভ গণনা সক্রিয়'
                      : 'Partner Capital ÷ Total Partner Capital × 100'}
                  </p>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 w-full md:w-auto shrink-0">
                  <button
                    onClick={() => setActiveTab('SHARE_PERCENTAGE')}
                    className="flex-1 sm:flex-initial px-4 py-2.5 bg-[#064e34] hover:bg-[#043b27] text-white rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <PieChart className="w-4 h-4" />
                    <span>{isBn ? 'শেয়ার বিশ্লেষণ' : 'Share Analytics'}</span>
                  </button>
                  <button
                    onClick={() => setShowShareCertModal(true)}
                    className="flex-1 sm:flex-initial px-4 py-2.5 bg-[#e2f3ea] hover:bg-[#d3ece0] text-[#043b27] rounded-2xl text-xs font-bold border border-[#b7dfca] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Award className="w-4 h-4 text-[#064e34]" />
                    <span>{isBn ? 'শেয়ার সনদ' : 'Share Certificate'}</span>
                  </button>
                </div>
              </div>

              {/* Recent Partner Transactions & Activity Overview */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-5 sm:p-6 shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4 font-bengali">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-sm text-[#043b27] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#0b6847]" />
                    <span>{isBn ? 'সর্বশেষ মূলধন ও লেনদেন বিবরণী' : 'Recent Capital & Ledger Transactions'}</span>
                  </h3>
                  <button
                    onClick={() => setActiveTab('DEPOSIT_LEDGER')}
                    className="text-xs text-[#064e34] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <span>{isBn ? 'সকল খতিয়ান দেখুন' : 'View Full Ledger'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {partnerInvestments.length === 0 ? (
                  <div className="p-6 text-center bg-[#f4fbf7] rounded-2xl text-[#5d806f] text-xs">
                    {isBn ? 'এখনও কোনো লেনদেন সম্পন্ন হয়নি।' : 'No transactions have been completed yet.'}
                  </div>
                ) : (
                  <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-[#e9f5ef] text-[#063a28] font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'রসিদ নং / আইডি' : 'Receipt / ID'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'বিবরণ / উদ্দেশ্য' : 'Details / Purpose'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'জমার পরিমাণ' : 'Deposit Amount'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'পদ্ধতি' : 'Method'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="py-2.5 px-3 text-right">{isBn ? 'রসিদ' : 'Receipt'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e8f3ed] font-mono">
                        {partnerInvestments.slice(0, 5).map((inv) => (
                          <tr key={inv.id} className="hover:bg-[#f4fbf7]">
                            <td className="py-2.5 px-3 text-[#4a6f5d]">{inv.date}</td>
                            <td className="py-2.5 px-3 font-bold text-[#064e34]">
                              {inv.generatedReceiptNumber ? (
                                <span>#{inv.generatedReceiptNumber}</span>
                              ) : (
                                <span className="text-slate-500">{inv.id}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-bengali text-[#043b27]">{inv.purpose}</td>
                            <td className="py-2.5 px-3 font-black text-[#064e34] tabular-nums">{formatCurrency(inv.amount, lang)}</td>
                            <td className="py-2.5 px-3 font-bengali text-[#4a6f5d]">{inv.paymentMethod}</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#e2f3ea] text-[#064e34]">
                                {isBn ? 'অনুমোদিত' : 'Approved'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {(() => {
                                const rcp = buildPartnerDepositReceipt(inv);
                                return rcp ? (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedReceipt(rcp)}
                                    className="px-2.5 py-1 bg-[#e9f5ef] hover:bg-[#d3ece0] text-[#064e34] rounded-lg text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Receipt className="w-3 h-3" />
                                    <span>{isBn ? 'রসিদ' : 'Receipt'}</span>
                                  </button>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                );
                              })()}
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

          {/* ================================================================= */}
          {/* TAB 2: MY PROFILE                                                 */}
          {/* ================================================================= */}
          {activeTab === 'MY_PROFILE' && (
            <div className="space-y-4 sm:space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-xl font-black text-slate-900">
                    {isBn ? 'অংশীদার প্রোফাইল বিবরণী' : 'Partner Profile Details'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'আপনার সংরক্ষিত ব্যক্তিগত, যোগাযোগ ও ব্যাংক তথ্য'
                      : 'Your saved personal, contact, and banking details'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setShowAgreementModal(true)}
                    className="flex-1 sm:flex-initial px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <FileCheck className="w-4 h-4" />
                    <span>{isBn ? 'অঙ্গীকারনামা ও চুক্তিপত্র' : 'Membership Agreement'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBankingReportModal(true)}
                    className="flex-1 sm:flex-initial px-4 py-2 bg-[#064e34] hover:bg-[#043b27] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isBn ? 'ব্যাংকিং স্টেটমেন্ট রিপোর্ট' : 'Banking Statement Report'}</span>
                  </button>
                  <button
                    onClick={() => setShowProfileUpdateModal(true)}
                    className="flex-1 sm:flex-initial px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <User className="w-4 h-4" />
                    <span>{isBn ? 'তথ্য পরিবর্তনের আবেদন' : 'Request Info Update'}</span>
                  </button>
                </div>
              </div>

              {/* Profile Main Card */}
              <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-8 shadow-xs space-y-4 sm:space-y-6">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 pb-4 sm:pb-6 border-b border-slate-100">
                  {partner.photoUrl ? (
                    <img
                      src={partner.photoUrl}
                      alt={partner.partnerName}
                      className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-amber-400 shadow-md shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-2xl bg-blue-100 text-blue-900 font-extrabold flex items-center justify-center text-lg sm:text-2xl shrink-0">
                      {partner.partnerName.slice(0, 2)}
                    </div>
                  )}

                  <div className="flex-1 text-center sm:text-left space-y-1.5 sm:space-y-2">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5">
                      <h3 className="text-lg sm:text-2xl font-black text-slate-900">{partner.partnerName}</h3>
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-xs font-mono font-bold">
                        {partner.id}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                        {isBn ? 'সক্রিয় ভিআইপি পার্টনার' : 'Active VIP Partner'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 font-mono">
                      {partner.partnerNameEn || 'VIP EXECUTIVE'} • {isBn ? 'পদবি' : 'Designation'}: {shareCalc?.designationTitle || partner.designation}
                    </p>

                    <div className="pt-1.5 flex flex-wrap justify-center sm:justify-start gap-2.5 sm:gap-4 text-xs text-slate-600 font-mono">
                      <span>{isBn ? 'মোবাইল:' : 'Mobile:'} <strong className="text-slate-900">{partner.mobileNumber}</strong></span>
                      <span>{isBn ? 'ইমেইল:' : 'Email:'} <strong className="text-slate-900">{partner.email || '—'}</strong></span>
                      <span>NID: <strong className="text-slate-900">{partner.nid || (isBn ? 'যাচাইকৃত' : 'Verified')}</strong></span>
                      <span>{isBn ? 'যোগদান:' : 'Joined:'} <strong className="text-slate-900">{partner.joinedDate || '2026-06-01'}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Information Sections */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-6 text-xs">
                  {/* Personal & Address */}
                  <div className="space-y-2.5 p-3.5 sm:p-4 bg-slate-50 rounded-xl sm:rounded-2xl border border-slate-200">
                    <h4 className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-2">
                      <User className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ব্যক্তিগত ও ঠিকানা সংক্রান্ত তথ্য' : 'Personal & Address Details'}</span>
                    </h4>
                    <div className="space-y-1.5 text-xs text-slate-700">
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'পিতার নাম:' : "Father's Name:"}</span>
                        <span className="font-semibold">{partner.fatherName || '—'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'মাতার নাম:' : "Mother's Name:"}</span>
                        <span className="font-semibold">{partner.motherName || '—'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'জাতীয়তা:' : 'Nationality:'}</span>
                        <span className="font-semibold">{isBn ? 'বাংলাদেশী' : 'Bangladeshi'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'বর্তমান ঠিকানা:' : 'Present Address:'}</span>
                        <span className="font-semibold max-w-xs text-right">{partner.presentAddress || partner.address || '—'}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-500">{isBn ? 'স্থায়ী ঠিকানা:' : 'Permanent Address:'}</span>
                        <span className="font-semibold max-w-xs text-right">{partner.permanentAddress || partner.address || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Nominee & Banking */}
                  <div className="space-y-2.5 p-3.5 sm:p-4 bg-slate-50 rounded-xl sm:rounded-2xl border border-slate-200">
                    <h4 className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      <span>{isBn ? 'মনোনীত নমিনী ও ব্যাংক হিসাব' : 'Designated Nominee & Banking'}</span>
                    </h4>
                    <div className="space-y-1.5 text-xs text-slate-700">
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'নমিনীর নাম:' : 'Nominee Name:'}</span>
                        <span className="font-semibold">{partner.nominee || '—'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'নমিনীর পিতার নাম:' : "Nominee's Father:"}</span>
                        <span className="font-semibold">{partner.nomineeFatherName || '—'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'সম্পর্ক:' : 'Relationship:'}</span>
                        <span className="font-semibold">{partner.nomineeRelation || '—'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'নমিনী মোবাইল ও NID:' : 'Nominee Mobile & NID:'}</span>
                        <span className="font-mono text-right">{partner.nomineePhone || '—'}{partner.nomineeNid ? ` • ${partner.nomineeNid}` : ''}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200/80">
                        <span className="text-slate-500">{isBn ? 'ব্যাংক / শাখা:' : 'Bank / Branch:'}</span>
                        <span className="font-semibold text-right">{partner.bankName || '—'}{partner.bankBranch ? ` (${partner.bankBranch})` : ''}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-500">{isBn ? 'হিসাব / নগদ / বিকাশ:' : 'Account / MFS:'}</span>
                        <span className="font-mono font-bold text-blue-900 text-right">{partner.accountNumber || partner.bkashNumber || partner.nagadNumber || '—'}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Unified KYC & Admission Documents Manager inside Partner Profile */}
              <PartnerDocumentsPanel
                partner={partner}
                actorLabel={partner.partnerName}
                lang={lang}
                onUpdated={reloadData}
              />
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 3: MY CAPITAL & INVESTMENT                                    */}
          {/* ================================================================= */}
          {activeTab === 'CAPITAL_INVESTMENT' && (
            <div className="space-y-4 sm:space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
                <div>
                  <h2 className="text-base sm:text-xl font-black text-slate-900">
                    {isBn ? 'মূলধন ও বিনিয়োগ হিসাব' : 'Capital & Investment Account'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'প্রাথমিক মূলধন লক্ষ্য (৳১০,০০০) ও অতিরিক্ত বিনিয়োগ খতিয়ান'
                      : 'Initial capital target (৳10,000) & additional investment ledger'}
                  </p>
                </div>
                <button
                  onClick={() => setShowDepositModal(true)}
                  className="w-full sm:w-auto px-4 py-2.5 bg-[#064e34] hover:bg-[#043b27] text-white rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{isBn ? '+ নতুন মূলধন জমা দিন' : '+ New Capital Deposit'}</span>
                </button>
              </div>

              {/* Progress Card */}
              <div className="p-5 sm:p-6 bg-white rounded-3xl border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-3 sm:space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs text-[#4a6f5d] block">
                      {isBn ? 'বাধ্যতামূলক প্রাথমিক মূলধন লক্ষ্য' : 'Mandatory Initial Capital Target'}
                    </span>
                    <span className="text-lg sm:text-2xl font-black font-mono text-[#043b27] tabular-nums">
                      {formatCurrency(accountBreakdown?.currentInitialDeposit || 0, lang)}
                      <span className="text-xs sm:text-sm font-normal text-[#5d806f]"> / {formatCurrency(accountBreakdown?.initialDepositTarget || 10000, lang)}</span>
                    </span>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold font-mono ${
                      accountBreakdown?.initialDepositStatus === 'COMPLETED'
                        ? 'bg-[#e2f3ea] text-[#064e34] border border-[#b7dfca]'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {accountBreakdown?.initialDepositStatus === 'COMPLETED'
                      ? isBn ? '✓ লক্ষ্য শতভাগ সম্পন্ন' : '✓ 100% Target Completed'
                      : isBn
                      ? `অবশিষ্ট বকেয়া: ${formatCurrency(accountBreakdown?.remainingInitialDeposit || 0, lang)}`
                      : `Remaining Due: ${formatCurrency(accountBreakdown?.remainingInitialDeposit || 0, lang)}`}
                  </span>
                </div>

                <SegmentedProgressBar
                  percent={Math.min(
                    100,
                    Math.round(
                      ((accountBreakdown?.currentInitialDeposit || 0) /
                        (accountBreakdown?.initialDepositTarget || 10000)) *
                        100
                    )
                  )}
                  segments={3}
                />

                <p className="text-xs text-[#4a6f5d] leading-relaxed">
                  {isBn
                    ? 'নীতিমালা: সকল বহিরাগত জমার অর্থ সর্বাগ্রে এই প্রাথমিক মূলধন লক্ষ্য (৳১০,০০০) পূরণে বরাদ্দ হয়। লক্ষ্য সম্পূর্ণ হওয়ার পরই কেবল জমাকৃত অতিরিক্ত অর্থ পার্টনারের "অতিরিক্ত ব্যালেন্স" এ জমা হয়।'
                    : 'Policy: All external deposits are allocated first toward fulfilling this initial capital target (৳10,000). Only after the target is completed does surplus capital credit to the partner "Additional Balance".'}
                </p>
              </div>

              {/* Installments Table */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-5 sm:p-6 shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-3 sm:space-y-4">
                <h3 className="font-black text-sm text-[#043b27] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0b6847]" />
                  <span>
                    {isBn
                      ? `মূলধন জমার কিস্তি ও লেনদেন বিবরণী (${formatNumber(partnerInvestments.length, lang)})`
                      : `Capital Installments & Ledger (${formatNumber(partnerInvestments.length, lang)})`}
                  </span>
                </h3>

                {partnerInvestments.length === 0 ? (
                  <div className="p-8 text-center bg-[#f4fbf7] rounded-2xl text-[#5d806f] text-xs">
                    {isBn ? 'এখনও কোনো মূলধন জমা রেকর্ড করা হয়নি।' : 'No capital deposits have been recorded yet.'}
                  </div>
                ) : (
                  <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-[#e9f5ef] text-[#063a28] font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'রসিদ / আইডি' : 'Receipt / ID'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'মোট জমা' : 'Total Deposit'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'প্রাথমিকে বরাদ্দ' : 'To Initial'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'অতিরিক্ত ব্যালেন্সে' : 'To Additional'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'পদ্ধতি' : 'Method'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="py-2.5 px-3 text-right">{isBn ? 'রসিদ' : 'Receipt'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {partnerInvestments.map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-slate-600">{inv.date}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-700">
                              {inv.generatedReceiptNumber ? `#${inv.generatedReceiptNumber}` : inv.id}
                            </td>
                            <td className="py-2.5 px-3 font-black text-slate-900">{formatCurrency(inv.amount, lang)}</td>
                            <td className="py-2.5 px-3 text-emerald-700 font-bold">
                              {formatCurrency(inv.allocatedToInitial ?? 0, lang)}
                            </td>
                            <td className="py-2.5 px-3 text-indigo-700 font-bold">
                              {formatCurrency(inv.allocatedToAdditional ?? 0, lang)}
                            </td>
                            <td className="py-2.5 px-3 font-bengali text-slate-600">{inv.paymentMethod}</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                                {isBn ? 'অনুমোদিত' : 'Approved'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {(() => {
                                  const rcp = buildPartnerDepositReceipt(inv);
                                  return rcp ? (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedReceipt(rcp)}
                                      className="px-2.5 py-1 bg-slate-100 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Receipt className="w-3 h-3" />
                                      <span>{isBn ? 'রসিদ' : 'Receipt'}</span>
                                    </button>
                                  ) : null;
                                })()}
                                <button
                                  type="button"
                                  onClick={() => openMistakeModalFromInv(inv)}
                                  className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-lg text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer"
                                  title={isBn ? 'ভুল হলে সংশোধনের অভিযোগ পাঠান' : 'Report a mistake for correction'}
                                >
                                  <AlertTriangle className="w-3 h-3 text-amber-700" />
                                  <span>{isBn ? 'ভুল অভিযোগ' : 'Report Mistake'}</span>
                                </button>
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
          )}

          {/* ================================================================= */}
          {/* TAB 4: MY SHARE PERCENTAGE (AUTOMATIC CALCULATION ENGINE)         */}
          {/* ================================================================= */}
          {activeTab === 'SHARE_PERCENTAGE' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'স্বয়ংক্রিয় অংশীদার ইকুইটি শেয়ার গণনা ইঞ্জিন' : 'Automated Partner Equity Share Engine'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'প্রকৃত মূলধন বিনিয়োগের ভিত্তিতে স্বয়ংক্রিয়ভাবে নির্ধারিত স্বচ্ছ শেয়ার মালিকানা'
                      : 'Transparent share ownership dynamically calculated from verified capital investment'}
                  </p>
                </div>
                <button
                  onClick={() => setShowShareCertModal(true)}
                  className="px-4 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Award className="w-4 h-4" />
                  <span>{isBn ? 'শেয়ার সনদপত্র ডাউনলোড' : 'Download Share Certificate'}</span>
                </button>
              </div>

              {/* Main Share Gauge & Formula Card */}
              <div className="bg-white rounded-3xl border border-amber-300 p-6 sm:p-8 shadow-xs space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                  <div className="text-center md:text-left space-y-1">
                    <span className="text-xs text-slate-500 font-mono uppercase block">
                      {isBn ? 'আপনার বর্তমান লাইভ শেয়ার' : 'Your Live Equity Share'}
                    </span>
                    <span className="text-4xl sm:text-5xl font-black font-mono text-amber-900 tracking-tight block">
                      {formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%
                    </span>
                    <p className="text-xs text-emerald-700 font-bold">
                      {isBn
                        ? `সমিতিতে মূলধন অবস্থান: #${formatNumber(shareCalc?.rank || 1, lang)}`
                        : `Capital Rank in Society: #${formatNumber(shareCalc?.rank || 1, lang)}`}
                    </p>
                  </div>

                  <div className="md:col-span-2 space-y-3 p-4 bg-amber-50/70 border border-amber-200 rounded-2xl">
                    <h4 className="font-bold text-amber-950 text-xs flex items-center gap-1.5">
                      <Scale className="w-4 h-4 text-amber-700" />
                      <span>
                        {isBn
                          ? 'স্বচ্ছ গাণিতিক হিসাব ও সূত্র (Formula Breakdown):'
                          : 'Transparent Formula Breakdown:'}
                      </span>
                    </h4>
                    <div className="p-3 bg-white rounded-xl border border-amber-200 font-mono text-xs text-slate-800 space-y-1">
                      <div className="text-xs text-slate-500">{isBn ? 'গাণিতিক সূত্র:' : 'Formula:'}</div>
                      <div className="font-bold text-blue-900">
                        {isBn
                          ? shareCalc?.formulaTextBn || '(আপনার মূলধন ÷ সমিতির মোট মূলধন) × ১০০'
                          : `(${formatCurrency(shareCalc?.shareEligibleCapital || 0, lang)} ÷ ${formatCurrency(shareCalc?.totalSocietyEligibleCapital || 0, lang)}) × 100 = ${formatNumber(shareCalc?.calculatedSharePercent ?? 0, lang)}%`}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 block text-xs">
                          {isBn ? 'আপনার শেয়ার-যোগ্য মূলধন:' : 'Your Share-Eligible Capital:'}
                        </span>
                        <span className="font-bold font-mono text-emerald-800">
                          {formatCurrency(shareCalc?.shareEligibleCapital || 0, lang)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-xs">
                          {isBn ? 'সকল পার্টনারের মোট মূলধন:' : 'Total Society Partner Capital:'}
                        </span>
                        <span className="font-bold font-mono text-slate-900">
                          {formatCurrency(shareCalc?.totalSocietyEligibleCapital || 0, lang)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Policy Explanation */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-600 space-y-1 leading-relaxed">
                  <p className="font-bold text-slate-800">
                    {isBn ? 'শেয়ার গণনা নীতিমালা (Policy Rules):' : 'Share Calculation Policy Rules:'}
                  </p>
                  <ul className="list-disc list-inside space-y-0.5 text-xs">
                    <li>
                      {isBn
                        ? `প্রাথমিক মূলধন (${formatCurrency(accountBreakdown?.initialDepositTarget || 10000, lang)}) এবং সক্রিয় অতিরিক্ত ব্যালেন্স শেয়ার মালিকানার জন্য যোগ্য হিসেবে গণ্য হয়।`
                        : `Initial Capital (${formatCurrency(accountBreakdown?.initialDepositTarget || 10000, lang)}) and active Additional Balance qualify for equity share ownership.`}
                    </li>
                    <li>
                      {isBn
                        ? 'মাসিক নিয়মিত চাঁদা সমবায় আইন ও ব্যবস্থাপনা ব্যয় সংক্রান্ত বিধিমোতাবেক শেয়ারের অন্তর্ভুক্ত নয়।'
                        : 'Monthly contributions are administrative management contributions under cooperative rules and are excluded from equity share.'}
                    </li>
                    <li>
                      {isBn
                        ? 'মূলধন প্রত্যাহার বা উত্তোলন করিলে শেয়ার-যোগ্য মূলধন হ্রাস পাইবে এবং স্বয়ংক্রিয়ভাবে সকল অংশীদারের শেয়ার হার তাৎক্ষণিক পুনর্গণনা হইবে।'
                        : 'Withdrawing capital reduces share-eligible balance and automatically recalculates all partners’ share percentages in real time.'}
                    </li>
                  </ul>
                </div>
              </div>

              {/* All Partners Share Distribution Table */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-blue-700" />
                    <span>
                      {isBn
                        ? `সকল সক্রিয় অংশীদারদের মূলধন ও শেয়ার বণ্টন খতিয়ান (${formatNumber(allShareCalcs.length, lang)})`
                        : `All Active Partners Capital & Share Distribution (${formatNumber(allShareCalcs.length, lang)})`}
                    </span>
                  </h3>
                  <span className="text-xs text-slate-500 font-mono">
                    {isBn ? 'মোট শেয়ার: ১০০.০০%' : 'Total Share: 100.00%'}
                  </span>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'র‌্যাংক' : 'Rank'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'অংশীদার আইডি' : 'Partner ID'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'নাম' : 'Name'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'শেয়ার-যোগ্য মূলধন' : 'Eligible Capital'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'শেয়ার হার (%)' : 'Share (%)'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {allShareCalcs.map((calc) => (
                        <tr
                          key={calc.partnerId}
                          className={`${
                            calc.partnerId === partner.id
                              ? 'bg-amber-50/80 font-bold'
                              : 'hover:bg-slate-50/60'
                          }`}
                        >
                          <td className="py-2.5 px-3">#{formatNumber(calc.rank, lang)}</td>
                          <td className="py-2.5 px-3 font-bold text-blue-700">{calc.partnerId}</td>
                          <td className="py-2.5 px-3 font-bengali text-slate-800">
                            {calc.partnerName}{' '}
                            {calc.partnerId === partner.id && (
                              <span className="text-xs text-amber-800 font-bold">
                                {isBn ? '(আপনি)' : '(You)'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-emerald-800 font-black">
                            {formatCurrency(calc.shareEligibleCapital, lang)}
                          </td>
                          <td className="py-2.5 px-3 text-amber-900 font-black text-sm">
                            {formatNumber(calc.calculatedSharePercent, lang)}%
                          </td>
                          <td className="py-2.5 px-3 font-bengali">
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                              {isBn ? 'সক্রিয়' : 'Active'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Share History Snapshots */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-700" />
                  <span>
                    {isBn
                      ? `শেয়ার শতকরা হার পরিবর্তনের ইতিহাস ও স্ন্যাপশট (${formatNumber(shareSnapshots.length, lang)})`
                      : `Share Percentage Change History & Snapshots (${formatNumber(shareSnapshots.length, lang)})`}
                  </span>
                </h3>

                <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'ইভেন্ট' : 'Event'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'জমা / উত্তোলন' : 'Deposit / Withdraw'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'মোট প্রকৃত জমা' : 'Eligible Capital'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'শেয়ার হার' : 'Share Rate'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'কারণ / বিবরণ' : 'Reason / Details'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {shareSnapshots.map((snap) => {
                        const isDeposit = snap.triggerEvent === 'DEPOSIT';
                        const isWithdrawal = snap.triggerEvent === 'WITHDRAWAL';
                        const eventLabel = isDeposit
                          ? isBn
                            ? 'মূলধন জমা'
                            : 'Capital Deposit'
                          : isWithdrawal
                          ? isBn
                            ? 'মূলধন উত্তোলন'
                            : 'Capital Withdrawal'
                          : snap.triggerEvent === 'NEW_PARTNER'
                          ? isBn
                            ? 'নিবন্ধন'
                            : 'Registration'
                          : snap.triggerEvent === 'POLICY_UPDATE'
                          ? isBn
                            ? 'নীতি হালনাগাদ'
                            : 'Policy Update'
                          : isBn
                          ? 'হিসাব হালনাগাদ'
                          : 'Account Update';
                        const txAmt = typeof snap.transactionAmount === 'number' ? snap.transactionAmount : 0;
                        return (
                          <tr key={snap.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-slate-600">{snap.effectiveDate}</td>
                            <td className="py-2.5 px-3 font-bengali font-bold">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] ${
                                  isWithdrawal
                                    ? 'bg-rose-50 text-rose-700'
                                    : isDeposit
                                    ? 'bg-blue-50 text-blue-700'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {eventLabel}
                              </span>
                            </td>
                            <td
                              className={`py-2.5 px-3 font-bold ${
                                txAmt > 0
                                  ? 'text-emerald-700'
                                  : txAmt < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {txAmt !== 0
                                ? `${txAmt > 0 ? '+' : '−'}${formatCurrency(Math.abs(txAmt), lang)}`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-emerald-800 font-bold">
                              {formatCurrency(snap.eligibleCapital, lang)}
                            </td>
                            <td className="py-2.5 px-3 font-black text-amber-900">
                              {formatNumber(snap.sharePercent, lang)}%
                            </td>
                            <td className="py-2.5 px-3 font-bengali text-slate-600">
                              {isBn ? snap.reasonBn : (snap as any).reasonEn || snap.reasonBn}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 5: MONTHLY CONTRIBUTION                                       */}
          {/* ================================================================= */}
          {activeTab === 'MONTHLY_CONTRIBUTION' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'মাসিক চাঁদা ব্যবস্থাপনা' : 'Monthly Contribution Management'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? `নির্ধারিত মাসিক চাঁদা (${formatCurrency(financialSettings.monthlyContributionAmount, lang)}/মাস) ও অতিরিক্ত ব্যালেন্স সমন্বয়`
                      : `Fixed monthly fee (${formatCurrency(financialSettings.monthlyContributionAmount, lang)}/month) & Additional Balance settlement`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setShowDepositModal(true)}
                    className="px-4 py-2.5 bg-[#064e34] hover:bg-[#043b27] text-white rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>{isBn ? '+ মূলধন ডিপোজিট করুন' : '+ Deposit Capital'}</span>
                  </button>
                  <button
                    onClick={handleDeductAllUnpaid}
                    disabled={
                      (accountBreakdown?.remainingInitialDeposit || 0) > 0 ||
                      (accountBreakdown?.currentAdditionalBalance || 0) <= 0
                    }
                    className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 border ${
                      (accountBreakdown?.remainingInitialDeposit || 0) <= 0 &&
                      (accountBreakdown?.currentAdditionalBalance || 0) > 0
                        ? 'bg-[#e2f3ea] hover:bg-[#d3ece0] border-[#b7dfca] text-[#043b27] cursor-pointer'
                        : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{isBn ? 'ব্যালেন্স থেকে সমন্বয় রিকোয়েস্ট' : 'Request Balance Settlement'}</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 bg-[#e9f5ef] border border-[#b7dfca] rounded-2xl text-xs text-[#043b27] flex items-start gap-2.5">
                <Info className="w-4 h-4 text-[#064e34] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span>
                    {isBn ? (
                      <>
                        মাসিক চাঁদার জন্য আলাদা কোনো রসিদ তৈরি হয় না। আগে আপনার প্রাথমিক জমা ({formatCurrency(accountBreakdown?.initialDepositTarget || 10000, lang)}) ১০০% পূর্ণ হলে তবেই <strong>অতিরিক্ত ব্যালেন্স ({formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)})</strong> থেকে মাসিক চাঁদা সমন্বয় করা যায়।
                      </>
                    ) : (
                      <>
                        Monthly contributions do not create separate receipts. Only after your Initial Deposit target ({formatCurrency(accountBreakdown?.initialDepositTarget || 10000, lang)}) is 100% completed can dues be settled from <strong>Additional Balance ({formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)})</strong>.
                      </>
                    )}
                  </span>
                  {(accountBreakdown?.remainingInitialDeposit || 0) > 0 && (
                    <p className="text-rose-700 font-bold">
                      {isBn
                        ? `আপনার প্রাথমিক জমার আরো ${formatCurrency(accountBreakdown?.remainingInitialDeposit || 0, lang)} বাকি রয়েছে — এটি পূর্ণ না হওয়া পর্যন্ত অতিরিক্ত ব্যালেন্স বা মাসিক সমন্বয় সক্রিয় হবে না।`
                        : `Remaining Initial Deposit: ${formatCurrency(accountBreakdown?.remainingInitialDeposit || 0, lang)} — monthly balance settlement remains locked until completed.`}
                    </p>
                  )}
                </div>
              </div>

              {/* Pending Monthly Contribution / Balance Deduction Requests */}
              {partnerRequests.filter(
                (r) =>
                  r.status === 'PENDING' &&
                  (r.type === 'PARTNER_MONTHLY_CONTRIBUTION' || r.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION')
              ).length > 0 && (
                <div className="p-4 bg-amber-50 rounded-3xl border border-amber-200 space-y-2">
                  <h4 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>
                      {isBn
                        ? 'যাচাই অপেক্ষমাণ মাসিক চাঁদা / সমন্বয় রিকোয়েস্ট'
                        : 'Pending Monthly Contribution / Settlement Requests'}
                    </span>
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    {partnerRequests
                      .filter(
                        (r) =>
                          r.status === 'PENDING' &&
                          (r.type === 'PARTNER_MONTHLY_CONTRIBUTION' || r.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION')
                      )
                      .map((req) => (
                        <div key={req.id} className="p-2.5 bg-white rounded-xl border border-amber-200 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-[#064e34]">{req.id}</span> ·{' '}
                            <span className="text-[#4a6f5d]">
                              {req.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION'
                                ? isBn
                                  ? 'ব্যালেন্স সমন্বয়'
                                  : 'Balance Settlement'
                                : isBn
                                ? `মাসিক চাঁদা (${req.paymentMethod})`
                                : `Monthly Fee (${req.paymentMethod})`}
                            </span>{' '}
                            · <span className="font-bold text-[#043b27] tabular-nums">{formatCurrency(req.requestedAmount, lang)}</span>
                            {req.monthKeys && req.monthKeys.length > 0 ? (
                              <span className="text-[#5d806f]">
                                {' '}
                                ({req.monthKeys.map((mk) => partnerFinancialService.formatMonthKey(mk, lang)).join(', ')})
                              </span>
                            ) : req.monthKey ? (
                              <span className="text-[#5d806f]">
                                {' '}
                                ({partnerFinancialService.formatMonthKey(req.monthKey, lang)})
                              </span>
                            ) : null}
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 shrink-0">
                            {isBn ? 'যাচাই অপেক্ষমাণ' : 'Pending Review'}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Status Overview Banner */}
              <div className="p-4 sm:p-5 bg-white rounded-3xl border border-[#dceee4] shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className="p-3.5 bg-[#f4fbf7] rounded-2xl border border-[#dceee4]">
                    <span className="text-xs text-[#4a6f5d] block">
                      {isBn ? 'মোট আদায়কৃত চাঁদা' : 'Total Monthly Collected'}
                    </span>
                    <span className="text-xl font-black font-mono text-[#064e34] tabular-nums">
                      {formatCurrency(accountBreakdown?.totalMonthlyContributionsPaid || 0, lang)}
                    </span>
                  </div>
                  <div className="p-3.5 bg-[#f4fbf7] rounded-2xl border border-[#dceee4]">
                    <span className="text-xs text-[#4a6f5d] block">
                      {isBn ? 'পরিশোধিত মাস সংখ্যা' : 'Paid Months'}
                    </span>
                    <span className="text-xl font-black font-mono text-[#043b27] tabular-nums">
                      {formatNumber(accountBreakdown?.paidMonthsCount || 0, lang)}{isBn ? ' মাস' : ' mos'}
                    </span>
                  </div>
                  <div className="p-3.5 bg-[#f4fbf7] rounded-2xl border border-[#dceee4]">
                    <span className="text-xs text-[#4a6f5d] block">
                      {isBn ? 'বকেয়া মাস সংখ্যা' : 'Unpaid Months'}
                    </span>
                    <span className="text-xl font-black font-mono text-rose-600 tabular-nums">
                      {formatNumber(accountBreakdown?.unpaidMonthsCount || 0, lang)}{isBn ? ' মাস' : ' mos'}
                    </span>
                  </div>
                  <div className="p-3.5 bg-[#f4fbf7] rounded-2xl border border-[#dceee4]">
                    <span className="text-xs text-[#4a6f5d] block">
                      {isBn ? 'বর্তমান অতিরিক্ত ব্যালেন্স' : 'Current Additional Balance'}
                    </span>
                    <span className="text-xl font-black font-mono text-[#064e34] tabular-nums">
                      {formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)}
                    </span>
                  </div>
                </div>
                <SegmentedProgressBar
                  percent={Math.round(
                    ((accountBreakdown?.paidMonthsCount || 0) /
                      Math.max(1, (accountBreakdown?.paidMonthsCount || 0) + (accountBreakdown?.unpaidMonthsCount || 0))) *
                      100
                  )}
                  segments={3}
                />
              </div>

              {/* Schedule Table */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-5 sm:p-6 shadow-[0_6px_24px_-10px_rgba(4,59,39,0.08)] space-y-4">
                <h3 className="font-black text-sm text-[#043b27] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0b6847]" />
                  <span>
                    {isBn
                      ? 'মাসিক চাঁদার বিস্তারিত সূচি ও পরিশোধ স্ট্যাটাস'
                      : 'Monthly Contribution Schedule & Payment Status'}
                  </span>
                </h3>

                <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-[#e9f5ef] text-[#063a28] font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'মাস' : 'Month'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'নির্ধারিত তারিখ' : 'Due Date'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'নির্ধারিত চাঁদা' : 'Target Fee'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'পরিশোধ মাধ্যম' : 'Source'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'কার্যক্রম' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {monthlySchedule.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/60">
                          <td className="py-2.5 px-3 font-bengali font-bold text-slate-900">
                            {partnerFinancialService.formatMonthKey(m.monthKey, lang)}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{m.dueDate}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">{formatCurrency(m.targetAmount, lang)}</td>
                          <td className="py-2.5 px-3 font-black text-emerald-700">{formatCurrency(m.paidAmount, lang)}</td>
                          <td className="py-2.5 px-3 font-bengali text-slate-600">
                            {m.paymentSource === 'ADDITIONAL_BALANCE'
                              ? isBn
                                ? 'অতিরিক্ত ব্যালেন্স'
                                : 'Additional Balance'
                              : m.paymentSource === 'DIRECT_DEPOSIT'
                              ? isBn
                                ? 'সরাসরি জমা'
                                : 'Direct Deposit'
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-bengali">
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
                                ? isBn
                                  ? 'পরিশোধিত'
                                  : 'Paid'
                                : m.status === 'PARTIALLY_PAID'
                                ? isBn
                                  ? 'আংশিক'
                                  : 'Partial'
                                : isBn
                                ? 'বকেয়া'
                                : 'Due'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              {m.status !== 'PAID' ? (
                                (() => {
                                  const canDeduct =
                                    (accountBreakdown?.remainingInitialDeposit || 0) <= 0 &&
                                    (accountBreakdown?.currentAdditionalBalance || 0) > 0;
                                  return (
                                    <button
                                      disabled={!canDeduct}
                                      onClick={() => handleMonthlyAutoDeduction(m.monthKey)}
                                      title={
                                        (accountBreakdown?.remainingInitialDeposit || 0) > 0
                                          ? isBn
                                            ? 'আগে প্রাথমিক জমা পূর্ণ হতে হবে'
                                            : 'Complete Initial Deposit first'
                                          : (accountBreakdown?.currentAdditionalBalance || 0) <= 0
                                          ? isBn
                                            ? 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ নেই'
                                            : 'Insufficient Additional Balance'
                                          : isBn
                                          ? 'অতিরিক্ত ব্যালেন্স থেকে সমন্বয়ের অনুরোধ'
                                          : 'Request settlement from Additional Balance'
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-xs font-bold font-bengali border ${
                                        canDeduct
                                          ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200 cursor-pointer'
                                          : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                      }`}
                                    >
                                      {isBn ? 'ব্যালেন্স সমন্বয় রিকোয়েস্ট' : 'Request Settlement'}
                                    </button>
                                  );
                                })()
                              ) : (
                                <span className="text-xs font-bold font-bengali text-emerald-700">
                                  {isBn ? '✓ পরিশোধিত (ব্যালেন্স সমন্বয়)' : '✓ Settled from Balance'}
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
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 6: DEPOSIT LEDGER                                             */}
          {/* ================================================================= */}
          {activeTab === 'DEPOSIT_LEDGER' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'জমার পূর্ণাঙ্গ খতিয়ান' : 'Complete Deposit Ledger'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'আপনার জমাকৃত সকল মূলধন লেনদেন, স্বয়ংক্রিয় বণ্টন ও অফিসিয়াল রসিদ'
                      : 'All approved capital deposits, waterfall allocations & official receipts'}
                  </p>
                </div>
                <button
                  onClick={() => setShowDepositModal(true)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{isBn ? '+ নতুন ডিপোজিট রিকোয়েস্ট' : '+ New Deposit Request'}</span>
                </button>
              </div>

              {/* 4 Core Financial Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-white border border-blue-200 shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-blue-900 tracking-wider block">
                    {isBn ? 'টোটাল ডিপোজিট (মেইন ক্যাশ)' : 'Total Deposit (Main Cash)'}
                  </span>
                  <span className="text-xl font-black font-mono text-slate-900 block">
                    {formatCurrency(accountBreakdown?.totalExternalDeposits || 0, lang)}
                  </span>
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'প্রাথমিক + অতিরিক্ত সর্বমোট' : 'Initial + Additional Combined'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-indigo-200 shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-indigo-900 uppercase tracking-wider block">
                    {isBn ? '১. প্রাথমিক জমা লক্ষ্য' : '1. Initial Deposit Target'}
                  </span>
                  <span className="text-xl font-black font-mono text-indigo-950 block">
                    {formatCurrency(accountBreakdown?.currentInitialDeposit || 0, lang)}
                    <span className="text-xs font-normal text-slate-500"> / {formatNumber(10000, lang)}</span>
                  </span>
                  <span className="text-xs text-emerald-700 font-bold block">
                    {accountBreakdown?.initialDepositStatus === 'COMPLETED'
                      ? isBn
                        ? '✓ সম্পূর্ণ'
                        : '✓ Completed'
                      : isBn
                      ? 'চলমান'
                      : 'In Progress'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-emerald-200 shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider block">
                    {isBn ? '২. অতিরিক্ত ব্যালেন্স (অবশিষ্ট)' : '2. Additional Balance (Net)'}
                  </span>
                  <span className="text-xl font-black font-mono text-emerald-700 block">
                    {formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)}
                  </span>
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'মাসিক চাঁদা কাটার পর অবশিষ্ট' : 'Remaining after monthly deductions'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-amber-200 shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-amber-900 uppercase tracking-wider block">
                    {isBn ? 'মালিকানা শেয়ার %' : 'Ownership Share %'}
                  </span>
                  <span className="text-xl font-black font-mono text-amber-800 block">
                    {formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? 0, lang)}%
                  </span>
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'টোটাল জমার অনুপাতে নির্ধারিত' : 'Proportional to total deposit'}
                  </span>
                </div>
              </div>

              {/* Pending Requests Section (if any) */}
              {partnerRequests.filter((r) => r.type === 'PARTNER_CAPITAL_DEPOSIT' && r.status === 'PENDING').length > 0 && (
                <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 space-y-2">
                  <h4 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>{isBn ? 'যাচাই অপেক্ষমাণ ডিপোজিট রিকোয়েস্ট' : 'Pending Verification Deposit Requests'}</span>
                  </h4>
                  <div className="space-y-1 text-xs">
                    {partnerRequests
                      .filter((r) => r.type === 'PARTNER_CAPITAL_DEPOSIT' && r.status === 'PENDING')
                      .map((req) => (
                        <div key={req.id} className="p-2.5 bg-white rounded-xl border border-amber-200 flex items-center justify-between">
                          <div>
                            <span className="font-mono font-bold text-blue-900">{req.id}</span> ·{' '}
                            <span className="text-slate-600">{req.submittedDate}</span> ·{' '}
                            <span className="font-bold text-slate-900">{formatCurrency(req.requestedAmount, lang)}</span> ({req.paymentMethod})
                          </div>
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800">
                            {isBn ? 'যাচাই অপেক্ষমাণ' : 'Pending Review'}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                {partnerInvestments.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl text-slate-400 text-xs">
                    {isBn ? 'কোনো অনুমোদিত জমা রেকর্ড পাওয়া যায়নি।' : 'No approved deposit records found.'}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'রসিদ / আইডি' : 'Receipt / ID'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'জমার পরিমাণ' : 'Deposit Amount'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'উদ্দেশ্য' : 'Purpose'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'পদ্ধতি' : 'Method'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'রেফারেন্স' : 'Reference'}</th>
                          <th className="py-2.5 px-3 text-right">{isBn ? 'রসিদ' : 'Receipt'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {partnerInvestments.map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-slate-600">{inv.date}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-700">
                              {inv.generatedReceiptNumber ? (
                                <span>#{inv.generatedReceiptNumber}</span>
                              ) : (
                                <span className="text-slate-500">{inv.id}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-black text-slate-900">{formatCurrency(inv.amount, lang)}</td>
                            <td className="py-2.5 px-3 font-bengali text-slate-600">{inv.purpose}</td>
                            <td className="py-2.5 px-3 font-bengali text-slate-600">{inv.paymentMethod}</td>
                            <td className="py-2.5 px-3 text-slate-500">{inv.transactionReference || '—'}</td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {(() => {
                                  const rcp = buildPartnerDepositReceipt(inv);
                                  return rcp ? (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedReceipt(rcp)}
                                      className="px-2.5 py-1 bg-slate-100 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Receipt className="w-3 h-3" />
                                      <span>{isBn ? 'রসিদ' : 'Receipt'}</span>
                                    </button>
                                  ) : null;
                                })()}
                                <button
                                  type="button"
                                  onClick={() => openMistakeModalFromInv(inv)}
                                  className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-lg text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer"
                                  title={isBn ? 'ভুল হলে সংশোধনের অভিযোগ পাঠান' : 'Report a mistake for correction'}
                                >
                                  <AlertTriangle className="w-3 h-3 text-amber-700" />
                                  <span>{isBn ? 'ভুল অভিযোগ' : 'Report Issue'}</span>
                                </button>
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
          )}

          {/* ================================================================= */}
          {/* TAB 7: WITHDRAWAL REQUEST                                         */}
          {/* ================================================================= */}
          {activeTab === 'WITHDRAWAL_REQUEST' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'মূলধন উত্তোলন আবেদন' : 'Capital Withdrawal Application'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'অতিরিক্ত ব্যালেন্স বা প্রাথমিক মূলধন থেকে বিধিসম্মত উত্তোলনের আবেদন'
                      : 'Submit compliant withdrawal requests from additional balance or initial capital'}
                  </p>
                </div>
                <button
                  onClick={() => setShowWithdrawModal(true)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>{isBn ? 'নতুন উত্তোলনের আবেদন' : 'New Withdrawal Request'}</span>
                </button>
              </div>

              {/* Account Balances Card */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 bg-white rounded-2xl border border-slate-200 space-y-2">
                  <span className="text-xs text-slate-500 block">
                    {isBn
                      ? 'বর্তমান উত্তোলনের জন্য সহজলভ্য অতিরিক্ত ব্যালেন্স'
                      : 'Available Additional Balance for Withdrawal'}
                  </span>
                  <span className="text-2xl font-black font-mono text-emerald-700">
                    {formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)}
                  </span>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'এই ব্যালেন্স থেকে যে কোনো সময় আবেদন করিলে দ্রুত অনুমোদনযোগ্য।'
                      : 'Requests from this balance are eligible for fast-track approval.'}
                  </p>
                </div>

                <div className="p-5 bg-white rounded-2xl border border-slate-200 space-y-2">
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'সংরক্ষিত প্রাথমিক মূলধন' : 'Protected Initial Capital'}
                  </span>
                  <span className="text-2xl font-black font-mono text-indigo-900">
                    {formatCurrency(accountBreakdown?.currentInitialDeposit || 0, lang)}
                  </span>
                  <p className="text-xs text-amber-700 font-semibold">
                    {isBn
                      ? 'প্রাথমিক মূলধন উত্তোলনে পরিচালনা পর্ষদের বিশেষ ছাড়পত্র আবশ্যক।'
                      : 'Special managing authority clearance is required to withdraw initial capital.'}
                  </p>
                </div>
              </div>

              {/* Withdrawals History */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-700" />
                  <span>
                    {isBn
                      ? `উত্তোলন আবেদনের ইতিহাস (${formatNumber(partnerWithdrawals.length, lang)})`
                      : `Withdrawal Request History (${formatNumber(partnerWithdrawals.length, lang)})`}
                  </span>
                </h3>

                {partnerWithdrawals.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl text-slate-400 text-xs">
                    {isBn ? 'এখনও কোনো উত্তোলনের আবেদন করা হয়নি।' : 'No withdrawal requests have been submitted yet.'}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'আবেদন আইডি' : 'Request ID'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'উত্তোলনের কারণ' : 'Reason'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'কর্তৃপক্ষের মন্তব্য' : 'Authority Note'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {partnerWithdrawals.map((wth) => (
                          <tr key={wth.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-slate-600">{wth.date}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-700">{wth.id}</td>
                            <td className="py-2.5 px-3 font-black text-rose-600">{formatCurrency(wth.requestedAmount, lang)}</td>
                            <td className="py-2.5 px-3 font-bengali text-slate-700">{wth.reason}</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-bold ${
                                  wth.status === 'APPROVED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : wth.status === 'PENDING'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {wth.status === 'APPROVED'
                                  ? isBn
                                    ? 'অনুমোদিত'
                                    : 'Approved'
                                  : wth.status === 'PENDING'
                                  ? isBn
                                    ? 'অপেক্ষমাণ'
                                    : 'Pending'
                                  : isBn
                                  ? 'বাতিল'
                                  : 'Rejected'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-bengali text-slate-500">
                              {wth.adminNote ? sanitizeAuthorityLabel(wth.adminNote, lang) : '—'}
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

          {/* ================================================================= */}
          {/* TAB 8: PROFIT & PAYMENT HISTORY                                   */}
          {/* ================================================================= */}
          {activeTab === 'PROFIT_HISTORY' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'মুনাফা ও পেমেন্ট হিস্ট্রি' : 'Profit & Payment History'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'বাণিজ্যিক প্রকল্পের অর্জিত হালাল মুনাফা বণ্টন ও ব্যাংক হিসাবে পরিশোধের রেকর্ড'
                      : 'Halal profit distribution from business projects and payout records'}
                  </p>
                </div>
              </div>

              {/* Profit Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-5 bg-white rounded-2xl border border-slate-200">
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'মোট অর্জিত ও বরাদ্দকৃত মুনাফা' : 'Total Profit Earned & Allocated'}
                  </span>
                  <span className="text-2xl font-black font-mono text-emerald-700">
                    {formatCurrency(partner.totalProfitEarned || 0, lang)}
                  </span>
                </div>
                <div className="p-5 bg-white rounded-2xl border border-slate-200">
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'উত্তোলিত ও পরিশোধিত মুনাফা' : 'Profit Withdrawn & Paid'}
                  </span>
                  <span className="text-2xl font-black font-mono text-blue-900">
                    {formatCurrency(partner.totalProfitWithdrawn || 0, lang)}
                  </span>
                </div>
                <div className="p-5 bg-white rounded-2xl border border-slate-200">
                  <span className="text-xs text-slate-500 block">
                    {isBn ? 'বর্তমান প্রাপ্য মুনাফা স্থিতি' : 'Current Receivable Profit Balance'}
                  </span>
                  <span className="text-2xl font-black font-mono text-amber-900">
                    {formatCurrency(partner.currentProfitBalance || 0, lang)}
                  </span>
                </div>
              </div>

              {/* Profit Allocations Table */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Coins className="w-4 h-4 text-emerald-700" />
                  <span>
                    {isBn
                      ? `মুনাফা বরাদ্দের ইতিহাস (${formatNumber(partnerAllocations.length, lang)})`
                      : `Profit Allocation History (${formatNumber(partnerAllocations.length, lang)})`}
                  </span>
                </h3>

                {partnerAllocations.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl text-slate-400 text-xs">
                    {isBn ? 'এখনও কোনো মুনাফা বরাদ্দের রেকর্ড নেই।' : 'No profit allocation records found yet.'}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'বরাদ্দ আইডি' : 'Allocation ID'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'সময়কাল / মেয়াদ' : 'Period'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'বরাদ্দকৃত পরিমাণ' : 'Allocated Amount'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {partnerAllocations.map((alloc) => (
                          <tr key={alloc.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-slate-600">{alloc.allocationDate}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-700">{alloc.id}</td>
                            <td className="py-2.5 px-3 text-amber-900 font-bold">{alloc.period}</td>
                            <td className="py-2.5 px-3 font-black text-emerald-700">{formatCurrency(alloc.allocatedAmount, lang)}</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                                {isBn ? 'পোস্টকৃত' : 'Posted'}
                              </span>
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

          {/* ================================================================= */}
          {/* TAB 9: MEMBER MANAGEMENT (READ-ONLY FOR ALL PARTNERS; EDIT IF PERMITTED) */}
          {/* ================================================================= */}
          {activeTab === 'MEMBERS_DIRECTORY' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-[#043b27]">
                    {perms.canEditMembers
                      ? isBn
                        ? 'সমিতির সদস্য প্রোফাইল ও ড্যাশবোর্ড'
                        : 'Society Member Profiles & Dashboards'
                      : isBn
                      ? 'সমিতির সদস্য প্রোফাইল ও ড্যাশবোর্ড (পর্যবেক্ষণ মোড)'
                      : 'Society Member Profiles & Dashboards (View-Only)'}
                  </h2>
                  <p className="text-xs text-[#4a6f5d]">
                    {isBn
                      ? 'যে কোনো সদস্যের উপর ক্লিক করে তার সম্পূর্ণ ড্যাশবোর্ড (লোন, পরিশোধযোগ্য, কিস্তি, বাকি, জমা, সঞ্চয় ও ছবি) দেখুন'
                      : 'Click any member row to inspect their complete dashboard (loans, payable, installments, dues, deposits, savings & photos)'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openProxyRequest('NEW_MEMBER')}
                    className="px-3.5 py-2 bg-[#e9f5ef] hover:bg-[#064e34] hover:text-white text-[#064e34] border border-[#b7dfca] rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isBn ? '+ সদস্য ভর্তি রিকোয়েস্ট' : '+ Member Admission Request'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openProxyRequest('MEMBER_DEPOSIT')}
                    className="px-3.5 py-2 bg-[#064e34] hover:bg-[#043b27] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isBn ? 'সদস্য ডিপোজিট রিকোয়েস্ট' : 'Member Deposit Request'}</span>
                  </button>
                  {perms.canRegisterMembers && (
                    <button
                      type="button"
                      onClick={() => setShowRegisterMemberModal(true)}
                      className="px-3.5 py-2 bg-[#043b27] hover:bg-[#022a1b] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isBn ? '+ সরাসরি সদস্য নিবন্ধন' : '+ Direct Member Registration'}</span>
                    </button>
                  )}
                  {perms.canEditMembers ? (
                    <span className="px-3 py-1.5 bg-[#e9f5ef] text-[#064e34] rounded-xl text-xs font-bold border border-[#b7dfca] flex items-center gap-1">
                      <Unlock className="w-3.5 h-3.5 text-[#064e34]" />
                      <span>{isBn ? 'সদস্য এডিট অনুমোদিত' : 'Member Edit Permitted'}</span>
                    </span>
                  ) : (
                    <span className="px-3 py-1.5 bg-amber-50 text-amber-800 rounded-xl text-xs font-bold border border-amber-200 flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      <span>{isBn ? 'কেবল দেখার অনুমতি (এডিট বন্ধ)' : 'View-Only Access (Edits Locked)'}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Member Management Summary Strip (with Pending & Loan-Ready Quick Counts) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <button
                  type="button"
                  onClick={() => setMemberStatusFilter('ALL')}
                  className="text-left p-4 bg-white rounded-3xl border border-[#dceee4] shadow-2xs hover:border-[#064e34] transition-colors cursor-pointer"
                >
                  <span className="text-xs text-[#4a6f5d] font-semibold block">
                    {isBn ? 'মোট ও সক্রিয় সদস্য' : 'Total & Active Members'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#043b27] block mt-0.5 tabular-nums">
                    {formatNumber(memberDashboardMetrics.totalMembers, lang)}{isBn ? ' জন' : ''}
                  </span>
                  <span className="text-[11px] font-bold text-[#064e34] tabular-nums">
                    {isBn ? 'সক্রিয়:' : 'Active:'} {formatNumber(memberCategoryCounts.active, lang)} · {isBn ? 'নিষ্ক্রিয়:' : 'Inactive:'} {formatNumber(memberCategoryCounts.inactive, lang)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMemberStatusFilter('PENDING')}
                  className="text-left p-4 bg-amber-50/80 rounded-3xl border border-amber-200 shadow-2xs hover:border-amber-400 transition-colors cursor-pointer"
                >
                  <span className="text-xs text-amber-900 font-bold block">
                    {isBn ? 'পেন্ডিং সদস্য' : 'Pending Members'}
                  </span>
                  <span className="text-lg font-black font-mono text-amber-950 block mt-0.5 tabular-nums">
                    {formatNumber(memberCategoryCounts.pending, lang)}{isBn ? ' জন' : ''}
                  </span>
                  <span className="text-[11px] text-amber-800">
                    {isBn ? 'ভর্তি / ঋণ / পেমেন্ট অপেক্ষমাণ' : 'Admission / Loan / Payment Pending'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMemberStatusFilter('LOAN_READY')}
                  className="text-left p-4 bg-[#e9f5ef] rounded-3xl border border-[#b7dfca] shadow-2xs hover:border-[#064e34] transition-colors cursor-pointer"
                >
                  <span className="text-xs text-[#064e34] font-bold block">
                    {isBn ? 'লোন নেওয়ার জন্য প্রস্তুত' : 'Ready for Loan'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#043b27] block mt-0.5 tabular-nums">
                    {formatNumber(memberCategoryCounts.loanReady, lang)}{isBn ? ' জন' : ''}
                  </span>
                  <span className="text-[11px] text-[#0b6847]">
                    {isBn ? 'সকল ফি ও কাগজপত্র সম্পন্ন' : 'All fees & documents verified'}
                  </span>
                </button>

                <div className="p-4 bg-white rounded-3xl border border-[#dceee4] shadow-2xs">
                  <span className="text-xs text-[#4a6f5d] font-semibold block">
                    {isBn ? 'মোট সঞ্চয় ও বিতরণকৃত ঋণ' : 'Total Savings & Disbursed Loans'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#043b27] block mt-0.5 tabular-nums">
                    {formatCurrency(memberDashboardMetrics.currentSavingsBalance, lang)}
                  </span>
                  <span className="text-[11px] text-[#4a6f5d] font-mono tabular-nums">
                    {isBn ? 'মোট লোন:' : 'Total Loans:'} {formatCurrency(memberDashboardMetrics.totalLoanDisbursed, lang)}
                  </span>
                </div>
              </div>

              {/* Display-Only Monthly & Per-Loan Profit Tracker */}
              <MemberProfitInsightCard loans={allLoans} receipts={allReceipts} lang={lang} />

              {/* Search & Quick Filter Chips */}
              <div className="p-4 bg-white rounded-3xl border border-[#dceee4] space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#4a6f5d] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={memberSearchTerm}
                      onChange={(e) => setMemberSearchTerm(e.target.value)}
                      placeholder={
                        isBn
                          ? 'সদস্যের নাম, কোড, ইউজার আইডি বা মোবাইল নম্বর দিয়ে খুঁজুন...'
                          : 'Search by member name, code, user ID, or mobile number...'
                      }
                      className="w-full pl-9 pr-3 py-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-2xl text-xs focus:outline-hidden focus:border-[#064e34]"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Filter className="w-4 h-4 text-[#4a6f5d]" />
                    <select
                      value={memberStatusFilter}
                      onChange={(e) => setMemberStatusFilter(e.target.value as any)}
                      className="px-3 py-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-2xl text-xs font-bold text-[#043b27] focus:outline-hidden focus:border-[#064e34]"
                    >
                      <option value="ALL">
                        {isBn
                          ? `সকল সদস্য (${formatNumber(memberCategoryCounts.total, lang)})`
                          : `All Members (${formatNumber(memberCategoryCounts.total, lang)})`}
                      </option>
                      <option value="PENDING">
                        {isBn
                          ? `পেন্ডিং সদস্য (${formatNumber(memberCategoryCounts.pending, lang)})`
                          : `Pending Members (${formatNumber(memberCategoryCounts.pending, lang)})`}
                      </option>
                      <option value="LOAN_READY">
                        {isBn
                          ? `লোন নেওয়ার জন্য প্রস্তুত (${formatNumber(memberCategoryCounts.loanReady, lang)})`
                          : `Ready for Loan (${formatNumber(memberCategoryCounts.loanReady, lang)})`}
                      </option>
                      <option value="HAS_LOAN">
                        {isBn
                          ? `চলমান ঋণগ্রহীতা (${formatNumber(memberCategoryCounts.hasLoan, lang)})`
                          : `Active Borrowers (${formatNumber(memberCategoryCounts.hasLoan, lang)})`}
                      </option>
                      <option value="ACTIVE">
                        {isBn
                          ? `সক্রিয় সদস্য (${formatNumber(memberCategoryCounts.active, lang)})`
                          : `Active Members (${formatNumber(memberCategoryCounts.active, lang)})`}
                      </option>
                      <option value="INACTIVE">
                        {isBn
                          ? `নিষ্ক্রিয় / অপেক্ষমাণ (${formatNumber(memberCategoryCounts.inactive, lang)})`
                          : `Inactive / Pending (${formatNumber(memberCategoryCounts.inactive, lang)})`}
                      </option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      id: 'ALL' as const,
                      label: isBn
                        ? `সকল (${formatNumber(memberCategoryCounts.total, lang)})`
                        : `All (${formatNumber(memberCategoryCounts.total, lang)})`,
                    },
                    {
                      id: 'PENDING' as const,
                      label: isBn
                        ? `পেন্ডিং (${formatNumber(memberCategoryCounts.pending, lang)})`
                        : `Pending (${formatNumber(memberCategoryCounts.pending, lang)})`,
                    },
                    {
                      id: 'LOAN_READY' as const,
                      label: isBn
                        ? `লোন নেওয়ার জন্য প্রস্তুত (${formatNumber(memberCategoryCounts.loanReady, lang)})`
                        : `Ready for Loan (${formatNumber(memberCategoryCounts.loanReady, lang)})`,
                    },
                    {
                      id: 'HAS_LOAN' as const,
                      label: isBn
                        ? `চলমান লোন (${formatNumber(memberCategoryCounts.hasLoan, lang)})`
                        : `Active Loan (${formatNumber(memberCategoryCounts.hasLoan, lang)})`,
                    },
                    {
                      id: 'ACTIVE' as const,
                      label: isBn
                        ? `সক্রিয় (${formatNumber(memberCategoryCounts.active, lang)})`
                        : `Active (${formatNumber(memberCategoryCounts.active, lang)})`,
                    },
                    {
                      id: 'INACTIVE' as const,
                      label: isBn
                        ? `নিষ্ক্রিয় (${formatNumber(memberCategoryCounts.inactive, lang)})`
                        : `Inactive (${formatNumber(memberCategoryCounts.inactive, lang)})`,
                    },
                  ].map((chip) => {
                    const active = memberStatusFilter === chip.id;
                    return (
                      <button
                        type="button"
                        key={chip.id}
                        onClick={() => setMemberStatusFilter(chip.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#064e34] text-white'
                            : 'bg-[#e9f5ef] hover:bg-[#d7ede1] text-[#053b27]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Members Table (Full Dashboard Snapshot Columns) */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-4 sm:p-6 shadow-xs space-y-4">
                <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#e9f5ef] text-[#063a28] font-bold">
                      <tr>
                        <th className="py-3 px-3">{isBn ? 'সদস্য (ছবি ও নাম)' : 'Member (Photo & Name)'}</th>
                        <th className="py-3 px-3">{isBn ? 'পেন্ডিং / প্রস্তুতি অবস্থা' : 'Pending / Readiness'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'লোন নিয়েছে' : 'Loan Taken'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'মোট পরিশোধ করবে' : 'Total Payable'}</th>
                        <th className="py-3 px-3 text-center">{isBn ? 'কিস্তি দিয়েছে' : 'Installments Paid'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'এখনো বাকি আছে' : 'Remaining Due'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'কিস্তি ও সঞ্চয় জমা' : 'Paid & Savings'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'বিস্তারিত ড্যাশবোর্ড' : 'Full Dashboard'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef7f2]">
                      {filteredMembers.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-[#5d806f]">
                            {isBn
                              ? 'নির্বাচিত ফিল্টার বা অনুসন্ধানে কোনো সদস্য পাওয়া যায়নি।'
                              : 'No members found matching the selected filter or search.'}
                          </td>
                        </tr>
                      ) : (
                        filteredMembers.slice(0, 80).map((m) => {
                          const snap = memberSnapshotsById.get(m.id);
                          const readinessClass =
                            snap?.readinessCode === 'READY_FOR_LOAN'
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                              : snap?.readinessCode === 'PENDING'
                              ? 'bg-amber-100 text-amber-900 border border-amber-200'
                              : snap?.readinessCode === 'ACTIVE_LOAN'
                              ? 'bg-[#e2f3ea] text-[#064e34] border border-[#b7dfca]'
                              : 'bg-slate-100 text-slate-700 border border-slate-200';
                          const readinessText =
                            snap?.readinessCode === 'READY_FOR_LOAN'
                              ? isBn
                                ? 'লোন নেওয়ার জন্য প্রস্তুত'
                                : 'Ready for Loan'
                              : snap?.readinessCode === 'PENDING'
                              ? isBn
                                ? 'অনুমোদন পেন্ডিং'
                                : 'Approval Pending'
                              : snap?.readinessCode === 'ACTIVE_LOAN'
                              ? isBn
                                ? 'চলমান ঋণগ্রহীতা'
                                : 'Active Borrower'
                              : snap?.readinessCode === 'INACTIVE'
                              ? isBn
                                ? 'নিষ্ক্রিয়'
                                : 'Inactive'
                              : isBn
                              ? 'লোন শর্ত অসম্পূর্ণ'
                              : 'Requirements Incomplete';

                          return (
                            <tr
                              key={m.id}
                              onClick={() => setSelectedMemberForDetail(m)}
                              className="hover:bg-[#f7fcf9] cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2.5">
                                  {m.photoUrl ? (
                                    <img
                                      src={m.photoUrl}
                                      alt={m.fullNameBn}
                                      referrerPolicy="no-referrer"
                                      className="w-10 h-10 rounded-2xl object-cover border border-[#b7dfca] shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-2xl bg-[#e2f3ea] text-[#064e34] font-extrabold flex items-center justify-center text-xs shrink-0">
                                      {m.fullNameBn.slice(0, 2)}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <span className="font-bold text-[#043b27] block truncate">
                                      {isBn ? m.fullNameBn : m.fullNameEn || m.fullNameBn}
                                    </span>
                                    <span className="text-[11px] text-[#4a6f5d] font-mono block">
                                      {m.id} · {m.mobileNumber}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex flex-col items-start gap-1">
                                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${readinessClass}`}>
                                    {readinessText}
                                  </span>
                                  {snap?.isPending && (
                                    <span className="text-[10px] font-bold text-amber-800">
                                      {isBn
                                        ? snap.pendingReasons[0]
                                        : m.status === 'ADMISSION_PENDING'
                                        ? 'Admission approval pending'
                                        : snap.pendingLoanRequests.length + snap.pendingLoans.length > 0
                                        ? `Loan approval pending (${formatNumber(snap.pendingLoanRequests.length + snap.pendingLoans.length, lang)})`
                                        : snap.pendingPaymentRequests.length > 0
                                        ? `Payment approval pending (${formatNumber(snap.pendingPaymentRequests.length, lang)})`
                                        : 'Initial admission/savings pending'}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-3 text-right font-mono font-bold text-[#043b27] tabular-nums">
                                {formatCurrency(snap?.totalLoanTakenAmount || 0, lang)}
                              </td>

                              <td className="py-3 px-3 text-right font-mono font-bold text-[#123828] tabular-nums">
                                {formatCurrency(snap?.totalPayableAmount || 0, lang)}
                              </td>

                              <td className="py-3 px-3 text-center font-mono tabular-nums">
                                <span className="font-bold text-[#064e34]">
                                  {formatNumber(snap?.paidInstallmentsCount || 0, lang)} / {formatNumber(snap?.totalInstallmentsCount || 0, lang)}{isBn ? ' টি' : ''}
                                </span>
                              </td>

                              <td className="py-3 px-3 text-right font-mono font-black tabular-nums">
                                <span className={(snap?.remainingLoanTotal || 0) > 0 ? 'text-rose-700' : 'text-[#064e34]'}>
                                  {formatCurrency(snap?.remainingLoanTotal || 0, lang)}
                                </span>
                              </td>

                              <td className="py-3 px-3 text-right font-mono tabular-nums">
                                <span className="font-bold text-[#064e34] block">
                                  {isBn ? 'সঞ্চয়:' : 'Savings:'} {formatCurrency(snap?.currentSavingsBalance || 0, lang)}
                                </span>
                                <span className="text-[11px] text-[#4a6f5d] block">
                                  {isBn ? 'কিস্তি জমা:' : 'Installments:'} {formatCurrency(snap?.totalInstallmentsPaid || 0, lang)}
                                </span>
                              </td>

                              <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openProxyRequest('MEMBER_DEPOSIT', { memberId: m.id })}
                                    className="px-2.5 py-1.5 bg-[#064e34] hover:bg-[#043b27] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                    title={isBn ? 'এই সদস্যের ডিপোজিট রিকোয়েস্ট পাঠান' : 'Send deposit request for this member'}
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>{isBn ? 'ডিপোজিট' : 'Deposit'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedMemberForDetail(m)}
                                    className="px-3 py-1.5 bg-[#e2f3ea] hover:bg-[#064e34] hover:text-white text-[#064e34] rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                  >
                                    {perms.canEditMembers ? <Edit className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                    <span>
                                      {perms.canEditMembers
                                        ? isBn
                                          ? 'ড্যাশবোর্ড / এডিট'
                                          : 'Dashboard / Edit'
                                        : isBn
                                        ? 'সম্পূর্ণ ড্যাশবোর্ড'
                                        : 'Full Dashboard'}
                                    </span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <p className="text-xs text-[#5d806f] text-center">
                  {isBn
                    ? `প্রদর্শিত হচ্ছে ${formatNumber(Math.min(filteredMembers.length, 80), lang)} জন সদস্য (মোট ${formatNumber(filteredMembers.length, lang)} জনের মধ্যে)`
                    : `Showing ${formatNumber(Math.min(filteredMembers.length, 80), lang)} of ${formatNumber(filteredMembers.length, lang)} members`}
                </p>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 10: MEMBER LOAN ACCOUNTS (READ-ONLY)                          */}
          {/* ================================================================= */}
          {activeTab === 'LOAN_ACCOUNTS' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-[#043b27]">
                    {isBn ? 'সমিতির ঋণ হিসাব খতিয়ান (Read-Only)' : 'Society Loan Accounts Ledger (Read-Only)'}
                  </h2>
                  <p className="text-xs text-[#4a6f5d]">
                    {isBn
                      ? 'বিতরণকৃত ঋণ, মোট পরিশোধযোগ্য, আদায়কৃত কিস্তি ও বকেয়া স্থিতির সার্বিক পর্যবেক্ষণ'
                      : 'Overview of disbursed loans, total payable amounts, collected installments, and outstanding dues'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-amber-50 text-amber-800 rounded-xl text-xs font-bold border border-amber-200 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    <span>{isBn ? 'পর্যবেক্ষণ মোড' : 'View-Only Mode'}</span>
                  </span>
                </div>
              </div>

              {/* Loan Overall Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'মোট বিতরণকৃত ঋণ' : 'Total Loans Disbursed'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#043b27] tabular-nums">
                    {formatCurrency(
                      allLoans.reduce((sum, l) => sum + (l.approvedAmount || 0), 0),
                      lang
                    )}
                  </span>
                </div>
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'মোট আদায় (আসল+মুনাফা)' : 'Total Collected (Principal+Profit)'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#064e34] tabular-nums">
                    {formatCurrency(
                      allLoans.reduce((sum, l) => sum + (l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0), 0),
                      lang
                    )}
                  </span>
                </div>
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'এখনো মোট বাকি আছে' : 'Total Remaining Due'}
                  </span>
                  <span className="text-lg font-black font-mono text-rose-700 tabular-nums">
                    {formatCurrency(
                      allLoans
                        .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
                        .reduce((sum, l) => sum + (l.outstandingTotal ?? 0), 0),
                      lang
                    )}
                  </span>
                </div>
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'সক্রিয় ঋণ সংখ্যা' : 'Active Loan Accounts'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#064e34] tabular-nums">
                    {formatNumber(allLoans.filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE').length, lang)}{isBn ? ' টি' : ''}
                  </span>
                </div>
              </div>

              {/* Display-Only Monthly & Per-Loan Profit Tracker */}
              <MemberProfitInsightCard loans={allLoans} receipts={allReceipts} lang={lang} />

              {/* Search & Filter Bar */}
              <div className="p-4 bg-white rounded-3xl border border-[#dceee4] flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#4a6f5d] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={loanSearchTerm}
                    onChange={(e) => setLoanSearchTerm(e.target.value)}
                    placeholder={
                      isBn
                        ? 'ঋণ আইডি, সদস্যের নাম বা কোড দিয়ে খুঁজুন...'
                        : 'Search by loan ID, member name, or code...'
                    }
                    className="w-full pl-9 pr-3 py-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-2xl text-xs focus:outline-hidden focus:border-[#064e34]"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Filter className="w-4 h-4 text-[#4a6f5d]" />
                  <select
                    value={loanStatusFilter}
                    onChange={(e) => setLoanStatusFilter(e.target.value as any)}
                    className="px-3 py-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-2xl text-xs font-bold text-[#043b27] focus:outline-hidden"
                  >
                    <option value="ALL">
                      {isBn
                        ? `সকল ঋণ (${formatNumber(allLoans.length, lang)})`
                        : `All Loans (${formatNumber(allLoans.length, lang)})`}
                    </option>
                    <option value="ACTIVE">{isBn ? 'চলমান ঋণ' : 'Active Loans'}</option>
                    <option value="COMPLETED">{isBn ? 'সম্পন্ন ঋণ' : 'Completed Loans'}</option>
                    <option value="OVERDUE">{isBn ? 'খেলাপি ঋণ' : 'Overdue Loans'}</option>
                  </select>
                </div>
              </div>

              {/* Loans Table */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-4 sm:p-6 shadow-xs space-y-4">
                <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#e9f5ef] text-[#063a28] font-bold">
                      <tr>
                        <th className="py-3 px-3">{isBn ? 'ঋণ আইডি' : 'Loan ID'}</th>
                        <th className="py-3 px-3">{isBn ? 'ঋণগ্রহীতা সদস্য' : 'Borrower Member'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'লোন নিয়েছে' : 'Disbursed'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'মোট পরিশোধ করবে' : 'Total Payable'}</th>
                        <th className="py-3 px-3 text-center">{isBn ? 'কিস্তি' : 'Installments'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'মোট জমা' : 'Total Paid'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'এখনো বাকি' : 'Remaining'}</th>
                        <th className="py-3 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                        <th className="py-3 px-3 text-right">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef7f2] font-mono tabular-nums">
                      {filteredLoans.slice(0, 80).map((l) => {
                        const payable =
                          l.totalPayableAmount || (l.approvedAmount || 0) + (l.totalProfitAmount || 0);
                        const paidTotal = (l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0);
                        const remTotal =
                          typeof l.outstandingTotal === 'number'
                            ? Math.max(0, l.outstandingTotal)
                            : Math.max(0, payable - paidTotal);
                        const linkedMember = allMembers.find((mm) => mm.id === l.memberId);

                        return (
                          <tr key={l.id} className="hover:bg-[#f7fcf9]">
                            <td className="py-2.5 px-3 font-bold text-[#064e34]">{l.id}</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span className="font-bold text-[#043b27] block">{l.memberName}</span>
                              <span className="text-[11px] text-[#5d806f] font-mono">{l.memberId}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#043b27]">
                              {formatCurrency(l.approvedAmount, lang)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#123828]">
                              {formatCurrency(payable, lang)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-[#064e34]">
                              {formatNumber(l.installmentsPaidCount || 0, lang)}/{formatNumber(l.totalInstallments || 0, lang)}{isBn ? ' টি' : ''}
                            </td>
                            <td className="py-2.5 px-3 text-right text-[#064e34] font-bold">
                              {formatCurrency(paidTotal, lang)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-black text-rose-700">
                              {formatCurrency(remTotal, lang)}
                            </td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  l.loanStatus === 'ACTIVE'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : l.loanStatus === 'COMPLETED'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {l.loanStatus === 'ACTIVE'
                                  ? isBn
                                    ? 'চলমান'
                                    : 'Active'
                                  : l.loanStatus === 'COMPLETED'
                                  ? isBn
                                    ? 'সম্পন্ন'
                                    : 'Completed'
                                  : isBn
                                  ? 'খেলাপি'
                                  : 'Overdue'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {linkedMember && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedMemberForDetail(linkedMember)}
                                    className="px-2.5 py-1 bg-[#e2f3ea] hover:bg-[#064e34] hover:text-white text-[#064e34] rounded-xl text-xs font-bold font-bengali cursor-pointer transition-colors"
                                  >
                                    {isBn ? 'সদস্য ড্যাশবোর্ড' : 'Member Dashboard'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedLoanForDetail(l)}
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>{isBn ? 'কিস্তি সূচি' : 'Schedule'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* ALL PARTNERS MANAGEMENT VIEW (STRICTLY READ-ONLY FOR PARTNERS)    */}
          {/* ================================================================= */}
          {activeTab === 'ALL_PARTNERS' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'সকল পার্টনার ব্যবস্থাপনা ড্যাশবোর্ড (Read-Only)' : 'All Partners Management Dashboard (Read-Only)'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'সকল পার্টনারদের মোট ডিপোজিট, সক্রিয়/ইন-অ্যাক্টিভ অবস্থান, মাসিক বকেয়া, র‍্যাংকিং গ্রাফ ও শেয়ার % পর্যবেক্ষণ'
                      : 'Overview of all partners’ total deposits, active/inactive status, monthly dues, ranking chart, and share %'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openProxyRequest('NEW_PARTNER')}
                    className="px-3.5 py-2 bg-[#e9f5ef] hover:bg-[#064e34] hover:text-white text-[#064e34] border border-[#b7dfca] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isBn ? '+ পার্টনার ভর্তি রিকোয়েস্ট' : '+ Partner Admission Request'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openProxyRequest('PARTNER_DEPOSIT')}
                    className="px-3.5 py-2 bg-[#064e34] hover:bg-[#043b27] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isBn ? 'পার্টনার ডিপোজিট রিকোয়েস্ট' : 'Partner Deposit Request'}</span>
                  </button>
                  <span className="px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 bg-amber-50 text-amber-900 border-amber-200 shrink-0">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    <span>{isBn ? 'শুধুমাত্র দেখার অনুমতি · এডিট করা যাবে না' : 'View-Only Access · No Direct Edits'}</span>
                  </span>
                </div>
              </div>

              {/* 4 Executive Summary KPIs (Read-Only) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-600 block">
                      {isBn ? 'মোট পার্টনার ও অবস্থান' : 'Total Partners & Status'}
                    </span>
                    <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                      {isBn ? 'আবেদন:' : 'Apps:'} {formatNumber(allPartnersDashboardStats.pendingApplications, lang)}{isBn ? ' টি' : ''}
                    </span>
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono mt-1.5">
                    {isBn
                      ? `মোট ${formatNumber(allPartnersDashboardStats.totalPartners, lang)} জন`
                      : `Total ${formatNumber(allPartnersDashboardStats.totalPartners, lang)}`}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {isBn ? 'সক্রিয়:' : 'Active:'} {formatNumber(allPartnersDashboardStats.activePartners, lang)}{isBn ? ' জন' : ''}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                      {isBn ? 'ইন-অ্যাক্টিভ:' : 'Inactive:'} {formatNumber(allPartnersDashboardStats.inactivePartners, lang)}{isBn ? ' জন' : ''}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-blue-200 shadow-2xs">
                  <span className="text-xs font-bold text-blue-800 block">
                    {isBn ? 'টোটাল ডিপোজিট (মেইন ক্যাশ)' : 'Total Deposit (Main Cash)'}
                  </span>
                  <span className="text-xl font-black text-blue-950 font-mono mt-1 block">
                    {formatCurrency(allPartnersDashboardStats.totalActualDeposits, lang)}
                  </span>
                  <span className="text-[11px] text-slate-600 block mt-1.5 font-mono">
                    {isBn ? 'প্রাথমিক:' : 'Initial:'} {formatCurrency(allPartnersDashboardStats.totalInitialDeposits, lang)} • {isBn ? 'অতিরিক্ত:' : 'Additional:'} {formatCurrency(allPartnersDashboardStats.totalAdditionalBalances, lang)}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-teal-200 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-teal-800 block">
                      {isBn ? 'মাসিক চাঁদা (সংগৃহীত ও বকেয়া)' : 'Monthly Contribution (Collected & Due)'}
                    </span>
                    <Calendar className="w-3.5 h-3.5 text-teal-600" />
                  </div>
                  <span className="text-xl font-black text-teal-900 font-mono mt-1 block">
                    {formatCurrency(allPartnersDashboardStats.totalMonthlyContributions, lang)}
                  </span>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold">
                    <span className="text-rose-700 font-mono">
                      {isBn ? 'মোট মাসিক বকেয়া:' : 'Total Monthly Due:'} {formatCurrency(allPartnersDashboardStats.totalOutstandingMonthlyDue, lang)}
                    </span>
                    <span className="text-slate-500">
                      ({formatNumber(allPartnersDashboardStats.partnersWithUnpaidMonthly, lang)}{isBn ? ' জন' : ' partners'})
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
                  <span className="text-xs font-bold text-slate-500 block">
                    {isBn ? 'উত্তোলন ও প্রাথমিক ঘাটতি' : 'Withdrawals & Initial Shortfall'}
                  </span>
                  <span className="text-xl font-black text-rose-700 font-mono mt-1 block">
                    {formatCurrency(allPartnersDashboardStats.totalApprovedWithdrawals, lang)}
                  </span>
                  <span className="text-[11px] text-amber-700 font-bold block mt-1.5 font-mono">
                    {isBn ? 'প্রাথমিক মূলধন বাকি:' : 'Initial Capital Due:'} {formatCurrency(allPartnersDashboardStats.totalOutstandingInitialDeposits, lang)}
                  </span>
                </div>
              </div>

              {/* Colorful Partner Ranking, Total Cash, Share % & Profit Graph Chart */}
              {allPartnersRankingGraphData.length > 0 && (
                <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                        <BarChart3 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-black text-slate-900">
                          {isBn
                            ? 'পার্টনার র‍্যাংকিং, মেইন ক্যাশ, শেয়ার ও লাভের গ্রাফ চার্ট'
                            : 'Partner Ranking, Main Cash, Share & Profit Chart'}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {isBn
                            ? 'পার্টনারদের মোট ক্যাশ (ডিপোজিট) এর উপর ভিত্তি করে লেভেল (#১, #২...), শেয়ার % ও মুনাফার তুলনামূলক রঙিন চার্ট'
                            : 'Comparative chart of partner rank (#1, #2...), share %, and profit based on total cash deposits'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {allPartnersRankingGraphData.map((row, idx) => {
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
                          className="p-3 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-xs font-black font-mono border shrink-0 inline-flex items-center gap-1 ${badgeClass}`}
                              >
                                {row.rank === 1 && <Trophy className="w-3 h-3" />}
                                <span>{isBn ? `লেভেল #${formatNumber(row.rank, lang)}` : `Rank #${formatNumber(row.rank, lang)}`}</span>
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
                                {row.status === 'ACTIVE'
                                  ? isBn
                                    ? 'সক্রিয়'
                                    : 'Active'
                                  : isBn
                                  ? 'ইন-অ্যাক্টিভ'
                                  : 'Inactive'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                              <div className="text-right">
                                <span className="text-[10px] text-slate-500 font-bengali block">
                                  {isBn ? 'মোট ক্যাশ' : 'Total Cash'}
                                </span>
                                <span className="font-black text-slate-900">{formatCurrency(row.totalCash, lang)}</span>
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] text-blue-600 font-bengali block">
                                  {isBn ? 'শেয়ার %' : 'Share %'}
                                </span>
                                <span className="font-black text-blue-700">
                                  {formatNumber(Number(row.sharePercent.toFixed(2)), lang)}%
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] text-emerald-600 font-bengali block">
                                  {isBn ? 'মোট লাভ' : 'Total Profit'}
                                </span>
                                <span className="font-black text-emerald-700">
                                  {formatCurrency(row.profit, lang)} ({formatNumber(row.profitSharePct, lang)}%)
                                </span>
                              </div>
                            </div>
                          </div>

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

              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs">
                <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'আইডি ও নাম' : 'ID & Name'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'পদবী' : 'Designation'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'মোবাইল' : 'Mobile'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'টোটাল ডিপোজিট (মেইন ক্যাশ)' : 'Total Deposit (Main Cash)'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'শেয়ার %' : 'Share %'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {allPartnersDirectory.map((pt) => {
                        const bd = partnerFinancialService.getPartnerAccountBreakdown(pt.id);
                        const sc = allShareCalcs.find((s) => s.partnerId === pt.id);
                        const totalDep = bd?.totalExternalDeposits ?? pt.equityCapital ?? 0;
                        const sharePct = sc?.calculatedSharePercent ?? pt.sharePercent ?? pt.agreedProfitSharePercent ?? 0;

                        return (
                          <tr key={pt.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-slate-900 font-bengali block">{pt.partnerName}</span>
                              <span className="text-[11px] text-blue-700 font-bold">{pt.id}</span>
                            </td>
                            <td className="py-2.5 px-3 font-bengali text-slate-700">{pt.designation}</td>
                            <td className="py-2.5 px-3 text-slate-600">{pt.mobileNumber}</td>
                            <td className="py-2.5 px-3 font-black text-slate-900">{formatCurrency(totalDep, lang)}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-800">{formatNumber(sharePct, lang)}%</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-bold ${
                                  pt.status === 'ACTIVE'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {pt.status === 'ACTIVE'
                                  ? isBn
                                    ? 'সক্রিয়'
                                    : 'Active'
                                  : isBn
                                  ? 'ইন-অ্যাক্টিভ'
                                  : 'Inactive'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-bengali">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openProxyRequest('PARTNER_DEPOSIT', { partnerId: pt.id })}
                                  className="px-2.5 py-1 bg-[#064e34] hover:bg-[#043b27] text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>{isBn ? 'ডিপোজিট রিকোয়েস্ট' : 'Deposit Request'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAllPartner(pt);
                                  }}
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>{isBn ? 'বিস্তারিত (দেখুন)' : 'Details (View)'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 11: BUSINESS PROJECTS                                         */}
          {/* ================================================================= */}
          {activeTab === 'BUSINESS_PROJECTS' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn ? 'সমিতির বাণিজ্যিক প্রকল্পসমূহ' : 'Society Business Projects'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'পার্টনারদের মূলধনে পরিচালিত লাভজনক বাণিজ্যিক উদ্যোগ'
                      : 'Profitable commercial ventures funded by partner capital'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {allBusinesses.map((b) => (
                  <div key={b.id} className="p-6 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div>
                        <h3 className="font-black text-base text-slate-900">{isBn ? b.nameBn : b.nameEn}</h3>
                        <p className="text-xs text-slate-500 font-mono">
                          {isBn ? 'আইডি:' : 'ID:'} {b.id}
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                        {isBn ? 'সক্রিয় উদ্যোগ' : 'Active Venture'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 rounded-xl">
                        <span className="text-slate-500 block text-xs">
                          {isBn ? 'প্রারম্ভিক মূলধন:' : 'Initial Capital:'}
                        </span>
                        <span className="font-bold font-mono text-slate-900">{formatCurrency(b.initialCapital, lang)}</span>
                      </div>
                      <div className="p-3 bg-emerald-50/70 rounded-xl">
                        <span className="text-emerald-700 block text-xs">
                          {isBn ? 'মোট রাজস্ব/আয়:' : 'Total Revenue:'}
                        </span>
                        <span className="font-bold font-mono text-emerald-900">{formatCurrency(b.revenue || 0, lang)}</span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl">
                        <span className="text-slate-500 block text-xs">
                          {isBn ? 'পরিচালন ব্যয়:' : 'Operating Expenses:'}
                        </span>
                        <span className="font-bold font-mono text-slate-700">
                          {formatCurrency((b.cost || 0) + (b.expense || 0), lang)}
                        </span>
                      </div>
                      <div className="p-3 bg-blue-50/70 rounded-xl">
                        <span className="text-blue-700 block text-xs">
                          {isBn ? 'নিট মুনাফা:' : 'Net Profit:'}
                        </span>
                        <span className="font-bold font-mono text-blue-900">{formatCurrency(b.netProfit || 0, lang)}</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {b.description ||
                        (isBn
                          ? 'সমিতির অংশীদার তহবিল ও সাধারণ তহবিল দ্বারা পরিচালিত বাণিজ্যিক প্রকল্প।'
                          : 'Commercial venture operated by the partner fund and general society fund.')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 12: FINANCIAL STATEMENTS                                      */}
          {/* ================================================================= */}
          {activeTab === 'FINANCIAL_STATEMENTS' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-[#043b27]">
                    {isBn ? 'অংশীদার ও সদস্যদের আর্থিক বিবরণী' : 'Partner & Member Financial Statements'}
                  </h2>
                  <p className="text-xs text-[#4a6f5d]">
                    {isBn
                      ? 'পার্টনারের প্রারম্ভিক ও সমাপনী মূলধন, লেনদেনের খতিয়ান এবং সদস্যভিত্তিক পূর্ণাঙ্গ আর্থিক বিবরণী'
                      : 'Partner opening & closing capital, transaction ledger, and full member-wise financial statements'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBankingReportModal(true)}
                    className="px-4 py-2 bg-[#064e34] hover:bg-[#043b27] text-white rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isBn ? 'ব্যক্তিগত ব্যাংকিং রিপোর্ট' : 'Personal Banking Report'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      printIsolatedElement(partnerStatementPrintRef.current, {
                        orientation: 'portrait',
                        documentTitle: `${partner.id}-${partner.partnerName}-Statement`,
                      })
                    }
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isBn ? 'স্টেটমেন্ট প্রিন্ট / PDF' : 'Print Statement / PDF'}</span>
                  </button>
                </div>
              </div>

              <div ref={partnerStatementPrintRef} className="space-y-4">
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
                          <p className="text-xs font-extrabold text-emerald-900 mt-1">
                            {partner.partnerName} ({partner.id}) — {isBn ? 'অংশীদার আর্থিক স্টেটমেন্ট' : 'Partner Financial Statement'}
                          </p>
                        </div>
                        <div className="text-right text-[11px] font-mono text-slate-600">
                          <div>{isBn ? 'তারিখ:' : 'Date:'} {new Date().toISOString().split('T')[0]}</div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {/* Partner's Audited Statement Summary Card (100% Exact) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'মোট জমাকৃত মূলধন' : 'Total Invested Capital'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#064e34] tabular-nums">
                    {formatCurrency(statementData.totalInvested, lang)}
                  </span>
                </div>
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'উত্তোলিত মূলধন' : 'Capital Withdrawn'}
                  </span>
                  <span className="text-lg font-black font-mono text-rose-700 tabular-nums">
                    {formatCurrency(statementData.totalCapitalReturned, lang)}
                  </span>
                </div>
                <div className="p-4 bg-white rounded-3xl border border-[#dceee4]">
                  <span className="text-xs text-[#4a6f5d] block">
                    {isBn ? 'মোট অর্জিত মুনাফা' : 'Total Profit Earned'}
                  </span>
                  <span className="text-lg font-black font-mono text-[#043b27] tabular-nums">
                    {formatCurrency(statementData.totalProfitAllocated, lang)}
                  </span>
                </div>
                <div className="p-4 bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white rounded-3xl">
                  <span className="text-xs text-emerald-100 block">
                    {isBn ? 'সমাপনী মোট স্থিতি' : 'Closing Total Balance'}
                  </span>
                  <span className="text-lg font-black font-mono text-white tabular-nums">
                    {formatCurrency(statementData.closingCapital, lang)}
                  </span>
                </div>
              </div>

              {/* Partner Statement Ledger Table */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-4 sm:p-6 shadow-xs space-y-4">
                <h3 className="font-black text-sm text-[#043b27] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#0b6847]" />
                  <span>{isBn ? 'অংশীদার লেনদেনের ক্রমিক বিবরণী' : 'Partner Chronological Ledger'}</span>
                </h3>

                <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs print:overflow-visible">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#e9f5ef] text-[#063a28] font-bold">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'রসিদ / রেফারেন্স' : 'Receipt / Ref'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'বিবরণ' : 'Description'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'ক্যাটাগরি' : 'Category'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'জমা / ক্রেডিট' : 'Credit'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'উত্তোলন / ডেবিট' : 'Debit'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'চলতি ব্যালেন্স' : 'Running Balance'}</th>
                        <th className="py-2.5 px-3 text-right print:hidden">{isBn ? 'রসিদ' : 'Receipt'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef7f2] font-mono tabular-nums">
                      {statementData.items.map((item, idx) => (
                        <tr key={idx} className="hover:bg-[#f7fcf9]">
                          <td className="py-2.5 px-3 text-[#285440]">{item.date}</td>
                          <td className="py-2.5 px-3 font-bold text-blue-700">
                            {item.receiptNo ? `#${item.receiptNo}` : item.reference || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-bengali text-[#043b27]">{item.description}</td>
                          <td className="py-2.5 px-3 font-bengali text-[#4a6f5d]">{item.category}</td>
                          <td className="py-2.5 px-3 font-bold text-[#064e34]">
                            {item.credit > 0 ? formatCurrency(item.credit, lang) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-rose-600">
                            {item.debit > 0 ? formatCurrency(item.debit, lang) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-black text-[#043b27]">
                            {formatCurrency(item.runningBalance, lang)}
                          </td>
                          <td className="py-2.5 px-3 text-right print:hidden">
                            {(() => {
                              const stReceipt = findPartnerStatementReceipt(item);
                              return stReceipt ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedReceipt(stReceipt)}
                                  className="px-2.5 py-1 bg-[#e2f3ea] hover:bg-[#064e34] hover:text-white text-[#064e34] rounded-xl text-xs font-bold font-bengali inline-flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Receipt className="w-3 h-3" />
                                  <span>{isBn ? 'রসিদ' : 'Receipt'}</span>
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              );
                            })()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              </div>

              {/* Member-Wise Complete Financial Statement & Dashboard Access */}
              <div className="bg-white rounded-3xl border border-[#dceee4] p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e8f3ed] pb-4">
                  <div>
                    <h3 className="font-black text-sm sm:text-base text-[#043b27] flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#0b6847]" />
                      <span>{isBn ? 'সদস্যদের আর্থিক বিবরণী ও সম্পূর্ণ হিসাব' : 'Member Financial Statements & Full Accounts'}</span>
                    </h3>
                    <p className="text-xs text-[#4a6f5d] mt-0.5">
                      {isBn
                        ? 'প্রতিটি সদস্যের গৃহীত লোন, মোট পরিশোধযোগ্য, কিস্তি সংখ্যা, বাকি, জমা, সঞ্চয় এবং পেন্ডিং বা লোন প্রস্তুতির অবস্থা দেখুন ও ছবি সহকারে ড্যাশবোর্ডে প্রবেশ করুন'
                        : 'Inspect each member’s loan amount, payable total, installments, remaining balance, deposits, savings, and loan readiness with photo gallery access'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {[
                      {
                        id: 'ALL' as const,
                        label: isBn
                          ? `সকল (${formatNumber(memberCategoryCounts.total, lang)})`
                          : `All (${formatNumber(memberCategoryCounts.total, lang)})`,
                      },
                      {
                        id: 'PENDING' as const,
                        label: isBn
                          ? `পেন্ডিং (${formatNumber(memberCategoryCounts.pending, lang)})`
                          : `Pending (${formatNumber(memberCategoryCounts.pending, lang)})`,
                      },
                      {
                        id: 'LOAN_READY' as const,
                        label: isBn
                          ? `লোন প্রস্তুত (${formatNumber(memberCategoryCounts.loanReady, lang)})`
                          : `Loan Ready (${formatNumber(memberCategoryCounts.loanReady, lang)})`,
                      },
                      {
                        id: 'HAS_LOAN' as const,
                        label: isBn
                          ? `চলমান লোন (${formatNumber(memberCategoryCounts.hasLoan, lang)})`
                          : `Active Loan (${formatNumber(memberCategoryCounts.hasLoan, lang)})`,
                      },
                    ].map((chip) => (
                      <button
                        type="button"
                        key={chip.id}
                        onClick={() => setStmtMemberFilter(chip.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          stmtMemberFilter === chip.id
                            ? 'bg-[#064e34] text-white'
                            : 'bg-[#e9f5ef] hover:bg-[#d7ede1] text-[#053b27]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[#4a6f5d] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={stmtMemberSearch}
                    onChange={(e) => setStmtMemberSearch(e.target.value)}
                    placeholder={
                      isBn
                        ? 'আর্থিক বিবরণীতে সদস্যের নাম, কোড বা মোবাইল দিয়ে খুঁজুন...'
                        : 'Search member statement by name, code, or mobile...'
                    }
                    className="w-full pl-9 pr-3 py-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-2xl text-xs focus:outline-hidden focus:border-[#064e34]"
                  />
                </div>

                <div className="border border-[#dceee4] rounded-2xl overflow-x-auto text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#e9f5ef] text-[#063a28] font-bold">
                      <tr>
                        <th className="py-2.5 px-3">{isBn ? 'সদস্য (ছবি ও কোড)' : 'Member (Photo & ID)'}</th>
                        <th className="py-2.5 px-3">{isBn ? 'অবস্থা (পেন্ডিং / প্রস্তুত)' : 'Status (Pending / Ready)'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'লোন নিয়েছে' : 'Loan Taken'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'পরিশোধ করবে' : 'Total Payable'}</th>
                        <th className="py-2.5 px-3 text-center">{isBn ? 'কিস্তি দিয়েছে' : 'Installments'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'এখনো বাকি' : 'Remaining'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'মোট জমা' : 'Total Paid'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'সঞ্চয় জমা আছে' : 'Savings Balance'}</th>
                        <th className="py-2.5 px-3 text-right">{isBn ? 'ডিটেইলস' : 'Details'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef7f2]">
                      {filteredStatementMembers.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-[#5d806f]">
                            {isBn
                              ? 'এই ফিল্টারে কোনো সদস্যের আর্থিক বিবরণী পাওয়া যায়নি।'
                              : 'No member financial statements matched this filter.'}
                          </td>
                        </tr>
                      ) : (
                        filteredStatementMembers.slice(0, 80).map((m) => {
                          const snap = memberSnapshotsById.get(m.id);
                          const readinessText =
                            snap?.readinessCode === 'READY_FOR_LOAN'
                              ? isBn
                                ? 'লোন নেওয়ার জন্য প্রস্তুত'
                                : 'Ready for Loan'
                              : snap?.readinessCode === 'PENDING'
                              ? isBn
                                ? 'অনুমোদন পেন্ডিং'
                                : 'Approval Pending'
                              : snap?.readinessCode === 'ACTIVE_LOAN'
                              ? isBn
                                ? 'চলমান ঋণগ্রহীতা'
                                : 'Active Borrower'
                              : snap?.readinessCode === 'INACTIVE'
                              ? isBn
                                ? 'নিষ্ক্রিয়'
                                : 'Inactive'
                              : isBn
                              ? 'লোন শর্ত অসম্পূর্ণ'
                              : 'Incomplete';
                          return (
                            <tr
                              key={m.id}
                              onClick={() => setSelectedMemberForDetail(m)}
                              className="hover:bg-[#f7fcf9] cursor-pointer transition-colors"
                            >
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-2">
                                  {m.photoUrl ? (
                                    <img
                                      src={m.photoUrl}
                                      alt={m.fullNameBn}
                                      referrerPolicy="no-referrer"
                                      className="w-8 h-8 rounded-xl object-cover border border-[#b7dfca] shrink-0"
                                    />
                                  ) : (
                                    <div className="w-8 h-8 rounded-xl bg-[#e2f3ea] text-[#064e34] font-bold flex items-center justify-center text-[11px] shrink-0">
                                      {m.fullNameBn.slice(0, 2)}
                                    </div>
                                  )}
                                  <div>
                                    <span className="font-bold text-[#043b27] block">
                                      {isBn ? m.fullNameBn : m.fullNameEn || m.fullNameBn}
                                    </span>
                                    <span className="text-[11px] font-mono text-[#5d806f]">{m.id}</span>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                                    snap?.readinessCode === 'READY_FOR_LOAN'
                                      ? 'bg-emerald-100 text-emerald-900'
                                      : snap?.readinessCode === 'PENDING'
                                      ? 'bg-amber-100 text-amber-900'
                                      : snap?.readinessCode === 'ACTIVE_LOAN'
                                      ? 'bg-[#e2f3ea] text-[#064e34]'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {readinessText}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-[#043b27] tabular-nums">
                                {formatCurrency(snap?.totalLoanTakenAmount || 0, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-[#123828] tabular-nums">
                                {formatCurrency(snap?.totalPayableAmount || 0, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono font-bold text-[#064e34] tabular-nums">
                                {formatNumber(snap?.paidInstallmentsCount || 0, lang)}/{formatNumber(snap?.totalInstallmentsCount || 0, lang)}{isBn ? ' টি' : ''}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-rose-700 tabular-nums">
                                {formatCurrency(snap?.remainingLoanTotal || 0, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-[#064e34] tabular-nums">
                                {formatCurrency(snap?.grandTotalDeposited || 0, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-[#043b27] tabular-nums">
                                {formatCurrency(snap?.currentSavingsBalance || 0, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedMemberForDetail(m)}
                                  className="px-2.5 py-1 bg-[#e2f3ea] hover:bg-[#064e34] hover:text-white text-[#064e34] rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{isBn ? 'ড্যাশবোর্ড ও ছবি' : 'Dashboard & Photos'}</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 13: RECEIPTS & AGREEMENTS (VIP DIGITAL CARD, CERTIFICATE, AGR) */}
          {/* ================================================================= */}
          {activeTab === 'RECEIPTS_AGREEMENTS' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900">
                  {isBn ? 'রসিদ ও অংশীদারিত্ব চুক্তিপত্র' : 'Receipts & Partnership Agreements'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'অফিশিয়াল ডিজিটাল পার্টনার কার্ড, শেয়ার মালিকানা সনদপত্র ও দ্বিপাক্ষিক আইনি চুক্তি'
                    : 'Official digital partner card, share ownership certificate, and bilateral legal agreement'}
                </p>
              </div>

              {/* VIP 4 OFFICIAL DOCUMENT CARDS */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                {/* 1. OFFICIAL PARTNER CERTIFICATE (VIP PARTNER RECOGNITION) */}
                <div className="p-6 bg-gradient-to-br from-blue-950 via-slate-900 to-indigo-950 text-white rounded-3xl border-2 border-amber-400 shadow-xl space-y-4 flex flex-col justify-between relative overflow-hidden">
                  <div className="absolute top-0 right-0 transform translate-x-4 -translate-y-4 w-28 h-28 bg-amber-400/10 rounded-full blur-2xl pointer-events-none" />
                  <div className="space-y-2 relative z-10">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-xs font-black uppercase font-mono tracking-wider">
                        OFFICIAL CERTIFICATE
                      </span>
                      <Award className="w-5 h-5 text-amber-400" />
                    </div>
                    <h3 className="text-base font-black text-amber-200">
                      {isBn ? 'অংশীদারিত্ব সনদপত্র' : 'Partner Certificate'}
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {isBn
                        ? 'BBL SOMITI কর্তৃক প্রদত্ত প্রাতিষ্ঠানিক অংশীদারিত্ব স্বীকৃতি সনদ। প্রাথমিক মূলধন জমা (১০,০০০ টাকা) সম্পন্নকারী অংশীদারদের জন্য উন্মুক্ত।'
                        : 'Official institutional partnership recognition certificate issued by BBL SOMITI for partners who completed the initial deposit.'}
                    </p>
                    {myCertificate && (
                      <div className="pt-2 border-t border-slate-800 text-xs font-mono flex items-center justify-between">
                        <span className="text-slate-400">{isBn ? 'সনদ নং:' : 'Cert No.:'}</span>
                        <span className="text-amber-300 font-bold">{myCertificate.certificateNumber}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 relative z-10 pt-2">
                    <button
                      onClick={() => setShowPartnerCertModal(true)}
                      className="w-full py-2.5 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                    >
                      <Award className="w-4 h-4" />
                      <span>{isBn ? 'সনদপত্র দেখুন ও এডিট/প্রিন্ট' : 'View & Edit / Print'}</span>
                    </button>
                  </div>
                </div>

                {/* 2. VIP DIGITAL PARTNER CARD */}
                <div className="p-6 bg-gradient-to-br from-slate-900 to-blue-950 text-white rounded-3xl border border-amber-400/40 shadow-lg space-y-4 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-xs font-black uppercase font-mono">
                        VIP CARD
                      </span>
                      <Shield className="w-5 h-5 text-amber-400" />
                    </div>
                    <h3 className="text-base font-black">
                      {isBn ? 'ভিআইপি ডিজিটাল পার্টনার কার্ড' : 'VIP Digital Partner Card'}
                    </h3>
                    <p className="text-xs text-slate-300">
                      {isBn
                        ? 'আপনার অফিসিয়াল অংশীদার আইডি ও ভেরিফিকেশন কিউআর কোড সম্বলিত ডিজিটাল স্মার্ট কার্ড।'
                        : 'Digital smart card featuring your official Partner ID and verification QR code.'}
                    </p>
                  </div>
                  <button
                    onClick={() => setShowVipCardModal(true)}
                    className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Eye className="w-4 h-4" />
                    <span>{isBn ? 'কার্ডটি দেখুন ও প্রিন্ট করুন' : 'View & Print Card'}</span>
                  </button>
                </div>

                {/* 3. SHARE OWNERSHIP CERTIFICATE */}
                <div className="p-6 bg-gradient-to-br from-amber-50 to-white text-slate-900 rounded-3xl border border-amber-300 shadow-md space-y-4 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-xs font-black uppercase font-mono">
                        CERTIFICATE
                      </span>
                      <Award className="w-5 h-5 text-amber-600" />
                    </div>
                    <h3 className="text-base font-black">
                      {isBn ? 'শেয়ার মালিকানা সনদপত্র' : 'Share Ownership Certificate'}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {isBn
                        ? `প্রত্যয়িত শেয়ার হার (${formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%) ও সমবায় রেজিস্ট্রেশনযুক্ত আনুষ্ঠানিক সনদ।`
                        : `Official certificate showing your certified share (${formatNumber(shareCalc?.calculatedSharePercent ?? partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0, lang)}%) and cooperative registration.`}
                    </p>
                  </div>
                  <button
                    onClick={() => setShowShareCertModal(true)}
                    className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Award className="w-4 h-4" />
                    <span>{isBn ? 'সনদপত্র দেখুন ও ডাউনলোড' : 'View & Download'}</span>
                  </button>
                </div>

                {/* 4. OFFICIAL PARTNERSHIP AGREEMENT */}
                <div className="p-6 bg-white text-slate-900 rounded-3xl border border-slate-200 shadow-md space-y-4 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 text-xs font-black uppercase font-mono">
                        LEGAL DEED
                      </span>
                      <FileCheck className="w-5 h-5 text-blue-700" />
                    </div>
                    <h3 className="text-base font-black">
                      {isBn ? 'অংশীদার সদস্যপদ ও অঙ্গীকারনামা' : 'Partner Membership & Agreement'}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {isBn
                        ? `২ পৃষ্ঠার অফিশিয়াল অঙ্গীকারনামা ও নমিনী চুক্তি (${formatNumber(agreementTemplate.clauses.length, lang)}টি ধারা সম্বলিত)।`
                        : `Official 2-page membership agreement & pledge with ${formatNumber(agreementTemplate.clauses.length, lang)} clauses and nominee details.`}
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAgreementModal(true)}
                    className="w-full py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isBn ? 'অঙ্গীকারনামা দেখুন ও প্রিন্ট' : 'View & Print Agreement'}</span>
                  </button>
                </div>
              </div>

              {/* Unified KYC & Uploaded Documents Section inside Receipts & Agreements */}
              <PartnerDocumentsPanel
                partner={partner}
                lang={lang}
                actorLabel={partner.partnerName}
                onUpdated={reloadData}
                compact
              />

              {/* Agreement Clauses Preview */}
              <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-700" />
                    <span>
                      {isBn
                        ? `অংশীদার অঙ্গীকারনামার ধারাসমূহ (${formatNumber(agreementTemplate.clauses.length, lang)} টি ধারা)`
                        : `Agreement Pledge Clauses (${formatNumber(agreementTemplate.clauses.length, lang)} Clauses)`}
                    </span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAgreementModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isBn ? 'সম্পূর্ণ ২ পৃষ্ঠার অঙ্গীকারনামা প্রিন্ট' : 'Print Full 2-Page Agreement'}</span>
                  </button>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {agreementTemplate.clauses.map((clause, idx) => (
                    <div key={clause.id} className="py-2.5 flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <p className="text-slate-700 leading-relaxed">
                        <strong className="text-slate-900 mr-1.5">{formatNumber(clause.clauseNumber || idx + 1, lang)}.</strong>
                        {isBn ? clause.contentBn : (clause as { contentEn?: string }).contentEn || clause.contentBn}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 14: NOTICE BOARD                                              */}
          {/* ================================================================= */}
          {activeTab === 'NOTICE_BOARD' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900">
                  {isBn ? 'সমিতির নোটিশ বোর্ড' : 'Society Notice Board'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'পরিচালনা পর্ষদ কর্তৃক প্রচারিত জরুরি বিজ্ঞপ্তি ও সার্কুলার'
                    : 'Important circulars & announcements issued by the managing authority'}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {allNotices.length === 0 ? (
                  <div className="lg:col-span-2 p-8 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 text-xs">
                    {isBn ? 'বর্তমানে কোনো সক্রিয় নোটিশ নেই।' : 'No active notices available right now.'}
                  </div>
                ) : (
                  allNotices.map((notice) => {
                    const isTargetedToPartner =
                      Array.isArray(notice.targetRecipientIds) && notice.targetRecipientIds.length > 0;
                    return (
                      <div key={notice.id} className="space-y-2">
                        <BrandedNoticeCard
                          lang={lang}
                          notice={{
                            id: notice.id,
                            title: notice.title,
                            content: notice.content,
                            priority: notice.priority,
                            publishedDate: notice.date,
                            cardHeading: notice.cardHeading,
                            closingLine: notice.closingLine,
                            authorityLabel: notice.authorityLabel,
                            targetRecipientIds: notice.targetRecipientIds,
                          }}
                          branding={getActiveBranding()}
                          compact
                          recipientBadgeText={
                            isTargetedToPartner
                              ? isBn
                                ? `আপনার পার্টনার আইডির জন্য (${partner.partnerName} · ${partner.id})`
                                : `For Your Partner ID (${partner.partnerName} · ${partner.id})`
                              : undefined
                          }
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 15: SUPPORT CENTER & CUSTOMER CARE LIVE CHAT                  */}
          {/* ================================================================= */}
          {activeTab === 'SUPPORT_CENTER' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900">
                    {isBn
                      ? 'অংশীদার সহায়তা ও কাস্টমার কেয়ার লাইভ চ্যাট'
                      : 'Partner Support & Customer Care Live Chat'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'সদস্যদের লাইভ চ্যাটের উত্তর দিন (যখন আপনি ফ্রি থাকবেন) অথবা সমিতির অফিসে পার্টনার সাপোর্ট টিকিট পাঠান'
                      : 'Reply to member live chats when available or submit a partner support ticket to the office'}
                  </p>
                </div>
                <button
                  onClick={() => setShowTicketModal(true)}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{isBn ? 'অফিসে সাপোর্ট টিকিট' : 'Office Support Ticket'}</span>
                </button>
              </div>

              {/* Real-time Member Customer Care Live Chat Queue */}
              <StaffPartnerLiveChatDesk
                lang={lang}
                responderRole="PARTNER"
                responderId={partner.id}
                responderName={partner.partnerName}
                branding={getActiveBranding()}
                onUnreadCountChange={setCareUnreadCount}
              />

              {/* Partner's Own Support Tickets Table */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-700" />
                  <span>
                    {isBn
                      ? `আপনার সাপোর্ট টিকিটসমূহ (${formatNumber(partnerTickets.length, lang)})`
                      : `Your Support Tickets (${formatNumber(partnerTickets.length, lang)})`}
                  </span>
                </h3>

                {partnerTickets.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl text-slate-400 text-xs">
                    {isBn ? 'এখনও কোনো সাপোর্ট টিকিট দাখিল করা হয়নি।' : 'No support tickets have been submitted yet.'}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'টিকিট আইডি' : 'Ticket ID'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'বিষয়' : 'Subject'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'বিভাগ' : 'Category'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'গুরুত্ব' : 'Priority'}</th>
                          <th className="py-2.5 px-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {partnerTickets.map((t) => (
                          <tr key={t.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-slate-600">{t.createdAt.split('T')[0]}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-700">{t.id}</td>
                            <td className="py-2.5 px-3 font-bengali text-slate-800">{t.subject}</td>
                            <td className="py-2.5 px-3 font-bengali text-slate-600">{t.category}</td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-bold ${
                                  t.priority === 'URGENT'
                                    ? 'bg-rose-100 text-rose-800'
                                    : t.priority === 'HIGH'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {t.priority}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-bengali">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-bold ${
                                  t.status === 'RESOLVED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : t.status === 'OPEN'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {t.status === 'RESOLVED'
                                  ? isBn
                                    ? 'নিষ্পন্ন'
                                    : 'Resolved'
                                  : t.status === 'OPEN'
                                  ? isBn
                                    ? 'চলমান'
                                    : 'Open'
                                  : isBn
                                  ? 'বন্ধ'
                                  : 'Closed'}
                              </span>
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

          {/* ================================================================= */}
          {/* TAB 16: PASSWORD & SECURITY                                       */}
          {/* ================================================================= */}
          {activeTab === 'SECURITY' && (
            <div className="space-y-6 animate-fadeIn font-bengali">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900">
                  {isBn ? 'পাসওয়ার্ড ও অ্যাকাউন্ট নিরাপত্তা' : 'Password & Account Security'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isBn ? 'আপনার অংশীদার অ্যাকাউন্টের লগইন তথ্য ও সুরক্ষা সেটিং' : 'Login credentials and security settings for your partner account'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Change Password Form */}
                <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
                  <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <Key className="w-4 h-4 text-blue-700" />
                    <span>{isBn ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Change Password'}</span>
                  </h3>

                  <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
                    <div>
                      <label className="block text-slate-600 font-bold mb-1">
                        {isBn ? 'বর্তমান পাসওয়ার্ড' : 'Current Password'}
                      </label>
                      <input
                        type="password"
                        required
                        value={currPassword}
                        onChange={(e) => setCurrPassword(e.target.value)}
                        placeholder={isBn ? 'বর্তমান পাসওয়ার্ড দিন' : 'Enter current password'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-hidden"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 font-bold mb-1">
                        {isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}
                      </label>
                      <input
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder={isBn ? 'কমপক্ষে ৬ অক্ষরের নতুন পাসওয়ার্ড' : 'Minimum 6 characters'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-hidden"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 font-bold mb-1">
                        {isBn ? 'কনফার্ম নতুন পাসওয়ার্ড' : 'Confirm New Password'}
                      </label>
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={isBn ? 'নতুন পাসওয়ার্ড পুনরায় লিখুন' : 'Re-enter new password'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:outline-hidden"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold cursor-pointer transition-all shadow-md"
                    >
                      {isBn ? 'পাসওয়ার্ড আপডেট করুন' : 'Update Password'}
                    </button>
                  </form>
                </div>

                {/* Security Audit & Session Details */}
                <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
                  <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>{isBn ? 'অ্যাকাউন্ট অডিট ও সিকিউরিটি লগ' : 'Account Audit & Security Log'}</span>
                  </h3>

                  <div className="space-y-3 text-xs">
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                      <span className="text-slate-500">{isBn ? 'লগইন ইউজার আইডি:' : 'Login User ID:'}</span>
                      <span className="font-mono font-bold text-blue-900">{partner.loginUserId || partner.id}</span>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                      <span className="text-slate-500">{isBn ? 'অ্যাকাউন্ট ভেরিফিকেশন:' : 'Account Verification:'}</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-xs">
                        {isBn ? 'শতভাগ ভেরিফাইড' : '100% Verified'}
                      </span>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                      <span className="text-slate-500">{isBn ? 'সর্বশেষ লেনদেন তারিখ:' : 'Last Transaction Date:'}</span>
                      <span className="font-mono text-slate-800">{partner.lastTransactionDate || '—'}</span>
                    </div>

                    <p className="text-xs text-slate-500 leading-relaxed pt-2">
                      {isBn
                        ? 'নিরাপত্তা সুপারিশ: আপনার পাসওয়ার্ড কাউকে প্রকাশ করবেন না। নিয়মিত পাসওয়ার্ড পরিবর্তন করুন এবং প্রতি সেশন শেষে লগআউট করুন।'
                        : 'Security Tip: Never share your password with anyone. Update it periodically and log out after each session.'}
                    </p>
                  </div>
                </div>

                {/* Dedicated Corner: Partner Certificate */}
                <div className="md:col-span-2 p-5 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white rounded-3xl border border-amber-400/40 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 text-xs font-mono font-bold uppercase">
                        {isBn ? 'সংরক্ষিত কর্নার' : 'Reserved Corner'}
                      </span>
                      <h4 className="font-bold text-sm text-amber-200">
                        {isBn ? 'অংশীদারিত্ব সনদপত্র (Partner Certificate)' : 'Partner Certificate'}
                      </h4>
                    </div>
                    <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                      {isBn
                        ? 'প্রাথমিক মূলধন জমা (১০,০০০ টাকা) সম্পন্নকারী অংশীদারদের জন্য অফিসিয়াল সনদপত্র। এখানে থেকে প্রয়োজন অনুসারে সনদপত্রের লেখা, লোগো, স্বাক্ষর ও ওয়াটারমার্ক এডিট করে প্রিন্ট বা PDF ডাউনলোড করা যায়।'
                        : 'Official certificate for partners who completed the initial capital deposit (10,000 BDT). View, customize, print, or download as PDF.'}
                    </p>
                  </div>
                  <button
                    onClick={() => setShowPartnerCertModal(true)}
                    className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-md shrink-0"
                  >
                    <Award className="w-4 h-4" />
                    <span>{isBn ? 'সনদপত্র দেখুন ও এডিট' : 'View & Edit Certificate'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
      </section>

      {/* ========================================================================= */}
      {/* ALL INTERACTIVE MODALS                                                    */}
      {/* ========================================================================= */}

      {/* 1. Deposit Capital Modal */}
      {showDepositModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center overflow-hidden p-0.5 shrink-0">
                  {logoUrl ? <img src={logoUrl} alt="Logo" className="w-full h-full object-contain" /> : <PlusCircle className="w-5 h-5 text-emerald-600" />}
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-emerald-700 block truncate">{somitiNameEn} · {cleanSomitiBn}</span>
                  <h3 className="text-base font-black text-slate-900">
                    {isBn ? 'অংশীদার মূলধন ডিপোজিট ও বণ্টন' : 'Partner Capital Deposit & Allocation'}
                  </h3>
                </div>
              </div>
              <button onClick={() => setShowDepositModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Authority Approval Request Notice */}
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl flex items-start gap-2.5 text-xs text-blue-900 font-bengali">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  {isBn ? 'অনুমোদন সাপেক্ষ মূলধন ডিপোজিট রিকোয়েস্ট' : 'Capital Deposit Request Subject to Approval'}
                </p>
                <p className="text-xs text-blue-700 mt-0.5 leading-relaxed">
                  {isBn
                    ? 'আপনার প্রেরিত ডিপোজিট রিকোয়েস্ট সমিতির হিসাব শাখায় যাচাই করে অনুমোদন করলেই স্বয়ংক্রিয়ভাবে আপনার অ্যাকাউন্টে যোগ হবে এবং অফিসিয়াল রসিদ ইস্যু হবে।'
                    : 'Once verified and approved by the society accounts desk, your submitted deposit will be automatically credited to your account with an official receipt.'}
                </p>
              </div>
            </div>

            {/* Live 4-step cascade preview */}
            <div className="p-3.5 bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl space-y-2.5 shadow-md">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-amber-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isBn ? 'স্মার্ট অটো-অ্যালোকেশন প্রিভিউ' : 'Smart Auto-Allocation Preview'}</span>
                </span>
                <span className="text-xs text-slate-300 font-mono">
                  {isBn ? 'অফিস অনুমোদন সাপেক্ষ' : 'Pending Office Approval'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-xs">
                <div className="p-2 rounded-xl bg-white/10 space-y-0.5">
                  <span className="text-xs text-blue-200 block">{isBn ? '১. প্রাথমিকে বরাদ্দ' : '1. To Initial'}</span>
                  <span className="font-mono font-black text-emerald-300 text-xs block">
                    {formatCurrency(depositModalPreview.toInitial, lang)}
                  </span>
                  <span className="text-xs text-slate-300 block">
                    {depositModalPreview.isTargetMet
                      ? isBn
                        ? '✓ লক্ষ্য পূর্ণ'
                        : '✓ Target Met'
                      : isBn
                      ? 'চলমান'
                      : 'In Progress'}
                  </span>
                </div>

                <div className="p-2 rounded-xl bg-white/10 space-y-0.5">
                  <span className="text-xs text-purple-200 block">{isBn ? '২. অতিরিক্তে যাবে' : '2. To Additional'}</span>
                  <span className="font-mono font-black text-purple-300 text-xs block">
                    {formatCurrency(depositModalPreview.toAdditional, lang)}
                  </span>
                  <span className="text-xs text-slate-300 block">{isBn ? 'উদ্বৃত্ত মূলধন' : 'Surplus Capital'}</span>
                </div>

                <div className="p-2 rounded-xl bg-white/10 space-y-0.5">
                  <span className="text-xs text-amber-200 block">{isBn ? '৩. মাসিক চাঁদা কর্তন' : '3. Monthly Deduct'}</span>
                  <span className="font-mono font-black text-amber-300 text-xs block">
                    {formatCurrency(depositModalPreview.autoDeductibleMonthly, lang)}
                  </span>
                  <span className="text-xs text-slate-300 block">
                    {depositModalPreview.autoDeductibleMonthly > 0
                      ? isBn
                        ? 'বকেয়া সমন্বয়'
                        : 'Dues Adjusted'
                      : isBn
                      ? 'বকেয়া নেই'
                      : 'No Dues'}
                  </span>
                </div>

                <div className="p-2 rounded-xl bg-white/10 space-y-0.5">
                  <span className="text-xs text-cyan-200 block">{isBn ? '৪. অতিরিক্ত অবশিষ্ট' : '4. Net Additional'}</span>
                  <span className="font-mono font-black text-cyan-300 text-xs block">
                    {formatCurrency(depositModalPreview.remainingAdditionalAfterMonthly, lang)}
                  </span>
                  <span className="text-xs text-slate-300 block">{isBn ? 'কার্যকর ব্যালেন্স' : 'Effective Balance'}</span>
                </div>
              </div>

              <div className="pt-1 border-t border-white/10 flex items-center justify-between text-xs font-mono">
                <span className="text-slate-300">
                  {isBn ? 'নতুন "টোটাল জমা" দাঁড়াবে:' : 'Projected New Total Deposit:'}
                </span>
                <span className="font-black text-amber-300">
                  {formatCurrency(depositModalPreview.newTotalDeposits, lang)}
                </span>
              </div>
            </div>

            <form onSubmit={handleDepositSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'জমার পরিমাণ (টাকা) *' : 'Deposit Amount (BDT) *'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={depositAmount || ''}
                    onChange={(e) => setDepositAmount(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm font-bold focus:outline-hidden"
                    placeholder={isBn ? 'যেকোনো পরিমাণ যেমন: 5000, 10000 বা 28000' : 'Any amount e.g. 5000, 10000 or 28000'}
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'জমার তারিখ *' : 'Deposit Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={depositDate}
                    onChange={(e) => setDepositDate(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs font-bold focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'পেমেন্ট মাধ্যম *' : 'Payment Method *'}
                  </label>
                  <select
                    value={depositMethod}
                    onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-hidden"
                  >
                    <option value="BANK">{isBn ? 'ব্যাংক ডিপোজিট / ট্রান্সফার' : 'Bank Deposit / Transfer'}</option>
                    <option value="BKASH">{isBn ? 'বিকাশ (bKash)' : 'bKash'}</option>
                    <option value="NAGAD">{isBn ? 'নগদ (Nagad)' : 'Nagad'}</option>
                    <option value="CASH">{isBn ? 'ক্যাশ / সমিতি কাউন্টার' : 'Cash / Society Counter'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'ট্রানজেকশন আইডি / স্লিপ নম্বর' : 'Transaction ID / Slip No.'}
                  </label>
                  <input
                    type="text"
                    value={depositTrxRef}
                    onChange={(e) => setDepositTrxRef(e.target.value)}
                    placeholder={isBn ? 'যেমন: TRX98124 বা স্লিপ নং' : 'e.g. TRX98124 or slip number'}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'জমার উদ্দেশ্য' : 'Deposit Purpose'}
                </label>
                <input
                  type="text"
                  value={depositPurpose}
                  onChange={(e) => setDepositPurpose(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDepositModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={depositSubmitting || depositAmount <= 0}
                  className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer shadow-md transition-all flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {depositSubmitting
                      ? isBn
                        ? 'প্রসেসিং হচ্ছে...'
                        : 'Processing...'
                      : isBn
                      ? 'অফিসে ডিপোজিট রিকোয়েস্ট পাঠান'
                      : 'Send Deposit Request to Office'}
                  </span>
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Delegated Member Registration Modal */}
      {showRegisterMemberModal && perms.canRegisterMembers && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn font-bengali">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isBn ? 'নতুন সাধারণ সদস্য নিবন্ধন' : 'New General Member Registration'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isBn ? 'অনুমোদিত পার্টনার পোর্টাল থেকে নতুন সদস্য যোগ করুন' : 'Add a new member from authorized partner portal'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterMemberModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterMemberSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name (Bengali) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={regMemberForm.fullNameBn}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, fullNameBn: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'পূর্ণ নাম (ইংরেজি)' : 'Full Name (English)'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.fullNameEn}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, fullNameEn: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={regMemberForm.mobileNumber}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, mobileNumber: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                    placeholder="01XXXXXXXXX"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'জাতীয় পরিচয়পত্র (NID)' : 'National ID (NID)'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.nidNumber}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, nidNumber: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'পিতার / স্বামীর নাম' : 'Father / Husband Name'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.fatherOrHusbandName}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, fatherOrHusbandName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'পেশা' : 'Occupation'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.occupation}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, occupation: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'বর্তমান ঠিকানা' : 'Present Address'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.presentAddress}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, presentAddress: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'নমিনীর নাম' : 'Nominee Name'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.nomineeName}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, nomineeName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'নমিনীর মোবাইল' : 'Nominee Mobile'}
                  </label>
                  <input
                    type="text"
                    value={regMemberForm.nomineeMobile}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, nomineeMobile: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'প্রস্তাবিত ঋণের পরিমাণ (৳) (ঐচ্ছিক)' : 'Proposed Loan Amount (৳) (Optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={regMemberForm.requestedLoanAmount || ''}
                    onChange={(e) => setRegMemberForm({ ...regMemberForm, requestedLoanAmount: Number(e.target.value) })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                    placeholder="0"
                  />
                </div>
              </div>

              {(() => {
                const fees = memberService.calculateInitialFees(Number(regMemberForm.requestedLoanAmount) || 0);
                return (
                  <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-xs text-blue-900 flex flex-wrap gap-3 font-mono">
                    <span>{isBn ? 'ভর্তি ফি:' : 'Admission Fee:'} {formatCurrency(fees.admissionFee, lang)}</span>
                    <span>•</span>
                    <span>{isBn ? 'কল্যাণ ফি:' : 'Welfare Fee:'} {formatCurrency(fees.insuranceFee, lang)}</span>
                    <span>•</span>
                    <span>{isBn ? 'প্রাথমিক সঞ্চয়:' : 'Initial Savings:'} {formatCurrency(fees.initialSavings, lang)}</span>
                  </div>
                );
              })()}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRegisterMemberModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={regMemberSubmitting}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {regMemberSubmitting
                    ? isBn
                      ? 'সংরক্ষণ হচ্ছে...'
                      : 'Saving...'
                    : isBn
                    ? 'সদস্য নিবন্ধন সম্পন্ন করুন'
                    : 'Complete Member Registration'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* All Partners Read-Only View Modal */}
      {selectedAllPartner && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn font-bengali">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">{selectedAllPartner.partnerName}</h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs font-mono text-blue-700 font-bold">{selectedAllPartner.id}</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> {isBn ? 'কেবল দেখার জন্য' : 'View Only'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAllPartner(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const bd = partnerFinancialService.getPartnerAccountBreakdown(selectedAllPartner.id);
              const sc = allShareCalcs.find((s) => s.partnerId === selectedAllPartner.id);
              return (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-blue-50 rounded-xl border border-blue-200">
                      <span className="text-blue-700 block">
                        {isBn ? 'টোটাল ডিপোজিট (মেইন ক্যাশ)' : 'Total Deposit (Main Cash)'}
                      </span>
                      <span className="text-lg font-black font-mono text-blue-950">
                        {formatCurrency(bd?.totalExternalDeposits ?? selectedAllPartner.equityCapital ?? 0, lang)}
                      </span>
                    </div>
                    <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                      <span className="text-amber-800 block">
                        {isBn ? 'মালিকানা শেয়ার %' : 'Ownership Share %'}
                      </span>
                      <span className="text-lg font-black font-mono text-amber-950">
                        {formatNumber(sc?.calculatedSharePercent ?? selectedAllPartner.sharePercent ?? 0, lang)}%
                      </span>
                    </div>
                  </div>
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 grid grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-slate-400 block">{isBn ? 'মোবাইল:' : 'Mobile:'}</span>
                      <span className="font-mono font-bold">{selectedAllPartner.mobileNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{isBn ? 'পদবী:' : 'Designation:'}</span>
                      <span className="font-bold">{selectedAllPartner.designation}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{isBn ? 'নমিনী:' : 'Nominee:'}</span>
                      <span className="font-bold">{selectedAllPartner.nominee || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{isBn ? 'স্ট্যাটাস:' : 'Status:'}</span>
                      <span className="font-bold">
                        {selectedAllPartner.status === 'ACTIVE'
                          ? isBn
                            ? 'সক্রিয়'
                            : 'Active'
                          : selectedAllPartner.status === 'SUSPENDED'
                          ? isBn
                            ? 'স্থগিত'
                            : 'Suspended'
                          : selectedAllPartner.status}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400 block">{isBn ? 'ঠিকানা:' : 'Address:'}</span>
                      <span className="font-bold">{selectedAllPartner.address || '—'}</span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900 flex items-center gap-2">
                    <Shield className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {isBn
                        ? 'সকল পার্টনার কেবল অন্য পার্টনারদের হিসাব ও অবস্থান দেখতে পারবেন — ডিপোজিট রিকোয়েস্ট পাঠালে অনুমোদনের পর হিসাব আপডেট হবে।'
                        : 'Partners can view co-partner accounts & positions — submitted deposit requests update balances after approval.'}
                    </span>
                  </div>
                  <div className="pt-1 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = selectedAllPartner.id;
                        setSelectedAllPartner(null);
                        openProxyRequest('PARTNER_DEPOSIT', { partnerId: targetId });
                      }}
                      className="w-full sm:w-auto px-4 py-2.5 bg-[#064e34] hover:bg-[#043b27] text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {isBn ? 'এই পার্টনারের ডিপোজিট রিকোয়েস্ট পাঠান' : 'Send Deposit Request for This Partner'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })()}
            </div>
          </div>
        </ModalPortal>
      )}

      {/* 2. Withdrawal Request Modal */}
      {showWithdrawModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ArrowDownLeft className="w-5 h-5 text-rose-600" />
                <span>{isBn ? 'মূলধন উত্তোলনের আবেদন' : 'Capital Withdrawal Application'}</span>
              </h3>
              <button onClick={() => setShowWithdrawModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleWithdrawalSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'কোন অ্যাকাউন্ট থেকে উত্তোলন? *' : 'Withdraw From Account *'}
                </label>
                <select
                  value={withdrawAccountType}
                  onChange={(e) => setWithdrawAccountType(e.target.value as any)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                >
                  <option value="ADDITIONAL_BALANCE">
                    {isBn
                      ? `অতিরিক্ত ব্যালেন্স (উপলব্ধ: ${formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)})`
                      : `Additional Balance (Available: ${formatCurrency(accountBreakdown?.currentAdditionalBalance || 0, lang)})`}
                  </option>
                  <option value="INITIAL_DEPOSIT">
                    {isBn
                      ? `প্রাথমিক মূলধন (সংরক্ষিত: ${formatCurrency(accountBreakdown?.currentInitialDeposit || 0, lang)})`
                      : `Initial Capital (Protected: ${formatCurrency(accountBreakdown?.currentInitialDeposit || 0, lang)})`}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'উত্তোলনের পরিমাণ (টাকা) *' : 'Withdrawal Amount (BDT) *'}
                </label>
                <input
                  type="number"
                  min="500"
                  step="any"
                  required
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm font-bold focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'উত্তোলনের মাধ্যম *' : 'Withdrawal Method *'}
                </label>
                <select
                  value={withdrawMethod}
                  onChange={(e) => setWithdrawMethod(e.target.value as PaymentMethod)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                >
                  <option value="BANK">{isBn ? 'ব্যাংক একাউন্ট' : 'Bank Account'}</option>
                  <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                  <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                  <option value="CASH">{isBn ? 'ক্যাশ / সমিতি অফিস' : 'Cash / Society Office'}</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'ব্যাংক বা ওয়ালেট নম্বর' : 'Bank or Wallet Account Number'}
                </label>
                <input
                  type="text"
                  value={withdrawAccount}
                  onChange={(e) => setWithdrawAccount(e.target.value)}
                  placeholder={isBn ? 'যে হিসাবে টাকা গ্রহণ করিবেন' : 'Account / wallet number to receive funds'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'উত্তোলনের কারণ *' : 'Reason for Withdrawal *'}
                </label>
                <input
                  type="text"
                  required
                  value={withdrawReason}
                  onChange={(e) => setWithdrawReason(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWithdrawModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-md shadow-rose-600/20"
                >
                  {isBn ? 'আবেদন দাখিল করুন' : 'Submit Application'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* 3. Support Ticket Modal */}
      {showTicketModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-blue-600" />
                <span>{isBn ? 'নতুন সাপোর্ট টিকিট দাখিল' : 'Submit New Support Ticket'}</span>
              </h3>
              <button onClick={() => setShowTicketModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTicketSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'টিকিটের বিষয় *' : 'Ticket Subject *'}
                </label>
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder={isBn ? 'সমস্যার সংক্ষিপ্ত শিরোনাম' : 'Brief summary of your issue'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'বিভাগ *' : 'Category *'}
                  </label>
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                  >
                    <option value="INVESTMENT">{isBn ? 'মূলধন ও বিনিয়োগ' : 'Capital & Investment'}</option>
                    <option value="PROFIT">{isBn ? 'মুনাফা ও পেমেন্ট' : 'Profit & Payment'}</option>
                    <option value="ACCOUNT">{isBn ? 'অ্যাকাউন্ট ও প্রোফাইল' : 'Account & Profile'}</option>
                    <option value="PROJECT">{isBn ? 'বাণিজ্যিক প্রকল্প' : 'Business Projects'}</option>
                    <option value="OTHER">{isBn ? 'অন্যান্য' : 'Other'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'জরুরিত্ব *' : 'Priority *'}
                  </label>
                  <select
                    value={ticketPriority}
                    onChange={(e) => setTicketPriority(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                  >
                    <option value="NORMAL">{isBn ? 'সাধারণ (Normal)' : 'Normal'}</option>
                    <option value="HIGH">{isBn ? 'গুরুত্বপূর্ণ (High)' : 'High'}</option>
                    <option value="URGENT">{isBn ? 'অতীব জরুরি (Urgent)' : 'Urgent'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'বিস্তারিত বার্তা *' : 'Detailed Message *'}
                </label>
                <textarea
                  rows={4}
                  required
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder={isBn ? 'আপনার জিজ্ঞাসা বা সমস্যার বিস্তারিত লিখুন...' : 'Write details of your inquiry or issue...'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTicketModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold cursor-pointer shadow-md"
                >
                  {isBn ? 'টিকিট দাখিল করুন' : 'Submit Ticket'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* 4. Profile Update Request Modal */}
      {showProfileUpdateModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <User className="w-5 h-5 text-blue-600" />
                <span>{isBn ? 'প্রোফাইল তথ্য পরিবর্তনের আবেদন' : 'Request Profile Information Update'}</span>
              </h3>
              <button onClick={() => setShowProfileUpdateModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProfileUpdateSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}
                  </label>
                  <input
                    type="text"
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'ইমেইল' : 'Email'}
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  {isBn ? 'ঠিকানা' : 'Address'}
                </label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'ব্যাংক নাম' : 'Bank Name'}
                  </label>
                  <input
                    type="text"
                    value={editBankName}
                    onChange={(e) => setEditBankName(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isBn ? 'হিসাব নম্বর' : 'Account Number'}
                  </label>
                  <input
                    type="text"
                    value={editAccountNumber}
                    onChange={(e) => setEditAccountNumber(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProfileUpdateModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold cursor-pointer shadow-md"
                >
                  {isBn ? 'আবেদন জমা দিন' : 'Submit Request'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* 5. Share Certificate Modal */}
      {showShareCertModal && shareCalc && (
        <ShareCertificateModal
          partner={partner}
          shareCalc={shareCalc}
          lang={lang}
          onClose={() => setShowShareCertModal(false)}
          somitiNameBn={somitiNameBn}
          somitiNameEn={somitiNameEn}
        />
      )}

      {/* 6. VIP Digital Partner Card Modal */}
      {showVipCardModal && shareCalc && (
        <VipPartnerCardModal
          partner={partner}
          shareCalc={shareCalc}
          lang={lang}
          onClose={() => setShowVipCardModal(false)}
          somitiNameBn={somitiNameBn}
          somitiNameEn={somitiNameEn}
          logoUrl={logoUrl}
        />
      )}

      {/* 7. Official Legal Agreement Modal */}
      {showAgreementModal && applicationForAgreement && (
        <PartnerAgreementPrintModal
          application={applicationForAgreement}
          lang={lang}
          onClose={() => setShowAgreementModal(false)}
          somitiNameBn={somitiNameBn}
          somitiNameEn={somitiNameEn}
        />
      )}

      {/* 7B. Colorful Banking Partner Report Modal */}
      {showBankingReportModal && partner && (
        <PartnerBankingReportModal
          partnerId={partner.id}
          lang={lang}
          onClose={() => setShowBankingReportModal(false)}
          onViewReceipt={(rcpNo) => {
            const found = partnerFinancialService.getReceiptByNumber(rcpNo, partner.id);
            if (found) {
              setSelectedReceipt(found);
              return;
            }
            const invMatch = partnerInvestments.find((i) => i.generatedReceiptNumber === rcpNo);
            if (invMatch) {
              const built = buildPartnerDepositReceipt(invMatch);
              if (built) setSelectedReceipt(built);
            }
          }}
        />
      )}

      {/* 8. Member Detail / Delegated Edit Modal */}
      {selectedMemberForDetail && (
        <MemberDetailReadOnlyModal
          member={allMembers.find((mm) => mm.id === selectedMemberForDetail.id) || selectedMemberForDetail}
          lang={lang}
          canEdit={perms.canEditMembers}
          onMemberUpdated={reloadData}
          onRequestDeposit={(m) => {
            setSelectedMemberForDetail(null);
            openProxyRequest('MEMBER_DEPOSIT', { memberId: m.id });
          }}
          onClose={() => setSelectedMemberForDetail(null)}
        />
      )}

      {/* 9. Read-Only Loan Detail Modal */}
      {selectedLoanForDetail && (
        <LoanDetailReadOnlyModal
          loan={allLoans.find((ll) => ll.id === selectedLoanForDetail.id) || selectedLoanForDetail}
          lang={lang}
          onClose={() => setSelectedLoanForDetail(null)}
        />
      )}

      {/* 10. Official Receipt Modal */}
      {selectedReceipt && (
        <ReceiptModal
          receipt={selectedReceipt}
          lang={lang}
          onReportMistake={(r) => {
            setSelectedReceipt(null);
            openMistakeModalFromReceipt(r);
          }}
          onClose={() => setSelectedReceipt(null)}
        />
      )}

      {/* 10B. Partner Deposit / Receipt Mistake Complaint Modal */}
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
                  <h3 className="font-black text-base text-slate-900">
                    {isBn ? 'ডিপোজিট / রসিদ ভুল সংশোধন অভিযোগ' : 'Deposit / Receipt Correction Request'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'সঠিক তথ্য সমিতির অনুমোদন ও সাপোর্ট কেন্দ্রে সরাসরি পৌঁছাবে'
                      : 'Submitted correction details go directly to the society approval & support desk'}
                  </p>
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
                <span className="text-slate-500 block">{isBn ? 'রসিদ নং' : 'Receipt No.'}</span>
                <strong className="font-mono text-blue-800">{mistakeTarget.receiptNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">{isBn ? 'বর্তমান তারিখ' : 'Current Date'}</span>
                <strong className="font-mono text-slate-900">{mistakeTarget.date}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">{isBn ? 'বর্তমান অ্যামাউন্ট' : 'Current Amount'}</span>
                <strong className="font-mono text-emerald-800 tabular-nums">
                  {formatCurrency(mistakeTarget.amount, lang)}
                </strong>
              </div>
            </div>

            <form onSubmit={handleSubmitMistakeComplaint} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isBn ? 'কী ধরনের ভুল হয়েছে? *' : 'Type of Mistake *'}
                </label>
                <select
                  value={mistakeType}
                  onChange={(e) => setMistakeType(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                >
                  <option value="অ্যামাউন্ট বেশি লেখা হয়েছে">
                    {isBn ? 'অ্যামাউন্ট বেশি লেখা হয়েছে' : 'Overstated Amount Entered'}
                  </option>
                  <option value="অ্যামাউন্ট কম লেখা হয়েছে">
                    {isBn ? 'অ্যামাউন্ট কম লেখা হয়েছে' : 'Understated Amount Entered'}
                  </option>
                  <option value="তারিখ ভুল হয়েছে">
                    {isBn ? 'তারিখ ভুল হয়েছে' : 'Incorrect Date'}
                  </option>
                  <option value="বিবরণ বা পেমেন্ট মাধ্যম ভুল হয়েছে">
                    {isBn ? 'বিবরণ বা পেমেন্ট মাধ্যম ভুল হয়েছে' : 'Wrong Description or Payment Method'}
                  </option>
                  <option value="অজানা বা ডুপ্লিকেট এন্ট্রি (বাতিল করুন)">
                    {isBn ? 'অজানা বা ডুপ্লিকেট এন্ট্রি (বাতিল করুন)' : 'Unknown or Duplicate Entry (Cancel)'}
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'সঠিক অ্যামাউন্ট হওয়া উচিত (৳)' : 'Correct Amount Should Be (৳)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={proposedAmount}
                    onChange={(e) => setProposedAmount(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'সঠিক তারিখ হওয়া উচিত' : 'Correct Date Should Be'}
                  </label>
                  <input
                    type="date"
                    value={proposedDate}
                    onChange={(e) => setProposedDate(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isBn ? 'বিস্তারিত বিবরণ ও সংশোধনের অনুরোধ *' : 'Detailed Description & Correction Request *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={mistakeNote}
                  onChange={(e) => setMistakeNote(e.target.value)}
                  placeholder={
                    isBn
                      ? 'স্পষ্টভাবে জানান কোন অ্যামাউন্ট, তারিখ বা লেখা সংশোধন করতে হবে...'
                      : 'Clearly state which amount, date, or note needs correction...'
                  }
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMistakeTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submittingMistake}
                  className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submittingMistake
                      ? isBn
                        ? 'পাঠানো হচ্ছে...'
                        : 'Sending...'
                      : isBn
                      ? 'সংশোধন অভিযোগ পাঠান'
                      : 'Submit Correction Request'}
                  </span>
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* 11. Official Partner Certificate Modal (Read-Only for Partner) */}
      {showPartnerCertModal && partner && (
        <PartnerCertificateModal
          partner={partner}
          lang={lang}
          isAdmin={false}
          onClose={() => setShowPartnerCertModal(false)}
        />
      )}

      {/* 12. Public QR Verification Modal */}
      {showVerifyCertModal && (
        <CertificateVerificationModal
          initialCertNumber={myCertificate?.certificateNumber || ''}
          lang={lang}
          onClose={() => setShowVerifyCertModal(false)}
        />
      )}

      {/* 13. Unified Partner Request Modal (Member/Partner Deposit & Member/Partner Admission Requests) */}
      {proxyRequestConfig && partner && (
        <PartnerProxyRequestModal
          currentPartner={partner}
          lang={lang}
          initialTab={proxyRequestConfig.tab}
          initialMemberId={proxyRequestConfig.memberId}
          initialPartnerId={proxyRequestConfig.partnerId}
          onSubmitted={(msg) => {
            setMessage({ type: 'success', text: msg });
            reloadData();
          }}
          onOpenFullPartnerAppModal={() => setShowFullPartnerAppModal(true)}
          onClose={() => setProxyRequestConfig(null)}
        />
      )}

      {/* 14. Full 10-Step Partner Application Form Modal (Launched by Partner on behalf of Prospective Partner) */}
      {showFullPartnerAppModal && partner && (
        <PartnerApplicationFormModal
          lang={lang}
          submittedByPartnerId={partner.id}
          submittedByPartnerName={partner.partnerName}
          onSubmitted={(app) => {
            setMessage({
              type: 'success',
              text: isBn
                ? `নতুন পার্টনার ভর্তি রিকোয়েস্ট (${app.id}) সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে।`
                : `New partner admission request (${app.id}) has been sent to the society approval center.`,
            });
            reloadData();
            void cloudSyncService.flushPendingScopedRequests();
          }}
          onClose={() => setShowFullPartnerAppModal(false)}
        />
      )}

      {/* Partner AI Account Assistant & Problem Solver */}
      <PortalAiAssistant
        lang={lang}
        role="PARTNER"
        userName={partner.partnerName}
        userId={partner.id}
        accountSnapshot={partnerAiSnapshot}
        onExecuteAction={handlePartnerAiAction}
        isOpenExternal={showAiAssistant}
        onOpenExternal={() => setShowAiAssistant(true)}
        onCloseExternal={() => setShowAiAssistant(false)}
      />

      {/* Floating Deep Forest Emerald Pill Bottom Navigation Bar */}
      <nav
        aria-label={isBn ? 'পার্টনার মোবাইল নেভিগেশন' : 'Partner Mobile Navigation'}
        className="fixed bottom-3 left-3 right-3 z-30 md:hidden pb-safe print:hidden pointer-events-none"
      >
        <div className="max-w-md mx-auto h-16 rounded-full bg-[#043b27] text-white/75 shadow-[0_12px_32px_rgba(3,43,29,0.38)] border border-white/10 px-1.5 grid grid-cols-5 items-center pointer-events-auto">
          <button
            type="button"
            onClick={() => handleSelectPartnerTab('DASHBOARD')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'DASHBOARD'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Briefcase className="w-5 h-5" />
            <span className="text-[11px] leading-tight">{isBn ? 'হোম' : 'Home'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectPartnerTab('CAPITAL_INVESTMENT')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'CAPITAL_INVESTMENT' || activeTab === 'DEPOSIT_LEDGER'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <CreditCard className="w-5 h-5" />
            <span className="text-[11px] leading-tight">{isBn ? 'মূলধন' : 'Capital'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectPartnerTab('MONTHLY_CONTRIBUTION')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'MONTHLY_CONTRIBUTION'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span className="text-[11px] leading-tight">{isBn ? 'চাঁদা' : 'Monthly'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectPartnerTab('MEMBERS_DIRECTORY')}
            className={`flex flex-col items-center justify-center h-12 mx-0.5 rounded-full gap-0.5 cursor-pointer touch-manipulation transition-all ${
              activeTab === 'MEMBERS_DIRECTORY' || activeTab === 'LOAN_ACCOUNTS'
                ? 'bg-[#0d6c49] text-white font-bold shadow-sm'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[11px] leading-tight">{isBn ? 'সদস্য' : 'Members'}</span>
          </button>

          <PartnerMobileBottomMenuBtn isBn={isBn} />
        </div>
      </nav>
    </div>
    </MobileDrawerProvider>
  );
};
