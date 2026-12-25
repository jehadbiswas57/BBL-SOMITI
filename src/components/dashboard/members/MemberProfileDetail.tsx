import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  User,
  KeyRound,
  CreditCard,
  PiggyBank,
  FileText,
  ShieldCheck,
  Users,
  Calendar,
  Phone,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Clock,
  Plus,
  Printer,
  Download,
  FileCheck,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  Upload,
  Lock,
  X,
  Loader2,
  Trash2,
  Archive,
  UserCheck,
  UserX,
  ShieldAlert,
  Info,
  Check,
  ExternalLink,
  DollarSign,
  FileSpreadsheet,
  Edit,
  Edit3,
  RefreshCw,
  Sliders,
  Award,
  Building2,
  Sparkles,
  Receipt,
  ArrowUpRight,
  HandCoins,
} from 'lucide-react';
import { Language } from '../../../types';
import {
  MemberRecord,
  MemberLoan,
  PaymentRequest,
  OfficialReceipt,
  PaymentMethod,
  RepaymentFrequency,
  LoanDueDayRule,
} from '../../../types/member';
import { compressImageFile } from '../../../utils/imageCompressor';
import { BrandingSettings, TransactionRecord } from '../../../types/dashboard';
import { memberService } from '../../../services/memberService';
import { cloudSyncService } from '../../../services/cloudSyncService';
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
import { formatCurrency, formatNumber } from '../../../utils/formatters';
import { sanitizeSafeUrl } from '../../../utils/security';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../../data/defaultSettings';
import { sanitizeAuthorityLabel } from '../../../utils/authorityLabel';
import { MemberLoanVerificationPanel } from './MemberLoanVerificationPanel';
import { ModalPortal } from '../../common/ModalPortal';
import { buildCanonicalMemberReceipts } from '../../../utils/memberReceiptHelper';
import { printIsolatedElement } from '../../../utils/isolatedPrintUtils';

interface MemberProfileDetailProps {
  memberId: string;
  lang: Language;
  branding?: BrandingSettings;
  onBack: () => void;
  onMemberIdChanged?: (newId: string) => void;
  onViewReceipt?: (receiptNumber: string) => void;
  onAddTransaction?: (trx: TransactionRecord) => void;
}

export const MemberProfileDetail: React.FC<MemberProfileDetailProps> = ({
  memberId,
  lang,
  branding,
  onBack,
  onMemberIdChanged,
  onViewReceipt,
  onAddTransaction,
}) => {
  const isBn = lang === 'bn';
  const [activeTab, setActiveTab] = useState<'PERSONAL' | 'ADMISSION' | 'LOANS' | 'SAVINGS' | 'NOMINEE' | 'DOCS'>('LOANS');

  // Load Member & Associated Data
  const [member, setMember] = useState<MemberRecord | undefined>(() => memberService.getMemberById(memberId));
  const [loans, setLoans] = useState<MemberLoan[]>(() => memberService.getLoansByMemberId(memberId));
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>(() => memberService.getPaymentRequestsByMember(memberId));
  const [receipts, setReceipts] = useState<OfficialReceipt[]>(() => memberService.getReceiptsByMember(memberId));
  const [audits, setAudits] = useState(() => memberService.getAuditLogs().filter((a) => a.targetId === memberId));

  // Modals
  const [showApplyLoanModal, setShowApplyLoanModal] = useState(false);
  const [showAdminPaymentModal, setShowAdminPaymentModal] = useState(false);
  const [showUploadDocModal, setShowUploadDocModal] = useState(false);
  const [showEditMemberModal, setShowEditMemberModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showFullReportModal, setShowFullReportModal] = useState(false);
  const [deleteBlockReason, setDeleteBlockReason] = useState<string | null>(null);

  // Fee Waiver Modal State
  const [showWaiveModal, setShowWaiveModal] = useState<{ feeType: 'ADMISSION' | 'INSURANCE' | 'INITIAL_SAVINGS'; title: string } | null>(null);
  const [waiveReason, setWaiveReason] = useState('');
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const submittingRef = useRef<boolean>(false);
  const fullReportRef = useRef<HTMLDivElement | null>(null);

  const showBanner = (text: string, type: 'success' | 'error' = 'success') => {
    setActionBanner({ type, text });
    setTimeout(() => setActionBanner(null), 5000);
  };

  // Apply Loan Calculator State
  const [loanAmount, setLoanAmount] = useState<number>(() => member?.requestedInitialLoanAmount || 50000);
  const [applyFrequency, setApplyFrequency] = useState<RepaymentFrequency | ''>('');
  const [applyDurationMonths, setApplyDurationMonths] = useState<number>(0);
  const [applyDueDayRule, setApplyDueDayRule] = useState<LoanDueDayRule>('DISBURSEMENT_DAY');
  const [applyCustomDueDay, setApplyCustomDueDay] = useState<number>(10);
  const [loanInstallmentCount, setLoanInstallmentCount] = useState<number>(12);
  const [loanProfitRate, setLoanProfitRate] = useState<number>(() => branding?.loanProfitRatePercent || 10);
  const [loanCalcMethod, setLoanCalcMethod] = useState<LoanCalculationMethod>(() => branding?.defaultLoanCalculationMethod || 'FLAT');
  const [loanFirstDate, setLoanFirstDate] = useState<string>(() =>
    getMonthlyPaymentDueDate(getLocalTodayDateISO(), 1)
  );
  const [applyFirstDateEdited, setApplyFirstDateEdited] = useState<boolean>(false);
  const [loanPurpose, setLoanPurpose] = useState<string>('ক্ষুদ্র ব্যবসা সম্প্রসারণ');
  const [applyImmediateDisburse, setApplyImmediateDisburse] = useState<boolean>(false);
  const [applyDisburseDate, setApplyDisburseDate] = useState<string>(() => getLocalTodayDateISO());
  const [applyDisburseMethod, setApplyDisburseMethod] = useState<PaymentMethod>('CASH');
  const [loanMessage, setLoanMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Edit Loan Proposal State
  const [editLoanTarget, setEditLoanTarget] = useState<MemberLoan | null>(null);
  const [editLoanAmount, setEditLoanAmount] = useState<number>(50000);
  const [editLoanFrequency, setEditLoanFrequency] = useState<RepaymentFrequency>('MONTHLY');
  const [editLoanDurationMonths, setEditLoanDurationMonths] = useState<number>(12);
  const [editLoanDueDayRule, setEditLoanDueDayRule] = useState<LoanDueDayRule>('DISBURSEMENT_DAY');
  const [editLoanCustomDueDay, setEditLoanCustomDueDay] = useState<number>(10);
  const [editLoanInstallmentCount, setEditLoanInstallmentCount] = useState<number>(12);
  const [editLoanProfitRate, setEditLoanProfitRate] = useState<number>(10);
  const [editLoanCalcMethod, setEditLoanCalcMethod] = useState<LoanCalculationMethod>('FLAT');
  const [editLoanFirstDate, setEditLoanFirstDate] = useState<string>('');
  const [editLoanPurpose, setEditLoanPurpose] = useState<string>('');
  const [editLoanReason, setEditLoanReason] = useState<string>('');
  const [editLoanMode, setEditLoanMode] = useState<'MANUAL' | 'FORMULA'>('MANUAL');
  const [editManualProfit, setEditManualProfit] = useState<number>(5000);
  const [editManualPayable, setEditManualPayable] = useState<number>(55000);
  const [editManualInstallment, setEditManualInstallment] = useState<number>(5000);

  // Member Consent Modal State
  const [consentTargetLoan, setConsentTargetLoan] = useState<MemberLoan | null>(null);
  const [consentNote, setConsentNote] = useState<string>('সদস্য কর্তৃক সকল আর্থিক শর্ত ও কিস্তির হিসাব পড়ে সম্মতি প্রদান করা হয়েছে।');
  const [consentAcknowledged, setConsentAcknowledged] = useState<boolean>(true);

  // Disburse Modal State
  const [disburseTargetLoan, setDisburseTargetLoan] = useState<MemberLoan | null>(null);
  const [disburseMethod, setDisburseMethod] = useState<'CASH' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK'>('CASH');
  const [disburseRef, setDisburseRef] = useState<string>('');
  const [disburseNote, setDisburseNote] = useState<string>('');
  const [disburseDate, setDisburseDate] = useState<string>(() => getLocalTodayDateISO());
  const [disburseDueDayRule, setDisburseDueDayRule] = useState<LoanDueDayRule>('DISBURSEMENT_DAY');
  const [disburseCustomDueDay, setDisburseCustomDueDay] = useState<number>(10);

  useEffect(() => {
    submittingRef.current = false;
  }, [showApplyLoanModal, disburseTargetLoan, showAdminPaymentModal]);

  // Manual Admission Date Modal State
  const [showEditAdmissionModal, setShowEditAdmissionModal] = useState<boolean>(false);
  const [tempAdmissionDate, setTempAdmissionDate] = useState<string>(member?.admissionDate || '');
  const [isSavingAdmissionDate, setIsSavingAdmissionDate] = useState<boolean>(false);

  // Member Portal User ID / Password Edit Modal State
  const [showAccountEditModal, setShowAccountEditModal] = useState<boolean>(false);
  const [accountEditUserId, setAccountEditUserId] = useState<string>('');
  const [accountEditPassword, setAccountEditPassword] = useState<string>('');
  const [accountEditMessage, setAccountEditMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isSubmittingAccountEdit, setIsSubmittingAccountEdit] = useState<boolean>(false);

  // Member Official ID Edit Modal State
  const [showEditMemberIdModal, setShowEditMemberIdModal] = useState<boolean>(false);
  const [newMemberIdInput, setNewMemberIdInput] = useState<string>('');
  const [memberIdChangeReason, setMemberIdChangeReason] = useState<string>('');
  const [memberIdEditError, setMemberIdEditError] = useState<string | null>(null);

  // Manual Loan Disbursement Date Modal State (for existing active loans)
  const [editDisburseTargetLoan, setEditDisburseTargetLoan] = useState<MemberLoan | null>(null);
  const [tempLoanDisburseDate, setTempLoanDisburseDate] = useState<string>('');
  const [tempLoanDueDayRule, setTempLoanDueDayRule] = useState<LoanDueDayRule>('DISBURSEMENT_DAY');
  const [tempLoanCustomDueDay, setTempLoanCustomDueDay] = useState<number>(10);
  const [isSavingLoanDisburseDate, setIsSavingLoanDisburseDate] = useState<boolean>(false);

  // Schedule Modal State
  const [scheduleTargetLoan, setScheduleTargetLoan] = useState<MemberLoan | null>(null);

  // Document Lightbox Preview State
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string; category?: string } | null>(null);

  // Admin Payment Entry State
  const [payType, setPayType] = useState<'LOAN_INSTALLMENT' | 'SAVINGS_DEPOSIT' | 'COMBINED' | 'ADMISSION_FEE' | 'INSURANCE_FEE'>('LOAN_INSTALLMENT');
  const [payAmount, setPayAmount] = useState<number>(1000);
  const [paySavingsPart, setPaySavingsPart] = useState<number>(0);
  const [payDate, setPayDate] = useState<string>(() => getLocalTodayDateISO());
  const [payMethod, setPayMethod] = useState<'CASH' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK'>('CASH');
  const [payRef, setPayRef] = useState<string>('');
  const [isSubmittingPay, setIsSubmittingPay] = useState<boolean>(false);
  const [payFeedback, setPayFeedback] = useState<string | null>(null);

  // Admin Savings Withdrawal Modal State
  const [showWithdrawalModal, setShowWithdrawalModal] = useState<boolean>(false);
  const [wthAmount, setWthAmount] = useState<number>(500);
  const [wthMethod, setWthMethod] = useState<PaymentMethod>('CASH');
  const [wthDate, setWthDate] = useState<string>(() => getLocalTodayDateISO());
  const [wthReason, setWthReason] = useState<string>('সদস্যের চাহিদা অনুযায়ী সঞ্চয় উত্তোলন');
  const [isSubmittingWth, setIsSubmittingWth] = useState<boolean>(false);
  const [wthError, setWthError] = useState<string | null>(null);

  // Manual Document Upload & General Action Toast Handler
  const [uploadToast, setUploadToast] = useState<string | null>(null);
  const [uploadToastType, setUploadToastType] = useState<'success' | 'error'>('success');
  const showUploadToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setUploadToastType(type);
    setUploadToast(msg);
    setTimeout(() => setUploadToast(null), 4000);
  };

  const handleDirectAssetUpload = async (
    field:
      | 'photoUrl'
      | 'agreementDocUrl'
      | 'nidFrontUrl'
      | 'nidBackUrl'
      | 'nomineePhoto'
      | 'nomineeNidFront'
      | 'nomineeNidBack'
      | 'guarantorPhoto'
      | 'guarantorNidFront'
      | 'guarantorNidBack',
    file: File,
    title: string
  ) => {
    const applyUpload = (dataUrl: string) => {
      if (!dataUrl || !member) {
        showUploadToast('ফাইলটি পাঠ করা যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।', 'error');
        return;
      }
      const res = memberService.updateMemberDocumentAsset(member.id, field, dataUrl, 'সমিতি কর্তৃপক্ষ');
      if (res.success && res.member) {
        setMember(res.member);
        refreshAll();
        showUploadToast(`${title} সফলভাবে আপলোড ও প্রোফাইলে সংরক্ষণ করা হয়েছে!`);
      } else {
        showUploadToast(res.message || `${title} সংরক্ষণ করা যায়নি।`, 'error');
      }
    };

    if (file.type.startsWith('image/')) {
      try {
        const compressed = await compressImageFile(file, 720, 720, 0.65, 135_000);
        if (compressed) {
          applyUpload(compressed);
          return;
        }
      } catch {
        // Fallback below
      }
    } else if (file.size > 1_200_000) {
      showUploadToast('PDF বা নন-ইমেজ ফাইল ১.২ MB-এর কম হতে হবে যাতে ক্লাউডে নিরাপদে সংরক্ষিত থাকে।', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      applyUpload((e.target?.result as string) || '');
    };
    reader.onerror = () => {
      showUploadToast('ফাইল পড়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।', 'error');
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteMemberDocument = (docIdOrField: string, title: string) => {
    if (!member) return;
    const res = memberService.deleteMemberDocument(member.id, docIdOrField, 'সমিতি কর্তৃপক্ষ');
    if (res.success && res.member) {
      setMember(res.member);
      refreshAll();
      showUploadToast(res.message || `${title} সফলভাবে মুছে ফেলা হয়েছে।`);
    } else {
      showUploadToast(res.message || 'ডকুমেন্ট মুছে ফেলা যায়নি।', 'error');
    }
  };

  // Doc Upload State
  const [uploadCategory, setUploadCategory] = useState<'MEMBER' | 'NOMINEE' | 'GUARANTOR'>('MEMBER');
  const [docType, setDocType] = useState<any>('OTHER');
  const [docTitle, setDocTitle] = useState<string>('');
  const [docDataUrl, setDocDataUrl] = useState<string>('');

  // Edit Member State
  const [editForm, setEditForm] = useState({
    fullNameBn: member?.fullNameBn || '',
    fullNameEn: member?.fullNameEn || '',
    mobileNumber: member?.mobileNumber || '',
    secondaryMobile: member?.secondaryMobile || '',
    email: member?.email || '',
    linkedGoogleEmail: member?.linkedGoogleEmail || '',
    nidNumber: member?.nidNumber || '',
    fatherOrHusbandName: member?.fatherOrHusbandName || '',
    motherName: member?.motherName || '',
    occupation: member?.occupation || '',
    gender: member?.gender || '',
    maritalStatus: member?.maritalStatus || '',
    bloodGroup: member?.bloodGroup || '',
    monthlyIncome: member?.monthlyIncome || 0,
    familyMembersCount: member?.familyMembersCount || 0,
    address: member?.address || '',
    presentAddress: member?.presentAddress || '',
    permanentAddress: member?.permanentAddress || '',
    payoutAccountType: (member?.payoutAccountType || 'CASH') as PaymentMethod,
    payoutAccountNumber: member?.payoutAccountNumber || '',
    bankName: member?.bankName || '',
    bankBranch: member?.bankBranch || '',
    adminNotes: member?.adminNotes || '',
  });

  // Fee Edit State
  const [showFeeEditModal, setShowFeeEditModal] = useState<boolean>(false);
  const [feeEditForm, setFeeEditForm] = useState({
    admissionFeeRequired: member?.admissionFeeRequired ?? 100,
    admissionFeePaid: member?.admissionFeePaid ?? 100,
    insuranceFeeRequired: member?.insuranceFeeRequired ?? 250,
    insuranceFeePaid: member?.insuranceFeePaid ?? 250,
    initialSavingsRequired: member?.initialSavingsRequired ?? 2500,
    initialSavingsPaid: member?.initialSavingsPaid ?? 2500,
  });

  const openFeeEditModal = () => {
    if (member) {
      setFeeEditForm({
        admissionFeeRequired: member.admissionFeeRequired,
        admissionFeePaid: member.admissionFeePaid,
        insuranceFeeRequired: member.insuranceFeeRequired,
        insuranceFeePaid: member.insuranceFeePaid,
        initialSavingsRequired: member.initialSavingsRequired,
        initialSavingsPaid: member.initialSavingsPaid,
      });
      setShowFeeEditModal(true);
    }
  };

  // Nominee Manual Edit State
  const [showNomineeModal, setShowNomineeModal] = useState<boolean>(false);
  const [nomineeForm, setNomineeForm] = useState({
    name: member?.nominee?.name || '',
    relation: member?.nominee?.relation || 'স্ত্রী',
    mobile: member?.nominee?.mobile || '',
    nid: member?.nominee?.nid || '',
    address: member?.nominee?.address || '',
    sharePercent: member?.nominee?.sharePercent || 100,
  });

  const openNomineeModal = () => {
    if (member) {
      setNomineeForm({
        name: member.nominee?.name || '',
        relation: member.nominee?.relation || 'স্ত্রী',
        mobile: member.nominee?.mobile || '',
        nid: member.nominee?.nid || '',
        address: member.nominee?.address || member.address || '',
        sharePercent: member.nominee?.sharePercent || 100,
      });
      setShowNomineeModal(true);
    }
  };

  const handleNomineeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    const res = memberService.updateMemberNominee(
      member.id,
      {
        name: nomineeForm.name.trim(),
        relation: nomineeForm.relation.trim(),
        mobile: nomineeForm.mobile.trim(),
        nid: nomineeForm.nid.trim(),
        address: nomineeForm.address.trim(),
        sharePercent: Number(nomineeForm.sharePercent) || 100,
        photoUrl: member.nominee?.photoUrl,
        nidFrontUrl: member.nominee?.nidFrontUrl,
        nidBackUrl: member.nominee?.nidBackUrl,
      },
      'সমিতি কর্তৃপক্ষ'
    );
    if (res.success) {
      refreshAll();
      setShowNomineeModal(false);
      showBanner('নমিনীর বিবরণ সফলভাবে সংরক্ষণ করা হয়েছে।');
    } else {
      showBanner(res.message || 'নমিনীর তথ্য সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  // Guarantor Manual Edit State
  const [showGuarantorModal, setShowGuarantorModal] = useState<boolean>(false);
  const [guarantorForm, setGuarantorForm] = useState({
    name: member?.guarantor?.name || '',
    relation: member?.guarantor?.relation || 'ভাই / প্রতিবেশী',
    mobile: member?.guarantor?.mobile || '',
    nid: member?.guarantor?.nid || '',
    occupation: member?.guarantor?.occupation || 'ব্যবসায়ী',
    address: member?.guarantor?.address || '',
    memberId: member?.guarantor?.memberId || '',
  });

  const openGuarantorModal = () => {
    if (member) {
      setGuarantorForm({
        name: member.guarantor?.name || '',
        relation: member.guarantor?.relation || 'ভাই / প্রতিবেশী',
        mobile: member.guarantor?.mobile || '',
        nid: member.guarantor?.nid || '',
        occupation: member.guarantor?.occupation || 'ব্যবসায়ী',
        address: member.guarantor?.address || member.address || '',
        memberId: member.guarantor?.memberId || '',
      });
      setShowGuarantorModal(true);
    }
  };

  const handleGuarantorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    const res = memberService.updateMemberGuarantor(
      member.id,
      {
        name: guarantorForm.name.trim(),
        relation: guarantorForm.relation.trim(),
        mobile: guarantorForm.mobile.trim(),
        nid: guarantorForm.nid.trim(),
        occupation: guarantorForm.occupation.trim(),
        address: guarantorForm.address.trim(),
        memberId: guarantorForm.memberId.trim() || undefined,
        photoUrl: member.guarantor?.photoUrl,
        nidFrontUrl: member.guarantor?.nidFrontUrl,
        nidBackUrl: member.guarantor?.nidBackUrl,
      },
      'সমিতি কর্তৃপক্ষ'
    );
    if (res.success) {
      refreshAll();
      setShowGuarantorModal(false);
      showBanner('জামিনদারের বিবরণ সফলভাবে সংরক্ষণ করা হয়েছে।');
    } else {
      showBanner(res.message || 'জামিনদারের তথ্য সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const refreshAll = () => {
    setMember(memberService.getMemberById(memberId));
    setLoans(memberService.getLoansByMemberId(memberId));
    setPaymentRequests(memberService.getPaymentRequestsByMember(memberId));
    setReceipts(memberService.getReceiptsByMember(memberId));
    setAudits(memberService.getAuditLogs().filter((a) => a.targetId === memberId));
  };

  useEffect(() => {
    const handleSync = () => refreshAll();
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_receipts_updated', handleSync);
    window.addEventListener('bbl_members_updated', handleSync);
    window.addEventListener('bbl_loans_updated', handleSync);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_receipts_updated', handleSync);
      window.removeEventListener('bbl_members_updated', handleSync);
      window.removeEventListener('bbl_loans_updated', handleSync);
    };
  }, [memberId]);

  const eligibility = useMemo(() => {
    return memberService.checkLoanEligibility(memberId);
  }, [member, memberId]);

  const verificationReport = useMemo(() => {
    return memberService.verifyMemberForLoan(memberId);
  }, [member, loans, receipts, memberId]);

  const memberTotals = useMemo(() => {
    return memberService.getMemberFinancialTotals(memberId);
  }, [memberId, member, loans, receipts]);

  // Official receipts only (canonical order & deduplication shared with Member Portal)
  const visibleReceipts = useMemo(
    () => buildCanonicalMemberReceipts(receipts, loans).visibleReceipts,
    [receipts, loans]
  );

  // Reconciled installment collection rows strictly backed by valid non-reversed installment receipts
  const installmentStatementRows = useMemo(() => {
    const instReceipts = receipts.filter((r) => {
      const rNo = String(r.receiptNumber || '').trim();
      if (!rNo || /^RCP-.*-K\d+$/i.test(rNo) || /^LV-/i.test(rNo)) return false;
      return (
        r.type === 'LOAN_INSTALLMENT' &&
        r.postedStatus !== 'REVERSED' &&
        (Number(r.amount) || 0) > 0 &&
        !r.detailsNote?.includes('বিতরণ') &&
        !r.detailsNote?.includes('Disbursed') &&
        !r.detailsNote?.includes('Disbursement')
      );
    });

    type StmtRow = {
      key: string;
      date: string;
      receiptNumber: string;
      installmentNo?: number;
      loanId?: string;
      installmentAmount: number;
      savingsPart: number;
      method: string;
      note: string;
    };

    const rows: StmtRow[] = instReceipts.map((r, idx) => {
      const instAmt =
        typeof r.currentInstallmentPaid === 'number'
          ? r.currentInstallmentPaid
          : Math.max(0, r.amount - (r.currentSavingsDeposit || 0));
      const savPart = r.currentSavingsDeposit || 0;
      let instNo = r.installmentNumber;
      if (!instNo && r.detailsNote) {
        const m = /(\d+)\s*নং\s*কিস্তি/.exec(r.detailsNote);
        if (m) instNo = Number(m[1]);
      }
      return {
        key: `RCP-${r.receiptNumber}-${idx}`,
        date: r.paymentDate,
        receiptNumber: r.receiptNumber,
        installmentNo: instNo,
        loanId: r.loanId,
        installmentAmount: instAmt,
        savingsPart: savPart,
        method: r.paymentMethod,
        note: r.detailsNote || 'ঋণ কিস্তি আদায়',
      };
    });

    return rows.sort((a, b) => {
      const cmp = (a.date || '').localeCompare(b.date || '');
      if (cmp !== 0) return cmp;
      const instCmp = (a.installmentNo || 0) - (b.installmentNo || 0);
      if (instCmp !== 0) return instCmp;
      return String(a.receiptNumber || '').localeCompare(String(b.receiptNumber || ''), undefined, {
        numeric: true,
      });
    });
  }, [receipts]);

  const applyEffectiveFrequency: RepaymentFrequency = applyFrequency || 'MONTHLY';

  const allowedInstallments = useMemo(() => {
    if (applyEffectiveFrequency === 'WEEKLY') {
      return [12, 13, 24, 26, 36, 48, 52];
    }
    const base = branding?.allowedLoanInstallments || [11, 11.5, 12, 12.5, 13, 15, 18, 24];
    return Array.from(new Set([3, 6, 9, ...base])).sort((a, b) => a - b);
  }, [branding, applyEffectiveFrequency]);

  const allowedEditInstallments = useMemo(() => {
    if (editLoanFrequency === 'WEEKLY') {
      return [12, 13, 24, 26, 36, 48, 52];
    }
    const base = branding?.allowedLoanInstallments || [11, 11.5, 12, 12.5, 13, 15, 18, 24];
    return Array.from(new Set([3, 6, 9, ...base])).sort((a, b) => a - b);
  }, [branding, editLoanFrequency]);

  const applyFundCheck = useMemo(() => {
    return checkLoanDisbursementFund(loanAmount);
  }, [loanAmount, loans, receipts, member]);

  const disburseFundCheck = useMemo(() => {
    const reqAmt = disburseTargetLoan?.approvedAmount || disburseTargetLoan?.requestedAmount || 0;
    return checkLoanDisbursementFund(reqAmt);
  }, [disburseTargetLoan, loans, receipts, member]);

  const applyComputedFirstDate = useMemo(() => {
    if (applyFirstDateEdited && !(applyImmediateDisburse && verificationReport.canDisburseImmediately)) {
      return loanFirstDate;
    }
    return computeFirstInstallmentDateFromDisbursement({
      disbursementDate: applyDisburseDate,
      repaymentFrequency: applyEffectiveFrequency,
      dueDayRule: applyDueDayRule,
      customDueDay: applyCustomDueDay,
    });
  }, [
    applyFirstDateEdited,
    applyImmediateDisburse,
    verificationReport.canDisburseImmediately,
    loanFirstDate,
    applyDisburseDate,
    applyEffectiveFrequency,
    applyDueDayRule,
    applyCustomDueDay,
  ]);

  // Live calculation for Apply Loan Modal
  const newLoanCalc = useMemo(() => {
    return calculateLoan({
      principal: loanAmount,
      profitRatePercent: loanProfitRate,
      installmentCount: loanInstallmentCount,
      calculationMethod: loanCalcMethod,
      firstInstallmentDate: applyComputedFirstDate,
      repaymentFrequency: applyEffectiveFrequency,
      durationMonths: applyDurationMonths || undefined,
      dueDayRule: applyDueDayRule,
      customDueDay: applyCustomDueDay,
    });
  }, [
    loanAmount,
    loanProfitRate,
    loanInstallmentCount,
    loanCalcMethod,
    applyComputedFirstDate,
    applyEffectiveFrequency,
    applyDurationMonths,
    applyDueDayRule,
    applyCustomDueDay,
  ]);

  // Live calculation for Edit Loan Modal
  const editLoanCalc = useMemo(() => {
    return calculateLoan({
      principal: editLoanAmount,
      profitRatePercent: editLoanProfitRate,
      installmentCount: editLoanInstallmentCount,
      calculationMethod: editLoanCalcMethod,
      firstInstallmentDate: editLoanFirstDate || getLocalTodayDateISO(),
      repaymentFrequency: editLoanFrequency,
      durationMonths: editLoanDurationMonths,
      dueDayRule: editLoanDueDayRule,
      customDueDay: editLoanCustomDueDay,
    });
  }, [
    editLoanAmount,
    editLoanProfitRate,
    editLoanInstallmentCount,
    editLoanCalcMethod,
    editLoanFirstDate,
    editLoanFrequency,
    editLoanDurationMonths,
    editLoanDueDayRule,
    editLoanCustomDueDay,
  ]);

  if (!member) {
    return (
      <div className="p-8 text-center space-y-4 rounded-3xl bg-white border border-slate-200 font-bengali">
        <p className="text-sm text-rose-600 font-bold">
          {isBn ? 'সদস্যের তথ্য খুঁজে পাওয়া যায়নি।' : 'Member record not found.'}
        </p>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
        >
          {isBn ? 'ফিরে যান' : 'Back'}
        </button>
      </div>
    );
  }

  const syncApplyFirstDate = (
    nextDisburseDate: string,
    nextFreq: RepaymentFrequency,
    nextRule: LoanDueDayRule,
    nextCustomDay: number,
    forceReset = false
  ) => {
    if (forceReset || !applyFirstDateEdited) {
      setLoanFirstDate(
        computeFirstInstallmentDateFromDisbursement({
          disbursementDate: nextDisburseDate,
          repaymentFrequency: nextFreq,
          dueDayRule: nextRule,
          customDueDay: nextCustomDay,
        })
      );
    }
  };

  const handleOpenApplyLoanModal = () => {
    const todayIso = getLocalTodayDateISO();
    if (verificationReport.latestRequestedAmount > 0) {
      setLoanAmount(verificationReport.latestRequestedAmount);
    }
    setApplyFrequency('');
    setApplyDurationMonths(0);
    setApplyDueDayRule('DISBURSEMENT_DAY');
    setApplyCustomDueDay(10);
    setLoanInstallmentCount(12);
    setApplyDisburseDate(todayIso);
    setApplyFirstDateEdited(false);
    setLoanFirstDate(
      computeFirstInstallmentDateFromDisbursement({
        disbursementDate: todayIso,
        repaymentFrequency: 'MONTHLY',
        dueDayRule: 'DISBURSEMENT_DAY',
      })
    );
    setApplyImmediateDisburse(false);
    setLoanMessage(null);
    setShowApplyLoanModal(true);
  };

  // Handle Apply Loan Submission (Admin can issue even without prior request)
  const handleApplyLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    let keepLockedForClose = false;
    try {
      setLoanMessage(null);

      if (!applyFrequency) {
        setLoanMessage({
          type: 'error',
          text: 'অনুগ্রহ করে উল্লেখ করুন লোনটি মাসিক নাকি সাপ্তাহিক কিস্তিতে হবে।',
        });
        return;
      }

      if (!applyDurationMonths || applyDurationMonths <= 0) {
        setLoanMessage({
          type: 'error',
          text: 'অনুগ্রহ করে উল্লেখ করুন লোনের মেয়াদ কত (৬ মাসে শেষ নাকি ১ বছরে শেষ)।',
        });
        return;
      }

      if (!applyDisburseDate) {
        setLoanMessage({
          type: 'error',
          text: 'অনুগ্রহ করে কত তারিখে লোন দিবেন সেই তারিখটি বসান।',
        });
        return;
      }

      const willImmediateDisburse = applyImmediateDisburse && verificationReport.canDisburseImmediately;
      if (willImmediateDisburse && !applyFundCheck.hasEnoughFunds) {
        setLoanMessage({
          type: 'error',
          text: `সমিতির ফান্ডে পর্যাপ্ত টাকা নেই! বর্তমান ফান্ড: ৳${applyFundCheck.availableFundBalance.toLocaleString()}, লোন প্রয়োজন: ৳${loanAmount.toLocaleString()} (ঘাটতি: ৳${applyFundCheck.shortfallAmount.toLocaleString()})।`,
        });
        return;
      }

      const effectiveCustomDay =
        applyFrequency === 'MONTHLY' && applyDueDayRule !== 'DISBURSEMENT_DAY'
          ? applyCustomDueDay
          : undefined;

      const effectiveFirstInstallmentDate = willImmediateDisburse
        ? computeFirstInstallmentDateFromDisbursement({
            disbursementDate: applyDisburseDate,
            repaymentFrequency: applyFrequency,
            dueDayRule: applyDueDayRule,
            customDueDay: effectiveCustomDay,
          })
        : applyComputedFirstDate;

      const applyRes = memberService.applyLoan(member.id, {
        requestedAmount: loanAmount,
        installmentCount: loanInstallmentCount,
        tenureMonths: applyDurationMonths,
        durationMonths: applyDurationMonths,
        repaymentFrequency: applyFrequency,
        dueDayRule: applyFrequency === 'MONTHLY' ? applyDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
        disbursementDate: applyDisburseDate,
        profitRatePercent: loanProfitRate,
        calculationMethod: loanCalcMethod,
        firstInstallmentDate: effectiveFirstInstallmentDate,
        purpose: loanPurpose,
        allowProposalWhenIncomplete: !applyImmediateDisburse,
        actor: 'সমিতি কর্তৃপক্ষ',
      });

      if (!applyRes.success || !applyRes.loan) {
        setLoanMessage({ type: 'error', text: applyRes.message });
        return;
      }

      if (willImmediateDisburse) {
        memberService.recordMemberConsent(
          applyRes.loan.id,
          'সমিতি কর্তৃপক্ষ (সদস্যের উপস্থিতিতে যাচাইকৃত)',
          'সদস্য আইডি, পূর্ব লেনদেন, বকেয়া ও পারফরম্যান্স যাচাই করে সরাসরি অনুমোদন ও বিতরণ সম্পন্ন করা হয়েছে।'
        );
        const disbRes = memberService.approveAndDisburseLoan(applyRes.loan.id, 'সমিতি কর্তৃপক্ষ', {
          disbursementDate: applyDisburseDate,
          disbursementMethod: applyDisburseMethod,
          repaymentFrequency: applyFrequency,
          dueDayRule: applyFrequency === 'MONTHLY' ? applyDueDayRule : 'DISBURSEMENT_DAY',
          customDueDay: effectiveCustomDay,
          notes: `সদস্য প্রোফাইল থেকে সরাসরি যাচাই ও ঋণ বিতরণ (${applyDisburseDate}, ${applyFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'}, ${formatLoanDurationLabelBn(applyDurationMonths)})`,
        });
        if (disbRes.success) {
          keepLockedForClose = true;
          if (disbRes.transaction) {
            onAddTransaction?.(disbRes.transaction);
          }
          window.setTimeout(() => {
            void cloudSyncService.flushDirtyDomainsNow();
          }, 60);
          setLoanMessage({
            type: 'success',
            text: `যাচাইকরণ শেষে ৳ ${loanAmount.toLocaleString()} (${applyFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'}, ${formatLoanDurationLabelBn(applyDurationMonths)}) ঋণ সফলভাবে বিতরণ সম্পন্ন হয়েছে! ১ম কিস্তি: ${effectiveFirstInstallmentDate}`,
          });
          refreshAll();
          setTimeout(() => {
            setShowApplyLoanModal(false);
            setApplyImmediateDisburse(false);
            setLoanMessage(null);
          }, 1200);
          return;
        } else {
          setLoanMessage({
            type: 'error',
            text: `ঋণ ফাইল #${applyRes.loan.id} তৈরি হয়েছে, তবে বিতরণ স্থগিত: ${disbRes.message}`,
          });
          refreshAll();
          return;
        }
      }

      keepLockedForClose = true;
      setLoanMessage({
        type: 'success',
        text: `ঋণ প্রস্তাবনা (${applyFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} · ${formatLoanDurationLabelBn(applyDurationMonths)} · লোন তারিখ: ${applyDisburseDate}) সফলভাবে দাখিল হয়েছে।`,
      });
      refreshAll();
      setTimeout(() => {
        setShowApplyLoanModal(false);
        setApplyImmediateDisburse(false);
        setLoanMessage(null);
      }, 1200);
    } finally {
      if (!keepLockedForClose) {
        submittingRef.current = false;
      }
    }
  };

  // Open Edit Loan Modal
  const handleOpenEditLoan = (loan: MemberLoan, initialMode: 'MANUAL' | 'FORMULA' = 'MANUAL') => {
    setEditLoanTarget(loan);
    setEditLoanMode(initialMode);
    const approved = loan.approvedAmount || loan.requestedAmount || 50000;
    const instCount = loan.installmentCount || loan.totalInstallments || 12;
    const profit = typeof loan.totalProfitAmount === 'number'
      ? loan.totalProfitAmount
      : Math.max(0, (loan.totalPayableAmount || 0) - approved);
    const payable = loan.totalPayableAmount || (approved + profit);
    const monthlyInst = loan.regularInstallmentAmount || loan.monthlyInstallmentAmount || Math.round(payable / instCount);
    const initFreq: RepaymentFrequency = loan.repaymentFrequency || 'MONTHLY';
    const initRule: LoanDueDayRule = loan.dueDayRule || 'DISBURSEMENT_DAY';

    setEditLoanAmount(approved);
    setEditLoanFrequency(initFreq);
    setEditLoanDurationMonths(loan.durationMonths || loan.tenureMonths || 12);
    setEditLoanDueDayRule(initRule);
    setEditLoanCustomDueDay(loan.customDueDay || (initRule === 'RANGE_1_TO_7' ? 7 : 10));
    setEditLoanInstallmentCount(instCount);
    setEditLoanProfitRate(loan.profitRatePercent || 10);
    setEditLoanCalcMethod(loan.calculationMethod || 'FLAT');
    setEditLoanFirstDate(loan.firstInstallmentDate || loan.nextInstallmentDueDate || getLocalTodayDateISO());
    setEditLoanPurpose(loan.purpose || '');
    setEditLoanReason('');

    // Pre-populate manual inputs
    setEditManualProfit(profit);
    setEditManualPayable(payable);
    setEditManualInstallment(monthlyInst);
  };

  const handleOpenManualLoanEdit = (loan: MemberLoan) => {
    handleOpenEditLoan(loan, 'MANUAL');
  };

  // Submit Edit Loan Proposal
  const handleEditLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLoanTarget) return;

    const effectiveCustomDay =
      editLoanFrequency === 'MONTHLY' && editLoanDueDayRule !== 'DISBURSEMENT_DAY'
        ? editLoanCustomDueDay
        : undefined;

    if (editLoanMode === 'MANUAL') {
      const res = memberService.updateLoanProposalManual(editLoanTarget.id, {
        approvedAmount: editLoanAmount,
        installmentCount: editLoanInstallmentCount,
        repaymentFrequency: editLoanFrequency,
        durationMonths: editLoanDurationMonths,
        dueDayRule: editLoanFrequency === 'MONTHLY' ? editLoanDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
        monthlyInstallmentAmount: editManualInstallment,
        totalProfitAmount: editManualProfit,
        totalPayableAmount: editManualPayable,
        firstInstallmentDate: editLoanFirstDate,
        purpose: editLoanPurpose,
        actor: 'সমিতি কর্তৃপক্ষ',
        editReason: editLoanReason || 'ম্যানুয়াল কিস্তি ও মুনাফা নির্ধারণ',
      });

      if (res.success) {
        showBanner('ঋণ প্রস্তাবনা ও কিস্তির হিসাব সফলভাবে ম্যানুয়ালি নির্ধারিত হয়েছে। নতুন শর্তের কারণে সদস্যের পুনরায় সম্মতি প্রয়োজন হবে।');
        refreshAll();
        setEditLoanTarget(null);
      } else {
        showBanner(res.message, 'error');
      }
    } else {
      const res = memberService.updateLoanProposal(editLoanTarget.id, {
        requestedAmount: editLoanAmount,
        installmentCount: editLoanInstallmentCount,
        repaymentFrequency: editLoanFrequency,
        durationMonths: editLoanDurationMonths,
        dueDayRule: editLoanFrequency === 'MONTHLY' ? editLoanDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
        profitRatePercent: editLoanProfitRate,
        calculationMethod: editLoanCalcMethod,
        firstInstallmentDate: editLoanFirstDate,
        purpose: editLoanPurpose,
        actor: 'সমিতি কর্তৃপক্ষ',
        editReason: editLoanReason,
      });

      if (res.success) {
        showBanner('ঋণ প্রস্তাবনা ও কিস্তির হিসাব সফলভাবে হালনাগাদ করা হয়েছে। শর্ত পরিবর্তনের কারণে সদস্যের পুনরায় সম্মতি প্রয়োজন হবে।');
        refreshAll();
        setEditLoanTarget(null);
      } else {
        showBanner(res.message, 'error');
      }
    }
  };

  // Record Member Consent
  const handleRecordConsent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentTargetLoan) return;

    const res = memberService.recordMemberConsent(
      consentTargetLoan.id,
      'সমিতি কর্তৃপক্ষ (সদস্যের উপস্থিতিতে)',
      consentNote
    );

    if (res.success) {
      showBanner('সদস্যের আনুষ্ঠানিক ঋণ সম্মতিপত্র সফলভাবে রেকর্ড করা হয়েছে।');
      refreshAll();
      setConsentTargetLoan(null);
    } else {
      showBanner(res.message, 'error');
    }
  };

  // Open Disburse Modal
  const handleOpenDisburseModal = (loan: MemberLoan) => {
    if (!eligibility.isEligible) {
      showBanner(
        `ঋণ বিতরণ স্থগিত: লোন একাউন্ট অসম্পূর্ণ! ${eligibility.missingReasons.join(' · ')}। অনুগ্রহ করে পূর্বে ফি বা আমানত গ্রহণ অথবা মওকুফ করুন।`,
        'error'
      );
      return;
    }
    if (loan.memberConsentStatus !== 'CONSENTED') {
      showBanner(
        'ঋণ বিতরণ স্থগিত: সদস্যের আনুষ্ঠানিক সম্মতি (Consent) এখনও রেকর্ড করা হয়নি। বিতরণের পূর্বে সদস্যের সম্মতি গ্রহণ করুন।',
        'error'
      );
      setConsentTargetLoan(loan);
      return;
    }
    const initRule: LoanDueDayRule = loan.dueDayRule || 'DISBURSEMENT_DAY';
    setDisburseTargetLoan(loan);
    setDisburseMethod('CASH');
    setDisburseRef(`DISB-${Date.now().toString().slice(-6)}`);
    setDisburseNote('সমিতি কর্তৃপক্ষ কর্তৃক চূড়ান্ত অনুমোদন ও বিতরণ');
    setDisburseDate(loan.disbursementDate || loan.plannedDisbursementDate || getLocalTodayDateISO());
    setDisburseDueDayRule(initRule);
    setDisburseCustomDueDay(loan.customDueDay || (initRule === 'RANGE_1_TO_7' ? 7 : 10));
  };

  // Submit Final Disbursement
  const handleFinalDisburseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disburseTargetLoan || submittingRef.current) return;
    submittingRef.current = true;
    try {
      if (!disburseFundCheck.hasEnoughFunds) {
        showBanner(
          `সমিতির ফান্ডে পর্যাপ্ত টাকা নেই! বর্তমান ফান্ড: ৳${disburseFundCheck.availableFundBalance.toLocaleString()}, লোন বিতরণের জন্য প্রয়োজন: ৳${disburseFundCheck.requiredAmount.toLocaleString()} (ঘাটতি: ৳${disburseFundCheck.shortfallAmount.toLocaleString()})।`,
          'error'
        );
        return;
      }

      const loanFreq: RepaymentFrequency = disburseTargetLoan.repaymentFrequency || 'MONTHLY';
      const effectiveCustomDay =
        loanFreq === 'MONTHLY' && disburseDueDayRule !== 'DISBURSEMENT_DAY'
          ? disburseCustomDueDay
          : undefined;

      const res = memberService.approveAndDisburseLoan(disburseTargetLoan.id, 'সমিতি কর্তৃপক্ষ', {
        disbursementMethod: disburseMethod,
        disbursementRef: disburseRef,
        notes: disburseNote,
        disbursementDate: disburseDate,
        repaymentFrequency: loanFreq,
        dueDayRule: loanFreq === 'MONTHLY' ? disburseDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
      });

      if (res.success) {
        if (res.transaction) {
          onAddTransaction?.(res.transaction);
        }
        window.setTimeout(() => {
          void cloudSyncService.flushDirtyDomainsNow();
        }, 60);
        showBanner(res.message);
        refreshAll();
        setDisburseTargetLoan(null);
      } else {
        showBanner(res.message, 'error');
      }
    } finally {
      submittingRef.current = false;
    }
  };

  // Handle Manual Admission Date Update
  const handleSaveAdmissionDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempAdmissionDate) return;
    setIsSavingAdmissionDate(true);
    memberService.updateMember(member.id, { admissionDate: tempAdmissionDate }, 'সমিতি কর্তৃপক্ষ');
    setIsSavingAdmissionDate(false);
    setShowEditAdmissionModal(false);
    refreshAll();
  };

  const openAccountEditModal = () => {
    if (!member) return;
    setAccountEditUserId(member.userId || `mem_${member.id.replace('BBL-', '').toLowerCase()}`);
    setAccountEditPassword('');
    setAccountEditMessage(null);
    setShowAccountEditModal(true);
  };

  const handleMemberAccountEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;

    const cleanUserId = accountEditUserId.trim().toLowerCase();
    if (!cleanUserId || cleanUserId.length < 3) {
      setAccountEditMessage({ type: 'error', text: 'ইউজার আইডি অন্তত ৩ অক্ষরের হতে হবে।' });
      return;
    }
    if (/\s/.test(cleanUserId)) {
      setAccountEditMessage({ type: 'error', text: 'ইউজার আইডিতে কোনো স্পেস (Space) থাকতে পারবে না।' });
      return;
    }

    if (!member.hasLoginAccount) {
      if (!accountEditPassword.trim() || accountEditPassword.length < 6) {
        setAccountEditMessage({ type: 'error', text: 'একাউন্ট তৈরির জন্য অন্তত ৬ অক্ষরের পাসওয়ার্ড দিন।' });
        return;
      }
    } else {
      const prevUserId = (member.userId || '').trim().toLowerCase();
      const userIdChanged = cleanUserId !== prevUserId;
      const hasPassword = accountEditPassword.trim().length > 0;
      if (!userIdChanged && !hasPassword) {
        setAccountEditMessage({ type: 'error', text: 'পরিবর্তনের জন্য নতুন ইউজার আইডি অথবা নতুন পাসওয়ার্ড দিন।' });
        return;
      }
      if (hasPassword && accountEditPassword.length < 6) {
        setAccountEditMessage({ type: 'error', text: 'নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।' });
        return;
      }
    }

    setIsSubmittingAccountEdit(true);
    setAccountEditMessage(null);
    try {
      let res;
      if (member.hasLoginAccount) {
        const prevUserId = (member.userId || '').trim().toLowerCase();
        const userIdChanged = cleanUserId !== prevUserId;
        res = await memberService.updateMemberLoginAccount(
          member.id,
          {
            userId: userIdChanged ? cleanUserId : undefined,
            newPlainPassword: accountEditPassword.trim().length > 0 ? accountEditPassword : undefined,
          },
          'সমিতি কর্তৃপক্ষ'
        );
      } else {
        res = await memberService.createMemberLoginAccount(
          member.id,
          cleanUserId,
          accountEditPassword,
          'সমিতি কর্তৃপক্ষ'
        );
      }

      if (res.success) {
        if (res.cloudSynced === false) {
          setAccountEditMessage({ type: 'error', text: res.message });
          refreshAll();
        } else {
          setAccountEditMessage({ type: 'success', text: res.message });
          refreshAll();
          showBanner(res.message);
          setTimeout(() => {
            setShowAccountEditModal(false);
            setAccountEditPassword('');
            setAccountEditMessage(null);
          }, 750);
        }
      } else {
        setAccountEditMessage({ type: 'error', text: res.message });
      }
    } catch {
      setAccountEditMessage({ type: 'error', text: 'সার্ভার ত্রুটি, পুনরায় চেষ্টা করুন।' });
    } finally {
      setIsSubmittingAccountEdit(false);
    }
  };

  // Handle Manual Loan Disbursement Date Update for existing loans
  const handleSaveLoanDisburseDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDisburseTargetLoan || !tempLoanDisburseDate) return;
    setIsSavingLoanDisburseDate(true);
    const freq: RepaymentFrequency = editDisburseTargetLoan.repaymentFrequency || 'MONTHLY';
    const effectiveCustomDay =
      freq === 'MONTHLY' && tempLoanDueDayRule !== 'DISBURSEMENT_DAY'
        ? tempLoanCustomDueDay
        : undefined;
    memberService.updateLoanDisbursementDate(
      editDisburseTargetLoan.id,
      tempLoanDisburseDate,
      'সমিতি কর্তৃপক্ষ',
      {
        repaymentFrequency: freq,
        dueDayRule: freq === 'MONTHLY' ? tempLoanDueDayRule : 'DISBURSEMENT_DAY',
        customDueDay: effectiveCustomDay,
      }
    );
    setIsSavingLoanDisburseDate(false);
    setEditDisburseTargetLoan(null);
    refreshAll();
  };

  // Handle Fee Waiver Submit
  const handleWaiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!showWaiveModal || !waiveReason.trim()) return;

    memberService.waiveFeeRequirement(member.id, showWaiveModal.feeType, 'সমিতি কর্তৃপক্ষ', waiveReason);
    refreshAll();
    setShowWaiveModal(null);
    setWaiveReason('');
  };

  // Handle Member Deletion
  const handleDeleteMember = () => {
    const res = memberService.deleteMember(member.id, 'সমিতি কর্তৃপক্ষ');
    if (res.canDelete) {
      showBanner(res.message);
      onBack();
    } else {
      setDeleteBlockReason(res.blockedReason || res.message);
    }
  };

  // Handle Deactivate / Archive / Activate
  const handleStatusChange = (newStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') => {
    if (newStatus === 'INACTIVE') {
      memberService.deactivateMember(member.id, 'সমিতি কর্তৃপক্ষ');
    } else if (newStatus === 'ARCHIVED') {
      memberService.archiveMember(member.id, 'সমিতি কর্তৃপক্ষ');
    } else {
      memberService.reactivateMember(member.id, 'সমিতি কর্তৃপক্ষ');
    }
    refreshAll();
  };

  // Handle Edit Member
  const handleEditMemberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    memberService.updateMember(
      member.id,
      {
        ...editForm,
        linkedGoogleEmail: editForm.linkedGoogleEmail.trim().toLowerCase() || '',
      },
      'সমিতি কর্তৃপক্ষ'
    );
    refreshAll();
    setShowEditMemberModal(false);
  };

  // Handle Doc Upload Submit
  const handleDocUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docDataUrl) {
      showUploadToast('ডকুমেন্টের শিরোনাম এবং বৈধ ফাইল নির্বাচন করুন।', 'error');
      return;
    }

    const res = memberService.addMemberDocument(
      member.id,
      {
        type: docType || 'OTHER',
        category: uploadCategory,
        title: docTitle.trim(),
        fileUrl: docDataUrl,
        uploadedBy: 'সমিতি কর্তৃপক্ষ',
      },
      'সমিতি কর্তৃপক্ষ'
    );

    if (res.success) {
      refreshAll();
      setShowUploadDocModal(false);
      setDocTitle('');
      setDocDataUrl('');
      setDocType('OTHER');
      showUploadToast(res.message || 'ডকুমেন্ট সফলভাবে সংরক্ষিত হয়েছে!');
    } else {
      showUploadToast(res.message || 'ডকুমেন্ট আপলোড করা যায়নি।', 'error');
    }
  };

  // Document Categorization (standard + custom extra uploaded documents)
  const STANDARD_DOC_TYPES = new Set([
    'MEMBER_PHOTO',
    'MEMBER_AGREEMENT',
    'MEMBER_NID_FRONT',
    'MEMBER_NID_BACK',
    'NOMINEE_PHOTO',
    'NOMINEE_NID_FRONT',
    'NOMINEE_NID_BACK',
    'GUARANTOR_PHOTO',
    'GUARANTOR_NID_FRONT',
    'GUARANTOR_NID_BACK',
  ]);
  const extraUploadedDocs = (member.documents || []).filter(
    (d) => d && Boolean(d.fileUrl) && (!STANDARD_DOC_TYPES.has(d.type) || !d.id?.startsWith('DOC-AUTO-'))
  );

  return (
    <div className="space-y-6 font-bengali">
      {actionBanner && (
        <div
          className={`fixed bottom-6 right-6 z-[70] max-w-md px-4 py-3 rounded-2xl shadow-2xl border text-xs font-bold flex items-center gap-2.5 ${
            actionBanner.type === 'error'
              ? 'bg-rose-900 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* Top Header & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isBn ? 'সদস্য তালিকায় ফিরে যান' : 'Back to Member List'}</span>
        </button>

        {/* Admin Controls on Member Record */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setEditForm({
                fullNameBn: member.fullNameBn || '',
                fullNameEn: member.fullNameEn || '',
                mobileNumber: member.mobileNumber || '',
                secondaryMobile: member.secondaryMobile || '',
                email: member.email || '',
                linkedGoogleEmail: member.linkedGoogleEmail || '',
                nidNumber: member.nidNumber || '',
                fatherOrHusbandName: member.fatherOrHusbandName || '',
                motherName: member.motherName || '',
                occupation: member.occupation || '',
                gender: member.gender || '',
                maritalStatus: member.maritalStatus || '',
                bloodGroup: member.bloodGroup || '',
                monthlyIncome: member.monthlyIncome || 0,
                familyMembersCount: member.familyMembersCount || 0,
                address: member.address || '',
                presentAddress: member.presentAddress || '',
                permanentAddress: member.permanentAddress || '',
                payoutAccountType: (member.payoutAccountType || 'CASH') as PaymentMethod,
                payoutAccountNumber: member.payoutAccountNumber || '',
                bankName: member.bankName || '',
                bankBranch: member.bankBranch || '',
                adminNotes: member.adminNotes || '',
              });
              setShowEditMemberModal(true);
            }}
            className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>{isBn ? 'তথ্য ও ব্যাংক প্রোফাইল সম্পাদনা' : 'Edit Bank Profile'}</span>
          </button>

          {member.status === 'ACTIVE' ? (
            <button
              onClick={() => handleStatusChange('INACTIVE')}
              className="px-3 py-1.5 rounded-xl border border-amber-300 hover:bg-amber-50 text-amber-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <UserX className="w-3.5 h-3.5 text-amber-600" />
              <span>{isBn ? 'নিষ্ক্রিয় করুন' : 'Deactivate'}</span>
            </button>
          ) : (
            <button
              onClick={() => handleStatusChange('ACTIVE')}
              className="px-3 py-1.5 rounded-xl border border-emerald-300 hover:bg-emerald-50 text-emerald-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isBn ? 'পুনরায় সক্রিয়' : 'Reactivate'}</span>
            </button>
          )}

          {member.status !== 'ARCHIVED' && (
            <button
              onClick={() => handleStatusChange('ARCHIVED')}
              className="px-3 py-1.5 rounded-xl border border-purple-300 hover:bg-purple-50 text-purple-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5 text-purple-600" />
              <span>{isBn ? 'আর্কাইভ করুন' : 'Archive'}</span>
            </button>
          )}

          <button
            onClick={() => {
              setShowDeleteModal(true);
              setDeleteBlockReason(null);
            }}
            className="px-3 py-1.5 rounded-xl border border-rose-300 hover:bg-rose-50 text-rose-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
            <span>{isBn ? 'সদস্য ডিলিট' : 'Delete Member'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFullReportModal(true)}
            className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="সদস্যের সম্পূর্ণ হিসাব, সঞ্চয়, ঋণ ও সকল রশিদের পূর্ণাঙ্গ রিপোর্ট দেখুন ও প্রিন্ট করুন"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-300" />
            <span>{isBn ? 'পূর্ণাঙ্গ সদস্য রিপোর্ট' : 'Full Report'}</span>
          </button>

          <button
            onClick={() => {
              setPayDate(getLocalTodayDateISO());
              setPayRef('');
              setShowAdminPaymentModal(true);
            }}
            className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? 'পেমেন্ট এন্ট্রি' : 'Log Payment'}</span>
          </button>
        </div>
      </div>

      {/* Premium Banking Header Profile Card */}
      <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          {/* Member Identity Details */}
          <div className="flex items-start gap-4 sm:gap-5">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center font-extrabold text-slate-600 text-2xl border-2 border-slate-200 shadow-inner">
              {member.photoUrl ? (
                <img src={member.photoUrl} alt={member.fullNameBn} className="w-full h-full object-cover" />
              ) : (
                <span>{member.fullNameBn.slice(0, 1)}</span>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display">
                  {member.fullNameBn}
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold font-mono ${
                    member.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : member.status === 'ARCHIVED'
                      ? 'bg-purple-100 text-purple-800 border border-purple-300'
                      : 'bg-slate-100 text-slate-700 border border-slate-300'
                  }`}
                >
                  {member.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
                <span>{member.fullNameEn} ·</span>
                <span className="inline-flex items-center gap-1 bg-blue-50/80 px-2 py-0.5 rounded-lg border border-blue-200/80">
                  <strong className="font-bold text-blue-700">{member.id}</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setNewMemberIdInput(member.id);
                      setMemberIdChangeReason('');
                      setMemberIdEditError(null);
                      setShowEditMemberIdModal(true);
                    }}
                    className="p-0.5 rounded text-blue-700 hover:text-blue-900 hover:bg-blue-100 cursor-pointer transition-colors"
                    title="সদস্য আইডি (Member ID) পরিবর্তন করুন"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <strong className="font-mono">{member.mobileNumber}</strong>
                </span>
                <span className="flex items-center gap-1.5 bg-blue-50/60 px-2 py-0.5 rounded-lg border border-blue-200/60">
                  <Calendar className="w-3.5 h-3.5 text-blue-700" />
                  <span>
                    {isBn ? 'ভর্তির তারিখ:' : 'Joined:'}{' '}
                    <strong className="font-mono text-slate-900">{member.admissionDate}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTempAdmissionDate(member.admissionDate);
                      setShowEditAdmissionModal(true);
                    }}
                    className="p-1 rounded text-blue-700 hover:text-blue-900 hover:bg-blue-100 cursor-pointer transition-colors"
                    title="ভর্তির তারিখ ম্যানুয়ালি পরিবর্তন করুন"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </span>
                <span className="flex items-center gap-1.5 bg-emerald-50/70 px-2 py-0.5 rounded-lg border border-emerald-200/70">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {isBn ? 'ইউজার আইডি:' : 'User ID:'}{' '}
                    <strong className="font-mono text-emerald-800">
                      {member.userId || (isBn ? 'তৈরি করা হয়নি' : 'None')}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={openAccountEditModal}
                    className="p-1 rounded text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 cursor-pointer transition-colors"
                    title={member.hasLoginAccount ? 'ইউজার আইডি ও পাসওয়ার্ড পরিবর্তন করুন' : 'লগইন একাউন্ট তৈরি করুন'}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </span>
              </div>
            </div>
          </div>

          {/* Key Financial Snapshot Pill — 4 Core Account Totals */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center">
            <div>
              <span className="text-xs text-slate-500 font-bold block">
                {isBn ? 'এ পর্যন্ত কিস্তি জমা' : 'Installments Paid'}
              </span>
              <span className="text-sm sm:text-base font-extrabold font-mono text-emerald-800 mt-0.5 block tabular-nums">
                {formatCurrency(memberTotals.totalInstallmentsPaid, lang)}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {memberTotals.totalInstallmentsCount > 0
                  ? `${toBnNumber(memberTotals.paidInstallmentsCount)}/${toBnNumber(memberTotals.totalInstallmentsCount)} কিস্তি`
                  : `ঋণ: ${formatCurrency(member.totalLoanDisbursedAmount, lang)}`}
              </span>
            </div>
            <div className="sm:border-l border-slate-200 sm:pl-2">
              <span className="text-xs text-slate-500 font-bold block">
                {isBn ? 'এখনো মোট বাকি (ঋণ)' : 'Remaining Due'}
              </span>
              <span className="text-sm sm:text-base font-extrabold font-mono text-amber-900 mt-0.5 block tabular-nums">
                {formatCurrency(memberTotals.remainingLoanTotal, lang)}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                আসল: {formatCurrency(memberTotals.remainingLoanPrincipal, lang)}
              </span>
            </div>
            <div className="sm:border-l border-slate-200 sm:pl-2">
              <span className="text-xs text-slate-500 font-bold block">
                {isBn ? 'এ পর্যন্ত সঞ্চয় জমা' : 'Total Savings In'}
              </span>
              <span className="text-sm sm:text-base font-extrabold font-mono text-blue-900 mt-0.5 block tabular-nums">
                {formatCurrency(memberTotals.totalSavingsDeposits, lang)}
              </span>
              <span className="text-[11px] font-mono text-emerald-700 font-bold">
                স্থিতি: {formatCurrency(memberTotals.currentSavingsBalance, lang)}
              </span>
            </div>
            <div className="sm:border-l border-slate-200 sm:pl-2">
              <span className="text-xs text-slate-500 font-bold block">
                {isBn ? 'এ পর্যন্ত সঞ্চয় উত্তোলন' : 'Savings Withdrawn'}
              </span>
              <span className="text-sm sm:text-base font-extrabold font-mono text-rose-700 mt-0.5 block tabular-nums">
                {formatCurrency(memberTotals.totalSavingsWithdrawals, lang)}
              </span>
              <span className="text-[11px] text-slate-500">সঞ্চয়ে রশিদ প্রযোজ্য নয়</span>
            </div>
          </div>
        </div>

        {/* BANK-STYLE 360° CUSTOMER EXECUTIVE DASHBOARD STRIP */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 pt-1">
          {/* Card 1: Requested Loan & Quick Issue CTA (Works even if customer did not ask for loan) */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50/70 border border-blue-200/90 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-blue-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>গ্রাহকের চাহিদাকৃত লোন</span>
                </span>
                {verificationReport.pendingLoanRequests.length > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]">
                    পোর্টাল রিকোয়েস্ট
                  </span>
                )}
              </div>
              <div className="text-xl font-extrabold font-mono text-blue-900 tabular-nums">
                {verificationReport.latestRequestedAmount > 0
                  ? formatCurrency(verificationReport.latestRequestedAmount, lang)
                  : 'লোন চাওয়া হয়নি'}
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                {verificationReport.latestRequestedAmount > 0
                  ? 'নিবন্ধন বা পোর্টাল আবেদনে চাহিদাকৃত পরিমাণ। যাচাই করে অনুমোদন দিন।'
                  : 'প্রোফাইল তৈরি পরবর্তীতে অফিস চাইলে এখান থেকেই যাচাই করে নতুন লোন দিতে পারবেন।'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenApplyLoanModal}
              className="w-full py-2 px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>+ আইডি যাচাই ও লোন দিন</span>
            </button>
          </div>

          {/* Card 2: Savings Deposited vs Due Breakdown */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/70 border border-emerald-200/90 flex flex-col justify-between gap-2.5 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                  <PiggyBank className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>সঞ্চয় জমা ও বাকি হিসাব</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('SAVINGS')}
                  className="text-[11px] font-bold text-emerald-800 underline cursor-pointer"
                >
                  খতিয়ান
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2 rounded-xl bg-white/90 border border-emerald-200/80">
                  <span className="text-[10px] text-slate-500 block font-bold">মোট সঞ্চয় দিয়েছে</span>
                  <span className="font-mono font-extrabold text-emerald-900 text-sm">
                    {formatCurrency(memberTotals.totalSavingsDeposits, lang)}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white/90 border border-emerald-200/80">
                  <span className="text-[10px] text-slate-500 block font-bold">প্রাথমিক সঞ্চয় বাকি</span>
                  <span className={`font-mono font-extrabold text-sm ${verificationReport.initialSavingsDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {verificationReport.initialSavingsDue > 0
                      ? formatCurrency(verificationReport.initialSavingsDue, lang)
                      : '৳ ০ (সম্পূর্ণ)'}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-700 pt-0.5">
                <span>ভর্তি ও ইনস্যুরেন্স বাকি:</span>
                <strong className={`font-mono ${verificationReport.admissionDue + verificationReport.insuranceDue > 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                  {verificationReport.admissionDue + verificationReport.insuranceDue > 0
                    ? formatCurrency(verificationReport.admissionDue + verificationReport.insuranceDue, lang)
                    : 'পরিশোধিত'}
                </strong>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-emerald-200/80 text-[11px]">
              <span className="text-emerald-900 font-bold">চলমান সঞ্চয় স্থিতি:</span>
              <span className="font-mono font-extrabold text-emerald-950 text-xs">
                {formatCurrency(memberTotals.currentSavingsBalance, lang)}
              </span>
            </div>
          </div>

          {/* Card 3: Past Loan History & Credit Performance */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-col justify-between gap-2.5 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span>লোন ইতিহাস ও পারফরম্যান্স</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-lg font-mono font-bold text-[10px] border ${
                    verificationReport.performanceGrade === 'RISKY'
                      ? 'bg-rose-100 text-rose-900 border-rose-300'
                      : verificationReport.performanceGrade === 'FAIR'
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                  }`}
                >
                  {toBnNumber(verificationReport.creditScore)}/১০০
                </span>
              </div>
              <div className="text-xs font-extrabold text-slate-900">
                {verificationReport.isNewBorrower
                  ? 'নতুন ঋণ গ্রহীতা (কোনো পূর্ব লোন নেই)'
                  : `পুরাতন গ্রাহক · ${toBnNumber(verificationReport.previousLoansCount)}টি লোন (${toBnNumber(verificationReport.completedLoansCount)}টি শেষ)`}
              </div>
              <div className="space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>কিস্তি পরিশোধ হার:</span>
                  <strong className="font-mono text-slate-900">{toBnNumber(verificationReport.onTimeRepaymentPercent)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span>মেয়াদোত্তীর্ণ / ওভারডিউ:</span>
                  <strong className={`font-mono ${verificationReport.overdueInstallmentsCount > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {toBnNumber(verificationReport.overdueInstallmentsCount)}টি কিস্তি
                  </strong>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px]">
              <span className="text-slate-600 font-bold">নেট অবস্থান (সঞ্চয়-বকেয়া):</span>
              <span className={`font-mono font-extrabold ${verificationReport.netFinancialPosition >= 0 ? 'text-emerald-800' : 'text-amber-800'}`}>
                {formatCurrency(verificationReport.netFinancialPosition, lang)}
              </span>
            </div>
          </div>

          {/* Card 4: Bank KYC, Payout & Account Health */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-col justify-between gap-2.5 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-purple-700 shrink-0" />
                  <span>ব্যাংকিং KYC ও অ্যাকাউন্ট</span>
                </span>
                <span className="font-mono font-extrabold text-blue-700">
                  {toBnNumber(verificationReport.kycCompletionPercent)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    verificationReport.kycCompletionPercent >= 80
                      ? 'bg-emerald-600'
                      : verificationReport.kycCompletionPercent >= 50
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${verificationReport.kycCompletionPercent}%` }}
                />
              </div>
              <div className="space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>পে-আউট মাধ্যম:</span>
                  <strong className="font-mono text-slate-800">
                    {member.payoutAccountType || 'CASH'} {member.payoutAccountNumber ? `· ${member.payoutAccountNumber}` : ''}
                  </strong>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span>পোর্টাল একাউন্ট:</span>
                  <button
                    type="button"
                    onClick={openAccountEditModal}
                    className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
                    title={
                      member.hasLoginAccount && !member.portalUid
                        ? 'অন্য মোবাইলে লগইনের জন্য সিঙ্ক বাকি — ক্লিক করে পাসওয়ার্ড সেভ করুন'
                        : 'ইউজার আইডি বা পাসওয়ার্ড পরিবর্তন করুন'
                    }
                  >
                    <strong
                      className={
                        !member.hasLoginAccount
                          ? 'text-amber-700'
                          : member.portalUid
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }
                    >
                      {!member.hasLoginAccount
                        ? 'তৈরি হয়নি (+ তৈরি)'
                        : member.portalUid
                        ? `সক্রিয় ও সিঙ্কড (${member.userId})`
                        : `সিঙ্ক বাকি (${member.userId})`}
                    </strong>
                    <Edit3 className="w-3 h-3 text-slate-500" />
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                memberService.verifyMemberKyc(member.id, !member.kycVerified, 'সমিতি কর্তৃপক্ষ');
                refreshAll();
              }}
              className={`w-full py-1.5 px-3 rounded-xl border font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                member.kycVerified
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-900 hover:bg-emerald-200'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{member.kycVerified ? 'KYC যাচাইকৃত ✓ (পরিবর্তন)' : 'KYC যাচাইকৃত হিসেবে অনুমোদন দিন'}</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-200 pt-4 scrollbar-none">
          {[
            { id: 'LOANS', labelBn: 'লোন ব্যবস্থাপনা ও যাচাই', labelEn: 'Loan Approval' },
            { id: 'ADMISSION', labelBn: 'ভর্তি ফি ও প্রাথমিক আমানত', labelEn: 'Admission & Fees' },
            { id: 'DOCS', labelBn: 'নথিপত্র ও ডকুমেন্টস', labelEn: 'Documents' },
            { id: 'PERSONAL', labelBn: 'ব্যাংকিং প্রোফাইল ও তথ্য', labelEn: 'Banking Profile' },
            { id: 'SAVINGS', labelBn: 'সঞ্চয়, লেজার ও রশিদ এডিট', labelEn: 'Savings & Receipts' },
            { id: 'NOMINEE', labelBn: 'নমিনী ও জামিনদার', labelEn: 'Nominee & Guarantor' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {isBn ? tab.labelBn : tab.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: LOAN MANAGEMENT & DIRECT APPROVAL FROM PROFILE */}
      {activeTab === 'LOANS' && (
        <div className="space-y-6">
          {/* Loan Eligibility & Readiness Banner */}
          <div
            className={`p-5 sm:p-6 rounded-3xl border ${
              eligibility.isEligible
                ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
                : 'bg-amber-50/80 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                {eligibility.isEligible ? (
                  <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 leading-snug">
                      {eligibility.isEligible
                        ? 'লোন বিতরণ স্থিতি: অ্যাকাউন্ট সম্পূর্ণ ও প্রস্তুত'
                        : 'লোন বিতরণ স্থিতি: অ্যাকাউন্ট অসম্পূর্ণ — লোন সক্রিয়করণ স্থগিত'}
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                        eligibility.isEligible
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-amber-100 text-amber-800 border border-amber-300'
                      }`}
                    >
                      {eligibility.isEligible ? 'READY TO DISBURSE' : 'DISBURSEMENT LOCKED'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    {eligibility.isEligible
                      ? 'ভর্তি ফি, ইনস্যুরেন্স ফান্ড, প্রাথমিক সঞ্চয় এবং নমিনী ও জামিনদারের সকল তথ্য যাচাইকরণ সফল হয়েছে। এই সদস্যের লোন ফাইলটি চূড়ান্ত অনুমোদন ও বিতরণের জন্য প্রস্তুত।'
                      : 'সমিতির নিয়ম অনুযায়ী ভর্তি ফি, ইনস্যুরেন্স ফান্ড, প্রাথমিক সঞ্চয় এবং নমিনী ও জামিনদার ছাড়া লোন বিতরণ করা নিষিদ্ধ। ভর্তির সময় নমিনী বা জামিনদার না থাকলেও পরবর্তীতে যোগ করা যাবে; তবে তথ্য সম্পন্ন না হওয়া পর্যন্ত লোন সক্রিয় বা বিতরণ হবে না।'}
                  </p>

                  {!eligibility.isEligible && eligibility.missingReasons.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-white/70 border border-amber-200/90 text-xs text-amber-900 font-semibold space-y-1">
                      <span className="block text-xs font-bold text-amber-800">অসম্পূর্ণ খাতের বর্তমান অবস্থা:</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                        {eligibility.missingReasons.map((reason, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0"></span>
                            <span>{reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mobile-Friendly Status Overview Grid (No manual buttons) */}
                  <div className="pt-1.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
                    {/* 1. Admission Fee */}
                    <div className="p-2.5 rounded-xl bg-white/90 border border-slate-200/80 shadow-2xs space-y-1">
                      <span className="text-xs text-slate-500 font-bold block">১. ভর্তি ফি</span>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-mono font-bold text-slate-900 text-xs truncate">
                          ৳{member.admissionFeePaid}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-xs font-bold shrink-0 ${
                          member.admissionFeePaid >= member.admissionFeeRequired
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}>
                          {member.admissionFeePaid >= member.admissionFeeRequired ? 'পরিশোধিত' : 'বকেয়া'}
                        </span>
                      </div>
                    </div>

                    {/* 2. Insurance Fund */}
                    <div className="p-2.5 rounded-xl bg-white/90 border border-slate-200/80 shadow-2xs space-y-1">
                      <span className="text-xs text-slate-500 font-bold block">২. ইনস্যুরেন্স ফান্ড</span>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-mono font-bold text-slate-900 text-xs truncate">
                          ৳{member.insuranceFeePaid}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-xs font-bold shrink-0 ${
                          member.insuranceFeePaid >= member.insuranceFeeRequired
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}>
                          {member.insuranceFeePaid >= member.insuranceFeeRequired ? 'পরিশোধিত' : 'বকেয়া'}
                        </span>
                      </div>
                    </div>

                    {/* 3. Initial Savings */}
                    <div className="p-2.5 rounded-xl bg-white/90 border border-slate-200/80 shadow-2xs space-y-1">
                      <span className="text-xs text-slate-500 font-bold block">৩. প্রাথমিক সঞ্চয়</span>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-mono font-bold text-slate-900 text-xs truncate">
                          ৳{member.initialSavingsPaid}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-xs font-bold shrink-0 ${
                          member.initialSavingsPaid >= member.initialSavingsRequired
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}>
                          {member.initialSavingsPaid >= member.initialSavingsRequired ? 'পরিশোধিত' : 'বকেয়া'}
                        </span>
                      </div>
                    </div>

                    {/* 4. Nominee Status */}
                    <div className={`p-2.5 rounded-xl border shadow-2xs space-y-1 ${
                      member.nominee?.name
                        ? 'bg-purple-50/70 border-purple-200 text-purple-950'
                        : 'bg-rose-50/70 border-rose-200 text-rose-950'
                    }`}>
                      <span className="text-xs text-slate-500 font-bold block">৪. নমিনী বিবরণ</span>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-bold text-xs truncate max-w-[85px]" title={member.nominee?.name || 'নেই'}>
                          {member.nominee?.name ? member.nominee.name : 'যুক্ত নেই'}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-xs font-bold shrink-0 ${
                          member.nominee?.name
                            ? 'bg-purple-100 text-purple-800 border border-purple-300'
                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                        }`}>
                          {member.nominee?.name ? 'সংযুক্ত' : 'অনুপস্থিত'}
                        </span>
                      </div>
                    </div>

                    {/* 5. Guarantor Status */}
                    <div className={`p-2.5 rounded-xl border shadow-2xs space-y-1 col-span-2 sm:col-span-1 ${
                      member.guarantor?.name
                        ? 'bg-teal-50/70 border-teal-200 text-teal-950'
                        : 'bg-rose-50/70 border-rose-200 text-rose-950'
                    }`}>
                      <span className="text-xs text-slate-500 font-bold block">৫. জামিনদার বিবরণ</span>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-bold text-xs truncate max-w-[85px]" title={member.guarantor?.name || 'নেই'}>
                          {member.guarantor?.name ? member.guarantor.name : 'যুক্ত নেই'}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-xs font-bold shrink-0 ${
                          member.guarantor?.name
                            ? 'bg-teal-100 text-teal-800 border border-teal-300'
                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                        }`}>
                          {member.guarantor?.name ? 'সংযুক্ত' : 'অনুপস্থিত'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean Single Action on Mobile/Desktop */}
              <div className="shrink-0 flex items-stretch sm:items-center justify-end pt-2 lg:pt-0">
                <button
                  type="button"
                  onClick={handleOpenApplyLoanModal}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shadow-sm cursor-pointer text-center flex items-center justify-center gap-1.5 transition-colors"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>+ নতুন লোন আবেদন / অনুমোদন</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Loans & Pending Applications */}
          {loans.length === 0 ? (
            <div className="p-8 rounded-3xl bg-white border border-slate-200/90 shadow-2xs text-center space-y-3">
              <CreditCard className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">এই সদস্যের কোনো লোন ফাইল নেই</h4>
              <p className="text-xs text-slate-500">
                উপরের বাটনে ক্লিক করে নতুন লোন আবেদন দাখিল বা অনুমোদন করতে পারেন।
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {loans.map((loan) => {
                const isFractional = loan.installmentCount ? loan.installmentCount % 1 !== 0 : false;
                const isConsented = loan.memberConsentStatus === 'CONSENTED';
                const canDisburse = (loan.loanStatus === 'SUBMITTED' || loan.loanStatus === 'PENDING_APPROVAL');

                return (
                  <div key={loan.id} className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
                    {/* Loan Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                          {loan.id}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900">{loan.purpose}</h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canDisburse && (
                          <button
                            type="button"
                            onClick={() => handleOpenManualLoanEdit(loan)}
                            className="px-2.5 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-300 text-blue-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                            title="কিস্তি ও মুনাফার টাকা সরাসরি ম্যানুয়ালি বসান"
                          >
                            <Sliders className="w-3.5 h-3.5 text-blue-600" />
                            <span>ম্যানুয়ালি কিস্তি ও মুনাফা বসান</span>
                          </button>
                        )}

                        {/* Consent Badge */}
                        {isConsented ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-100 text-teal-800 border border-teal-300 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                            <span>সম্মতি প্রাপ্ত</span>
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            <span>সম্মতি অপেক্ষমান</span>
                          </span>
                        )}

                        {/* Loan Status Badge */}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold font-mono ${
                            loan.loanStatus === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : loan.loanStatus === 'COMPLETED'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}
                        >
                          {loan.loanStatus}
                        </span>
                      </div>
                    </div>

                    {/* Nominee & Guarantor Verification Bar for Loan Activation */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                          <span className="font-bold text-xs text-slate-800">
                            লোন অ্যাক্টিভ ও বিতরণ শর্ত: নমিনী ও জামিনদার বিবরণ যাচাই
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          ভর্তির সময় না দিলেও পরবর্তীতে প্রোফাইল থেকে ম্যানুয়ালি বসানো যায়; তবে তথ্য না থাকলে লোন অ্যাক্টিভ হবে না।
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                        {/* Nominee Check Card */}
                        <div
                          className={`p-2.5 rounded-xl border flex items-center justify-between transition-colors ${
                            member.nominee?.name
                              ? 'bg-purple-50/70 border-purple-200 text-purple-950'
                              : 'bg-rose-50/80 border-rose-300 text-rose-950'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-purple-700" />
                              <span className="text-xs font-bold text-slate-700">নমিনী বিবরণ:</span>
                              {member.nominee?.name ? (
                                <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-300">
                                  যুক্ত আছে
                                </span>
                              ) : (
                                <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                                  যুক্ত নেই (লোন স্থগিত)
                                </span>
                              )}
                            </div>
                            {member.nominee?.name ? (
                              <div className="font-bold text-xs pl-5">
                                <span>{member.nominee.name}</span>
                                <span className="text-slate-600 font-normal ml-1">({member.nominee.relation})</span>
                                <span className="text-slate-600 font-mono text-xs ml-1.5">· {member.nominee.mobile}</span>
                              </div>
                            ) : (
                              <p className="text-xs text-rose-700 font-semibold pl-5">
                                নমিনী বিবরণ খালি রয়েছে। লোন অ্যাক্টিভ করতে এখনই বসান।
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={openNomineeModal}
                            className={`px-2.5 py-1 rounded-lg font-bold text-xs cursor-pointer shadow-2xs transition-colors shrink-0 ml-2 ${
                              member.nominee?.name
                                ? 'bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300'
                                : 'bg-rose-600 hover:bg-rose-700 text-white'
                            }`}
                          >
                            {member.nominee?.name ? 'সম্পাদনা' : '+ নমিনী বিবরণ বসান'}
                          </button>
                        </div>

                        {/* Guarantor Check Card */}
                        <div
                          className={`p-2.5 rounded-xl border flex items-center justify-between transition-colors ${
                            member.guarantor?.name
                              ? 'bg-teal-50/70 border-teal-200 text-teal-950'
                              : 'bg-rose-50/80 border-rose-300 text-rose-950'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                              <span className="text-xs font-bold text-slate-700">জামিনদার বিবরণ:</span>
                              {member.guarantor?.name ? (
                                <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-300">
                                  যুক্ত আছে
                                </span>
                              ) : (
                                <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                                  যুক্ত নেই (লোন স্থগিত)
                                </span>
                              )}
                            </div>
                            {member.guarantor?.name ? (
                              <div className="font-bold text-xs pl-5">
                                <span>{member.guarantor.name}</span>
                                <span className="text-slate-600 font-normal ml-1">({member.guarantor.relation})</span>
                                <span className="text-slate-600 font-mono text-xs ml-1.5">· {member.guarantor.mobile}</span>
                              </div>
                            ) : (
                              <p className="text-xs text-rose-700 font-semibold pl-5">
                                জামিনদার বিবরণ খালি রয়েছে। লোন অ্যাক্টিভ করতে এখনই বসান।
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={openGuarantorModal}
                            className={`px-2.5 py-1 rounded-lg font-bold text-xs cursor-pointer shadow-2xs transition-colors shrink-0 ml-2 ${
                              member.guarantor?.name
                                ? 'bg-teal-100 hover:bg-teal-200 text-teal-900 border border-teal-300'
                                : 'bg-rose-600 hover:bg-rose-700 text-white'
                            }`}
                          >
                            {member.guarantor?.name ? 'সম্পাদনা' : '+ জামিনদার বিবরণ বসান'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Loan Key Metrics Grid (6 Cards) */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-0.5">
                        <span className="text-slate-500 block">অনুমোদিত মূলধন:</span>
                        <span className="font-mono font-bold text-blue-900 text-sm">
                          {formatCurrency(loan.approvedAmount, lang)}
                        </span>
                      </div>

                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 block">মোট মুনাফা:</span>
                          {canDisburse && (
                            <button
                              type="button"
                              onClick={() => handleOpenManualLoanEdit(loan)}
                              className="text-xs text-blue-700 hover:text-blue-900 font-bold underline cursor-pointer"
                              title="মুনাফা ম্যানুয়ালি বসান"
                            >
                              ম্যানুয়াল
                            </button>
                          )}
                        </div>
                        <span className="font-mono font-bold text-emerald-700 text-sm">
                          + {formatCurrency(loan.totalProfitAmount || Math.max(0, loan.totalPayableAmount - loan.approvedAmount), lang)}
                        </span>
                      </div>

                      <div className="p-3 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-0.5">
                        <span className="text-blue-900 block font-bold">মোট পরিশোধযোগ্য:</span>
                        <span className="font-mono font-extrabold text-blue-950 text-sm">
                          {formatCurrency(loan.totalPayableAmount, lang)}
                        </span>
                      </div>

                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-0.5">
                        <span className="text-slate-500 block">কিস্তি ও মেয়াদ:</span>
                        <span className="font-bold text-slate-800 text-sm block">
                          {toBnNumber(loan.installmentCount || loan.totalInstallments)} কিস্তি (
                          {loan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'})
                        </span>
                        <span className="text-xs text-indigo-700 block font-semibold">
                          {formatLoanDurationLabelBn(loan.durationMonths || loan.tenureMonths)}
                        </span>
                        {isFractional && (
                          <span className="text-xs text-amber-700 block font-semibold">
                            (পূর্ণ ও শেষ অর্ধেক কিস্তি)
                          </span>
                        )}
                      </div>

                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 block">
                            {loan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি:' : 'মাসিক কিস্তি:'}
                          </span>
                          {canDisburse && (
                            <button
                              type="button"
                              onClick={() => handleOpenManualLoanEdit(loan)}
                              className="text-xs text-blue-700 hover:text-blue-900 font-bold underline cursor-pointer"
                              title="কিস্তির টাকা ম্যানুয়ালি বসান"
                            >
                              ম্যানুয়াল
                            </button>
                          )}
                        </div>
                        <span className="font-mono font-bold text-emerald-800 text-sm">
                          {formatCurrency(loan.regularInstallmentAmount || loan.monthlyInstallmentAmount, lang)}
                        </span>
                        <span className="text-[11px] text-slate-500 block">
                          {loan.dueWindowLabel ||
                            getDueWindowLabelBn({
                              repaymentFrequency: loan.repaymentFrequency,
                              dueDayRule: loan.dueDayRule,
                              customDueDay: loan.customDueDay,
                              disbursementDate: loan.disbursementDate || loan.plannedDisbursementDate,
                              firstInstallmentDate: loan.firstInstallmentDate,
                            })}
                        </span>
                      </div>
                    </div>

                    {/* Progress / Status Bar */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-slate-50/80 p-3 rounded-2xl border border-slate-200 font-mono">
                      <div>
                        <span className="text-slate-500 text-xs block">বিতরণের তারিখ:</span>
                        <div className="flex items-center gap-1">
                          <span className="font-bold text-slate-800">
                            {loan.disbursementDate || loan.plannedDisbursementDate || 'বিতরণ হয়নি'}
                          </span>
                          {loan.loanStatus === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => {
                                const initRule: LoanDueDayRule = loan.dueDayRule || 'DISBURSEMENT_DAY';
                                setEditDisburseTargetLoan(loan);
                                setTempLoanDisburseDate(loan.disbursementDate || loan.plannedDisbursementDate || getLocalTodayDateISO());
                                setTempLoanDueDayRule(initRule);
                                setTempLoanCustomDueDay(loan.customDueDay || (initRule === 'RANGE_1_TO_7' ? 7 : 10));
                              }}
                              className="p-1 text-blue-700 hover:text-blue-900 cursor-pointer"
                              title="লোন বিতরণের তারিখ ও কিস্তির দিন ম্যানুয়ালি পরিবর্তন করুন"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block">মূলধন আদায়:</span>
                        <span className="font-bold text-emerald-800">{formatCurrency(loan.totalPrincipalRepaid, lang)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block">বকেয়া মূলধন:</span>
                        <span className="font-bold text-amber-900">{formatCurrency(loan.outstandingPrincipal, lang)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block">পরিশোধিত কিস্তি:</span>
                        <span className="font-bold text-slate-800">{loan.installmentsPaidCount} / {loan.totalInstallments}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block">পরবর্তী কিস্তির তারিখ:</span>
                        <span className="font-bold text-blue-700">{loan.nextInstallmentDueDate || '—'}</span>
                      </div>
                    </div>

                    {/* Action Buttons Footer */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setScheduleTargetLoan(loan)}
                          className="px-3.5 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span>পরিশোধের সময়সূচি দেখুন</span>
                        </button>

                        <button
                          type="button"
                          onClick={openNomineeModal}
                          className="px-3 py-1.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-900 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          title="নমিনীর বিবরণ ম্যানুয়ালি বসান"
                        >
                          <Users className="w-3.5 h-3.5 text-purple-700" />
                          <span>{member.nominee?.name ? 'নমিনী বিবরণ' : '+ নমিনী বিবরণ বসান'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={openGuarantorModal}
                          className="px-3 py-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-900 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          title="জামিনদারের বিবরণ ম্যানুয়ালি বসান"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                          <span>{member.guarantor?.name ? 'জামিনদার বিবরণ' : '+ জামিনদার বিবরণ বসান'}</span>
                        </button>
                      </div>

                      {canDisburse && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenManualLoanEdit(loan)}
                            className="px-3.5 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            <span>ম্যানুয়ালি কিস্তি ও মুনাফা বসান</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditLoan(loan, 'FORMULA')}
                            className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5 text-slate-600" />
                            <span>শর্ত ও ফর্মুলা সম্পাদনা</span>
                          </button>

                          {!isConsented && (
                            <button
                              type="button"
                              onClick={() => setConsentTargetLoan(loan)}
                              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>সদস্যের সম্মতি গ্রহণ</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenDisburseModal(loan)}
                            disabled={!eligibility.isEligible || !isConsented || !member.nominee?.name || !member.guarantor?.name}
                            title={
                              !member.nominee?.name
                                ? 'নমিনী বিবরণ যুক্ত না থাকায় লোন বিতরণ বন্ধ রয়েছে'
                                : !member.guarantor?.name
                                ? 'জামিনদার বিবরণ যুক্ত না থাকায় লোন বিতরণ বন্ধ রয়েছে'
                                : !eligibility.isEligible
                                ? 'লোন অ্যাকাউন্ট অসম্পূর্ণ (ফি ও আমানত বকেয়া)'
                                : !isConsented
                                ? 'সদস্যের সম্মতি এখনও গ্রহণ করা হয়নি'
                                : 'চূড়ান্ত অনুমোদন ও বিতরণ করুন'
                            }
                            className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            <span>চূড়ান্ত অনুমোদন ও বিতরণ</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ADMISSION FEES & INITIAL DEPOSITS (AUTO CALCULATED & EDITABLE) */}
      {activeTab === 'ADMISSION' && (
        <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                ভর্তি ফি, ইনস্যুরেন্স ফান্ড ও প্রাথমিক আমানত স্থিতি
              </h3>
              <p className="text-xs text-slate-500">
                আবেদনকৃত লোনের পরিমাণের ভিত্তিতে স্বয়ংক্রিয় হিসাব এবং পরিশোধিত ব্যালেন্স
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-200">
                আবেদনকৃত লোন: ৳{member.requestedInitialLoanAmount || 0}
              </div>
              <button
                type="button"
                onClick={() => {
                  const rate = branding?.insuranceRatePercent ?? 0.5;
                  const res = memberService.recalculateMemberInsuranceFee(member.id, rate);
                  if (res.success) {
                    refreshAll();
                  }
                }}
                className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                title="বর্তমান সেটিং অনুযায়ী ইনস্যুরেন্স ফি হিসাব হালনাগাদ করুন"
              >
                <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                <span>সেটিংস পুনঃহিসাব ({branding?.insuranceRatePercent ?? 0.5}%)</span>
              </button>
              <button
                type="button"
                onClick={openFeeEditModal}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>অনুমোদিত খাত সম্পাদনা</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
            {/* 1. Admission Fee */}
            <div className="p-5 rounded-3xl border border-slate-200 space-y-3 bg-slate-50/70">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">ভর্তি ফি (Admission Fee)</span>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                    member.admissionFeeStatus === 'PAID' || member.admissionFeeWaived
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {member.admissionFeeWaived ? 'WAIVED' : member.admissionFeeStatus}
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">নির্ধারিত টাকা:</span>
                  <span className="font-mono font-bold">৳{member.admissionFeeRequired}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">পরিশোধিত টাকা:</span>
                  <span className="font-mono font-bold text-emerald-800">৳{member.admissionFeePaid}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">বাকি টাকা:</span>
                  <span className="font-mono font-bold text-rose-600">
                    ৳{Math.max(0, member.admissionFeeRequired - member.admissionFeePaid)}
                  </span>
                </div>
              </div>
              {!member.admissionFeeWaived && member.admissionFeeStatus !== 'PAID' && (
                <button
                  onClick={() => setShowWaiveModal({ feeType: 'ADMISSION', title: 'ভর্তি ফি মওকুফ' })}
                  className="w-full mt-2 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ফি মওকুফ অনুমোদন (Waive)
                </button>
              )}
            </div>

            {/* 2. Insurance Fund */}
            <div className="p-5 rounded-3xl border border-slate-200 space-y-3 bg-slate-50/70">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">ইনস্যুরেন্স ফান্ড (Insurance)</span>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                    member.insuranceStatus === 'PAID' || member.insuranceFeeWaived
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {member.insuranceFeeWaived ? 'WAIVED' : member.insuranceStatus}
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">নির্ধারিত টাকা:</span>
                  <span className="font-mono font-bold">৳{member.insuranceFeeRequired}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">পরিশোধিত টাকা:</span>
                  <span className="font-mono font-bold text-emerald-800">৳{member.insuranceFeePaid}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">বাকি টাকা:</span>
                  <span className="font-mono font-bold text-rose-600">
                    ৳{Math.max(0, member.insuranceFeeRequired - member.insuranceFeePaid)}
                  </span>
                </div>
              </div>
              {!member.insuranceFeeWaived && member.insuranceStatus !== 'PAID' && (
                <button
                  onClick={() => setShowWaiveModal({ feeType: 'INSURANCE', title: 'ইনস্যুরেন্স ফান্ড মওকুফ' })}
                  className="w-full mt-2 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ফান্ড মওকুফ অনুমোদন (Waive)
                </button>
              )}
            </div>

            {/* 3. Initial Savings */}
            <div className="p-5 rounded-3xl border border-slate-200 space-y-3 bg-slate-50/70">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">বাধ্যতামূলক সঞ্চয় (Savings)</span>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                    member.initialSavingsStatus === 'PAID' || member.initialSavingsWaived
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {member.initialSavingsWaived ? 'WAIVED' : member.initialSavingsStatus}
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">নির্ধারিত টাকা:</span>
                  <span className="font-mono font-bold">৳{member.initialSavingsRequired}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">পরিশোধিত টাকা:</span>
                  <span className="font-mono font-bold text-emerald-800">৳{member.initialSavingsPaid}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">বাকি টাকা:</span>
                  <span className="font-mono font-bold text-rose-600">
                    ৳{Math.max(0, member.initialSavingsRequired - member.initialSavingsPaid)}
                  </span>
                </div>
              </div>
              {!member.initialSavingsWaived && member.initialSavingsStatus !== 'PAID' && (
                <button
                  onClick={() => setShowWaiveModal({ feeType: 'INITIAL_SAVINGS', title: 'প্রাথমিক সঞ্চয় মওকুফ' })}
                  className="w-full mt-2 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  সঞ্চয় শর্ত মওকুফ (Waive)
                </button>
              )}
            </div>
          </div>

          {/* Admission / Fee Receipts Quick View & Metadata Edit */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="text-xs font-extrabold text-slate-900">
                ভর্তি ও ইনস্যুরেন্স ফি জমার রশিদসমূহ (দেখুন ও এডিট)
              </h4>
              <span className="text-[11px] text-slate-500">
                সঞ্চয় জমার জন্য আলাদা রশিদ ইস্যু হয় না · শুধু কিস্তি ও ফি রশিদ এখানে প্রদর্শিত হয়
              </span>
            </div>
            {receipts.filter((r) => r.type === 'ADMISSION_FEE' || r.type === 'INSURANCE_FEE').length === 0 ? (
              <p className="text-xs text-slate-400">এখনো কোনো ভর্তি বা ইনস্যুরেন্স ফি রশিদ তৈরি হয়নি।</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {receipts
                  .filter((r) => r.type === 'ADMISSION_FEE' || r.type === 'INSURANCE_FEE')
                  .slice(0, 6)
                  .map((r) => (
                    <div key={r.receiptNumber} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-blue-800 truncate">{r.receiptNumber}</div>
                        <div className="text-[11px] text-slate-600 font-mono">
                          {r.paymentDate} · {r.paymentMethod}
                        </div>
                        <div className="font-mono font-extrabold text-emerald-800">
                          {formatCurrency(r.amount, lang)}
                        </div>
                      </div>
                      {onViewReceipt && (
                        <button
                          type="button"
                          onClick={() => onViewReceipt(r.receiptNumber)}
                          className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-blue-800 font-bold text-[11px] shrink-0 flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>দেখুন / এডিট</span>
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DOCUMENTS (MEMBER, NOMINEE, GUARANTOR FULL CATEGORIZED STORAGE) */}
      {activeTab === 'DOCS' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                সদস্য, নমিনী ও জামিনদারের সংরক্ষিত নথিপত্র (Documents)
              </h3>
              <p className="text-xs text-slate-500">
                প্রতিটি নথি নির্দিষ্ট সদস্য আইডির সঙ্গে স্থায়ীভাবে সংরক্ষিত ও সুরক্ষিত
              </p>
            </div>
            <button
              onClick={() => setShowUploadDocModal(true)}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Upload className="w-4 h-4" />
              <span>+ নতুন ডকুমেন্ট যুক্ত করুন</span>
            </button>
          </div>

          {/* Section A: Member's Own Documents */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wider">
                ১. সদস্যের নিজস্ব ডকুমেন্টস
              </h4>
              <span className="text-xs font-bold text-slate-500 font-bengali">
                যেকোনো ফাইলে ক্লিক করে সরাসরি ফটো/ডকুমেন্ট আপলোড করুন
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              {/* Profile Photo */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-member-photo"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('photoUrl', f, 'সদস্যের ছবি (প্রোফাইল)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-member-photo')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-blue-700 transition-colors"
                  >
                    <span>সদস্যের ছবি (প্রোফাইল)</span>
                    <span className="text-xs text-blue-600 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                      আপলোড
                    </span>
                  </div>

                  {member.photoUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.photoUrl}
                        alt="Member"
                        onClick={() => setPreviewDoc({ url: member.photoUrl!, title: `${member.fullNameBn} - প্রোফাইল ছবি` })}
                        className="w-20 h-20 rounded-xl object-cover border border-slate-300 cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.photoUrl!, title: `${member.fullNameBn} - প্রোফাইল ছবি` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-member-photo')?.click()}
                          className="text-emerald-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('photoUrl', 'সদস্যের ছবি')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-member-photo')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <Upload className="w-5 h-5 text-slate-400 group-hover:text-blue-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-blue-700">
                        ক্লিক করে ছবি আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">JPG / PNG ফাইল</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Agreement Paper */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-member-agreement"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('agreementDocUrl', f, 'চুক্তিপত্র / এগ্রিমেন্ট পেপার');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-member-agreement')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-blue-700 transition-colors"
                  >
                    <span>চুক্তিপত্র / এগ্রিমেন্ট পেপার</span>
                    <span className="text-xs text-blue-600 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                      আপলোড
                    </span>
                  </div>

                  {member.agreementDocUrl ? (
                    <div className="space-y-2 mt-2">
                      <span className="text-emerald-700 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> চুক্তিপত্র সংরক্ষিত আছে
                      </span>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.agreementDocUrl!, title: `${member.fullNameBn} - চুক্তিপত্র / এগ্রিমেন্ট পেপার` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          ফাইল দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-member-agreement')?.click()}
                          className="text-emerald-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('agreementDocUrl', 'চুক্তিপত্র')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-member-agreement')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <FileText className="w-5 h-5 text-slate-400 group-hover:text-blue-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-blue-700">
                        ক্লিক করে চুক্তিপত্র আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">PDF বা স্ক্যান কপি</span>
                    </div>
                  )}
                </div>
              </div>

              {/* NID Front */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-member-nid-front"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('nidFrontUrl', f, 'ভোটার আইডি (সামনের অংশ)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-member-nid-front')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-blue-700 transition-colors"
                  >
                    <span>ভোটার আইডি (সামনের অংশ)</span>
                    <span className="text-xs text-blue-600 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                      আপলোড
                    </span>
                  </div>

                  {member.nidFrontUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.nidFrontUrl}
                        alt="NID Front"
                        onClick={() => setPreviewDoc({ url: member.nidFrontUrl!, title: `${member.fullNameBn} - ভোটার আইডি (সামনের অংশ)` })}
                        className="w-full h-20 rounded-xl object-cover border border-slate-300 cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.nidFrontUrl!, title: `${member.fullNameBn} - ভোটার আইডি (সামনের অংশ)` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-member-nid-front')?.click()}
                          className="text-emerald-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('nidFrontUrl', 'ভোটার আইডি (সামনের অংশ)')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-member-nid-front')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 group-hover:text-blue-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-blue-700">
                        ক্লিক করে NID (সামনে) আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">স্মার্ট বা লেমিনেটেড কার্ড</span>
                    </div>
                  )}
                </div>
              </div>

              {/* NID Back */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-member-nid-back"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('nidBackUrl', f, 'ভোটার আইডি (পেছনের অংশ)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-member-nid-back')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-blue-700 transition-colors"
                  >
                    <span>ভোটার আইডি (পেছনের অংশ)</span>
                    <span className="text-xs text-blue-600 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                      আপলোড
                    </span>
                  </div>

                  {member.nidBackUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.nidBackUrl}
                        alt="NID Back"
                        onClick={() => setPreviewDoc({ url: member.nidBackUrl!, title: `${member.fullNameBn} - ভোটার আইডি (পেছনের অংশ)` })}
                        className="w-full h-20 rounded-xl object-cover border border-slate-300 cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.nidBackUrl!, title: `${member.fullNameBn} - ভোটার আইডি (পেছনের অংশ)` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-member-nid-back')?.click()}
                          className="text-emerald-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('nidBackUrl', 'ভোটার আইডি (পেছনের অংশ)')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-member-nid-back')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 group-hover:text-blue-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-blue-700">
                        ক্লিক করে NID (পেছনে) আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">ঠিকানা সংবলিত অংশ</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section B: Nominee Documents */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h4 className="text-xs font-bold text-purple-900 uppercase tracking-wider">
                ২. নমিনীর ডকুমেন্টস ({member.nominee?.name || 'তথ্য নেই'})
              </h4>
              <span className="text-xs font-bold text-slate-500 font-bengali">
                যেকোনো ফাইলে ক্লিক করে সরাসরি নমিনীর ছবি/ডকুমেন্ট আপলোড করুন
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              {/* Nominee Photo */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-nominee-photo"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('nomineePhoto', f, 'নমিনীর ছবি');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-nominee-photo')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-purple-700 transition-colors"
                  >
                    <span>নমিনীর ছবি</span>
                    <span className="text-xs text-purple-600 font-bold bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                      আপলোড
                    </span>
                  </div>

                  {member.nominee?.photoUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.nominee.photoUrl}
                        alt="Nominee"
                        onClick={() => setPreviewDoc({ url: member.nominee!.photoUrl!, title: `নমিনী (${member.nominee?.name}) - ছবি` })}
                        className="w-20 h-20 rounded-xl object-cover border cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.nominee!.photoUrl!, title: `নমিনী (${member.nominee?.name}) - ছবি` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-nominee-photo')?.click()}
                          className="text-purple-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('nomineePhoto', 'নমিনীর ছবি')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-nominee-photo')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-purple-500 hover:bg-purple-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <User className="w-5 h-5 text-slate-400 group-hover:text-purple-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-purple-700">
                        ক্লিক করে নমিনীর ছবি আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">পাসপোর্ট সাইজ ছবি</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Nominee NID Front */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-nominee-nid-front"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('nomineeNidFront', f, 'নমিনীর ভোটার আইডি (সামনে)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-nominee-nid-front')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-purple-700 transition-colors"
                  >
                    <span>নমিনীর ভোটার আইডি (সামনে)</span>
                    <span className="text-xs text-purple-600 font-bold bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                      আপলোড
                    </span>
                  </div>

                  {member.nominee?.nidFrontUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.nominee.nidFrontUrl}
                        alt="Nominee NID Front"
                        onClick={() => setPreviewDoc({ url: member.nominee!.nidFrontUrl!, title: `নমিনী (${member.nominee?.name}) - NID (সামনে)` })}
                        className="w-full h-20 rounded-xl object-cover border cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.nominee!.nidFrontUrl!, title: `নমিনী (${member.nominee?.name}) - NID (সামনে)` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-nominee-nid-front')?.click()}
                          className="text-purple-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('nomineeNidFront', 'নমিনীর NID (সামনে)')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-nominee-nid-front')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-purple-500 hover:bg-purple-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 group-hover:text-purple-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-purple-700">
                        ক্লিক করে NID (সামনে) আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">নমিনীর আইডি কার্ড</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Nominee NID Back */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-nominee-nid-back"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('nomineeNidBack', f, 'নমিনীর ভোটার আইডি (পেছনে)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-nominee-nid-back')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-purple-700 transition-colors"
                  >
                    <span>নমিনীর ভোটার আইডি (পেছনে)</span>
                    <span className="text-xs text-purple-600 font-bold bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                      আপলোড
                    </span>
                  </div>

                  {member.nominee?.nidBackUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.nominee.nidBackUrl}
                        alt="Nominee NID Back"
                        onClick={() => setPreviewDoc({ url: member.nominee!.nidBackUrl!, title: `নমিনী (${member.nominee?.name}) - NID (পেছনে)` })}
                        className="w-full h-20 rounded-xl object-cover border cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.nominee!.nidBackUrl!, title: `নমিনী (${member.nominee?.name}) - NID (পেছনে)` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-nominee-nid-back')?.click()}
                          className="text-purple-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('nomineeNidBack', 'নমিনীর NID (পেছনে)')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-nominee-nid-back')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-purple-500 hover:bg-purple-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 group-hover:text-purple-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-purple-700">
                        ক্লিক করে NID (পেছনে) আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">নমিনীর ঠিকানা অংশ</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section C: Guarantor Documents */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h4 className="text-xs font-bold text-teal-900 uppercase tracking-wider">
                ৩. জামিনদার (Guarantor)-এর ডকুমেন্টস ({member.guarantor?.name || 'তথ্য নেই'})
              </h4>
              <span className="text-xs font-bold text-slate-500 font-bengali">
                যেকোনো ফাইলে ক্লিক করে সরাসরি জামিনদারের ছবি/ডকুমেন্ট আপলোড করুন
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              {/* Guarantor Photo */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-guarantor-photo"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('guarantorPhoto', f, 'জামিনদারের ছবি');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-guarantor-photo')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-teal-700 transition-colors"
                  >
                    <span>জামিনদারের ছবি</span>
                    <span className="text-xs text-teal-600 font-bold bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                      আপলোড
                    </span>
                  </div>

                  {member.guarantor?.photoUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.guarantor.photoUrl}
                        alt="Guarantor"
                        onClick={() => setPreviewDoc({ url: member.guarantor!.photoUrl!, title: `জামিনদার (${member.guarantor?.name}) - ছবি` })}
                        className="w-20 h-20 rounded-xl object-cover border cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.guarantor!.photoUrl!, title: `জামিনদার (${member.guarantor?.name}) - ছবি` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-guarantor-photo')?.click()}
                          className="text-teal-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('guarantorPhoto', 'জামিনদারের ছবি')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-guarantor-photo')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-teal-500 hover:bg-teal-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <User className="w-5 h-5 text-slate-400 group-hover:text-teal-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-teal-700">
                        ক্লিক করে জামিনদারের ছবি আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">পাসপোর্ট সাইজ ছবি</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Guarantor NID Front */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-guarantor-nid-front"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('guarantorNidFront', f, 'জামিনদারের NID (সামনের অংশ)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-guarantor-nid-front')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-teal-700 transition-colors"
                  >
                    <span>জামিনদারের NID (সামনের অংশ)</span>
                    <span className="text-xs text-teal-600 font-bold bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                      আপলোড
                    </span>
                  </div>

                  {member.guarantor?.nidFrontUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.guarantor.nidFrontUrl}
                        alt="Guarantor NID Front"
                        onClick={() => setPreviewDoc({ url: member.guarantor!.nidFrontUrl!, title: `জামিনদার (${member.guarantor?.name}) - NID (সামনের অংশ)` })}
                        className="w-full h-20 rounded-xl object-cover border cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.guarantor!.nidFrontUrl!, title: `জামিনদার (${member.guarantor?.name}) - NID (সামনের অংশ)` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-guarantor-nid-front')?.click()}
                          className="text-teal-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('guarantorNidFront', 'জামিনদারের NID (সামনে)')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-guarantor-nid-front')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-teal-500 hover:bg-teal-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 group-hover:text-teal-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-teal-700">
                        ক্লিক করে NID (সামনে) আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">জামিনদারের ভোটার আইডি</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Guarantor NID Back */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 flex flex-col justify-between">
                <input
                  type="file"
                  id="upload-guarantor-nid-back"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleDirectAssetUpload('guarantorNidBack', f, 'জামিনদারের NID (পেছনের অংশ)');
                    e.target.value = '';
                  }}
                />
                <div>
                  <div
                    onClick={() => document.getElementById('upload-guarantor-nid-back')?.click()}
                    className="font-bold text-slate-800 flex items-center justify-between cursor-pointer hover:text-teal-700 transition-colors"
                  >
                    <span>জামিনদারের NID (পেছনের অংশ)</span>
                    <span className="text-xs text-teal-600 font-bold bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                      আপলোড
                    </span>
                  </div>

                  {member.guarantor?.nidBackUrl ? (
                    <div className="space-y-2 mt-2">
                      <img
                        src={member.guarantor.nidBackUrl}
                        alt="Guarantor NID Back"
                        onClick={() => setPreviewDoc({ url: member.guarantor!.nidBackUrl!, title: `জামিনদার (${member.guarantor?.name}) - NID (পেছনের অংশ)` })}
                        className="w-full h-20 rounded-xl object-cover border cursor-pointer hover:opacity-90 shadow-2xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: member.guarantor!.nidBackUrl!, title: `জামিনদার (${member.guarantor?.name}) - NID (পেছনের অংশ)` })}
                          className="text-blue-700 underline text-xs cursor-pointer font-bold"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-guarantor-nid-back')?.click()}
                          className="text-teal-700 hover:underline text-xs cursor-pointer font-bold"
                        >
                          পরিবর্তন
                        </button>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument('guarantorNidBack', 'জামিনদারের NID (পেছনে)')}
                          className="text-rose-600 hover:underline text-xs cursor-pointer font-bold"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('upload-guarantor-nid-back')?.click()}
                      className="mt-2 p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-teal-500 hover:bg-teal-50/50 cursor-pointer text-center space-y-1 transition-all group"
                    >
                      <CreditCard className="w-5 h-5 text-slate-400 group-hover:text-teal-600 mx-auto transition-colors" />
                      <span className="text-xs text-slate-600 font-bold block group-hover:text-teal-700">
                        ক্লিক করে NID (পেছনে) আপলোড করুন
                      </span>
                      <span className="text-xs text-slate-400 block">জামিনদারের ঠিকানা অংশ</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section D: Extra & Custom Uploaded Documents */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                ৪. অতিরিক্ত ও অন্যান্য আপলোডকৃত ডকুমেন্টস ({extraUploadedDocs.length})
              </h4>
              <button
                type="button"
                onClick={() => {
                  setDocType('OTHER');
                  setDocTitle('');
                  setDocDataUrl('');
                  setShowUploadDocModal(true);
                }}
                className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                + আরও ডকুমেন্ট যোগ করুন
              </button>
            </div>

            {extraUploadedDocs.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                এখনো কোনো অতিরিক্ত ডকুমেন্ট আপলোড করা হয়নি। উপরে &quot;+ নতুন ডকুমেন্ট যুক্ত করুন&quot; বাটনে ক্লিক করে আপলোড করুন।
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {extraUploadedDocs.map((docItem) => {
                  const isImage = docItem.fileUrl.startsWith('data:image/');
                  return (
                    <div
                      key={docItem.id}
                      className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-slate-900 line-clamp-2">{docItem.title}</span>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold shrink-0">
                            {docItem.category === 'NOMINEE' ? 'নমিনী' : docItem.category === 'GUARANTOR' ? 'জামিনদার' : 'সদস্য'}
                          </span>
                        </div>
                        {isImage ? (
                          <img
                            src={docItem.fileUrl}
                            alt={docItem.title}
                            onClick={() => setPreviewDoc({ url: docItem.fileUrl, title: docItem.title })}
                            className="w-full h-24 rounded-xl object-cover border border-slate-300 cursor-pointer hover:opacity-90"
                          />
                        ) : (
                          <div
                            onClick={() => setPreviewDoc({ url: docItem.fileUrl, title: docItem.title })}
                            className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-2 cursor-pointer hover:border-blue-400"
                          >
                            <FileText className="w-5 h-5 text-blue-700 shrink-0" />
                            <span className="text-slate-700 font-bold truncate">সংযুক্ত ফাইল দেখুন</span>
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 font-mono">
                          আপলোড: {docItem.uploadedAt || '—'} · {sanitizeAuthorityLabel(docItem.uploadedBy, 'সমিতি অফিস')}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ url: docItem.fileUrl, title: docItem.title })}
                          className="text-blue-700 hover:underline font-bold cursor-pointer"
                        >
                          পূর্ণ আকারে দেখুন
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemberDocument(docItem.id, docItem.title)}
                          className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>মুছুন</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BANK-STYLE PERSONAL, CONTACT, PAYOUT & KYC PROFILE */}
      {activeTab === 'PERSONAL' && (
        <div className="space-y-6">
          {/* 1. Core Identity & Family Info */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
            <div className="border-b border-slate-200 pb-3 flex flex-wrap justify-between items-center gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  ১. ব্যক্তিগত ও পারিবারিক পরিচয় (Core Banking Customer Profile)
                </h3>
                <p className="text-xs text-slate-500">ব্যাংক একাউন্ট স্ট্যান্ডার্ড অনুযায়ী গ্রাহকের পূর্ণাঙ্গ পরিচিতি</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditForm({
                    fullNameBn: member.fullNameBn || '',
                    fullNameEn: member.fullNameEn || '',
                    mobileNumber: member.mobileNumber || '',
                    secondaryMobile: member.secondaryMobile || '',
                    email: member.email || '',
                    linkedGoogleEmail: member.linkedGoogleEmail || '',
                    nidNumber: member.nidNumber || '',
                    fatherOrHusbandName: member.fatherOrHusbandName || '',
                    motherName: member.motherName || '',
                    occupation: member.occupation || '',
                    gender: member.gender || '',
                    maritalStatus: member.maritalStatus || '',
                    bloodGroup: member.bloodGroup || '',
                    monthlyIncome: member.monthlyIncome || 0,
                    familyMembersCount: member.familyMembersCount || 0,
                    address: member.address || '',
                    presentAddress: member.presentAddress || '',
                    permanentAddress: member.permanentAddress || '',
                    payoutAccountType: (member.payoutAccountType || 'CASH') as PaymentMethod,
                    payoutAccountNumber: member.payoutAccountNumber || '',
                    bankName: member.bankName || '',
                    bankBranch: member.bankBranch || '',
                    adminNotes: member.adminNotes || '',
                  });
                  setShowEditMemberModal(true);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>সব তথ্য সম্পাদনা করুন</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">পূর্ণ নাম (বাংলা):</span>
                <span className="text-slate-900 font-extrabold text-sm block">{member.fullNameBn}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">Full Name (English):</span>
                <span className="text-slate-900 font-bold font-mono text-sm block">{member.fullNameEn}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">জাতীয় পরিচয়পত্র (NID):</span>
                <span className="text-slate-900 font-bold font-mono text-sm block">{member.nidNumber || 'তথ্য নেই'}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">জন্ম তারিখ ও লিঙ্গ:</span>
                <span className="text-slate-900 font-mono font-semibold block">
                  {member.dateOfBirth || 'তথ্য নেই'} {member.gender ? `· ${member.gender}` : ''}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">পিতা / স্বামীর নাম:</span>
                <span className="text-slate-900 font-semibold block">{member.fatherOrHusbandName || 'তথ্য নেই'}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">মাতার নাম:</span>
                <span className="text-slate-900 font-semibold block">{member.motherName || 'তথ্য নেই'}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">পেশা ও মাসিক আয়:</span>
                <span className="text-slate-900 font-semibold block">
                  {member.occupation || 'তথ্য নেই'}
                  {member.monthlyIncome ? ` · ৳${member.monthlyIncome.toLocaleString()}/মাস` : ''}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-slate-500 font-bold block">বৈবাহিক অবস্থা / রক্তের গ্রুপ:</span>
                <span className="text-slate-900 font-semibold block">
                  {member.maritalStatus || 'তথ্য নেই'}
                  {member.bloodGroup ? ` · ${member.bloodGroup}` : ''}
                  {member.familyMembersCount ? ` · সদস্য ${toBnNumber(member.familyMembersCount)} জন` : ''}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Contact & Address Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 text-xs">
              <h3 className="text-sm font-extrabold text-slate-900 border-b border-slate-200 pb-2">
                ২. যোগাযোগ ও ঠিকানা বিবরণ
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 font-bold block">মূল মোবাইল নম্বর:</span>
                  <span className="font-mono font-extrabold text-slate-900 text-sm">{member.mobileNumber}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 font-bold block">বিকল্প মোবাইল নম্বর:</span>
                  <span className="font-mono font-bold text-slate-800">{member.secondaryMobile || 'দেওয়া হয়নি'}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 sm:col-span-2">
                  <span className="text-slate-500 font-bold block">ইমেইল / ডিজিটাল লগইন Gmail:</span>
                  <span className="font-mono font-bold text-slate-800">
                    {member.email || member.linkedGoogleEmail || 'দেওয়া হয়নি'}
                  </span>
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div>
                  <span className="text-slate-500 font-bold block">বর্তমান ঠিকানা:</span>
                  <p className="text-slate-800 font-semibold">{member.presentAddress || member.address || 'তথ্য প্রদান করা হয়নি।'}</p>
                </div>
                {member.permanentAddress && (
                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-slate-500 font-bold block">স্থায়ী ঠিকানা:</span>
                    <p className="text-slate-800 font-semibold">{member.permanentAddress}</p>
                  </div>
                )}
              </div>
            </div>

            {/* 3. Banking / Wallet Payout & Admin Credit Remarks */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  ৩. ব্যাংক / ওয়ালেট পে-আউট ও ক্রেডিট নোটস
                </h3>
                <span className="text-xs font-mono font-bold text-blue-700">{member.id}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200">
                  <span className="text-blue-900 font-bold block">পে-আউট মাধ্যম:</span>
                  <span className="font-mono font-extrabold text-blue-950 text-sm">
                    {member.payoutAccountType || 'CASH'}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200">
                  <span className="text-blue-900 font-bold block">একাউন্ট / ওয়ালেট নম্বর:</span>
                  <span className="font-mono font-extrabold text-blue-950 text-sm">
                    {member.payoutAccountNumber || member.mobileNumber}
                  </span>
                </div>
                {(member.bankName || member.bankBranch) && (
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 sm:col-span-2">
                    <span className="text-slate-500 font-bold block">ব্যাংকের নাম ও শাখা:</span>
                    <span className="font-bold text-slate-900">
                      {member.bankName || '—'} {member.bankBranch ? `(${member.bankBranch})` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
                <span className="text-amber-900 font-bold block">ক্রেডিট অফিসার মন্তব্য (Internal Notes):</span>
                <p className="text-slate-800 leading-relaxed">
                  {member.adminNotes || 'কোনো বিশেষ মন্তব্য সংরক্ষণ করা হয়নি। "সব তথ্য সম্পাদনা করুন" থেকে নোট যোগ করতে পারবেন।'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SAVINGS & GENERAL LEDGER */}
      {activeTab === 'SAVINGS' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200">
            <div>
              <h3 className="text-sm font-extrabold text-emerald-950">সঞ্চয় হিসাব ও কিস্তি রশিদ ব্যবস্থাপনা</h3>
              <p className="text-[11px] text-emerald-800">
                সঞ্চয় জমার জন্য আলাদা রশিদ তৈরি হয় না — কেবল কিস্তি পরিশোধে (বা কিস্তি+সঞ্চয় একত্রে জমায়) কিস্তির রশিদ ইস্যু হয়।
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPayType('COMBINED');
                  setPaySavingsPart(500);
                  setPayFeedback(null);
                  setShowAdminPaymentModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <HandCoins className="w-3.5 h-3.5" />
                <span>+ কিস্তি / সঞ্চয় জমা</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWthAmount(Math.min(500, memberTotals.currentSavingsBalance) || 500);
                  setWthDate(getLocalTodayDateISO());
                  setWthReason('সদস্যের চাহিদা অনুযায়ী সঞ্চয় উত্তোলন');
                  setWthError(null);
                  setShowWithdrawalModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>- সঞ্চয় উত্তোলন</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
              <span className="text-xs text-slate-500 font-bold">এ পর্যন্ত মোট সঞ্চয় জমা</span>
              <span className="text-xl font-bold font-mono text-emerald-800 block">
                {formatCurrency(memberTotals.totalSavingsDeposits, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
              <span className="text-xs text-slate-500 font-bold">প্রাথমিক সঞ্চয় বাকি</span>
              <span className={`text-xl font-bold font-mono block ${verificationReport.initialSavingsDue > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {formatCurrency(verificationReport.initialSavingsDue, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
              <span className="text-xs text-slate-500 font-bold">এ পর্যন্ত মোট সঞ্চয় উত্তোলন</span>
              <span className="text-xl font-bold font-mono text-rose-600 block">
                {formatCurrency(memberTotals.totalSavingsWithdrawals, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-800 text-white space-y-1">
              <span className="text-xs text-emerald-100 font-bold">চলমান সঞ্চয় স্থিতি</span>
              <span className="text-xl font-bold font-mono text-white block">
                {formatCurrency(memberTotals.currentSavingsBalance, lang)}
              </span>
            </div>
          </div>

          {/* Receipts Table with Metadata Editing (Only Loan Installment & Fee receipts; Pure Savings omitted) */}
          <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  কিস্তি ও অনুমোদিত রশিদের তালিকা (দেখুন ও সংশোধন)
                </h3>
                <p className="text-[11px] text-slate-500">
                  নিয়ম অনুযায়ী সঞ্চয় জমায় কোনো আলাদা রশিদ হয় না — কিস্তির রশিদেই সঞ্চয়ের পূর্ব ও বর্তমান ব্যালেন্স সংরক্ষিত থাকে।
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-600 bg-white px-2.5 py-1 rounded-xl border border-slate-200">
                মোট রশিদ: {toBnNumber(visibleReceipts.length)}টি
              </span>
            </div>

            {visibleReceipts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                কোনো কিস্তি বা অনুমোদিত লেনদেন রশিদ পাওয়া যায়নি।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase font-mono">
                      <th className="py-3 px-4">রসিদ নং</th>
                      <th className="py-3 px-4">তারিখ ও সময়</th>
                      <th className="py-3 px-4">লেনদেনের ধরন</th>
                      <th className="py-3 px-4">মাধ্যম ও রেফারেন্স</th>
                      <th className="py-3 px-4 text-right">পরিমাণ (৳)</th>
                      <th className="py-3 px-4 text-center">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleReceipts.map((r, idx) => {
                      const isDisbursement =
                        /^LV-/i.test(String(r.receiptNumber || '').trim()) ||
                        (r.type === 'LOAN_INSTALLMENT' &&
                          !r.installmentNumber &&
                          (r.detailsNote?.includes('বিতরণ') ||
                            r.detailsNote?.includes('Disbursed') ||
                            r.detailsNote?.includes('Disbursement')));
                      const instNum =
                        r.installmentNumber ||
                        (() => {
                          const m = r.detailsNote ? /(\d+)\s*নং\s*কিস্তি/.exec(r.detailsNote) : null;
                          return m ? Number(m[1]) : undefined;
                        })();
                      return (
                      <tr key={`${r.receiptNumber}-${idx}`} className={`hover:bg-slate-50/80 transition-colors ${r.postedStatus === 'REVERSED' ? 'opacity-65 bg-rose-50/30' : ''}`}>
                        <td className="py-3 px-4 font-mono font-bold text-blue-700">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={isDisbursement ? 'text-emerald-800' : 'text-blue-700'}>
                              {isDisbursement ? `ভাউচার #${r.receiptNumber}` : `রসিদ #${r.receiptNumber}`}
                            </span>
                            {instNum && !isDisbursement && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                {toBnNumber(instNum)} নং কিস্তি
                              </span>
                            )}
                            {isDisbursement && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                                ঋণ ভাউচার
                              </span>
                            )}
                            {r.postedStatus === 'REVERSED' && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                                বাতিল
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 font-bold">
                          <div>
                            {(() => {
                              if (r.loanId && !r.metadataEdited) {
                                const matchLoan = loans.find((l) => l.id === r.loanId);
                                if (matchLoan?.disbursementDate && (r.detailsNote?.includes('বিতরণ') || r.detailsNote?.includes('Disbursed'))) {
                                  return matchLoan.disbursementDate;
                                }
                              }
                              return r.paymentDate;
                            })()}
                          </div>
                          {r.paymentTime && <span className="text-[11px] font-normal text-slate-500">{r.paymentTime}</span>}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          <div>
                            {isDisbursement
                              ? 'ঋণ বিতরণ ভাউচার (Disbursement)'
                              : r.type === 'LOAN_INSTALLMENT' && (r.currentSavingsDeposit || 0) > 0
                              ? 'কিস্তি + সঞ্চয় একত্রে'
                              : r.type === 'LOAN_INSTALLMENT'
                              ? 'ঋণ কিস্তি আদায়'
                              : r.type === 'ADMISSION_FEE'
                              ? 'ভর্তি ফি'
                              : r.type === 'INSURANCE_FEE'
                              ? 'ইনস্যুরেন্স ফান্ড'
                              : r.type}
                          </div>
                          {r.detailsNote && (
                            <span className="text-[11px] font-normal text-slate-500 block max-w-[220px] truncate" title={r.detailsNote}>
                              {r.detailsNote}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">
                          <span className="font-bold">{r.paymentMethod}</span>
                          {(r.referenceNumber || r.transactionReference) && (
                            <span className="block text-[11px] text-slate-500">
                              Ref: {r.referenceNumber || r.transactionReference}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900 tabular-nums">
                          {formatCurrency(r.amount, lang)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {onViewReceipt && (
                            <button
                              type="button"
                              onClick={() => onViewReceipt(r.receiptNumber)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold text-xs cursor-pointer transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>দেখুন ও সংশোধন</span>
                            </button>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: NOMINEE & GUARANTOR DETAILS */}
      {activeTab === 'NOMINEE' && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900">নমিনী ও জামিনদার সম্পর্কিত নীতি ও লোন অনুমোদন নিয়ম:</p>
                <p className="text-slate-600 mt-0.5">
                  সদস্য ভর্তি হওয়ার সময় নমিনী ও জামিনদারের তথ্য না থাকলেও পরবর্তীতে প্রোফাইল অ্যাক্টিভ হওয়ার পরেও যে কোনো সময় নিচে থেকে ম্যানুয়ালি বসানো যাবে। তবে লোন ফাইল অনুমোদন ও বিতরণের পূর্বে নমিনী ও জামিনদার বিবরণ থাকা বাধ্যতামূলক; অন্যথায় লোন অ্যাক্টিভ হবে না।
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openNomineeModal}
                className="px-3 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs cursor-pointer shadow-2xs"
              >
                + নমিনী বসান
              </button>
              <button
                type="button"
                onClick={openGuarantorModal}
                className="px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs cursor-pointer shadow-2xs"
              >
                + জামিনদার বসান
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Nominee Card */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-purple-700" />
                  <h3 className="text-sm font-bold text-slate-900">নমিনীর বিবরণ (Nominee)</h3>
                </div>
                <button
                  type="button"
                  onClick={openNomineeModal}
                  className="px-3 py-1 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>{member.nominee?.name ? 'সম্পাদনা / পরিবর্তন' : '+ ম্যানুয়ালি বসান'}</span>
                </button>
              </div>
              {member.nominee?.name ? (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">নাম:</span>
                    <span className="font-bold text-slate-900">{member.nominee.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">সম্পর্ক:</span>
                    <span className="font-semibold text-slate-800">{member.nominee.relation}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">মোবাইল নম্বর:</span>
                    <span className="font-mono text-slate-800">{member.nominee.mobile}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">NID নম্বর:</span>
                    <span className="font-mono text-slate-800">{member.nominee.nid || 'তথ্য নেই'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ঠিকানা:</span>
                    <span className="text-slate-800">{member.nominee.address || 'তথ্য নেই'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">অংশীদারিত্ব (Share):</span>
                    <span className="font-mono font-bold text-purple-800">{member.nominee.sharePercent ?? 100}%</span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 space-y-2">
                  <p className="text-xs text-rose-600 font-semibold">কোনো নমিনী রেকর্ড সংযুক্ত নেই।</p>
                  <p className="text-xs text-slate-500">নমিনী বিবরণ না থাকলে লোন সক্রিয় করা যাবে না।</p>
                  <button
                    type="button"
                    onClick={openNomineeModal}
                    className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs cursor-pointer shadow-xs"
                  >
                    + এখনই নমিনী বিবরণ ম্যানুয়ালি বসান
                  </button>
                </div>
              )}
            </div>

            {/* Guarantor Card */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-teal-700" />
                  <h3 className="text-sm font-bold text-slate-900">জামিনদারের বিবরণ (Guarantor)</h3>
                </div>
                <button
                  type="button"
                  onClick={openGuarantorModal}
                  className="px-3 py-1 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>{member.guarantor?.name ? 'সম্পাদনা / পরিবর্তন' : '+ ম্যানুয়ালি বসান'}</span>
                </button>
              </div>
              {member.guarantor?.name ? (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">নাম:</span>
                    <span className="font-bold text-slate-900">{member.guarantor.name}</span>
                  </div>
                  {member.guarantor.memberId && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">সমিতির মেম্বার আইডি:</span>
                      <span className="font-mono font-bold text-teal-800">{member.guarantor.memberId}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">সম্পর্ক:</span>
                    <span className="font-semibold text-slate-800">{member.guarantor.relation}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">মোবাইল নম্বর:</span>
                    <span className="font-mono text-slate-800">{member.guarantor.mobile}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">NID নম্বর:</span>
                    <span className="font-mono text-slate-800">{member.guarantor.nid || 'তথ্য নেই'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">পেশা ও ঠিকানা:</span>
                    <span className="text-slate-800">{member.guarantor.occupation} · {member.guarantor.address}</span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 space-y-2">
                  <p className="text-xs text-rose-600 font-semibold">কোনো জামিনদার রেকর্ড সংযুক্ত নেই।</p>
                  <p className="text-xs text-slate-500">জামিনদার বিবরণ না থাকলে লোন সক্রিয় করা যাবে না।</p>
                  <button
                    type="button"
                    onClick={openGuarantorModal}
                    className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs cursor-pointer shadow-xs"
                  >
                    + এখনই জামিনদার বিবরণ ম্যানুয়ালি বসান
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: APPLY NEW LOAN WITH MEMBER ID VERIFICATION & INTERACTIVE CALCULATOR */}
      {showApplyLoanModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-4xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shadow-xs">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    সদস্য আইডি যাচাই ও নতুন লোন প্রদান
                  </h3>
                  <p className="text-xs text-slate-500">
                    সদস্য: {member.fullNameBn} ({member.id}) — পূর্ববর্তী বকেয়া, লোন ইতিহাস ও পারফরম্যান্স যাচাই
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowApplyLoanModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApplyLoanSubmit} className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto text-xs">
              {/* Comprehensive Pre-Loan Verification Check */}
              <MemberLoanVerificationPanel
                report={verificationReport}
                lang={lang}
                onUseRequestedAmount={(amt) => setLoanAmount(amt)}
                onJumpToTab={(tab) => {
                  setShowApplyLoanModal(false);
                  setActiveTab(tab);
                }}
              />

              {loanMessage && (
                <div
                  className={`p-3 rounded-xl font-bold ${
                    loanMessage.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {loanMessage.text}
                </div>
              )}

              {/* Explicit Frequency & Duration Specification */}
              <div
                className={`p-3.5 rounded-2xl border space-y-3 ${
                  !applyFrequency || !applyDurationMonths
                    ? 'bg-amber-50/90 border-amber-300'
                    : 'bg-indigo-50/60 border-indigo-200'
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-extrabold text-slate-900">
                    ⚠️ অবশ্যই উল্লেখ করুন: লোনটি মাসিক নাকি সাপ্তাহিক এবং কত দিনে শেষ হবে? *
                  </span>
                  {(!applyFrequency || !applyDurationMonths) && (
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
                          setApplyFrequency(opt.id);
                          const dur = applyDurationMonths || 12;
                          setLoanInstallmentCount(getRecommendedInstallmentCount(opt.id, dur));
                          setApplyFirstDateEdited(false);
                          syncApplyFirstDate(applyDisburseDate, opt.id, applyDueDayRule, applyCustomDueDay, true);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          applyFrequency === opt.id
                            ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                            : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-extrabold text-xs">{opt.title}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            applyFrequency === opt.id ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {opt.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Duration: 6m vs 1y */}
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
                          setApplyDurationMonths(dur.months);
                          setLoanInstallmentCount(getRecommendedInstallmentCount(applyEffectiveFrequency, dur.months));
                        }}
                        className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                          applyDurationMonths === dur.months
                            ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs font-bold'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{dur.label}</div>
                        <div
                          className={`text-[10px] ${
                            applyDurationMonths === dur.months ? 'text-indigo-100' : 'text-slate-400'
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
                      value={applyDisburseDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setApplyDisburseDate(nextDate);
                        setApplyFirstDateEdited(false);
                        syncApplyFirstDate(nextDate, applyEffectiveFrequency, applyDueDayRule, applyCustomDueDay, true);
                      }}
                      className="w-full p-2.5 rounded-xl border border-blue-300 bg-white font-mono font-bold text-sm"
                    />
                    <span className="text-[11px] text-blue-800 mt-0.5 block">
                      অফিস নিজ হাতে যেকোনো তারিখ বসাতে পারবেন।
                    </span>
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">
                      প্রথম কিস্তির তারিখ {applyImmediateDisburse && verificationReport.canDisburseImmediately ? '(স্বয়ংক্রিয়)' : '(পরিবর্তনযোগ্য)'} *
                    </label>
                    <input
                      type="date"
                      required
                      value={applyComputedFirstDate}
                      disabled={applyImmediateDisburse && verificationReport.canDisburseImmediately}
                      onChange={(e) => {
                        setApplyFirstDateEdited(true);
                        setLoanFirstDate(e.target.value);
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-mono font-bold text-sm disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {applyEffectiveFrequency === 'MONTHLY' ? (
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
                            const nextDay = opt.day ?? applyCustomDueDay;
                            setApplyDueDayRule(opt.id);
                            if (opt.day) setApplyCustomDueDay(opt.day);
                            setApplyFirstDateEdited(false);
                            syncApplyFirstDate(applyDisburseDate, applyEffectiveFrequency, opt.id, nextDay, true);
                          }}
                          className={`p-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                            applyDueDayRule === opt.id
                              ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {applyDueDayRule !== 'DISBURSEMENT_DAY' && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-700">প্রতি মাসের নির্ধারিত দিন:</span>
                        <input
                          type="number"
                          min={1}
                          max={applyDueDayRule === 'RANGE_1_TO_7' ? 7 : applyDueDayRule === 'RANGE_1_TO_10' ? 10 : 31}
                          value={applyCustomDueDay}
                          onChange={(e) => {
                            const maxD = applyDueDayRule === 'RANGE_1_TO_7' ? 7 : applyDueDayRule === 'RANGE_1_TO_10' ? 10 : 31;
                            const nextDay = Math.min(maxD, Math.max(1, Number(e.target.value) || 1));
                            setApplyCustomDueDay(nextDay);
                            setApplyFirstDateEdited(false);
                            syncApplyFirstDate(applyDisburseDate, applyEffectiveFrequency, applyDueDayRule, nextDay, true);
                          }}
                          className="w-20 p-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-center"
                        />
                        <span className="text-[11px] text-slate-600">
                          তারিখ ({getDueWindowLabelBn({
                            repaymentFrequency: applyEffectiveFrequency,
                            dueDayRule: applyDueDayRule,
                            customDueDay: applyCustomDueDay,
                            disbursementDate: applyDisburseDate,
                          })})
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 font-bold text-[11px]">
                    📆 সাপ্তাহিক কিস্তি নিয়ম: লোন প্রদানের তারিখ ({applyDisburseDate}) থেকে প্রতি ৭ দিন পরপর কিস্তির তারিখ নির্ধারিত হবে।
                  </div>
                )}

                {newLoanCalc.schedule.length > 0 && (
                  <div className="p-2 rounded-xl bg-white border border-blue-200 text-blue-950 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span>
                      📅 ১ম কিস্তি: <strong className="font-mono">{newLoanCalc.schedule[0]?.dueDate}</strong>
                    </span>
                    {newLoanCalc.schedule[1] && (
                      <span>
                        ২য় কিস্তি: <strong className="font-mono">{newLoanCalc.schedule[1]?.dueDate}</strong>
                      </span>
                    )}
                    <span className="text-emerald-800">
                      শেষ কিস্তি ({toBnNumber(newLoanCalc.schedule.length)}ম):{' '}
                      <strong className="font-mono">
                        {newLoanCalc.schedule[newLoanCalc.schedule.length - 1]?.dueDate}
                      </strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Principal Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">ঋণের আসল পরিমাণ (টাকা) *</label>
                  <span className="font-mono font-bold text-blue-700 text-sm">
                    {formatCurrency(loanAmount)}
                  </span>
                </div>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={loanAmount}
                  onChange={(e) => setLoanAmount(Math.max(0, Number(e.target.value)))}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-slate-50 focus:bg-white outline-none"
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {[20000, 30000, 50000, 100000, 200000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setLoanAmount(amt)}
                      className={`px-2.5 py-1 text-xs rounded-lg border font-mono font-semibold ${
                        loanAmount === amt
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      ৳ {amt.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Rate & Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">মুনাফার হার (% বার্ষিক)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={30}
                      value={loanProfitRate}
                      onChange={(e) => setLoanProfitRate(Math.max(0, Number(e.target.value)))}
                      className="w-full p-2 rounded-xl border border-slate-300 font-mono font-bold text-xs"
                    />
                    <span className="font-bold text-slate-600">%</span>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">গণনার পদ্ধতি</label>
                  <select
                    value={loanCalcMethod}
                    onChange={(e) => setLoanCalcMethod(e.target.value as LoanCalculationMethod)}
                    className="w-full p-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                  >
                    <option value="FLAT">সরল মুনাফা (Flat Rate)</option>
                    <option value="REDUCING">হ্রাসমান ব্যালেন্স (Reducing Balance EMI)</option>
                  </select>
                </div>
              </div>

              {/* Installment Count Selection */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="font-bold text-slate-800">
                    {applyEffectiveFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} কিস্তির সংখ্যা নির্বাচন করুন *
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">কাস্টম সংখ্যা:</span>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={loanInstallmentCount}
                      onChange={(e) => setLoanInstallmentCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 p-1 rounded-lg border border-slate-300 font-mono font-bold text-center text-xs"
                    />
                    <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200">
                      {toBnNumber(loanInstallmentCount)} কিস্তি {newLoanCalc.isFractional ? '(ভগ্নাংশ)' : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {allowedInstallments.map((inst) => {
                    const isSelected = loanInstallmentCount === inst;
                    const isHalf = inst % 1 !== 0;
                    return (
                      <button
                        key={inst}
                        type="button"
                        onClick={() => setLoanInstallmentCount(inst)}
                        className={`p-2 rounded-xl border text-center transition-all ${
                          isSelected
                            ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-mono font-bold text-xs">{inst}</div>
                        <div className={`text-xs ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                          {isHalf ? 'অর্ধেকসহ' : 'কিস্তি'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Purpose */}
              <div>
                <label className="font-bold text-slate-800 block mb-1">ঋণের উদ্দেশ্য *</label>
                <input
                  type="text"
                  required
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              {/* Live Calculator Calculation Result Card */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white space-y-3">
                <span className="text-xs text-blue-200 font-bold block uppercase tracking-wider">
                  ক্যালকুলেশন ফলাফল ও কিস্তির হিসাব
                </span>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                    <span className="text-xs text-slate-300 block">মোট আসল</span>
                    <span className="font-mono font-bold text-white text-xs mt-0.5 block">
                      {formatCurrency(newLoanCalc.principal)}
                    </span>
                  </div>

                  <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                    <span className="text-xs text-emerald-300 block">মোট মুনাফা</span>
                    <span className="font-mono font-bold text-emerald-400 text-xs mt-0.5 block">
                      + {formatCurrency(newLoanCalc.totalProfitAmount)}
                    </span>
                  </div>

                  <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-400/30">
                    <span className="text-xs text-blue-200 block">মোট পরিশোধযোগ্য</span>
                    <span className="font-mono font-extrabold text-blue-300 text-xs mt-0.5 block">
                      {formatCurrency(newLoanCalc.totalPayableAmount)}
                    </span>
                  </div>

                  <div className="p-2 rounded-xl bg-indigo-500/20 border border-indigo-400/30">
                    <span className="text-xs text-indigo-200 block">মোট কিস্তি</span>
                    <span className="font-mono font-bold text-indigo-300 text-xs mt-0.5 block">
                      {toBnNumber(newLoanCalc.totalPaymentCount)} বার
                    </span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white/10 border border-white/15 text-center text-xs">
                  <span className="text-slate-300 text-xs block">
                    {applyEffectiveFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি:' : 'মাসিক কিস্তি:'}
                  </span>
                  <span className="font-mono font-bold text-emerald-300 text-base">
                    {formatCurrency(newLoanCalc.regularInstallmentAmount)}
                  </span>
                </div>
              </div>

              {/* Somiti Live Fund Availability Check */}
              <div
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  applyFundCheck.hasEnoughFunds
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
                      applyFundCheck.hasEnoughFunds
                        ? 'bg-emerald-700 text-white'
                        : 'bg-rose-700 text-white'
                    }`}
                  >
                    {applyFundCheck.hasEnoughFunds ? 'বিতরণযোগ্য তহবিল পর্যাপ্ত' : 'তহবিল অপর্যাপ্ত'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">বর্তমান ফান্ড</span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {formatCurrency(applyFundCheck.availableFundBalance, lang)}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">প্রস্তাবিত লোন</span>
                    <span className="font-mono font-extrabold text-blue-800">
                      {formatCurrency(applyFundCheck.requiredAmount, lang)}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">
                      {applyFundCheck.hasEnoughFunds ? 'বিতরণের পর ফান্ড' : 'ঘাটতি'}
                    </span>
                    <span
                      className={`font-mono font-extrabold ${
                        applyFundCheck.hasEnoughFunds ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {applyFundCheck.hasEnoughFunds
                        ? formatCurrency(applyFundCheck.remainingAfterDisbursement, lang)
                        : `- ${formatCurrency(applyFundCheck.shortfallAmount, lang)}`}
                    </span>
                  </div>
                </div>
                {!applyFundCheck.hasEnoughFunds && (
                  <p className="text-[11px] font-bold text-rose-800">
                    ⚠️ সমিতির ফান্ডে পর্যাপ্ত টাকা না থাকায় এখনই সরাসরি লোন বিতরণ করা যাবে না। চাইলে শুধু প্রস্তাবনা তৈরি করতে পারেন।
                  </p>
                )}
              </div>

              {/* Direct Disbursement Option */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyImmediateDisburse}
                    disabled={!verificationReport.canDisburseImmediately}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setApplyImmediateDisburse(checked);
                      if (checked) {
                        syncApplyFirstDate(applyDisburseDate, applyEffectiveFrequency, applyDueDayRule, applyCustomDueDay, true);
                      }
                    }}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-700"
                  />
                  <div>
                    <span className="font-extrabold text-emerald-950 block">
                      সদস্যের সম্মতি নিয়ে এখনই চূড়ান্ত অনুমোদন ও ঋণ বিতরণ করুন
                    </span>
                    <span className="text-[11px] text-emerald-800">
                      {verificationReport.canDisburseImmediately
                        ? 'ভর্তি ফি, ইনস্যুরেন্স, সঞ্চয়, নমিনী ও জামিনদার সম্পন্ন আছে — উপরের নির্ধারিত তারিখ অনুযায়ী সরাসরি সক্রিয় ও বিতরণ হবে।'
                        : 'বকেয়া ফি অথবা নমিনী/জামিনদার অপূর্ণ থাকায় আপাতত প্রস্তাবনা হিসেবে তৈরি হবে; বকেয়া/তথ্য পূর্ণ করে পরে বিতরণ করতে পারবেন।'}
                    </span>
                  </div>
                </label>

                {applyImmediateDisburse && verificationReport.canDisburseImmediately && (
                  <div className="pt-2 border-t border-emerald-200">
                    <label className="font-bold text-emerald-950 block mb-1">বিতরণ মাধ্যম *</label>
                    <select
                      value={applyDisburseMethod}
                      onChange={(e) => setApplyDisburseMethod(e.target.value as PaymentMethod)}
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

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowApplyLoanModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={applyImmediateDisburse && verificationReport.canDisburseImmediately && !applyFundCheck.hasEnoughFunds}
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold shadow-xs cursor-pointer"
                >
                  {applyImmediateDisburse && verificationReport.canDisburseImmediately
                    ? 'যাচাই করে অনুমোদন ও বিতরণ করুন'
                    : 'লোন প্রস্তাবনা তৈরি করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 2: EDIT LOAN PROPOSAL (ADMIN ADJUSTMENT BEFORE APPROVAL) */}
      {editLoanTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="flex items-center gap-2">
                <Edit className="w-5 h-5 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  ঋণ প্রস্তাবনা ও কিস্তির হিসাব সম্পাদনা ({editLoanTarget.id})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditLoanTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditLoanSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
              {/* Mode Switcher */}
              <div className="flex rounded-2xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditLoanMode('MANUAL')}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    editLoanMode === 'MANUAL'
                      ? 'bg-blue-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>ম্যানুয়ালি টাকা বসান (Manual Entry)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditLoanMode('FORMULA')}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    editLoanMode === 'FORMULA'
                      ? 'bg-blue-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>শতাংশ হার ফর্মুলা (Auto Percent)</span>
                </button>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                নোটিশ: ঋণের পরিমাণ বা কিস্তির টাকা পরিবর্তন করলে সদস্যের পূর্বের সম্মতি বাতিল হয়ে অপেক্ষমান (PENDING) হবে এবং পুনরায় সম্মতি নিশ্চিত করতে হবে।
              </div>

              {/* Frequency, Duration & Due-Day Rule in Proposal Edit */}
              <div className="p-3 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">কিস্তির ধরন *</label>
                    <select
                      value={editLoanFrequency}
                      onChange={(e) => {
                        const freq = e.target.value as RepaymentFrequency;
                        setEditLoanFrequency(freq);
                        const rec = getRecommendedInstallmentCount(freq, editLoanDurationMonths);
                        setEditLoanInstallmentCount(rec);
                        setEditManualInstallment(Math.round(editManualPayable / rec));
                      }}
                      className="w-full p-2 rounded-xl border border-indigo-300 bg-white font-bold text-xs"
                    >
                      <option value="MONTHLY">মাসিক লোন (Monthly)</option>
                      <option value="WEEKLY">সাপ্তাহিক লোন (Weekly)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">লোনের মেয়াদ *</label>
                    <select
                      value={editLoanDurationMonths}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        setEditLoanDurationMonths(m);
                        const rec = getRecommendedInstallmentCount(editLoanFrequency, m);
                        setEditLoanInstallmentCount(rec);
                        setEditManualInstallment(Math.round(editManualPayable / rec));
                      }}
                      className="w-full p-2 rounded-xl border border-indigo-300 bg-white font-bold text-xs"
                    >
                      <option value={3}>৩ মাসে শেষ (৩ মাস)</option>
                      <option value={6}>৬ মাসে শেষ (৬ মাস)</option>
                      <option value={12}>১ বছরে শেষ (১২ মাস)</option>
                      <option value={18}>১.৫ বছরে শেষ (১৮ মাস)</option>
                      <option value={24}>২ বছরে শেষ (২৪ মাস)</option>
                    </select>
                  </div>
                </div>
                {editLoanFrequency === 'MONTHLY' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">মাসিক কিস্তির তারিখ নিয়ম</label>
                      <select
                        value={editLoanDueDayRule}
                        onChange={(e) => {
                          const r = e.target.value as LoanDueDayRule;
                          setEditLoanDueDayRule(r);
                          if (r === 'RANGE_1_TO_7') setEditLoanCustomDueDay(7);
                          if (r === 'RANGE_1_TO_10') setEditLoanCustomDueDay(10);
                        }}
                        className="w-full p-2 rounded-xl border border-slate-300 bg-white font-bold text-xs"
                      >
                        <option value="DISBURSEMENT_DAY">বিতরণের তারিখ অনুযায়ী</option>
                        <option value="RANGE_1_TO_7">প্রতি মাসের ১–৭ তারিখের মধ্যে</option>
                        <option value="RANGE_1_TO_10">প্রতি মাসের ১০ তারিখ (১–১০)</option>
                        <option value="CUSTOM_DAY">নির্দিষ্ট তারিখ (১–৩১)</option>
                      </select>
                    </div>
                    {editLoanDueDayRule !== 'DISBURSEMENT_DAY' && (
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">নির্ধারিত দিন (তারিখ)</label>
                        <input
                          type="number"
                          min={1}
                          max={editLoanDueDayRule === 'RANGE_1_TO_7' ? 7 : editLoanDueDayRule === 'RANGE_1_TO_10' ? 10 : 31}
                          value={editLoanCustomDueDay}
                          onChange={(e) => {
                            const maxD = editLoanDueDayRule === 'RANGE_1_TO_7' ? 7 : editLoanDueDayRule === 'RANGE_1_TO_10' ? 10 : 31;
                            setEditLoanCustomDueDay(Math.min(maxD, Math.max(1, Number(e.target.value) || 1)));
                          }}
                          className="w-full p-2 rounded-xl border border-slate-300 bg-white font-mono font-bold text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Mode 1: Manual Custom Amounts */}
              {editLoanMode === 'MANUAL' ? (
                <div className="space-y-4">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">
                      অনুমোদিত ঋণের মূলধন (টাকা) *
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={500}
                      required
                      value={editLoanAmount}
                      onChange={(e) => {
                        const newPrincipal = Math.max(0, Number(e.target.value));
                        setEditLoanAmount(newPrincipal);
                        const newPayable = newPrincipal + editManualProfit;
                        setEditManualPayable(newPayable);
                        setEditManualInstallment(Math.round(newPayable / editLoanInstallmentCount));
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        মোট মুনাফার টাকা (টাকা) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        required
                        value={editManualProfit}
                        onChange={(e) => {
                          const profit = Math.max(0, Number(e.target.value));
                          setEditManualProfit(profit);
                          const newPayable = editLoanAmount + profit;
                          setEditManualPayable(newPayable);
                          setEditManualInstallment(Math.round(newPayable / editLoanInstallmentCount));
                        }}
                        className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-emerald-800 bg-white"
                      />
                      <span className="text-xs text-slate-500 block mt-0.5">
                        হিসাব অনুযায়ী মুনাফা: {editLoanAmount > 0 ? ((editManualProfit / editLoanAmount) * 100).toFixed(1) : 0}%
                      </span>
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        মোট পরিশোধযোগ্য টাকা (টাকা) *
                      </label>
                      <input
                        type="number"
                        min={editLoanAmount}
                        step={100}
                        required
                        value={editManualPayable}
                        onChange={(e) => {
                          const payable = Math.max(editLoanAmount, Number(e.target.value));
                          setEditManualPayable(payable);
                          setEditManualProfit(Math.max(0, payable - editLoanAmount));
                          setEditManualInstallment(Math.round(payable / editLoanInstallmentCount));
                        }}
                        className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-extrabold text-blue-900 bg-white"
                      />
                      <span className="text-xs text-slate-500 block mt-0.5">
                        মূলধন + মোট মুনাফা
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                    <label className="font-bold text-emerald-950 block text-xs">
                      মাসিক কিস্তির পরিমাণ (টাকা) * — ম্যানুয়ালি বসান:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={100}
                        step={50}
                        required
                        value={editManualInstallment}
                        onChange={(e) => setEditManualInstallment(Math.max(1, Number(e.target.value)))}
                        className="flex-1 p-2.5 rounded-xl border border-emerald-300 bg-white font-mono font-extrabold text-emerald-900 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEditManualInstallment(Math.round(editManualPayable / editLoanInstallmentCount));
                        }}
                        className="px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shrink-0 cursor-pointer shadow-2xs"
                        title="মোট পরিশোধযোগ্য ভাগ কিস্তির সংখ্যা"
                      >
                        স্বাভাবিক গড় কিস্তি
                      </button>
                    </div>
                    <span className="text-xs text-emerald-800 block">
                      উদাঃ প্রতি মাসে ঠিক ৳৫,০০০ করে কিস্তি দিতে চাইলে এখানে সরাসরি ৳৫,০০০ লিখুন।
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-800">
                        কিস্তির সংখ্যা নির্বাচন করুন ({editLoanInstallmentCount} কিস্তি)
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={0.5}
                        value={editLoanInstallmentCount}
                        onChange={(e) => {
                          const v = Math.max(1, Number(e.target.value) || 1);
                          setEditLoanInstallmentCount(v);
                          setEditManualInstallment(Math.round(editManualPayable / v));
                        }}
                        className="w-20 p-1 rounded-lg border border-slate-300 font-mono font-bold text-center text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {allowedEditInstallments.map((inst) => (
                        <button
                          key={inst}
                          type="button"
                          onClick={() => {
                            setEditLoanInstallmentCount(inst);
                            setEditManualInstallment(Math.round(editManualPayable / inst));
                          }}
                          className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                            editLoanInstallmentCount === inst
                              ? 'bg-blue-700 text-white border-blue-700 font-bold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono text-xs">{inst}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Mode 2: Formula Based */
                <div className="space-y-4">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">সংশোধিত ঋণের পরিমাণ (টাকা) *</label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      required
                      value={editLoanAmount}
                      onChange={(e) => setEditLoanAmount(Math.max(0, Number(e.target.value)))}
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">মুনাফার হার (% বার্ষিক)</label>
                      <input
                        type="number"
                        step={0.5}
                        value={editLoanProfitRate}
                        onChange={(e) => setEditLoanProfitRate(Number(e.target.value))}
                        className="w-full p-2 rounded-xl border border-slate-300 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">গণনার পদ্ধতি</label>
                      <select
                        value={editLoanCalcMethod}
                        onChange={(e) => setEditLoanCalcMethod(e.target.value as LoanCalculationMethod)}
                        className="w-full p-2 rounded-xl border border-slate-300 font-semibold"
                      >
                        <option value="FLAT">সরল মুনাফা (Flat)</option>
                        <option value="REDUCING">হ্রাসমান ব্যালেন্স (Reducing)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-800">কিস্তির সংখ্যা নির্বাচন করুন</label>
                      <input
                        type="number"
                        min={1}
                        step={0.5}
                        value={editLoanInstallmentCount}
                        onChange={(e) => setEditLoanInstallmentCount(Math.max(1, Number(e.target.value) || 1))}
                        className="w-20 p-1 rounded-lg border border-slate-300 font-mono font-bold text-center text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {allowedEditInstallments.map((inst) => (
                        <button
                          key={inst}
                          type="button"
                          onClick={() => setEditLoanInstallmentCount(inst)}
                          className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                            editLoanInstallmentCount === inst
                              ? 'bg-blue-700 text-white border-blue-700 font-bold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono text-xs">{inst}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">প্রথম কিস্তির তারিখ</label>
                  <input
                    type="date"
                    required
                    value={editLoanFirstDate}
                    onChange={(e) => setEditLoanFirstDate(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">উদ্দেশ্য</label>
                  <input
                    type="text"
                    value={editLoanPurpose}
                    onChange={(e) => setEditLoanPurpose(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">সম্পাদনার কারণ / অডিট নোট *</label>
                <input
                  type="text"
                  required
                  placeholder="উদাঃ সদস্যের অনুরোধে কিস্তি ও মুনাফা ম্যানুয়ালি সমন্বয়"
                  value={editLoanReason}
                  onChange={(e) => setEditLoanReason(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              {/* Live Preview Card */}
              <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-blue-200 font-bold uppercase">
                    {editLoanMode === 'MANUAL' ? 'ম্যানুয়াল হিসাবের সারসংক্ষেপ:' : 'নতুন হিসাবের রূপরেখা:'}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    {editLoanInstallmentCount} কিস্তি
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs font-mono">
                  <div className="p-1.5 rounded-lg bg-white/5 border border-white/10">
                    <span className="text-xs text-slate-400 block">আসল মূলধন:</span>
                    <span className="font-bold text-white">{formatCurrency(editLoanAmount)}</span>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white/5 border border-white/10">
                    <span className="text-xs text-emerald-300 block">মোট মুনাফা:</span>
                    <span className="font-bold text-emerald-400">
                      + {formatCurrency(editLoanMode === 'MANUAL' ? editManualProfit : editLoanCalc.totalProfitAmount)}
                    </span>
                  </div>
                  <div className="p-1.5 rounded-lg bg-blue-500/20 border border-blue-400/30">
                    <span className="text-xs text-blue-300 block">মোট পরিশোধযোগ্য:</span>
                    <span className="font-extrabold text-blue-300">
                      {formatCurrency(editLoanMode === 'MANUAL' ? editManualPayable : editLoanCalc.totalPayableAmount)}
                    </span>
                  </div>
                  <div className="p-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30">
                    <span className="text-xs text-emerald-300 block">মাসিক কিস্তি:</span>
                    <span className="font-extrabold text-emerald-300">
                      {formatCurrency(editLoanMode === 'MANUAL' ? editManualInstallment : editLoanCalc.regularInstallmentAmount)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditLoanTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold shadow-xs cursor-pointer"
                >
                  {editLoanMode === 'MANUAL' ? 'ম্যানুয়াল হিসাব সংরক্ষণ করুন' : 'হালনাগাদ ও সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 3: RECORD MEMBER CONSENT */}
      {consentTargetLoan && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-amber-50/80 shrink-0">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-amber-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  সদস্যের ঋণ সম্মতিপত্র গ্রহণ (Member Consent)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConsentTargetLoan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRecordConsent} className="p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
              <p className="text-slate-600 leading-relaxed">
                ঋণ অনুমোদনের পূর্বে সদস্যকে ঋণের পরিমাণ, মোট মুনাফা, মোট পরিশোধযোগ্য টাকা, কিস্তির সংখ্যা, নিয়মিত মাসিক কিস্তি এবং শেষ কিস্তির টাকা স্পষ্টভাবে অবহিত করে তার আনুষ্ঠানিক সম্মতি লিপিবদ্ধ করুন।
              </p>

              {/* Full Financial Disclosure Card */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex justify-between border-b border-slate-200 pb-1.5">
                  <span className="text-slate-500 font-bold">সদস্যের নাম:</span>
                  <span className="font-bold text-slate-900">{member.fullNameBn} ({member.id})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ঋণের আসল পরিমাণ:</span>
                  <span className="font-mono font-bold text-blue-900">{formatCurrency(consentTargetLoan.approvedAmount || consentTargetLoan.requestedAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">মোট মুনাফা:</span>
                  <span className="font-mono font-bold text-emerald-700">+ {formatCurrency(consentTargetLoan.totalProfitAmount || (consentTargetLoan.totalPayableAmount - consentTargetLoan.approvedAmount))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">সর্বমোট পরিশোধযোগ্য:</span>
                  <span className="font-mono font-extrabold text-blue-950 text-sm">{formatCurrency(consentTargetLoan.totalPayableAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">কিস্তির সংখ্যা:</span>
                  <span className="font-bold text-slate-800">{toBnNumber(consentTargetLoan.installmentCount || consentTargetLoan.totalInstallments)} কিস্তি</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">মাসিক কিস্তি:</span>
                  <span className="font-mono font-bold text-emerald-800">{formatCurrency(consentTargetLoan.regularInstallmentAmount || consentTargetLoan.monthlyInstallmentAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">প্রথম কিস্তির তারিখ:</span>
                  <span className="font-mono font-bold text-slate-700">{consentTargetLoan.firstInstallmentDate || consentTargetLoan.nextInstallmentDueDate || '—'}</span>
                </div>
              </div>

              {/* Consent Acknowledgment Checkbox */}
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={consentAcknowledged}
                  onChange={(e) => setConsentAcknowledged(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-blue-600 accent-blue-600"
                />
                <span className="text-xs text-amber-950 font-bold leading-relaxed">
                  আমি (সদস্য) উপরোক্ত ঋণের পরিমাণ, সার্ভিস চার্জ, কিস্তির সংখ্যা ও পরিশোধের সময়সূচির প্রতিটি শর্ত বিস্তারিতভাবে জেনে, বুঝে সম্পূর্ণ সন্তুষ্টির সাথে সম্মতি জ্ঞাপন করছি।
                </span>
              </label>

              <div>
                <label className="font-bold text-slate-800 block mb-1">সম্মতি গ্রহণ সংক্রান্ত নোট / মন্তব্য</label>
                <textarea
                  rows={2}
                  value={consentNote}
                  onChange={(e) => setConsentNote(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConsentTargetLoan(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!consentAcknowledged}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold shadow-xs cursor-pointer"
                >
                  সম্মতি নিশ্চিত ও রেকর্ড করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 4: FINAL APPROVAL & DISBURSEMENT */}
      {disburseTargetLoan && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-emerald-50 shrink-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  সদস্য আইডি যাচাই ও ঋণ চূড়ান্ত অনুমোদন ও বিতরণ ডেস্ক ({disburseTargetLoan.id})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDisburseTargetLoan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFinalDisburseSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
              <MemberLoanVerificationPanel
                report={verificationReport}
                lang={lang}
                compact={true}
              />

              {/* Integrity Checklist */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="font-bold text-slate-800 block text-xs">বিতরণ পূর্ববর্তী চেকলিস্ট:</span>

                <div className="flex items-center justify-between">
                  <span>১. লোন একাউন্ট সম্পূর্ণতা (ফি ও আমানত):</span>
                  {eligibility.isEligible ? (
                    <span className="text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> শর্ত পূরণ হয়েছে
                    </span>
                  ) : (
                    <span className="text-rose-600 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> বকেয়া রয়েছে
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <span>২. সদস্যের সম্মতিপত্র (Member Consent):</span>
                  {disburseTargetLoan.memberConsentStatus === 'CONSENTED' ? (
                    <span className="text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> সম্মতি নথিভুক্ত
                    </span>
                  ) : (
                    <span className="text-rose-600 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> সম্মতি অনুপস্থিত
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span>৩. সমিতির ফান্ডে পর্যাপ্ত টাকা (Available Fund):</span>
                  {disburseFundCheck.hasEnoughFunds ? (
                    <span className="text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> পর্যাপ্ত তহবিল আছে
                    </span>
                  ) : (
                    <span className="text-rose-600 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> তহবিল অপর্যাপ্ত
                    </span>
                  )}
                </div>
              </div>

              {/* Somiti Live Fund Availability Breakdown */}
              <div
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  disburseFundCheck.hasEnoughFunds
                    ? 'bg-blue-50 border-blue-200'
                    : 'bg-rose-50 border-rose-300'
                }`}
              >
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">সমিতির ফান্ড</span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {formatCurrency(disburseFundCheck.availableFundBalance, lang)}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-blue-700 block">বিতরণযোগ্য মূলধন</span>
                    <span className="font-mono font-extrabold text-blue-950">
                      {formatCurrency(disburseFundCheck.requiredAmount, lang)}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] text-slate-500 block">
                      {disburseFundCheck.hasEnoughFunds ? 'বিতরণ পরবর্তী ফান্ড' : 'ফান্ড ঘাটতি'}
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
                    ⚠️ সমিতির ফান্ডে পর্যাপ্ত টাকা না থাকায় এখনই লোন বিতরণ করা যাবে না। অনুগ্রহ করে আগে ফান্ডে পর্যাপ্ত তহবিল নিশ্চিত করুন।
                  </p>
                )}
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-700">কিস্তির ধরন ও মেয়াদ: </span>
                  <span className="font-extrabold text-blue-800">
                    {disburseTargetLoan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'মাসিক কিস্তি'} ·{' '}
                    {formatLoanDurationLabelBn(disburseTargetLoan.durationMonths || disburseTargetLoan.tenureMonths)}
                  </span>
                </div>
                <span className="font-mono font-bold text-slate-600">
                  মোট {toBnNumber(disburseTargetLoan.totalInstallments || disburseTargetLoan.installmentCount)}টি কিস্তি
                </span>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">
                  কত তারিখে লোন দিবেন (ঋণ বিতরণের তারিখ) *
                </label>
                <input
                  type="date"
                  required
                  value={disburseDate}
                  onChange={(e) => setDisburseDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-xs font-bold bg-white"
                />
              </div>

              {(disburseTargetLoan.repaymentFrequency || 'MONTHLY') === 'MONTHLY' && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-800 block">
                    প্রতি মাসের কিস্তি পরিশোধের তারিখ নিয়ম নির্ধারণ করুন *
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
                const freq: RepaymentFrequency = disburseTargetLoan.repaymentFrequency || 'MONTHLY';
                const totalSteps = disburseTargetLoan.totalInstallments || disburseTargetLoan.installmentCount || 12;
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
                <label className="font-bold text-slate-800 block mb-1">বিতরণ মাধ্যম (Disbursement Method) *</label>
                <select
                  value={disburseMethod}
                  onChange={(e) => setDisburseMethod(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-bold bg-white"
                >
                  <option value="CASH">নগদ ক্যাশ (Cash in Hand)</option>
                  <option value="BANK">ব্যাংক ট্রান্সফার (Bank Transfer)</option>
                  <option value="BKASH">বিকাশ (bKash)</option>
                  <option value="NAGAD">নগদ (Nagad)</option>
                  <option value="ROCKET">রকেট (Rocket)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">ভাউচার / লেনদেন রেফারেন্স নম্বর</label>
                <input
                  type="text"
                  value={disburseRef}
                  onChange={(e) => setDisburseRef(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-xs font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">অনুমোদন নোট / রেজোলিউশন</label>
                <input
                  type="text"
                  value={disburseNote}
                  onChange={(e) => setDisburseNote(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDisburseTargetLoan(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!eligibility.isEligible || disburseTargetLoan.memberConsentStatus !== 'CONSENTED' || !disburseFundCheck.hasEnoughFunds}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold shadow-xs cursor-pointer"
                >
                  অনুমোদন ও বিতরণ সম্পন্ন করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 5: INSTALLMENT SCHEDULE TABLE MODAL */}
      {scheduleTargetLoan && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    পরিশোধের সম্পূর্ণ কিস্তি সময়সূচি ({scheduleTargetLoan.id})
                  </h3>
                  <p className="text-xs text-slate-500">
                    মোট পরিশোধযোগ্য: ৳ {scheduleTargetLoan.totalPayableAmount?.toLocaleString()} · মোট কিস্তি: {toBnNumber(scheduleTargetLoan.installmentCount || scheduleTargetLoan.totalInstallments)}টি
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScheduleTargetLoan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 overflow-y-auto">
              <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-xs">
                      <th className="py-2.5 px-3">কিস্তি নং</th>
                      <th className="py-2.5 px-3">পরিশোধের তারিখ</th>
                      <th className="py-2.5 px-3 text-right">আসল অংশ</th>
                      <th className="py-2.5 px-3 text-right">মুনাফা অংশ</th>
                      <th className="py-2.5 px-3 text-right">কিস্তির টাকা</th>
                      <th className="py-2.5 px-3 text-center">স্ট্যাটাস</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {(scheduleTargetLoan.schedule || []).map((item) => (
                      <tr key={item.installmentNumber} className={item.isFractional ? 'bg-amber-50/50' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 px-3 font-bengali font-bold text-slate-800">
                          {item.label || `কিস্তি নং ${toBnNumber(item.installmentNumber)}`}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-mono font-bold text-slate-900 block">
                            {item.status === 'PAID' && item.paidDate ? item.paidDate : item.dueDate}
                          </span>
                          {item.status === 'PAID' && item.paidDate ? (
                            <span className="text-[11px] text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 font-sans font-bold inline-block mt-0.5">
                              পরিশোধিত তারিখ (নির্ধারিত: {item.dueDate})
                            </span>
                          ) : (
                            <span className="text-xs text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 font-sans font-medium inline-block mt-0.5">
                              নির্ধারিত কিস্তির তারিখ
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700">৳ {item.principalAmount.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-700">৳ {item.profitAmount.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-blue-900">৳ {item.totalAmount.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-center font-bengali">
                          <div className="inline-flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                              item.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                            }`}>
                              {item.status === 'PAID' ? 'পরিশোধিত' : 'অপেক্ষমান'}
                            </span>
                            {item.status === 'PAID' && onViewReceipt && (() => {
                              const matchR =
                                receipts.find(
                                  (r) =>
                                    r.postedStatus !== 'REVERSED' &&
                                    r.type === 'LOAN_INSTALLMENT' &&
                                    (!r.loanId || r.loanId === scheduleTargetLoan.id) &&
                                    !r.detailsNote?.includes('বিতরণ') &&
                                    !r.detailsNote?.includes('Disbursed') &&
                                    r.installmentNumber === item.installmentNumber
                                ) ||
                                receipts.find(
                                  (r) =>
                                    r.postedStatus !== 'REVERSED' &&
                                    r.type === 'LOAN_INSTALLMENT' &&
                                    (!r.loanId || r.loanId === scheduleTargetLoan.id) &&
                                    !r.detailsNote?.includes('বিতরণ') &&
                                    !r.detailsNote?.includes('Disbursed') &&
                                    ((item.paidDate && r.paymentDate === item.paidDate) ||
                                      r.detailsNote?.includes(`${item.installmentNumber} নং কিস্তি`))
                                );
                              return matchR ? (
                                <button
                                  type="button"
                                  onClick={() => onViewReceipt(matchR.receiptNumber)}
                                  className="px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs cursor-pointer"
                                >
                                  রসিদ
                                </button>
                              ) : null;
                            })()}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setScheduleTargetLoan(null)}
                className="px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 6: DOCUMENT LIGHTBOX PREVIEW */}
      {previewDoc && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-4 border-b border-slate-200 bg-slate-50 shrink-0">
              <h3 className="text-sm font-bold text-slate-900">{previewDoc.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex items-center justify-center bg-slate-900">
              <img
                src={sanitizeSafeUrl(previewDoc.url)}
                alt={previewDoc.title}
                className="max-h-[70vh] object-contain rounded-xl border border-slate-700"
              />
            </div>
            <div className="p-3 border-t border-slate-200 bg-slate-50 flex justify-between items-center shrink-0 text-xs">
              <a
                href={sanitizeSafeUrl(previewDoc.url)}
                target="_blank"
                rel="noopener noreferrer"
                download
                className="text-blue-700 font-bold hover:underline"
              >
                ডাউনলোড করুন / নতুন ট্যাবে খুলুন
              </a>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-200 text-slate-800 font-bold"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: FEE WAIVER */}
      {showWaiveModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <h3 className="text-sm font-bold text-slate-900">{showWaiveModal.title}</h3>
              <button onClick={() => setShowWaiveModal(null)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleWaiveSubmit} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <p className="text-slate-600 leading-relaxed">
                অনুমোদিত দাপ্তরিক নীতিমালার আলোকে শর্ত মওকুফ করার কারণ লিপিবদ্ধ করুন। এটি অডিট লগে স্থায়ীভাবে সংরক্ষিত থাকবে।
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">মওকুফের কারণ *</label>
                <textarea
                  required
                  rows={2}
                  value={waiveReason}
                  onChange={(e) => setWaiveReason(e.target.value)}
                  placeholder="উদাঃ ব্যবস্থাপনা কমিটির বিশেষ রেজোলিউশন নং ৪"
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWaiveModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300"
                >
                  বাতিল
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-700 text-white font-bold">
                  মওকুফ নিশ্চিত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: EDIT BANK-STYLE MEMBER PROFILE INFORMATION */}
      {showEditMemberModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="p-3.5 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  সদস্যের ব্যক্তিগত ও ব্যাংকিং প্রোফাইল সম্পাদনা ({member.id})
                </h3>
                <p className="text-[11px] text-slate-500">পরিচিতি, আয়, ঠিকানা, পে-আউট ব্যাংক/ওয়ালেট ও ক্রেডিট নোটস আপডেট করুন</p>
              </div>
              <button onClick={() => setShowEditMemberModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleEditMemberSubmit} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">নাম (বাংলা) *</label>
                  <input
                    type="text"
                    required
                    value={editForm.fullNameBn}
                    onChange={(e) => setEditForm({ ...editForm, fullNameBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">নাম (English)</label>
                  <input
                    type="text"
                    value={editForm.fullNameEn}
                    onChange={(e) => setEditForm({ ...editForm, fullNameEn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মূল মোবাইল নম্বর *</label>
                  <input
                    type="tel"
                    required
                    value={editForm.mobileNumber}
                    onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বিকল্প মোবাইল নম্বর</label>
                  <input
                    type="tel"
                    value={editForm.secondaryMobile}
                    onChange={(e) => setEditForm({ ...editForm, secondaryMobile: e.target.value })}
                    placeholder="01XXXXXXXXX"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">NID নম্বর *</label>
                  <input
                    type="text"
                    required
                    value={editForm.nidNumber}
                    onChange={(e) => setEditForm({ ...editForm, nidNumber: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সদস্যের Gmail / ইমেইল</label>
                  <input
                    type="email"
                    value={editForm.linkedGoogleEmail}
                    onChange={(e) => setEditForm({ ...editForm, linkedGoogleEmail: e.target.value, email: e.target.value })}
                    placeholder="member@gmail.com"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পিতা / স্বামীর নাম</label>
                  <input
                    type="text"
                    value={editForm.fatherOrHusbandName}
                    onChange={(e) => setEditForm({ ...editForm, fatherOrHusbandName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মাতার নাম</label>
                  <input
                    type="text"
                    value={editForm.motherName}
                    onChange={(e) => setEditForm({ ...editForm, motherName: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পেশা</label>
                  <input
                    type="text"
                    value={editForm.occupation}
                    onChange={(e) => setEditForm({ ...editForm, occupation: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মাসিক আয় (টাকা)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.monthlyIncome}
                    onChange={(e) => setEditForm({ ...editForm, monthlyIncome: Math.max(0, Number(e.target.value)) })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লিঙ্গ</label>
                  <select
                    value={editForm.gender}
                    onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">নির্বাচন করুন</option>
                    <option value="পুরুষ">পুরুষ</option>
                    <option value="মহিলা">মহিলা</option>
                    <option value="অন্যান্য">অন্যান্য</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বৈবাহিক অবস্থা</label>
                  <select
                    value={editForm.maritalStatus}
                    onChange={(e) => setEditForm({ ...editForm, maritalStatus: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">নির্বাচন করুন</option>
                    <option value="বিবাহিত">বিবাহিত</option>
                    <option value="অবিবাহিত">অবিবাহিত</option>
                    <option value="অন্যান্য">অন্যান্য</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">রক্তের গ্রুপ</label>
                  <input
                    type="text"
                    placeholder="যেমন: B+"
                    value={editForm.bloodGroup}
                    onChange={(e) => setEditForm({ ...editForm, bloodGroup: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পরিবারের সদস্য সংখ্যা</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.familyMembersCount}
                    onChange={(e) => setEditForm({ ...editForm, familyMembersCount: Math.max(0, Number(e.target.value)) })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-3">
                <span className="font-extrabold text-blue-950 block">ব্যাংক / মোবাইল ব্যাংকিং পে-আউট তথ্য</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">পে-আউট মাধ্যম</label>
                    <select
                      value={editForm.payoutAccountType}
                      onChange={(e) => setEditForm({ ...editForm, payoutAccountType: e.target.value as PaymentMethod })}
                      className="w-full p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    >
                      <option value="CASH">নগদ (CASH)</option>
                      <option value="BKASH">বিকাশ (bKash)</option>
                      <option value="NAGAD">নগদ (Nagad)</option>
                      <option value="ROCKET">রকেট (Rocket)</option>
                      <option value="BANK">ব্যাংক একাউন্ট (BANK)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">একাউন্ট / ওয়ালেট নম্বর</label>
                    <input
                      type="text"
                      value={editForm.payoutAccountNumber}
                      onChange={(e) => setEditForm({ ...editForm, payoutAccountNumber: e.target.value })}
                      placeholder="ওয়ালেট বা ব্যাংক একাউন্ট নম্বর"
                      className="w-full p-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">ব্যাংকের নাম (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={editForm.bankName}
                      onChange={(e) => setEditForm({ ...editForm, bankName: e.target.value })}
                      className="w-full p-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">শাখার নাম (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={editForm.bankBranch}
                      onChange={(e) => setEditForm({ ...editForm, bankBranch: e.target.value })}
                      className="w-full p-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">বর্তমান ঠিকানা</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value, presentAddress: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">স্থায়ী ঠিকানা (যদি ভিন্ন হয়)</label>
                <input
                  type="text"
                  value={editForm.permanentAddress}
                  onChange={(e) => setEditForm({ ...editForm, permanentAddress: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">ক্রেডিট নোট / পর্যবেক্ষণ</label>
                <textarea
                  rows={2}
                  value={editForm.adminNotes}
                  onChange={(e) => setEditForm({ ...editForm, adminNotes: e.target.value })}
                  placeholder="সদস্যের লেনদেনের আচরণ বা বিশেষ পর্যবেক্ষণ লিখুন..."
                  className="w-full p-2.5 rounded-xl border border-slate-300 resize-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditMemberModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer">
                  সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: DELETE CONFIRMATION & SAFETY CHECK */}
      {showDeleteModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-rose-50/80 shrink-0">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <h3 className="text-sm sm:text-base font-bold font-display">সদস্য মুছে ফেলার যাচাইকরণ</h3>
              </div>
              <button onClick={() => setShowDeleteModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">সদস্যের নাম:</span>
                  <span className="font-bold text-slate-900">{member.fullNameBn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">মেম্বার আইডি:</span>
                  <span className="font-mono font-bold text-blue-700">{member.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">বকেয়া ঋণ:</span>
                  <span className="font-mono font-bold text-amber-800">৳{memberTotals.remainingLoanPrincipal}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">সঞ্চয় স্থিতি:</span>
                  <span className="font-mono font-bold text-emerald-800">৳{memberTotals.currentSavingsBalance}</span>
                </div>
              </div>

              {deleteBlockReason ? (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
                  <div className="font-bold flex items-center gap-1.5 text-rose-700">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>আর্থিক নিরাপত্তার বিধিনিষেধ: ডিলিট স্থগিত</span>
                  </div>
                  <p className="leading-relaxed">{deleteBlockReason}</p>
                </div>
              ) : (
                <>
                  <p className="text-slate-600 leading-relaxed">
                    আপনি কি নিশ্চিত যে আপনি <strong>{member.fullNameBn} ({member.id})</strong>-এর রেকর্ড স্থায়ীভাবে মুছে ফেলতে চান?
                  </p>
                  <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDeleteModal(false)}
                      className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                    >
                      বাতিল
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteMember}
                      className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                    >
                      যাচাই করে মুছে ফেলুন
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: ADMIN PAYMENT ENTRY (SUPPORTS COMBINED INSTALLMENT + SAVINGS) */}
      {showAdminPaymentModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <h3 className="text-sm font-bold text-slate-900">সদস্যের পেমেন্ট এন্ট্রি ও পোস্টিং</h3>
              <button onClick={() => setShowAdminPaymentModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (submittingRef.current || isSubmittingPay) return;
                submittingRef.current = true;
                setIsSubmittingPay(true);
                setPayFeedback(null);

                try {
                  const instAmt =
                    payType === 'LOAN_INSTALLMENT' || payType === 'COMBINED' ? Number(payAmount) || 0 : 0;
                  const savAmt =
                    payType === 'SAVINGS_DEPOSIT'
                      ? Number(payAmount) || 0
                      : payType === 'COMBINED'
                      ? Number(paySavingsPart) || 0
                      : 0;
                  const admAmt = payType === 'ADMISSION_FEE' ? Number(payAmount) || 0 : 0;
                  const insAmt = payType === 'INSURANCE_FEE' ? Number(payAmount) || 0 : 0;

                  if (instAmt + savAmt + admAmt + insAmt <= 0) {
                    setPayFeedback('টাকার পরিমাণ ০ টাকার বেশি হতে হবে।');
                    return;
                  }

                  const postRes = memberService.recordDirectCollection({
                    memberId: member.id,
                    installmentAmount: instAmt,
                    savingsAmount: savAmt,
                    admissionFeeAmount: admAmt,
                    insuranceFeeAmount: insAmt,
                    paymentMethod: payMethod,
                    paymentDate: payDate || undefined,
                    transactionReference: payRef.trim() || undefined,
                    notes:
                      payType === 'COMBINED'
                        ? 'অফিস সরাসরি কিস্তি + সঞ্চয় একত্রে গ্রহণ'
                        : 'অফিস সরাসরি পেমেন্ট এন্ট্রি',
                    actor: 'সমিতি কর্তৃপক্ষ',
                  });

                  if (postRes.success) {
                    if (postRes.transaction) {
                      onAddTransaction?.(postRes.transaction);
                    }
                    refreshAll();
                    setShowAdminPaymentModal(false);
                    setPayRef('');
                    if (postRes.receipt && onViewReceipt) {
                      onViewReceipt(postRes.receipt.receiptNumber);
                    } else {
                      showBanner(postRes.message || 'সফলভাবে লেজারে পোস্ট হয়েছে।');
                    }
                  } else {
                    setPayFeedback(postRes.message || 'পেমেন্ট পোস্ট করা যায়নি।');
                  }
                } finally {
                  setIsSubmittingPay(false);
                  submittingRef.current = false;
                }
              }}
              className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto"
            >
              <div>
                <label className="block font-bold text-slate-700 mb-1">লেনদেনের ধরন *</label>
                <select
                  value={payType}
                  onChange={(e) => {
                    const nextType = e.target.value as any;
                    setPayType(nextType);
                    setPayFeedback(null);
                    if (nextType === 'COMBINED' && paySavingsPart <= 0) {
                      setPaySavingsPart(500);
                    }
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                >
                  <option value="LOAN_INSTALLMENT">শুধু ঋণ কিস্তি আদায় (রশিদ ইস্যু হবে)</option>
                  <option value="COMBINED">কিস্তি + সঞ্চয় একসাথে জমা (কিস্তির রশিদ ইস্যু হবে)</option>
                  <option value="SAVINGS_DEPOSIT">শুধু সঞ্চয় আমানত জমা (রশিদ ইস্যু হবে না)</option>
                  <option value="ADMISSION_FEE">ভর্তি ফি গ্রহণ</option>
                  <option value="INSURANCE_FEE">ইনস্যুরেন্স ফান্ড জমা</option>
                </select>
              </div>

              {payType === 'COMBINED' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                  <div>
                    <label className="block font-bold text-emerald-900 mb-1">কিস্তির টাকা *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                      className="w-full p-2.5 rounded-xl border border-emerald-300 bg-white font-mono font-bold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-blue-900 mb-1">সঞ্চয়ের টাকা *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={paySavingsPart}
                      onChange={(e) => setPaySavingsPart(Number(e.target.value) || 0)}
                      className="w-full p-2.5 rounded-xl border border-blue-300 bg-white font-mono font-bold text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-between text-[11px] font-bold text-slate-700 pt-1 border-t border-emerald-200/70">
                    <span>মোট একত্রিত জমা:</span>
                    <span className="font-mono text-sm text-emerald-900">
                      {formatCurrency((Number(payAmount) || 0) + (Number(paySavingsPart) || 0), lang)}
                    </span>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {payType === 'SAVINGS_DEPOSIT' ? 'সঞ্চয় জমার পরিমাণ *' : 'টাকার পরিমাণ *'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                  />
                  {payType === 'SAVINGS_DEPOSIT' && (
                    <p className="text-[11px] text-amber-800 mt-1 font-semibold">
                      নোট: শুধু সঞ্চয় জমায় আলাদা রশিদ তৈরি হয় না, সরাসরি সঞ্চয় লেজারে যোগ হবে।
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পেমেন্ট মেথড *</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="CASH">ক্যাশ (Cash)</option>
                    <option value="BKASH">বিকাশ (bKash)</option>
                    <option value="NAGAD">নগদ (Nagad)</option>
                    <option value="ROCKET">রকেট (Rocket)</option>
                    <option value="BANK">ব্যাংক ট্রান্সফার (Bank)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">রেফারেন্স / ট্রানজেকশন (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="ফাঁকা থাকলে রসিদে থাকবে না"
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-xs"
                />
              </div>

              {(() => {
                if (payType !== 'LOAN_INSTALLMENT' && payType !== 'COMBINED') return null;
                const conflict = memberService.findConflictingMonthlyInstallmentReceipt(
                  member.id,
                  payDate || new Date().toISOString().split('T')[0]
                );
                if (!conflict) return null;
                return (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold text-[11px] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      সতর্কতা: এই মাসে ({(payDate || '').slice(0, 7)}) ইতিমধ্যেই রসিদ #{conflict.receiptNumber} ({conflict.paymentDate}) জমা রয়েছে! একই মাসে ডাবল কিস্তি গ্রহণ করা যাবে না।
                    </span>
                  </div>
                );
              })()}

              {payFeedback && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold text-[11px]">
                  {payFeedback}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminPaymentModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPay}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmittingPay && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{payType === 'SAVINGS_DEPOSIT' ? 'সঞ্চয় জমা সম্পন্ন করুন' : 'পোস্ট ও রসিদ ইস্যু করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: ADMIN SAVINGS WITHDRAWAL */}
      {showWithdrawalModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-rose-50/80 shrink-0">
              <div className="flex items-center gap-2">
                <ArrowUpRight className="w-4 h-4 text-rose-700" />
                <h3 className="text-sm font-bold text-slate-900">সদস্যের সঞ্চয় উত্তোলন এন্ট্রি</h3>
              </div>
              <button onClick={() => setShowWithdrawalModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setIsSubmittingWth(true);
                setWthError(null);
                const res = memberService.recordSavingsWithdrawal({
                  memberId: member.id,
                  amount: Number(wthAmount) || 0,
                  paymentMethod: wthMethod,
                  date: wthDate || undefined,
                  reason: wthReason.trim() || undefined,
                  actor: 'সমিতি কর্তৃপক্ষ',
                });
                if (res.success) {
                  if (res.transaction) {
                    onAddTransaction?.(res.transaction);
                  }
                  refreshAll();
                  setShowWithdrawalModal(false);
                  showBanner(res.message);
                } else {
                  setWthError(res.message);
                }
                setIsSubmittingWth(false);
              }}
              className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto"
            >
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-slate-600 font-bold">উত্তোলনযোগ্য বর্তমান সঞ্চয় স্থিতি:</span>
                <span className="font-mono font-extrabold text-emerald-800 text-sm">
                  {formatCurrency(memberTotals.currentSavingsBalance, lang)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">উত্তোলনের পরিমাণ (৳) *</label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, memberTotals.currentSavingsBalance)}
                    required
                    value={wthAmount}
                    onChange={(e) => setWthAmount(Number(e.target.value) || 0)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">তারিখ *</label>
                  <input
                    type="date"
                    required
                    value={wthDate}
                    onChange={(e) => setWthDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">উত্তোলনের মাধ্যম *</label>
                <select
                  value={wthMethod}
                  onChange={(e) => setWthMethod(e.target.value as PaymentMethod)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="CASH">ক্যাশ কাউন্টার (Cash)</option>
                  <option value="BKASH">বিকাশ (bKash)</option>
                  <option value="NAGAD">নগদ (Nagad)</option>
                  <option value="ROCKET">রকেট (Rocket)</option>
                  <option value="BANK">ব্যাংক ট্রান্সফার (Bank)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">উত্তোলনের কারণ / বিবরণ</label>
                <input
                  type="text"
                  value={wthReason}
                  onChange={(e) => setWthReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              {wthError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold text-[11px]">
                  {wthError}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWithdrawalModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingWth || memberTotals.currentSavingsBalance <= 0}
                  className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmittingWth && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>সঞ্চয় উত্তোলন নিশ্চিত করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MEMBER LOAN & FINANCIAL STATEMENT (ISOLATED PRINTABLE) */}
      {showFullReportModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[93dvh]">
            <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0 print:hidden">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>সদস্যের আর্থিক ও ঋণ হিসাব বিবরণী — {member.fullNameBn} ({member.id})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printIsolatedElement(fullReportRef.current, {
                      orientation: 'portrait',
                      documentTitle: `${member.id}-${member.fullNameBn}-আর্থিক-হিসাব-বিবরণী`,
                    })
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>প্রিন্ট / PDF সংরক্ষণ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowFullReportModal(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              ref={fullReportRef}
              className="p-5 sm:p-8 overflow-y-auto space-y-5 text-xs text-slate-900 bg-white"
            >
              {(() => {
                const br = branding || getActiveBranding();
                const activeAndClosedLoans = loans.filter((l) =>
                  ['ACTIVE', 'COMPLETED'].includes(l.loanStatus)
                );
                const totalDisbursedPrincipal = activeAndClosedLoans.reduce(
                  (sum, l) => sum + (Number(l.approvedAmount) || Number(l.requestedAmount) || 0),
                  0
                );
                const totalLoanPayable = activeAndClosedLoans.reduce(
                  (sum, l) => sum + (Number(l.totalPayableAmount) || 0),
                  0
                );
                const totalExpectedProfit = Math.max(0, totalLoanPayable - totalDisbursedPrincipal);
                const statusLabelBn =
                  member.status === 'ACTIVE'
                    ? 'সক্রিয় সদস্য'
                    : member.status === 'ADMISSION_PENDING'
                    ? 'অপেক্ষমান'
                    : member.status === 'INACTIVE'
                    ? 'নিষ্ক্রিয়'
                    : member.status;

                return (
                  <>
                    {/* Clean Financial Statement Masthead */}
                    <div className="border-b-2 border-slate-900 pb-3.5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                          {br.englishName || 'BBL SOMITI'} · FINANCIAL &amp; LOAN STATEMENT
                        </p>
                        <h2 className="text-xl font-black text-slate-900 mt-0.5">
                          {sanitizeSomitiName(br.banglaName)}
                        </h2>
                        <p className="text-[11px] text-slate-600">{normalizeSomitiAddress(br.address)}</p>
                      </div>
                      <div className="sm:text-right space-y-0.5">
                        <span className="inline-block px-3 py-1 rounded bg-slate-900 text-white font-bold text-[11px]">
                          সদস্যের আর্থিক ও ঋণ হিসাব বিবরণী
                        </span>
                        <p className="text-[11px] text-slate-500 font-mono">
                          ইস্যুর তারিখ: {getLocalTodayDateISO()}
                        </p>
                      </div>
                    </div>

                    {/* Minimal Essential Identity Strip (Name, ID, Mobile, Status ONLY — No Excess KYC) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl border border-slate-300 bg-slate-50">
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 block">সদস্যের নাম</span>
                        <span className="font-extrabold text-slate-900 text-xs">{member.fullNameBn}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 block">সদস্য আইডি</span>
                        <span className="font-mono font-bold text-blue-800 text-xs">{member.id}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 block">মোবাইল নম্বর</span>
                        <span className="font-mono font-bold text-slate-800 text-xs">{member.mobileNumber}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 block">অ্যাকাউন্ট অবস্থা</span>
                        <span className="font-bold text-emerald-800 text-xs">{statusLabelBn}</span>
                      </div>
                    </div>

                    {/* 1. Core Monetary Ledger Summary */}
                    <div className="space-y-2">
                      <h4 className="font-black text-sm text-slate-900 border-l-4 border-emerald-700 pl-2">
                        ১. টাকার হিসাবের মূল সারসংক্ষেপ
                      </h4>
                      <table className="w-full border-collapse border border-slate-300 text-xs">
                        <tbody>
                          <tr className="bg-slate-50">
                            <td className="border border-slate-300 px-3 py-2 font-bold text-slate-700 w-1/3">
                              মোট বিতরণকৃত ঋণ (আসল)
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold tabular-nums text-slate-900">
                              {formatCurrency(totalDisbursedPrincipal, lang)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 font-bold text-slate-700 w-1/3">
                              মোট সঞ্চয় জমা
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold tabular-nums text-blue-800">
                              {formatCurrency(memberTotals.totalSavingsDeposits, lang)}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-300 px-3 py-2 font-bold text-slate-700">
                              ঋণের মোট পরিশোধযোগ্য (আসল + {formatCurrency(totalExpectedProfit, lang)} মুনাফা)
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                              {formatCurrency(totalLoanPayable, lang)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 font-bold text-slate-700">
                              মোট সঞ্চয় উত্তোলন
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums text-rose-700">
                              {formatCurrency(memberTotals.totalSavingsWithdrawals, lang)}
                            </td>
                          </tr>
                          <tr className="bg-emerald-50/60">
                            <td className="border border-slate-300 px-3 py-2 font-bold text-emerald-950">
                              মোট কিস্তি পরিশোধিত ({toBnNumber(memberTotals.paidInstallmentsCount)}/{toBnNumber(memberTotals.totalInstallmentsCount)} কিস্তি)
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold tabular-nums text-emerald-800">
                              {formatCurrency(memberTotals.totalInstallmentsPaid, lang)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 font-bold text-emerald-950">
                              বর্তমান নিট সঞ্চয় স্থিতি
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold tabular-nums text-emerald-900">
                              {formatCurrency(memberTotals.currentSavingsBalance, lang)}
                            </td>
                          </tr>
                          <tr className="bg-amber-50/70">
                            <td className="border border-slate-300 px-3 py-2 font-bold text-amber-950">
                              বকেয়া ঋণ স্থিতি (আসল বাকি: {formatCurrency(memberTotals.remainingLoanPrincipal, lang)})
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold tabular-nums text-amber-900">
                              {formatCurrency(memberTotals.remainingLoanTotal, lang)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 font-bold text-slate-700">
                              ভর্তি ও বীমা ফি পরিশোধিত
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-800">
                              ভর্তি {formatCurrency(member.admissionFeePaid || 0, lang)} · বীমা {formatCurrency(member.insuranceFeePaid || 0, lang)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* 2. Loan Account Details */}
                    <div className="space-y-2">
                      <h4 className="font-black text-sm text-slate-900 border-l-4 border-slate-800 pl-2">
                        ২. ঋণ হিসাব বিবরণ ({toBnNumber(loans.length)} টি)
                      </h4>
                      {loans.length === 0 ? (
                        <p className="text-slate-500">কোনো ঋণ রেকর্ড নেই।</p>
                      ) : (
                        <table className="w-full border-collapse border border-slate-300 text-xs">
                          <thead className="bg-slate-100 font-bold">
                            <tr>
                              <th className="border border-slate-300 p-2 text-left">লোন আইডি</th>
                              <th className="border border-slate-300 p-2 text-left">বিতরণ তারিখ</th>
                              <th className="border border-slate-300 p-2 text-right">আসল (৳)</th>
                              <th className="border border-slate-300 p-2 text-right">পরিশোধযোগ্য (৳)</th>
                              <th className="border border-slate-300 p-2 text-right">জমা (৳)</th>
                              <th className="border border-slate-300 p-2 text-right">বকেয়া (৳)</th>
                              <th className="border border-slate-300 p-2 text-center">কিস্তি / অবস্থা</th>
                            </tr>
                          </thead>
                          <tbody>
                            {loans.map((l) => {
                              const paidOnLoan = Math.max(
                                0,
                                (Number(l.totalPrincipalRepaid) || 0) + (Number(l.totalProfitRepaid) || 0)
                              );
                              return (
                                <tr key={l.id}>
                                  <td className="border border-slate-300 p-2 font-mono font-bold">{l.id}</td>
                                  <td className="border border-slate-300 p-2 font-mono">{l.disbursementDate || 'অপেক্ষমান'}</td>
                                  <td className="border border-slate-300 p-2 text-right font-mono tabular-nums">{formatCurrency(l.approvedAmount || l.requestedAmount, lang)}</td>
                                  <td className="border border-slate-300 p-2 text-right font-mono tabular-nums">{formatCurrency(l.totalPayableAmount, lang)}</td>
                                  <td className="border border-slate-300 p-2 text-right font-mono tabular-nums text-emerald-800">{formatCurrency(paidOnLoan, lang)}</td>
                                  <td className="border border-slate-300 p-2 text-right font-mono font-bold tabular-nums text-amber-800">{formatCurrency(l.outstandingTotal, lang)}</td>
                                  <td className="border border-slate-300 p-2 text-center font-mono">
                                    {toBnNumber(l.installmentsPaidCount)}/{toBnNumber(l.totalInstallments)} ({l.loanStatus})
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>

                    {/* 3. Installment Collection Statement */}
                    <div className="space-y-2">
                      <h4 className="font-black text-sm text-slate-900 border-l-4 border-blue-700 pl-2">
                        ৩. কিস্তি আদায়ের স্টেটমেন্ট ({toBnNumber(installmentStatementRows.length)} টি কিস্তি)
                      </h4>
                      {installmentStatementRows.length === 0 ? (
                        <p className="text-slate-500">এখনো কোনো কিস্তি পরিশোধিত হয়নি।</p>
                      ) : (
                        <table className="w-full border-collapse border border-slate-300 text-xs">
                          <thead className="bg-emerald-50 font-bold">
                            <tr>
                              <th className="border border-slate-300 p-2 text-center">ক্রম</th>
                              <th className="border border-slate-300 p-2 text-left">তারিখ</th>
                              <th className="border border-slate-300 p-2 text-left">রসিদ নং</th>
                              <th className="border border-slate-300 p-2 text-left">কিস্তির বিবরণ</th>
                              <th className="border border-slate-300 p-2 text-right">কিস্তি জমা (৳)</th>
                              <th className="border border-slate-300 p-2 text-right">সাথে সঞ্চয় (৳)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {installmentStatementRows.map((row, idx) => (
                              <tr key={row.key}>
                                <td className="border border-slate-300 p-2 text-center font-mono">{toBnNumber(idx + 1)}</td>
                                <td className="border border-slate-300 p-2 font-mono">{row.date}</td>
                                <td className="border border-slate-300 p-2 font-mono font-bold text-blue-700">{row.receiptNumber}</td>
                                <td className="border border-slate-300 p-2">
                                  {row.installmentNo ? `${toBnNumber(row.installmentNo)} নং কিস্তি · ` : ''}
                                  {row.note}
                                </td>
                                <td className="border border-slate-300 p-2 text-right font-mono font-bold tabular-nums text-emerald-800">
                                  {formatCurrency(row.installmentAmount, lang)}
                                </td>
                                <td className="border border-slate-300 p-2 text-right font-mono tabular-nums text-blue-800">
                                  {row.savingsPart > 0 ? formatCurrency(row.savingsPart, lang) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>

                    {/* 4. Official Vouchers & Receipts */}
                    <div className="space-y-2">
                      <h4 className="font-black text-sm text-slate-900 border-l-4 border-slate-700 pl-2">
                        ৪. অনুমোদিত রশিদ ও বিতরণ ভাউচার ({toBnNumber(visibleReceipts.length)} টি)
                      </h4>
                      {visibleReceipts.length === 0 ? (
                        <p className="text-slate-500">কোনো রশিদ তৈরি হয়নি।</p>
                      ) : (
                        <table className="w-full border-collapse border border-slate-300 text-xs">
                          <thead className="bg-slate-100 font-bold">
                            <tr>
                              <th className="border border-slate-300 p-2 text-left">তারিখ</th>
                              <th className="border border-slate-300 p-2 text-left">রসিদ / ভাউচার নং</th>
                              <th className="border border-slate-300 p-2 text-left">খাত ও বিবরণ</th>
                              <th className="border border-slate-300 p-2 text-left">মাধ্যম</th>
                              <th className="border border-slate-300 p-2 text-right">পরিমাণ (৳)</th>
                              <th className="border border-slate-300 p-2 text-center print:hidden">দেখুন</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleReceipts.map((r) => {
                              const isDisb =
                                /^LV-/i.test(String(r.receiptNumber || '').trim()) ||
                                (r.type === 'LOAN_INSTALLMENT' &&
                                  !r.installmentNumber &&
                                  (r.detailsNote?.includes('বিতরণ') ||
                                    r.detailsNote?.includes('Disbursed') ||
                                    r.detailsNote?.includes('Disbursement')));
                              return (
                                <tr key={r.receiptNumber}>
                                  <td className="border border-slate-300 p-2 font-mono">{r.paymentDate}</td>
                                  <td className={`border border-slate-300 p-2 font-mono font-bold ${isDisb ? 'text-emerald-800' : 'text-blue-700'}`}>
                                    {isDisb ? `ভাউচার #${r.receiptNumber}` : r.receiptNumber}
                                    {r.installmentNumber && !isDisb ? ` (${toBnNumber(r.installmentNumber)} নং কিস্তি)` : ''}
                                  </td>
                                  <td className="border border-slate-300 p-2">
                                    {isDisb ? 'ঋণ বিতরণ ভাউচার' : r.detailsNote || r.type}
                                  </td>
                                  <td className="border border-slate-300 p-2 font-mono">{r.paymentMethod}</td>
                                  <td className="border border-slate-300 p-2 text-right font-mono font-bold tabular-nums">{formatCurrency(r.amount, lang)}</td>
                                  <td className="border border-slate-300 p-2 text-center print:hidden">
                                    {onViewReceipt && (
                                      <button
                                        type="button"
                                        onClick={() => onViewReceipt(r.receiptNumber)}
                                        className="px-2.5 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                                      >
                                        {isDisb ? 'ভাউচার দেখুন' : 'রসিদ দেখুন'}
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>

                    <div className="pt-10 grid grid-cols-2 gap-12 text-center font-bold text-slate-800 pdf-avoid-break">
                      <div className="border-t border-dashed border-slate-800 pt-1.5">সদস্যের স্বাক্ষর</div>
                      <div className="border-t border-dashed border-slate-800 pt-1.5">পরিচালনা পর্ষদ / ক্যাশিয়ারের স্বাক্ষর</div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: UPLOAD ADDITIONAL DOCUMENT */}
      {showUploadDocModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <h3 className="text-sm font-bold text-slate-900">ডকুমেন্ট আপলোড</h3>
              <button onClick={() => setShowUploadDocModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleDocUploadSubmit} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 mb-1">ক্যাটাগরি *</label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="MEMBER">সদস্যের নিজস্ব ডকুমেন্ট</option>
                  <option value="NOMINEE">নমিনীর ডকুমেন্ট</option>
                  <option value="GUARANTOR">জামিনদারের ডকুমেন্ট</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">ডকুমেন্ট শিরোনাম *</label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="উদাঃ জাতীয় পরিচয়পত্র কপি, চুক্তিপত্র"
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">ফাইল সিলেক্ট করুন *</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  required
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.type.startsWith('image/')) {
                        try {
                          const compressed = await compressImageFile(file, 720, 720, 0.65, 135_000);
                          if (compressed) {
                            setDocDataUrl(compressed);
                            return;
                          }
                        } catch {
                          // Fallback below
                        }
                      } else if (file.size > 1_200_000) {
                        showUploadToast('PDF বা নন-ইমেজ ফাইল ১.২ MB-এর কম হতে হবে যাতে ক্লাউডে নিরাপদে সংরক্ষিত থাকে।', 'error');
                        e.target.value = '';
                        setDocDataUrl('');
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => setDocDataUrl((reader.result as string) || '');
                      reader.onerror = () => showUploadToast('ফাইল পড়া যায়নি। পুনরায় চেষ্টা করুন।', 'error');
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-blue-100 file:text-blue-800"
                />
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUploadDocModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300"
                >
                  বাতিল
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white font-bold">
                  সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: EDIT APPROVED FEE & DEPOSIT REQUIREMENTS */}
      {showFeeEditModal && member && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="w-full max-w-xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-blue-700" />
                  <span>ম্যানুয়ালি ফি ও আমানতের টাকা নির্ধারণ ও বকেয়া সমন্বয়</span>
                </h3>
                <p className="text-xs text-slate-500">
                  নির্ধারিত ও পরিশোধিত টাকার অঙ্ক সরাসরি টাইপ করে ম্যানুয়ালি বসান (বর্তমান ইনস্যুরেন্স হার: {branding?.insuranceRatePercent ?? 0.5}%)
                </p>
              </div>
              <button
                onClick={() => setShowFeeEditModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const res = memberService.updateMemberFeeAccounts(
                  member.id,
                  feeEditForm,
                  'সমিতি কর্তৃপক্ষ'
                );
                if (res.success) {
                  refreshAll();
                  setShowFeeEditModal(false);
                }
              }}
              className="p-4 sm:p-6 space-y-4 sm:space-y-5 text-xs overflow-y-auto"
            >
              {/* Quick Preset Buttons Bar */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-xs font-bold text-slate-700 block">
                  দ্রুত প্রস্তুতকৃত ম্যানুয়াল মান প্রয়োগ করুন:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFeeEditForm((prev) => ({
                        ...prev,
                        admissionFeePaid: prev.admissionFeeRequired,
                        insuranceFeePaid: prev.insuranceFeeRequired,
                        initialSavingsPaid: prev.initialSavingsRequired,
                      }));
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer shadow-2xs flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>সব বকেয়া সম্পূর্ণ পরিশোধিত করুন (Clear All Dues)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeeEditForm((prev) => ({
                        ...prev,
                        insuranceFeeRequired: 250,
                        insuranceFeePaid: 250,
                      }));
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-blue-50 border border-blue-300 text-blue-800 font-bold text-xs cursor-pointer shadow-2xs"
                  >
                    ইনস্যুরেন্স ২৫০ টাকা (০.৫%)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeeEditForm((prev) => ({
                        ...prev,
                        insuranceFeeRequired: 500,
                        insuranceFeePaid: 500,
                      }));
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer shadow-2xs"
                  >
                    ইনস্যুরেন্স ৫০০ টাকা (১.০%)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFeeEditForm((prev) => ({
                        ...prev,
                        admissionFeeRequired: 100,
                        admissionFeePaid: 100,
                      }));
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer shadow-2xs"
                  >
                    ভর্তি ফি ১০০ টাকা
                  </button>
                </div>
              </div>

              {/* Quick Auto-Fill Banner */}
              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="font-bold text-blue-900 block text-xs">
                    সেটিংস অনুযায়ী স্বয়ংক্রিয় হিসাব (০.৫% ইনস্যুরেন্স):
                  </span>
                  <span className="text-xs text-blue-700">
                    আবেদনকৃত লোন ৳{member.requestedInitialLoanAmount || 50000} হলে ০.৫% হারে ইনস্যুরেন্স ৳
                    {Math.round((member.requestedInitialLoanAmount || 50000) * ((branding?.insuranceRatePercent ?? 0.5) / 100))}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const loan = member.requestedInitialLoanAmount || 50000;
                    const insRate = branding?.insuranceRatePercent ?? 0.5;
                    const calculatedInsurance = Math.round(loan * (insRate / 100));
                    setFeeEditForm((prev) => ({
                      ...prev,
                      admissionFeeRequired: branding?.admissionFeeDefault ?? 100,
                      insuranceFeeRequired: calculatedInsurance,
                      initialSavingsRequired: Math.round(loan * ((branding?.initialSavingsRatePercent ?? 5.0) / 100)),
                    }));
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shrink-0 cursor-pointer shadow-xs"
                >
                  সেটিংস হার প্রয়োগ করুন
                </button>
              </div>

              {/* 1. Admission Fee */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <h4 className="font-bold text-slate-900 text-xs flex items-center justify-between">
                  <span>১. ভর্তি ফি (Admission Fee)</span>
                  <span className="text-xs text-slate-500 font-normal">
                    বকেয়া: ৳{Math.max(0, feeEditForm.admissionFeeRequired - feeEditForm.admissionFeePaid)}
                  </span>
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">নির্ধারিত টাকা *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={feeEditForm.admissionFeeRequired}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, admissionFeeRequired: Number(e.target.value) })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">পরিশোধিত টাকা *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={feeEditForm.admissionFeePaid}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, admissionFeePaid: Number(e.target.value) })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-emerald-800"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Insurance Fund */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <h4 className="font-bold text-slate-900 text-xs flex items-center justify-between">
                  <span>২. ইনস্যুরেন্স ফান্ড (Insurance Fund)</span>
                  <span className="text-xs text-slate-500 font-normal">
                    বকেয়া: ৳{Math.max(0, feeEditForm.insuranceFeeRequired - feeEditForm.insuranceFeePaid)}
                  </span>
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">নির্ধারিত টাকা (০.৫% হারে ২৫০) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={feeEditForm.insuranceFeeRequired}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, insuranceFeeRequired: Number(e.target.value) })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">পরিশোধিত টাকা *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={feeEditForm.insuranceFeePaid}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, insuranceFeePaid: Number(e.target.value) })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-emerald-800"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Initial Savings */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <h4 className="font-bold text-slate-900 text-xs flex items-center justify-between">
                  <span>৩. প্রাথমিক বাধ্যতামূলক সঞ্চয় (Initial Savings)</span>
                  <span className="text-xs text-slate-500 font-normal">
                    বকেয়া: ৳{Math.max(0, feeEditForm.initialSavingsRequired - feeEditForm.initialSavingsPaid)}
                  </span>
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">নির্ধারিত টাকা *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={feeEditForm.initialSavingsRequired}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, initialSavingsRequired: Number(e.target.value) })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">পরিশোধিত টাকা (সদস্য বেশি দিতে পারেন) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={feeEditForm.initialSavingsPaid}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, initialSavingsPaid: Number(e.target.value) })
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-emerald-800"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  সংরক্ষণ করলে তাৎক্ষণিকভাবে অডিট লগে রেকর্ড হবে ও বকেয়া হালনাগাদ হবে।
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFeeEditModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer shadow-xs"
                  >
                    হালনাগাদ সংরক্ষণ করুন
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MANUAL NOMINEE ENTRY / EDIT */}
      {showNomineeModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-purple-50/60 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-700 text-white flex items-center justify-center shadow-xs">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    নমিনীর বিবরণ ম্যানুয়ালি বসান / সম্পাদনা
                  </h3>
                  <p className="text-xs text-slate-500">
                    সদস্য: {member.fullNameBn} ({member.id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNomineeModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleNomineeSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>নমিনী নীতি সংক্রান্ত তথ্য:</span>
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  ভর্তির সময় নমিনী না দিলেও পরবর্তীতে প্রোফাইল অ্যাক্টিভ করার পর তা ম্যানুয়ালি বসানো যায়। তবে লোন ফাইল চূড়ান্ত অনুমোদন ও বিতরণের জন্য নমিনী থাকা বাধ্যতামূলক।
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  নমিনীর পূর্ণ নাম *
                </label>
                <input
                  type="text"
                  required
                  placeholder="যেমন: মোসাঃ ফাতেমা খাতুন"
                  value={nomineeForm.name}
                  onChange={(e) => setNomineeForm({ ...nomineeForm, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    সম্পর্ক *
                  </label>
                  <select
                    value={nomineeForm.relation}
                    onChange={(e) => setNomineeForm({ ...nomineeForm, relation: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-semibold bg-white outline-none"
                  >
                    <option value="স্ত্রী">স্ত্রী (Wife)</option>
                    <option value="স্বামী">স্বামী (Husband)</option>
                    <option value="পুত্র">পুত্র (Son)</option>
                    <option value="কন্যা">কন্যা (Daughter)</option>
                    <option value="মাতা">মাতা (Mother)</option>
                    <option value="পিতা">পিতা (Father)</option>
                    <option value="ভাই">ভাই (Brother)</option>
                    <option value="বোন">বোন (Sister)</option>
                    <option value="অন্যান্য">অন্যান্য (Other)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    মোবাইল নম্বর *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="017XXXXXXXX"
                    value={nomineeForm.mobile}
                    onChange={(e) => setNomineeForm({ ...nomineeForm, mobile: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    জাতীয় পরিচয়পত্র (NID) নম্বর
                  </label>
                  <input
                    type="text"
                    placeholder="১০ বা ১৭ ডিজিটের NID নম্বর"
                    value={nomineeForm.nid}
                    onChange={(e) => setNomineeForm({ ...nomineeForm, nid: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-900 bg-slate-50 focus:bg-white outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    অংশীদারিত্বের হার (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={nomineeForm.sharePercent}
                    onChange={(e) => setNomineeForm({ ...nomineeForm, sharePercent: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  নমিনীর ঠিকানা
                </label>
                <textarea
                  rows={2}
                  placeholder="গ্রাম/মহল্লা, ডাকঘর, থানা/উপজেলা, জেলা"
                  value={nomineeForm.address}
                  onChange={(e) => setNomineeForm({ ...nomineeForm, address: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-900 bg-slate-50 focus:bg-white outline-none resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  সংরক্ষণ করলে অবিলম্বে লোন যাচাইকরণ হালনাগাদ হবে।
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNomineeModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold cursor-pointer shadow-xs transition-colors"
                  >
                    নমিনী সংরক্ষণ করুন
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MANUAL GUARANTOR ENTRY / EDIT */}
      {showGuarantorModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-teal-50/60 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-xs">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    জামিনদারের বিবরণ ম্যানুয়ালি বসান / সম্পাদনা
                  </h3>
                  <p className="text-xs text-slate-500">
                    সদস্য: {member.fullNameBn} ({member.id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuarantorModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuarantorSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>জামিনদার নীতি সংক্রান্ত তথ্য:</span>
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  ভর্তির সময় জামিনদার না থাকলেও পরবর্তীতে প্রোফাইল সক্রিয় করার পর যে কোনো সময় ম্যানুয়ালি বসানো যাবে। তবে জামিনদারের তথ্য ছাড়া কোনো অবস্থাতেই লোন সক্রিয় বা বিতরণ হবে না।
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  জামিনদারের পূর্ণ নাম *
                </label>
                <input
                  type="text"
                  required
                  placeholder="যেমন: মোঃ রফিকুল ইসলাম"
                  value={guarantorForm.name}
                  onChange={(e) => setGuarantorForm({ ...guarantorForm, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    সম্পর্ক *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: ভাই / প্রতিবেশী / চাচা"
                    value={guarantorForm.relation}
                    onChange={(e) => setGuarantorForm({ ...guarantorForm, relation: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-semibold bg-white outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    মোবাইল নম্বর *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="017XXXXXXXX"
                    value={guarantorForm.mobile}
                    onChange={(e) => setGuarantorForm({ ...guarantorForm, mobile: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    জাতীয় পরিচয়পত্র (NID) নম্বর *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="১০ বা ১৭ ডিজিটের NID নম্বর"
                    value={guarantorForm.nid}
                    onChange={(e) => setGuarantorForm({ ...guarantorForm, nid: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-900 bg-slate-50 focus:bg-white outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    পেশা
                  </label>
                  <input
                    type="text"
                    placeholder="যেমন: ব্যবসায়ী / চাকরিজীবী / কৃষক"
                    value={guarantorForm.occupation}
                    onChange={(e) => setGuarantorForm({ ...guarantorForm, occupation: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-900 bg-slate-50 focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  সমিতির মেম্বার আইডি (যদি তিনি এই সমিতির সদস্য হন - ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  placeholder="যেমন: MEM-0012 (ঐচ্ছিক)"
                  value={guarantorForm.memberId}
                  onChange={(e) => setGuarantorForm({ ...guarantorForm, memberId: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-900 bg-slate-50 focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  জামিনদারের বর্তমান ও স্থায়ী ঠিকানা
                </label>
                <textarea
                  rows={2}
                  placeholder="গ্রাম/মহল্লা, ডাকঘর, থানা/উপজেলা, জেলা"
                  value={guarantorForm.address}
                  onChange={(e) => setGuarantorForm({ ...guarantorForm, address: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-900 bg-slate-50 focus:bg-white outline-none resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  সংরক্ষণ করলে অবিলম্বে লোন যাচাইকরণ সম্পন্ন হবে।
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGuarantorModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold cursor-pointer shadow-xs transition-colors"
                  >
                    জামিনদার সংরক্ষণ করুন
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MANUAL ADMISSION DATE EDIT */}
      {showEditAdmissionModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-blue-50/70 shrink-0">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  সদস্য ভর্তির তারিখ ম্যানুয়াল পরিবর্তন
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditAdmissionModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdmissionDate} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600">
                সদস্য: <strong className="text-slate-900 font-bold">{member.fullNameBn}</strong> ({member.id})
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  ভর্তির তারিখ (Joining / Admission Date) *
                </label>
                <input
                  type="date"
                  required
                  value={tempAdmissionDate}
                  onChange={(e) => setTempAdmissionDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-white"
                />
                <p className="text-xs text-slate-500 mt-1">
                  পূর্ববর্তী কোনো তারিখে সদস্য ভর্তি হয়ে থাকলে এখানে সেই সঠিক তারিখটি নির্বাচন করুন।
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditAdmissionModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSavingAdmissionDate}
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer"
                >
                  {isSavingAdmissionDate ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MEMBER PORTAL USER ID & PASSWORD EDIT */}
      {showAccountEditModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-emerald-50/70 shrink-0 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-5 h-5 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {member.hasLoginAccount ? 'ইউজার আইডি ও পাসওয়ার্ড পরিবর্তন' : 'সদস্য লগইন একাউন্ট তৈরি'}
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {member.fullNameBn} ({member.id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountEditModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleMemberAccountEditSubmit} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              {!cloudSyncService.getState().isCloudAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    সদস্যের নিজের মোবাইল থেকে লগইন চালু করতে অফিসের <strong>Google ক্লাউড সিঙ্ক</strong> যুক্ত রেখে পাসওয়ার্ড সেভ করুন।
                  </span>
                </div>
              )}

              {member.hasLoginAccount && !member.portalUid && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    এই একাউন্টটি এখনো অন্য মোবাইলে লগইনের জন্য ক্লাউডে সিঙ্ক হয়নি। নিচে বর্তমান বা নতুন পাসওয়ার্ড লিখে <strong>&ldquo;আপডেট করুন&rdquo;</strong> চাপলেই সব মোবাইলে লগইন চালু হবে।
                  </span>
                </div>
              )}

              {accountEditMessage && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                    accountEditMessage.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{accountEditMessage.text}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block font-bold text-slate-800">ইউজার আইডি (User ID) *</label>
                <input
                  type="text"
                  required
                  value={accountEditUserId}
                  onChange={(e) => setAccountEditUserId(e.target.value)}
                  placeholder="উদাঃ mem_001"
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-white focus:border-blue-600 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 leading-snug">
                  কমপক্ষে ৩ অক্ষর (স্পেস ছাড়া)। অফিস চাইলে যেকোনো সময় এটি পরিবর্তন করতে পারবেন।
                </p>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-800">
                  {member.hasLoginAccount
                    ? 'নতুন পাসওয়ার্ড (না বদলালে ফাঁকা রাখুন)'
                    : 'প্রাথমিক পাসওয়ার্ড *'}
                </label>
                <input
                  type="password"
                  required={!member.hasLoginAccount}
                  value={accountEditPassword}
                  onChange={(e) => setAccountEditPassword(e.target.value)}
                  placeholder={
                    member.hasLoginAccount
                      ? 'পাসওয়ার্ড বদলাতে চাইলে কমপক্ষে ৬ অক্ষর লিখুন'
                      : 'কমপক্ষে ৬ অক্ষর বা সংখ্যা'
                  }
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-sm bg-white focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAccountEditModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAccountEdit}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer flex items-center gap-2 disabled:opacity-75"
                >
                  {isSubmittingAccountEdit ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>সংরক্ষণ হচ্ছে...</span>
                    </>
                  ) : (
                    <span>{member.hasLoginAccount ? 'আপডেট করুন' : 'একাউন্ট তৈরি করুন'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: ADMIN MEMBER OFFICIAL ID CHANGE */}
      {showEditMemberIdModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-slate-200 bg-blue-50 shrink-0">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  সদস্য আইডি পরিবর্তন ({member.id})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditMemberIdModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setMemberIdEditError(null);
                const res = memberService.updateMemberId(
                  member.id,
                  newMemberIdInput,
                  'সমিতি কর্তৃপক্ষ',
                  memberIdChangeReason.trim() || 'দাপ্তরিক আইডি সংশোধন'
                );
                if (!res.success) {
                  setMemberIdEditError(res.message);
                  return;
                }
                const targetNewId = res.newId || newMemberIdInput.trim().toUpperCase();
                setShowEditMemberIdModal(false);
                if (onMemberIdChanged) {
                  onMemberIdChanged(targetNewId);
                }
                const updatedMember = memberService.getMemberById(targetNewId);
                if (updatedMember) setMember({ ...updatedMember });
                setLoans(memberService.getLoansByMemberId(targetNewId));
                setPaymentRequests(memberService.getPaymentRequestsByMember(targetNewId));
                setReceipts(memberService.getReceiptsByMember(targetNewId));
                setAudits(memberService.getAuditLogs().filter((a) => a.targetId === targetNewId));
                showBanner(res.message, 'success');
              }}
              className="p-4 sm:p-5 space-y-3.5 text-xs"
            >
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
                সদস্য আইডি পরিবর্তন করলে এই সদস্যের সকল লোন, রসিদ, সঞ্চয়, পেমেন্ট অনুরোধ ও লেনদেন স্বয়ংক্রিয়ভাবে নতুন আইডিতে স্থানান্তরিত হবে।
              </div>
              {memberIdEditError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{memberIdEditError}</span>
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-800 mb-1">নতুন সদস্য আইডি (Member ID) *</label>
                <input
                  type="text"
                  required
                  value={newMemberIdInput}
                  onChange={(e) => setNewMemberIdInput(e.target.value.toUpperCase())}
                  placeholder="যেমন: BBL-015"
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold uppercase text-sm bg-white focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">সংশোধনের কারণ *</label>
                <input
                  type="text"
                  required
                  value={memberIdChangeReason}
                  onChange={(e) => setMemberIdChangeReason(e.target.value)}
                  placeholder="যেমন: সিরিয়াল আইডি ত্রুটি সংশোধন"
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditMemberIdModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer"
                >
                  আইডি সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: MANUAL LOAN DISBURSEMENT DATE EDIT */}
      {editDisburseTargetLoan && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
          <div className="relative w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-3.5 sm:p-5 border-b border-slate-200 bg-emerald-50 shrink-0">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  ঋণ বিতরণের তারিখ ম্যানুয়াল পরিবর্তন ({editDisburseTargetLoan.id})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditDisburseTargetLoan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLoanDisburseDate} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 space-y-0.5">
                <div>মূলধন: <strong className="font-mono text-slate-900 font-bold">৳{editDisburseTargetLoan.approvedAmount}</strong></div>
                <div>
                  কিস্তি ও মেয়াদ:{' '}
                  <strong className="text-slate-900 font-bold">
                    {editDisburseTargetLoan.repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} ·{' '}
                    {formatLoanDurationLabelBn(editDisburseTargetLoan.durationMonths || editDisburseTargetLoan.tenureMonths)} (
                    {editDisburseTargetLoan.installmentCount} টি)
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  ঋণ বিতরণের তারিখ (Disbursement Date) *
                </label>
                <input
                  type="date"
                  required
                  value={tempLoanDisburseDate}
                  onChange={(e) => setTempLoanDisburseDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-white"
                />
              </div>

              {(editDisburseTargetLoan.repaymentFrequency || 'MONTHLY') === 'MONTHLY' && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block font-bold text-slate-800">কিস্তি পরিশোধের তারিখ নিয়ম</label>
                  <div className="grid grid-cols-2 gap-1.5">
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
                          setTempLoanDueDayRule(opt.id);
                          if (opt.day) setTempLoanCustomDueDay(opt.day);
                        }}
                        className={`p-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                          tempLoanDueDayRule === opt.id
                            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {tempLoanDueDayRule !== 'DISBURSEMENT_DAY' && (
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-xs font-bold text-slate-700">নির্ধারিত দিন:</span>
                      <input
                        type="number"
                        min={1}
                        max={tempLoanDueDayRule === 'RANGE_1_TO_7' ? 7 : tempLoanDueDayRule === 'RANGE_1_TO_10' ? 10 : 31}
                        value={tempLoanCustomDueDay}
                        onChange={(e) => {
                          const maxD = tempLoanDueDayRule === 'RANGE_1_TO_7' ? 7 : tempLoanDueDayRule === 'RANGE_1_TO_10' ? 10 : 31;
                          setTempLoanCustomDueDay(Math.min(maxD, Math.max(1, Number(e.target.value) || 1)));
                        }}
                        className="w-20 p-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-center"
                      />
                      <span className="text-[11px] text-slate-500">তারিখ</span>
                    </div>
                  )}
                </div>
              )}

              {tempLoanDisburseDate && (() => {
                const freq: RepaymentFrequency = editDisburseTargetLoan.repaymentFrequency || 'MONTHLY';
                const totalSteps = editDisburseTargetLoan.totalInstallments || editDisburseTargetLoan.installmentCount || 12;
                const firstDue = computeFirstInstallmentDateFromDisbursement({
                  disbursementDate: tempLoanDisburseDate,
                  repaymentFrequency: freq,
                  dueDayRule: tempLoanDueDayRule,
                  customDueDay: tempLoanDueDayRule === 'DISBURSEMENT_DAY' ? undefined : tempLoanCustomDueDay,
                });
                const anchor = freq === 'MONTHLY'
                  ? getRuleTargetDay(tempLoanDisburseDate, tempLoanDueDayRule, tempLoanDueDayRule === 'DISBURSEMENT_DAY' ? undefined : tempLoanCustomDueDay)
                  : undefined;
                const secondDue = getInstallmentDueDateForStep(firstDue, 2, freq, anchor);
                const lastDue = getInstallmentDueDateForStep(firstDue, totalSteps, freq, anchor);
                return (
                  <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-950 flex flex-wrap items-center justify-between gap-2 text-[11px]">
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

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditDisburseTargetLoan(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSavingLoanDisburseDate}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                >
                  {isSavingLoanDisburseDate ? 'সংরক্ষণ হচ্ছে...' : 'হালনাগাদ ও শিডিউল পুনঃনির্ধারণ'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Action & Upload Toast Notification */}
      {uploadToast && (
        <div
          className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-[75] px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-white font-bold text-xs shadow-2xl border flex items-center gap-2.5 max-w-[90vw] sm:max-w-md ${
            uploadToastType === 'error' ? 'bg-rose-900 border-rose-700' : 'bg-slate-900 border-slate-700'
          }`}
        >
          {uploadToastType === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{uploadToast}</span>
        </div>
      )}
    </div>
  );
};
