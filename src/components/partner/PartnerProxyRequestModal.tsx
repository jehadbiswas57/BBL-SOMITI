import React, { useMemo, useState } from 'react';
import {
  PartnerRecord,
  PartnerDesignation,
} from '../../types/partner';
import {
  MemberRecord,
  PaymentMethod,
  PaymentRequest,
  MemberAdmissionRequest,
} from '../../types/member';
import { PartnerApplicationRecord } from '../../types/partnerApplication';
import { Language } from '../../types';
import { partnerService, PartnerPaymentRequest } from '../../services/partnerService';
import { memberService } from '../../services/memberService';
import { partnerApplicationService } from '../../services/partnerApplicationService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { cloudSyncService } from '../../services/cloudSyncService';
import { buildMemberPartnerSnapshot } from '../../utils/memberOverviewSnapshot';
import { compressImageFile } from '../../utils/imageCompressor';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { ModalPortal } from '../common/ModalPortal';
import {
  X,
  Send,
  Users,
  Briefcase,
  UserPlus,
  History,
  CheckCircle2,
  AlertCircle,
  Clock,
  Search,
  Upload,
  Wallet,
  ExternalLink,
} from 'lucide-react';

export type ProxyRequestTab =
  | 'MEMBER_DEPOSIT'
  | 'PARTNER_DEPOSIT'
  | 'NEW_MEMBER'
  | 'NEW_PARTNER'
  | 'MY_HISTORY';

interface PartnerProxyRequestModalProps {
  currentPartner: PartnerRecord;
  lang: Language;
  initialTab?: ProxyRequestTab;
  initialMemberId?: string;
  initialPartnerId?: string;
  onClose: () => void;
  onSubmitted?: (message: string) => void;
  onOpenFullPartnerAppModal?: () => void;
}

export const PartnerProxyRequestModal: React.FC<PartnerProxyRequestModalProps> = ({
  currentPartner,
  lang,
  initialTab = 'MEMBER_DEPOSIT',
  initialMemberId,
  initialPartnerId,
  onClose,
  onSubmitted,
  onOpenFullPartnerAppModal,
}) => {
  const isBn = lang === 'bn';
  const [activeTab, setActiveTab] = useState<ProxyRequestTab>(initialTab);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const allMembers = useMemo(() => memberService.getAllMembers(), []);
  const allPartners = useMemo(() => partnerService.getAllPartners(), []);
  const allLoans = useMemo(() => memberService.getAllLoans(), []);
  const allReceipts = useMemo(() => memberService.getAllReceipts(), []);
  const allLoanRequests = useMemo(() => memberService.getAllLoanRequests(), []);
  const allPaymentRequests = useMemo(() => memberService.getAllPaymentRequests(), []);

  // --- 1. MEMBER DEPOSIT STATE ---
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    () => initialMemberId || allMembers[0]?.id || ''
  );
  const [memDepType, setMemDepType] = useState<
    'LOAN_INSTALLMENT' | 'SAVINGS_DEPOSIT' | 'COMBINED' | 'ADMISSION_FEE' | 'INSURANCE_FEE'
  >('LOAN_INSTALLMENT');
  const [memInstAmount, setMemInstAmount] = useState<string>('');
  const [memSavAmount, setMemSavAmount] = useState<string>('');
  const [memSingleAmount, setMemSingleAmount] = useState<string>('');
  const [memMethod, setMemMethod] = useState<PaymentMethod>('CASH');
  const [memDate, setMemDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [memTrxRef, setMemTrxRef] = useState<string>('');
  const [memEvidenceUrl, setMemEvidenceUrl] = useState<string>('');

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return allMembers;
    return allMembers.filter(
      (m) =>
        m.fullNameBn.toLowerCase().includes(q) ||
        (m.fullNameEn || '').toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.mobileNumber || '').includes(q)
    );
  }, [allMembers, memberSearch]);

  const selectedMember = useMemo(
    () => allMembers.find((m) => m.id === selectedMemberId) || null,
    [allMembers, selectedMemberId]
  );

  const selectedMemberSnapshot = useMemo(() => {
    if (!selectedMember) return null;
    return buildMemberPartnerSnapshot(
      selectedMember,
      allLoans,
      allLoanRequests,
      allPaymentRequests,
      allReceipts
    );
  }, [selectedMember, allLoans, allLoanRequests, allPaymentRequests, allReceipts]);

  // --- 2. PARTNER DEPOSIT STATE ---
  const [partnerSearch, setPartnerSearch] = useState('');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(
    () => initialPartnerId || currentPartner.id
  );
  const [ptrAmount, setPtrAmount] = useState<string>('10000');
  const [ptrMethod, setPtrMethod] = useState<PaymentMethod>('BANK');
  const [ptrDate, setPtrDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [ptrTrxRef, setPtrTrxRef] = useState<string>('');
  const [ptrNotes, setPtrNotes] = useState<string>('');
  const [ptrEvidenceUrl, setPtrEvidenceUrl] = useState<string>('');

  const filteredPartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    if (!q) return allPartners;
    return allPartners.filter(
      (p) =>
        p.partnerName.toLowerCase().includes(q) ||
        (p.partnerNameEn || '').toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.mobileNumber || '').includes(q)
    );
  }, [allPartners, partnerSearch]);

  const selectedTargetPartner = useMemo(
    () => allPartners.find((p) => p.id === selectedPartnerId) || currentPartner,
    [allPartners, selectedPartnerId, currentPartner]
  );

  const targetPartnerBreakdown = useMemo(
    () => partnerFinancialService.getPartnerAccountBreakdown(selectedTargetPartner.id),
    [selectedTargetPartner.id]
  );

  // --- 3. NEW MEMBER ADMISSION STATE ---
  const [newMemForm, setNewMemForm] = useState({
    fullNameBn: '',
    fullNameEn: '',
    fatherOrHusbandName: '',
    motherName: '',
    dateOfBirth: '1994-01-01',
    mobileNumber: '',
    nidNumber: '',
    occupation: isBn ? 'ব্যবসা' : 'Business',
    address: '',
    requestedInitialLoanAmount: '',
    nomineeName: '',
    nomineeRelation: isBn ? 'স্ত্রী' : 'Spouse',
    nomineeMobile: '',
    nomineeNid: '',
    guarantorName: '',
    guarantorMobile: '',
    notes: '',
    photoUrl: '',
    nidFrontUrl: '',
  });

  // --- 4. NEW PARTNER ADMISSION STATE ---
  const [newPtrForm, setNewPtrForm] = useState({
    fullNameBn: '',
    fullNameEn: '',
    fatherName: '',
    motherName: '',
    dob: '1990-01-01',
    primaryMobile: '',
    nid: '',
    occupation: isBn ? 'ব্যবসা' : 'Business',
    currentAddress: '',
    category: 'GENERAL_PARTNER' as PartnerDesignation,
    proposedTotalInvestment: '500000',
    proposedInitialDeposit: '10000',
    proposedSharePercent: '5',
    nomineeName: '',
    nomineeRelation: isBn ? 'স্ত্রী' : 'Spouse',
    nomineeMobile: '',
    nomineeNid: '',
    notes: '',
    declarationAccepted: false,
  });

  // --- 5. MY SENT HISTORY ---
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [historyTick, setHistoryTick] = useState(0);

  const mySentItems = useMemo(() => {
    void historyTick;
    const memPay: {
      id: string;
      kindLabel: string;
      targetLabel: string;
      amount?: number;
      date: string;
      status: 'PENDING' | 'APPROVED' | 'REJECTED';
      extra?: string;
    }[] = memberService
      .getAllPaymentRequests()
      .filter((r: PaymentRequest) => r.submittedByPartnerId === currentPartner.id)
      .map((r) => ({
        id: r.id,
        kindLabel:
          r.type === 'COMBINED'
            ? (isBn ? 'সদস্য ডিপোজিট (কিস্তি+সঞ্চয়)' : 'Member Deposit (Installment + Savings)')
            : r.type === 'LOAN_INSTALLMENT'
            ? (isBn ? 'সদস্য কিস্তি ডিপোজিট' : 'Member Loan Installment')
            : r.type === 'SAVINGS_DEPOSIT'
            ? (isBn ? 'সদস্য সঞ্চয় ডিপোজিট' : 'Member Savings Deposit')
            : r.type === 'ADMISSION_FEE'
            ? (isBn ? 'সদস্য ভর্তি ফি' : 'Member Admission Fee')
            : (isBn ? 'সদস্য বীমা ফি' : 'Member Insurance Fee'),
        targetLabel: `${r.memberName} (${r.memberId})`,
        amount: r.requestedAmount,
        date: `${r.depositDate || r.submittedDate} ${r.submittedTime || ''}`,
        status: r.status,
        extra: r.generatedReceiptNumber
          ? (isBn ? `রসিদ #${r.generatedReceiptNumber}` : `Receipt #${r.generatedReceiptNumber}`)
          : r.adminReviewNote,
      }));

    const ptrPay = partnerService
      .getAllPartnerPaymentRequests()
      .filter((r: PartnerPaymentRequest) => r.submittedByPartnerId === currentPartner.id)
      .map((r) => ({
        id: r.id,
        kindLabel:
          r.type === 'PARTNER_MONTHLY_CONTRIBUTION'
            ? (isBn ? 'পার্টনার মাসিক চাঁদা' : 'Partner Monthly Contribution')
            : (isBn ? 'পার্টনার মূলধন ডিপোজিট' : 'Partner Capital Deposit'),
        targetLabel: `${r.partnerName} (${r.partnerId})`,
        amount: r.requestedAmount,
        date: `${r.depositDate || r.submittedDate} ${r.submittedTime || ''}`,
        status: r.status,
        extra: r.generatedReceiptNumber
          ? (isBn ? `রসিদ #${r.generatedReceiptNumber}` : `Receipt #${r.generatedReceiptNumber}`)
          : r.adminReviewNote,
      }));

    const memAdm = memberService
      .getAdmissionRequestsByPartner(currentPartner.id)
      .map((r: MemberAdmissionRequest) => ({
        id: r.id,
        kindLabel: isBn ? 'নতুন সদস্য ভর্তি রিকোয়েস্ট' : 'New Member Admission Request',
        targetLabel: `${isBn ? r.fullNameBn : (r.fullNameEn || r.fullNameBn)} (${r.mobileNumber})`,
        amount: r.requestedInitialLoanAmount,
        date: `${r.submittedDate} ${r.submittedTime || ''}`,
        status: r.status,
        extra: r.createdMemberId
          ? (isBn ? `নতুন সদস্য আইডি: ${r.createdMemberId}` : `New Member ID: ${r.createdMemberId}`)
          : r.adminReviewNote,
      }));

    const ptrAdm = partnerApplicationService
      .getAllApplications()
      .filter((a: PartnerApplicationRecord) => a.submittedByPartnerId === currentPartner.id)
      .map((a) => {
        const mappedStatus: 'PENDING' | 'APPROVED' | 'REJECTED' =
          a.status === 'APPROVED' || a.status === 'ACTIVE'
            ? 'APPROVED'
            : a.status === 'REJECTED' || a.status === 'WITHDRAWN'
            ? 'REJECTED'
            : 'PENDING';
        return {
          id: a.id,
          kindLabel: isBn ? 'নতুন পার্টনার ভর্তি রিকোয়েস্ট' : 'New Partner Admission Request',
          targetLabel: `${isBn ? a.fullNameBn : (a.fullNameEn || a.fullNameBn)} (${a.primaryMobile})`,
          amount: a.proposedInitialDeposit || a.proposedTotalInvestment,
          date: (a.submissionTimestamp || a.createdAt || '').slice(0, 10),
          status: mappedStatus,
          extra: a.partnerId
            ? (isBn ? `পার্টনার আইডি: ${a.partnerId}` : `Partner ID: ${a.partnerId}`)
            : a.adminRemarks,
        };
      });

    return [...memPay, ...ptrPay, ...memAdm, ...ptrAdm].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [currentPartner.id, historyTick, isBn]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'ALL') return mySentItems;
    return mySentItems.filter((item) => item.status === historyFilter);
  }, [mySentItems, historyFilter]);

  const handleImagePick = async (
    file: File | undefined,
    setter: (dataUrl: string) => void
  ) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'ফাইলের আকার ৮ মেগাবাইটের বেশি হতে পারবে না।' : 'File size cannot exceed 8MB.',
      });
      return;
    }
    try {
      const compressed = await compressImageFile(file, 900, 900, 0.72, 135_000);
      if (!compressed) {
        setStatusBanner({
          type: 'error',
          text: isBn ? 'ছবিটি প্রসেস করা যায়নি। ছোট JPG/PNG ছবি দিন।' : 'Could not process image. Please upload a smaller JPG/PNG file.',
        });
        return;
      }
      setter(compressed);
    } catch {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'ছবি প্রসেস করতে সমস্যা হয়েছে। অন্য ছবি চেষ্টা করুন।' : 'Could not process image. Please try another file.',
      });
    }
  };

  // --- SUBMIT HANDLERS ---
  const handleSubmitMemberDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setStatusBanner(null);

    if (!selectedMember) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'অনুগ্রহ করে একজন সদস্য নির্বাচন করুন।' : 'Please select a member.',
      });
      return;
    }

    const instVal = Number(memInstAmount) || 0;
    const savVal = Number(memSavAmount) || 0;
    const singleVal = Number(memSingleAmount) || 0;
    const totalAmt = memDepType === 'COMBINED' ? instVal + savVal : singleVal;

    if (totalAmt <= 0) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'টাকার পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Amount must be greater than 0.',
      });
      return;
    }

    if (memDepType === 'COMBINED' && (instVal <= 0 || savVal <= 0)) {
      setStatusBanner({
        type: 'error',
        text: isBn
          ? 'সমন্বিত জমার ক্ষেত্রে কিস্তি ও সঞ্চয় উভয় ঘরেই পরিমাণ দিন।'
          : 'For combined deposits, enter both installment and savings amounts.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `PTR-MEM-${currentPartner.id}-${selectedMember.id}-${Date.now()}`;
      const res = memberService.submitPaymentRequest({
        idempotencyKey,
        memberId: selectedMember.id,
        memberName: selectedMember.fullNameBn,
        memberUserId: selectedMember.userId,
        loanId: selectedMemberSnapshot?.primaryLoan?.id || selectedMember.activeLoanId,
        type: memDepType,
        dueAmount:
          memDepType === 'LOAN_INSTALLMENT' || memDepType === 'COMBINED'
            ? selectedMemberSnapshot?.regularInstallmentAmount || 0
            : 0,
        requestedAmount: totalAmt,
        installmentAmount: memDepType === 'COMBINED' ? instVal : undefined,
        savingsAmount: memDepType === 'COMBINED' ? savVal : undefined,
        paymentMethod: memMethod,
        depositDate: memDate,
        transactionReference: memTrxRef,
        paymentEvidenceUrl: memEvidenceUrl || undefined,
        submittedByPartnerId: currentPartner.id,
        submittedByPartnerName: currentPartner.partnerName,
        submittedByRole: 'PARTNER',
      });

      if (res.success) {
        await cloudSyncService.flushPendingScopedRequests().catch(() => {});
        const memDisplayName = isBn ? selectedMember.fullNameBn : (selectedMember.fullNameEn || selectedMember.fullNameBn);
        const msg = isBn
          ? `${memDisplayName} (${selectedMember.id})-এর জন্য ${formatCurrency(totalAmt, lang)} ডিপোজিট রিকোয়েস্ট সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে।`
          : `Deposit request of ${formatCurrency(totalAmt, lang)} for ${memDisplayName} (${selectedMember.id}) has been sent to the approval center.`;
        setStatusBanner({ type: 'success', text: msg });
        setMemSingleAmount('');
        setMemInstAmount('');
        setMemSavAmount('');
        setMemTrxRef('');
        setMemEvidenceUrl('');
        setHistoryTick((k) => k + 1);
        onSubmitted?.(msg);
      } else {
        setStatusBanner({ type: 'error', text: res.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPartnerDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setStatusBanner(null);

    const amt = Number(ptrAmount) || 0;
    if (amt <= 0) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'ডিপোজিটের পরিমাণ ০ টাকার বেশি হতে হবে।' : 'Deposit amount must be greater than 0.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = partnerService.submitPartnerPaymentRequest({
        partnerId: selectedTargetPartner.id,
        type: 'PARTNER_CAPITAL_DEPOSIT',
        requestedAmount: amt,
        paymentMethod: ptrMethod,
        depositDate: ptrDate,
        transactionReference: ptrTrxRef,
        paymentEvidenceUrl: ptrEvidenceUrl || undefined,
        notes:
          ptrNotes.trim() ||
          (selectedTargetPartner.id !== currentPartner.id
            ? `পার্টনার ${currentPartner.partnerName} (${currentPartner.id}) প্রেরিত ডিপোজিট রিকোয়েস্ট`
            : 'পার্টনার মূলধন ডিপোজিট রিকোয়েস্ট'),
        submittedByPartnerId: currentPartner.id,
        submittedByPartnerName: currentPartner.partnerName,
        submittedByRole: 'PARTNER',
      });

      if (res.success) {
        await cloudSyncService.flushPendingScopedRequests().catch(() => {});
        const ptrDisplayName = isBn
          ? selectedTargetPartner.partnerName
          : (selectedTargetPartner.partnerNameEn || selectedTargetPartner.partnerName);
        const msg = isBn
          ? `${ptrDisplayName} (${selectedTargetPartner.id})-এর অ্যাকাউন্টে ${formatCurrency(amt, lang)} ডিপোজিট রিকোয়েস্ট সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে।`
          : `Deposit request of ${formatCurrency(amt, lang)} for ${ptrDisplayName} (${selectedTargetPartner.id}) has been sent to the approval center.`;
        setStatusBanner({ type: 'success', text: msg });
        setPtrTrxRef('');
        setPtrNotes('');
        setPtrEvidenceUrl('');
        setHistoryTick((k) => k + 1);
        onSubmitted?.(msg);
      } else {
        setStatusBanner({ type: 'error', text: res.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNewMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setStatusBanner(null);

    setSubmitting(true);
    try {
      const res = memberService.submitAdmissionRequest({
        fullNameBn: newMemForm.fullNameBn,
        fullNameEn: newMemForm.fullNameEn || newMemForm.fullNameBn,
        fatherOrHusbandName: newMemForm.fatherOrHusbandName,
        motherName: newMemForm.motherName,
        dateOfBirth: newMemForm.dateOfBirth,
        mobileNumber: newMemForm.mobileNumber,
        nidNumber: newMemForm.nidNumber,
        occupation: newMemForm.occupation,
        address: newMemForm.address,
        requestedInitialLoanAmount: Number(newMemForm.requestedInitialLoanAmount) || 0,
        nomineeName: newMemForm.nomineeName,
        nomineeRelation: newMemForm.nomineeRelation,
        nomineeMobile: newMemForm.nomineeMobile,
        nomineeNid: newMemForm.nomineeNid,
        guarantorName: newMemForm.guarantorName,
        guarantorMobile: newMemForm.guarantorMobile,
        notes: newMemForm.notes,
        photoUrl: newMemForm.photoUrl || undefined,
        nidFrontUrl: newMemForm.nidFrontUrl || undefined,
        submittedByPartnerId: currentPartner.id,
        submittedByPartnerName: currentPartner.partnerName,
        submittedByRole: 'PARTNER',
      });

      if (res.success) {
        await cloudSyncService.flushPendingScopedRequests().catch(() => {});
        setStatusBanner({ type: 'success', text: res.message });
        setNewMemForm({
          fullNameBn: '',
          fullNameEn: '',
          fatherOrHusbandName: '',
          motherName: '',
          dateOfBirth: '1994-01-01',
          mobileNumber: '',
          nidNumber: '',
          occupation: isBn ? 'ব্যবসা' : 'Business',
          address: '',
          requestedInitialLoanAmount: '',
          nomineeName: '',
          nomineeRelation: isBn ? 'স্ত্রী' : 'Spouse',
          nomineeMobile: '',
          nomineeNid: '',
          guarantorName: '',
          guarantorMobile: '',
          notes: '',
          photoUrl: '',
          nidFrontUrl: '',
        });
        setHistoryTick((k) => k + 1);
        onSubmitted?.(res.message);
      } else {
        setStatusBanner({ type: 'error', text: res.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNewPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setStatusBanner(null);

    if (!newPtrForm.fullNameBn.trim() || !newPtrForm.primaryMobile.trim() || !newPtrForm.nid.trim()) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'নাম (বাংলা), মোবাইল নম্বর ও এনআইডি নম্বর আবশ্যক।' : 'Full Name, Mobile Number, and NID Number are required.',
      });
      return;
    }
    if (!newPtrForm.declarationAccepted) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'সমিতির নিয়মাবলী ও অঙ্গীকারপত্রে সম্মতি দিন।' : 'Please accept the society rules and declaration.',
      });
      return;
    }

    const dup = partnerApplicationService.checkNidDuplicate(newPtrForm.nid);
    if (dup.isDuplicate) {
      setStatusBanner({
        type: 'error',
        text: dup.message || (isBn ? 'এই এনআইডি ইতিমধ্যেই নিবন্ধিত রয়েছে।' : 'This NID is already registered.'),
      });
      return;
    }

    setSubmitting(true);
    try {
      const draft = partnerApplicationService.saveDraft(
        {
          fullNameBn: newPtrForm.fullNameBn.trim(),
          fullNameEn: newPtrForm.fullNameEn.trim() || newPtrForm.fullNameBn.trim(),
          fatherName: newPtrForm.fatherName.trim(),
          motherName: newPtrForm.motherName.trim(),
          dob: newPtrForm.dob,
          occupation: newPtrForm.occupation.trim(),
          primaryMobile: newPtrForm.primaryMobile.trim(),
          isMobileVerified: true,
          nid: newPtrForm.nid.trim(),
          currentAddress: newPtrForm.currentAddress.trim(),
          permanentAddress: newPtrForm.currentAddress.trim(),
          isPermanentSameAsCurrent: true,
          category: newPtrForm.category,
          proposedTotalInvestment: Number(newPtrForm.proposedTotalInvestment) || 0,
          proposedInitialDeposit: Number(newPtrForm.proposedInitialDeposit) || 0,
          proposedSharePercent: Number(newPtrForm.proposedSharePercent) || 0,
          partnershipPurpose: newPtrForm.notes.trim() || undefined,
          declarationAccepted: true,
          rulesAgreed: true,
          financialTermsAgreed: true,
          privacyConsentAgreed: true,
          submittedByPartnerId: currentPartner.id,
          submittedByPartnerName: currentPartner.partnerName,
          submittedByRole: 'PARTNER',
          nominees: [
            {
              id: `NOM-${Date.now()}`,
              fullName: newPtrForm.nomineeName.trim() || (isBn ? 'নমিনী নির্ধারিত হবে' : 'To be specified'),
              dob: '1998-01-01',
              relation: newPtrForm.nomineeRelation.trim() || (isBn ? 'পরিবার' : 'Family'),
              mobile: newPtrForm.nomineeMobile.trim(),
              address: newPtrForm.currentAddress.trim(),
              nidNumber: newPtrForm.nomineeNid.trim(),
              sharePercentage: 100,
            },
          ],
        },
        `${currentPartner.partnerName} (${currentPartner.id})`
      );

      const res = partnerApplicationService.submitApplication(
        draft.id,
        `${currentPartner.partnerName} (${currentPartner.id})`
      );

      if (res.success) {
        await cloudSyncService.flushPendingScopedRequests().catch(() => {});
        const msg = isBn
          ? `নতুন পার্টনার ভর্তি রিকোয়েস্ট (${draft.id}) সমিতির অনুমোদন কেন্দ্রে পাঠানো হয়েছে।`
          : `New partner admission request (${draft.id}) has been sent to the approval center.`;
        setStatusBanner({ type: 'success', text: msg });
        setNewPtrForm({
          fullNameBn: '',
          fullNameEn: '',
          fatherName: '',
          motherName: '',
          dob: '1990-01-01',
          primaryMobile: '',
          nid: '',
          occupation: isBn ? 'ব্যবসা' : 'Business',
          currentAddress: '',
          category: 'GENERAL_PARTNER',
          proposedTotalInvestment: '500000',
          proposedInitialDeposit: '10000',
          proposedSharePercent: '5',
          nomineeName: '',
          nomineeRelation: isBn ? 'স্ত্রী' : 'Spouse',
          nomineeMobile: '',
          nomineeNid: '',
          notes: '',
          declarationAccepted: false,
        });
        setHistoryTick((k) => k + 1);
        onSubmitted?.(msg);
      } else {
        setStatusBanner({ type: 'error', text: res.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-[#f1faf5] rounded-3xl max-w-3xl w-full shadow-2xl border border-[#cde6d8] max-h-[94dvh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white px-5 py-4 sm:px-7 sm:py-5 shrink-0 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <Send className="w-5 h-5 text-[#a7f3cd]" />
                <span>{isBn ? 'অনুমোদন কেন্দ্রে রিকোয়েস্ট পাঠান' : 'Submit Request to Approval Center'}</span>
              </h3>
              <p className="text-[11px] sm:text-xs text-emerald-100/85 mt-0.5">
                {isBn ? 'অনুরোধকারী পার্টনার:' : 'Requesting Partner:'}{' '}
                <strong className="text-[#a7f3cd]">
                  {isBn ? currentPartner.partnerName : (currentPartner.partnerNameEn || currentPartner.partnerName)} ({currentPartner.id})
                </strong>{' '}
                — {isBn ? 'সকল রিকোয়েস্ট যাচাই ও অনুমোদনের পর কার্যকর হবে' : 'All requests take effect after verification and approval'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 cursor-pointer"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Segmented Tab Switcher */}
          <div className="bg-white border-b border-[#cde6d8] px-3 sm:px-6 py-2.5 shrink-0 overflow-x-auto">
            <div className="flex items-center gap-1.5 min-w-max">
              {[
                { id: 'MEMBER_DEPOSIT' as const, label: isBn ? 'সদস্য ডিপোজিট' : 'Member Deposit', icon: Users },
                { id: 'PARTNER_DEPOSIT' as const, label: isBn ? 'পার্টনার ডিপোজিট' : 'Partner Deposit', icon: Briefcase },
                { id: 'NEW_MEMBER' as const, label: isBn ? 'সদস্য ভর্তি রিকোয়েস্ট' : 'New Member Request', icon: UserPlus },
                { id: 'NEW_PARTNER' as const, label: isBn ? 'পার্টনার ভর্তি রিকোয়েস্ট' : 'New Partner Request', icon: Wallet },
                {
                  id: 'MY_HISTORY' as const,
                  label: isBn
                    ? `আমার প্রেরিত (${formatNumber(mySentItems.length, lang)})`
                    : `My Sent (${formatNumber(mySentItems.length, lang)})`,
                  icon: History,
                },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.id);
                      setStatusBanner(null);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#064e34] text-white shadow-xs'
                        : 'bg-[#e9f5ef] text-[#053b27] hover:bg-[#d7ede1]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
            {statusBanner && (
              <div
                className={`p-3.5 rounded-2xl border flex items-start gap-2.5 ${
                  statusBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
                }`}
              >
                {statusBanner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                )}
                <span className="font-bold leading-relaxed">{statusBanner.text}</span>
              </div>
            )}

            {/* TAB 1: MEMBER DEPOSIT REQUEST */}
            {activeTab === 'MEMBER_DEPOSIT' && (
              <form onSubmit={handleSubmitMemberDeposit} className="space-y-4">
                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <label className="block font-black text-[#043b27]">
                    {isBn
                      ? '১. কোন সদস্যের অ্যাকাউন্টে ডিপোজিট রিকোয়েস্ট পাঠাবেন? *'
                      : '1. Select Member Account for Deposit Request *'}
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#4a6f5d] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder={
                        isBn
                          ? 'সদস্যের নাম, কোড (BBL-...) বা মোবাইল নম্বর লিখুন...'
                          : 'Search by member name, ID (BBL-...), or mobile...'
                      }
                      className="w-full pl-9 pr-3 py-2 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs focus:outline-hidden focus:border-[#064e34]"
                    />
                  </div>
                  <select
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                    className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs font-bold text-[#043b27]"
                    required
                  >
                    <option value="">{isBn ? '-- সদস্য নির্বাচন করুন --' : '-- Select Member --'}</option>
                    {filteredMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {isBn ? m.fullNameBn : (m.fullNameEn || m.fullNameBn)} ({m.id}) — {m.mobileNumber}
                      </option>
                    ))}
                  </select>

                  {selectedMember && selectedMemberSnapshot && (
                    <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#e9f5ef] border border-[#cde6d8] tabular-nums">
                      <div>
                        <span className="text-[11px] text-[#4a6f5d] block">
                          {isBn ? 'লোন বাকি' : 'Remaining Loan'}
                        </span>
                        <span className="font-black font-mono text-[#043b27]">
                          {formatCurrency(selectedMemberSnapshot.remainingLoanTotal, lang)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#4a6f5d] block">
                          {isBn ? 'কিস্তির পরিমাণ' : 'Installment Amount'}
                        </span>
                        <span className="font-black font-mono text-[#064e34]">
                          {formatCurrency(selectedMemberSnapshot.regularInstallmentAmount, lang)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#4a6f5d] block">
                          {isBn ? 'বর্তমান সঞ্চয়' : 'Current Savings'}
                        </span>
                        <span className="font-black font-mono text-[#043b27]">
                          {formatCurrency(selectedMemberSnapshot.currentSavingsBalance, lang)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'জমার খাত *' : 'Deposit Category *'}
                      </label>
                      <select
                        value={memDepType}
                        onChange={(e) => setMemDepType(e.target.value as any)}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs font-bold"
                      >
                        <option value="LOAN_INSTALLMENT">{isBn ? 'ঋণের কিস্তি আদায়' : 'Loan Installment'}</option>
                        <option value="SAVINGS_DEPOSIT">{isBn ? 'সঞ্চয় জমা' : 'Savings Deposit'}</option>
                        <option value="COMBINED">{isBn ? 'সমন্বিত (কিস্তি + সঞ্চয়)' : 'Combined (Installment + Savings)'}</option>
                        <option value="ADMISSION_FEE">{isBn ? 'ভর্তি ফি জমা' : 'Admission Fee'}</option>
                        <option value="INSURANCE_FEE">{isBn ? 'বীমা ফান্ড জমা' : 'Insurance Fund'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'জমার তারিখ *' : 'Deposit Date *'}
                      </label>
                      <input
                        type="date"
                        value={memDate}
                        onChange={(e) => setMemDate(e.target.value)}
                        required
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                  </div>

                  {memDepType === 'COMBINED' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-[#043b27] mb-1">
                          {isBn ? 'কিস্তির পরিমাণ (৳) *' : 'Installment Amount (৳) *'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={memInstAmount}
                          onChange={(e) => setMemInstAmount(e.target.value)}
                          placeholder={isBn ? 'যেমন: 3830' : 'e.g. 3830'}
                          className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono font-bold text-sm"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-[#043b27] mb-1">
                          {isBn ? 'সঞ্চয়ের পরিমাণ (৳) *' : 'Savings Amount (৳) *'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={memSavAmount}
                          onChange={(e) => setMemSavAmount(e.target.value)}
                          placeholder={isBn ? 'যেমন: 170' : 'e.g. 170'}
                          className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono font-bold text-sm"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'টাকার পরিমাণ (৳) *' : 'Amount (৳) *'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={memSingleAmount}
                        onChange={(e) => setMemSingleAmount(e.target.value)}
                        placeholder={isBn ? 'জমার পরিমাণ লিখুন' : 'Enter deposit amount'}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono font-bold text-sm"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পরিশোধের মাধ্যম *' : 'Payment Method *'}
                      </label>
                      <select
                        value={memMethod}
                        onChange={(e) => setMemMethod(e.target.value as PaymentMethod)}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs font-bold"
                      >
                        <option value="CASH">{isBn ? 'নগদ' : 'Cash'}</option>
                        <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                        <option value="NAGAD">{isBn ? 'নগদ অ্যাপ' : 'Nagad'}</option>
                        <option value="ROCKET">{isBn ? 'রকেট' : 'Rocket'}</option>
                        <option value="BANK">{isBn ? 'ব্যাংক ট্রান্সফার' : 'Bank Transfer'}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'ট্রানজেকশন রেফারেন্স / নোট' : 'Transaction Reference / Note'}
                      </label>
                      <input
                        type="text"
                        value={memTrxRef}
                        onChange={(e) => setMemTrxRef(e.target.value)}
                        placeholder={isBn ? 'TrxID বা মন্তব্য (ঐচ্ছিক)' : 'TrxID or note (optional)'}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-[#043b27] mb-1">
                      {isBn ? 'জমার স্লিপ / স্ক্রিনশট (ঐচ্ছিক)' : 'Payment Slip / Screenshot (Optional)'}
                    </label>
                    <label className="flex items-center gap-2 px-3 py-2.5 bg-[#f7fcf9] border border-dashed border-[#9ccbb2] rounded-xl cursor-pointer hover:bg-[#e9f5ef]">
                      <Upload className="w-4 h-4 text-[#064e34]" />
                      <span className="text-xs font-bold text-[#064e34]">
                        {memEvidenceUrl
                          ? (isBn ? 'ছবি সংযুক্ত হয়েছে ✓ (পরিবর্তন করতে ক্লিক করুন)' : 'Image attached ✓ (Click to change)')
                          : (isBn ? 'স্লিপের ছবি আপলোড করুন' : 'Upload payment slip photo')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleImagePick(e.target.files?.[0], setMemEvidenceUrl)}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 bg-white border border-[#cde6d8] rounded-xl font-bold text-[#053b27] cursor-pointer"
                  >
                    {isBn ? 'বন্ধ করুন' : 'Close'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 bg-[#064e34] hover:bg-[#043b27] disabled:opacity-60 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {submitting
                        ? (isBn ? 'পাঠানো হচ্ছে...' : 'Submitting...')
                        : (isBn ? 'সদস্য ডিপোজিট রিকোয়েস্ট পাঠান' : 'Send Member Deposit Request')}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: PARTNER DEPOSIT REQUEST */}
            {activeTab === 'PARTNER_DEPOSIT' && (
              <form onSubmit={handleSubmitPartnerDeposit} className="space-y-4">
                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <label className="block font-black text-[#043b27]">
                    {isBn
                      ? '১. কোন পার্টনারের অ্যাকাউন্টে ডিপোজিট রিকোয়েস্ট পাঠাবেন? *'
                      : '1. Select Partner Account for Deposit Request *'}
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#4a6f5d] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={partnerSearch}
                      onChange={(e) => setPartnerSearch(e.target.value)}
                      placeholder={
                        isBn
                          ? 'পার্টনারের নাম, আইডি (BBL...) বা মোবাইল লিখুন...'
                          : 'Search by partner name, ID (BBL...), or mobile...'
                      }
                      className="w-full pl-9 pr-3 py-2 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs focus:outline-hidden focus:border-[#064e34]"
                    />
                  </div>
                  <select
                    value={selectedPartnerId}
                    onChange={(e) => setSelectedPartnerId(e.target.value)}
                    className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs font-bold text-[#043b27]"
                    required
                  >
                    {filteredPartners.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {isBn ? pt.partnerName : (pt.partnerNameEn || pt.partnerName)} ({pt.id})
                        {pt.id === currentPartner.id ? (isBn ? ' — নিজ অ্যাকাউন্ট' : ' — Own Account') : ''} · {pt.mobileNumber}
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#e9f5ef] border border-[#cde6d8] tabular-nums">
                    <div>
                      <span className="text-[11px] text-[#4a6f5d] block">
                        {isBn ? 'মোট ডিপোজিট' : 'Total Deposit'}
                      </span>
                      <span className="font-black font-mono text-[#043b27]">
                        {formatCurrency(targetPartnerBreakdown?.totalExternalDeposits ?? selectedTargetPartner.equityCapital ?? 0, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#4a6f5d] block">
                        {isBn ? 'প্রাথমিক মূলধন' : 'Initial Capital'}
                      </span>
                      <span className="font-black font-mono text-[#064e34]">
                        {formatCurrency(targetPartnerBreakdown?.currentInitialDeposit ?? 0, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#4a6f5d] block">
                        {isBn ? 'অতিরিক্ত ব্যালেন্স' : 'Additional Balance'}
                      </span>
                      <span className="font-black font-mono text-[#043b27]">
                        {formatCurrency(targetPartnerBreakdown?.currentAdditionalBalance ?? 0, lang)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <div className="p-2.5 rounded-xl bg-[#e9f5ef] border border-[#cde6d8] text-[11px] text-[#043b27] leading-relaxed">
                    {isBn
                      ? 'নীতিমালা: পার্টনারের যে কোনো ডিপোজিট আগে মোট ডিপোজিটে যোগ হয়ে প্রথমে প্রাথমিক জমা (৳ ১০,০০০) পূরণ করে; অতিরিক্ত অর্থ থাকলে তা অতিরিক্ত ব্যালেন্সে জমা হয় এবং সেখান থেকেই মাসিক চাঁদা সমন্বয় করা যায়।'
                      : 'Rule: Every deposit enters Total Deposit first to fulfill the Initial Deposit target (৳ 10,000); only any surplus goes to Additional Balance for monthly settlements.'}
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'ডিপোজিটের টাকার পরিমাণ (৳) *' : 'Deposit Amount (৳) *'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={ptrAmount}
                        onChange={(e) => setPtrAmount(e.target.value)}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono font-bold text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'জমার তারিখ *' : 'Deposit Date *'}
                      </label>
                      <input
                        type="date"
                        value={ptrDate}
                        onChange={(e) => setPtrDate(e.target.value)}
                        required
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পরিশোধের মাধ্যম *' : 'Payment Method *'}
                      </label>
                      <select
                        value={ptrMethod}
                        onChange={(e) => setPtrMethod(e.target.value as PaymentMethod)}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs font-bold"
                      >
                        <option value="BANK">{isBn ? 'ব্যাংক একাউন্ট' : 'Bank Account'}</option>
                        <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                        <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                        <option value="ROCKET">{isBn ? 'রকেট' : 'Rocket'}</option>
                        <option value="CASH">{isBn ? 'নগদ / ক্যাশ' : 'Cash'}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'রেফারেন্স / TrxID' : 'Reference / TrxID'}
                      </label>
                      <input
                        type="text"
                        value={ptrTrxRef}
                        onChange={(e) => setPtrTrxRef(e.target.value)}
                        placeholder={isBn ? 'ঐচ্ছিক' : 'Optional'}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-[#043b27] mb-1">
                      {isBn ? 'উদ্দেশ্য বা মন্তব্য' : 'Purpose or Note'}
                    </label>
                    <input
                      type="text"
                      value={ptrNotes}
                      onChange={(e) => setPtrNotes(e.target.value)}
                      placeholder={isBn ? 'যেমন: পার্টনার মূলধন বৃদ্ধি / মাসিক কিস্তি' : 'e.g., Partner capital addition / monthly contribution'}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[#043b27] mb-1">
                      {isBn ? 'পেমেন্ট স্লিপ / স্ক্রিনশট (ঐচ্ছিক)' : 'Payment Slip / Screenshot (Optional)'}
                    </label>
                    <label className="flex items-center gap-2 px-3 py-2.5 bg-[#f7fcf9] border border-dashed border-[#9ccbb2] rounded-xl cursor-pointer hover:bg-[#e9f5ef]">
                      <Upload className="w-4 h-4 text-[#064e34]" />
                      <span className="text-xs font-bold text-[#064e34]">
                        {ptrEvidenceUrl
                          ? (isBn ? 'ছবি সংযুক্ত হয়েছে ✓' : 'Image attached ✓')
                          : (isBn ? 'স্লিপের ছবি আপলোড করুন' : 'Upload slip photo')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleImagePick(e.target.files?.[0], setPtrEvidenceUrl)}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 bg-white border border-[#cde6d8] rounded-xl font-bold text-[#053b27] cursor-pointer"
                  >
                    {isBn ? 'বন্ধ করুন' : 'Close'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 bg-[#064e34] hover:bg-[#043b27] disabled:opacity-60 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {submitting
                        ? (isBn ? 'পাঠানো হচ্ছে...' : 'Submitting...')
                        : (isBn ? 'পার্টনার ডিপোজিট রিকোয়েস্ট পাঠান' : 'Send Partner Deposit Request')}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB 3: NEW MEMBER ADMISSION REQUEST */}
            {activeTab === 'NEW_MEMBER' && (
              <form onSubmit={handleSubmitNewMember} className="space-y-4">
                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <h4 className="font-black text-[#043b27]">
                    {isBn ? 'নতুন সদস্যের ব্যক্তিগত তথ্য' : 'New Member Personal Information'}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name (Bengali) *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newMemForm.fullNameBn}
                        onChange={(e) => setNewMemForm({ ...newMemForm, fullNameBn: e.target.value })}
                        placeholder={isBn ? 'যেমন: মোঃ করিম শেখ' : 'e.g. Md. Karim Sheikh'}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পূর্ণ নাম (ইংরেজি)' : 'Full Name (English)'}
                      </label>
                      <input
                        type="text"
                        value={newMemForm.fullNameEn}
                        onChange={(e) => setNewMemForm({ ...newMemForm, fullNameEn: e.target.value })}
                        placeholder="Md. Karim Sheikh"
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পিতা / স্বামীর নাম *' : "Father / Husband's Name *"}
                      </label>
                      <input
                        type="text"
                        required
                        value={newMemForm.fatherOrHusbandName}
                        onChange={(e) => setNewMemForm({ ...newMemForm, fatherOrHusbandName: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'মাতার নাম *' : "Mother's Name *"}
                      </label>
                      <input
                        type="text"
                        required
                        value={newMemForm.motherName}
                        onChange={(e) => setNewMemForm({ ...newMemForm, motherName: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                      </label>
                      <input
                        type="tel"
                        required
                        value={newMemForm.mobileNumber}
                        onChange={(e) => setNewMemForm({ ...newMemForm, mobileNumber: e.target.value })}
                        placeholder="01XXXXXXXXX"
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'NID / জন্ম নিবন্ধন নম্বর *' : 'NID / Birth Registration No. *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newMemForm.nidNumber}
                        onChange={(e) => setNewMemForm({ ...newMemForm, nidNumber: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পেশা *' : 'Occupation *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newMemForm.occupation}
                        onChange={(e) => setNewMemForm({ ...newMemForm, occupation: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'প্রস্তাবিত প্রাথমিক লোন (ঐচ্ছিক)' : 'Proposed Initial Loan (Optional)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={newMemForm.requestedInitialLoanAmount}
                        onChange={(e) =>
                          setNewMemForm({ ...newMemForm, requestedInitialLoanAmount: e.target.value })
                        }
                        placeholder={isBn ? '০ হলে খালি রাখুন' : 'Leave blank if 0'}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'বর্তমান ঠিকানা *' : 'Present Address *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newMemForm.address}
                        onChange={(e) => setNewMemForm({ ...newMemForm, address: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <h4 className="font-black text-[#043b27]">
                    {isBn ? 'নমিনী ও অতিরিক্ত তথ্য (ঐচ্ছিক)' : 'Nominee & Additional Info (Optional)'}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newMemForm.nomineeName}
                      onChange={(e) => setNewMemForm({ ...newMemForm, nomineeName: e.target.value })}
                      placeholder={isBn ? 'নমিনীর নাম' : 'Nominee Name'}
                      className="p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                    />
                    <input
                      type="text"
                      value={newMemForm.nomineeRelation}
                      onChange={(e) => setNewMemForm({ ...newMemForm, nomineeRelation: e.target.value })}
                      placeholder={isBn ? 'নমিনীর সম্পর্ক (যেমন: স্ত্রী)' : 'Relation (e.g. Spouse)'}
                      className="p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                    />
                    <input
                      type="tel"
                      value={newMemForm.nomineeMobile}
                      onChange={(e) => setNewMemForm({ ...newMemForm, nomineeMobile: e.target.value })}
                      placeholder={isBn ? 'নমিনীর মোবাইল' : 'Nominee Mobile'}
                      className="p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                    />
                    <input
                      type="text"
                      value={newMemForm.nomineeNid}
                      onChange={(e) => setNewMemForm({ ...newMemForm, nomineeNid: e.target.value })}
                      placeholder={isBn ? 'নমিনীর এনআইডি' : 'Nominee NID'}
                      className="p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                    />
                    <label className="flex items-center gap-2 px-3 py-2 bg-[#f7fcf9] border border-dashed border-[#9ccbb2] rounded-xl cursor-pointer">
                      <Upload className="w-4 h-4 text-[#064e34]" />
                      <span className="font-bold text-[#064e34]">
                        {newMemForm.photoUrl
                          ? (isBn ? 'সদস্যের ছবি যুক্ত হয়েছে ✓' : 'Member photo attached ✓')
                          : (isBn ? 'সদস্যের ছবি আপলোড' : 'Upload Member Photo')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          void handleImagePick(e.target.files?.[0], (u) =>
                            setNewMemForm((prev) => ({ ...prev, photoUrl: u }))
                          )
                        }
                      />
                    </label>
                    <label className="flex items-center gap-2 px-3 py-2 bg-[#f7fcf9] border border-dashed border-[#9ccbb2] rounded-xl cursor-pointer">
                      <Upload className="w-4 h-4 text-[#064e34]" />
                      <span className="font-bold text-[#064e34]">
                        {newMemForm.nidFrontUrl
                          ? (isBn ? 'NID ছবি যুক্ত হয়েছে ✓' : 'NID photo attached ✓')
                          : (isBn ? 'NID কার্ডের ছবি আপলোড' : 'Upload NID Photo')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          void handleImagePick(e.target.files?.[0], (u) =>
                            setNewMemForm((prev) => ({ ...prev, nidFrontUrl: u }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 bg-white border border-[#cde6d8] rounded-xl font-bold text-[#053b27] cursor-pointer"
                  >
                    {isBn ? 'বন্ধ করুন' : 'Close'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 bg-[#064e34] hover:bg-[#043b27] disabled:opacity-60 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>
                      {submitting
                        ? (isBn ? 'পাঠানো হচ্ছে...' : 'Submitting...')
                        : (isBn ? 'সদস্য ভর্তি রিকোয়েস্ট পাঠান' : 'Send Member Admission Request')}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB 4: NEW PARTNER ADMISSION REQUEST */}
            {activeTab === 'NEW_PARTNER' && (
              <form onSubmit={handleSubmitNewPartner} className="space-y-4">
                {onOpenFullPartnerAppModal && (
                  <div className="p-3 rounded-2xl bg-[#e9f5ef] border border-[#b7dfca] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#043b27]">
                      {isBn
                        ? 'সকল কাগজপত্র ও স্বাক্ষরসহ পূর্ণ ১০-ধাপ ফর্মে আবেদন করতে চাইলে:'
                        : 'To apply via the complete 10-step form with documents and signatures:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenFullPartnerAppModal();
                      }}
                      className="px-3 py-1.5 bg-white hover:bg-[#064e34] hover:text-white text-[#064e34] border border-[#064e34]/30 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBn ? 'পূর্ণ ১০-ধাপ আবেদন ফর্ম খুলুন' : 'Open Full 10-Step Application Form'}</span>
                    </button>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-[#dceee4] p-4 space-y-3">
                  <h4 className="font-black text-[#043b27]">
                    {isBn ? 'নতুন পার্টনারের তথ্য ও মূলধন প্রস্তাব' : 'New Partner Info & Capital Proposal'}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'আবেদনকারীর নাম (বাংলা) *' : 'Applicant Name (Bengali) *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newPtrForm.fullNameBn}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, fullNameBn: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'নাম (ইংরেজি)' : 'Name (English)'}
                      </label>
                      <input
                        type="text"
                        value={newPtrForm.fullNameEn}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, fullNameEn: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'পিতার নাম *' : "Father's Name *"}
                      </label>
                      <input
                        type="text"
                        required
                        value={newPtrForm.fatherName}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, fatherName: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'মাতার নাম *' : "Mother's Name *"}
                      </label>
                      <input
                        type="text"
                        required
                        value={newPtrForm.motherName}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, motherName: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                      </label>
                      <input
                        type="tel"
                        required
                        value={newPtrForm.primaryMobile}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, primaryMobile: e.target.value })}
                        placeholder="01XXXXXXXXX"
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'NID নম্বর *' : 'NID Number *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newPtrForm.nid}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, nid: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'প্রস্তাবিত মূলধন (৳)' : 'Proposed Total Capital (৳)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={newPtrForm.proposedTotalInvestment}
                        onChange={(e) =>
                          setNewPtrForm({ ...newPtrForm, proposedTotalInvestment: e.target.value })
                        }
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'প্রস্তাবিত প্রাথমিক জমা (৳)' : 'Proposed Initial Deposit (৳)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={newPtrForm.proposedInitialDeposit}
                        onChange={(e) =>
                          setNewPtrForm({ ...newPtrForm, proposedInitialDeposit: e.target.value })
                        }
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'বর্তমান ঠিকানা *' : 'Current Address *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newPtrForm.currentAddress}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, currentAddress: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'নমিনীর নাম' : 'Nominee Name'}
                      </label>
                      <input
                        type="text"
                        value={newPtrForm.nomineeName}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, nomineeName: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#043b27] mb-1">
                        {isBn ? 'নমিনীর মোবাইল' : 'Nominee Mobile'}
                      </label>
                      <input
                        type="tel"
                        value={newPtrForm.nomineeMobile}
                        onChange={(e) => setNewPtrForm({ ...newPtrForm, nomineeMobile: e.target.value })}
                        className="w-full p-2.5 bg-[#f7fcf9] border border-[#dceee4] rounded-xl font-mono text-xs"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2 pt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newPtrForm.declarationAccepted}
                      onChange={(e) =>
                        setNewPtrForm({ ...newPtrForm, declarationAccepted: e.target.checked })
                      }
                      className="mt-0.5 rounded"
                    />
                    <span className="text-xs font-bold text-[#043b27]">
                      {isBn
                        ? 'প্রস্তাবিত অংশীদার সমিতির সকল নিয়মাবলী ও শর্তাবলী মেনে আবেদন করছেন মর্মে নিশ্চিত করছি।'
                        : 'Confirming that the proposed partner agrees to all society rules and terms.'}
                    </span>
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 bg-white border border-[#cde6d8] rounded-xl font-bold text-[#053b27] cursor-pointer"
                  >
                    {isBn ? 'বন্ধ করুন' : 'Close'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 bg-[#064e34] hover:bg-[#043b27] disabled:opacity-60 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {submitting
                        ? (isBn ? 'পাঠানো হচ্ছে...' : 'Submitting...')
                        : (isBn ? 'পার্টনার ভর্তি রিকোয়েস্ট পাঠান' : 'Send Partner Admission Request')}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB 5: MY SENT HISTORY */}
            {activeTab === 'MY_HISTORY' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      id: 'ALL' as const,
                      label: `${isBn ? 'সকল' : 'All'} (${formatNumber(mySentItems.length, lang)})`,
                    },
                    {
                      id: 'PENDING' as const,
                      label: `${isBn ? 'অপেক্ষমাণ' : 'Pending'} (${formatNumber(mySentItems.filter((i) => i.status === 'PENDING').length, lang)})`,
                    },
                    {
                      id: 'APPROVED' as const,
                      label: `${isBn ? 'অনুমোদিত' : 'Approved'} (${formatNumber(mySentItems.filter((i) => i.status === 'APPROVED').length, lang)})`,
                    },
                    {
                      id: 'REJECTED' as const,
                      label: `${isBn ? 'বাতিল' : 'Rejected'} (${formatNumber(mySentItems.filter((i) => i.status === 'REJECTED').length, lang)})`,
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        historyFilter === f.id
                          ? 'bg-[#064e34] text-white'
                          : 'bg-white border border-[#dceee4] text-[#053b27]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#dceee4] p-8 text-center text-[#5d806f]">
                    {isBn ? 'এখনো কোনো প্রেরিত রিকোয়েস্ট পাওয়া যায়নি।' : 'No submitted requests found yet.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredHistory.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white rounded-2xl border border-[#dceee4] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-[#064e34] bg-[#e9f5ef] px-2 py-0.5 rounded-md">
                              {item.kindLabel}
                            </span>
                            <span className="text-[11px] font-mono text-[#5d806f]">{item.id}</span>
                          </div>
                          <p className="font-black text-[#043b27] mt-1">{item.targetLabel}</p>
                          <p className="text-[11px] text-[#4a6f5d]">
                            {isBn ? 'তারিখ:' : 'Date:'} {item.date}
                          </p>
                          {item.extra && (
                            <p className="text-[11px] text-[#064e34] font-bold mt-0.5">{item.extra}</p>
                          )}
                        </div>
                        <div className="text-left sm:text-right shrink-0 space-y-1">
                          {typeof item.amount === 'number' && item.amount > 0 && (
                            <div className="font-mono font-black text-sm text-[#043b27] tabular-nums">
                              {formatCurrency(item.amount, lang)}
                            </div>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              item.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-900'
                                : item.status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {item.status === 'APPROVED' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : item.status === 'REJECTED' ? (
                              <AlertCircle className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>
                              {item.status === 'APPROVED'
                                ? (isBn ? 'অনুমোদিত' : 'Approved')
                                : item.status === 'REJECTED'
                                ? (isBn ? 'বাতিল' : 'Rejected')
                                : (isBn ? 'অপেক্ষমাণ' : 'Pending')}
                            </span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
