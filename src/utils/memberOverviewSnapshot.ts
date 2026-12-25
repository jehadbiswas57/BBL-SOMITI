import {
  LoanRequest,
  MemberLoan,
  MemberRecord,
  OfficialReceipt,
  PaymentRequest,
} from '../types/member';
import { getLocalTodayDateISO } from '../services/loanCalculator';

export interface MemberPhotoDocumentItem {
  id: string;
  label: string;
  category:
    | 'সদস্য'
    | 'নমিনি'
    | 'জামিনদার'
    | 'চুক্তি ও অন্যান্য'
    | 'Member'
    | 'Nominee'
    | 'Guarantor'
    | 'Agreement & Others';
  url?: string;
}

export interface MemberPartnerSnapshot {
  member: MemberRecord;

  // Loans grouped accurately
  memberLoans: MemberLoan[];
  disbursedLoans: MemberLoan[];
  activeLoans: MemberLoan[];
  completedLoans: MemberLoan[];
  pendingLoans: MemberLoan[];
  primaryLoan: MemberLoan | null;

  // 1. কত টাকা লোন নিয়েছে
  primaryLoanTakenAmount: number;
  totalLoanTakenAmount: number;
  // 2. কত টাকা পরিশোধ করবে
  totalPayableAmount: number;
  totalProfitAmount: number;
  regularInstallmentAmount: number;
  // 3. কতগুলো কিস্তি দিয়েছে
  paidInstallmentsCount: number;
  totalInstallmentsCount: number;
  remainingInstallmentsCount: number;
  installmentProgressPercent: number;
  // 4. এখনো কত টাকা বাকি আছে
  remainingLoanTotal: number;
  remainingLoanPrincipal: number;
  overdueCount: number;
  overdueAmount: number;
  nextInstallmentDate: string;
  nextInstallmentAmount: number;
  // 5. কত টাকা জমা দিয়েছে
  totalInstallmentsPaid: number;
  totalFeesPaid: number;
  grandTotalDeposited: number;
  // 6. কত টাকা সঞ্চয় জমা আছে
  totalSavingsDeposits: number;
  totalSavingsWithdrawals: number;
  currentSavingsBalance: number;
  dpsBalance: number;

  // Pending & Loan-Readiness Flags (100% read-only)
  admissionCleared: boolean;
  insuranceCleared: boolean;
  initialSavingsCleared: boolean;
  hasNominee: boolean;
  hasGuarantor: boolean;
  isEligibilityComplete: boolean;
  missingEligibilityReasons: string[];

  isPending: boolean;
  pendingReasons: string[];
  pendingLoanRequests: LoanRequest[];
  pendingPaymentRequests: PaymentRequest[];

  isReadyForLoan: boolean;
  isReadyForNewLoan: boolean;
  readinessCode: 'READY_FOR_LOAN' | 'ACTIVE_LOAN' | 'PENDING' | 'INCOMPLETE' | 'INACTIVE';
  readinessLabelBn: string;

  // KYC & Photos summary
  kycCompletionPercent: number;
  kycMissingItems: string[];
  photoItems: MemberPhotoDocumentItem[];
  uploadedPhotoCount: number;

  // Receipts & requests for full dashboard inspection
  memberLoanRequests: LoanRequest[];
  memberPaymentRequests: PaymentRequest[];
  officialInstallmentReceipts: OfficialReceipt[];
  disbursementAndFeeReceipts: OfficialReceipt[];
}

function isDisbursementReceipt(r: OfficialReceipt): boolean {
  const rNo = String(r.receiptNumber || '').trim();
  if (/^LV-/i.test(rNo)) return true;
  const isInst =
    Boolean(r.installmentNumber) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
    Boolean(r.detailsNote?.includes('Installment'));
  if (isInst) return false;
  return Boolean(
    r.detailsNote?.includes('বিতরণ') ||
      r.detailsNote?.includes('Disbursed') ||
      r.detailsNote?.includes('Disbursement')
  );
}

/**
 * Computes a complete, 100% read-only Member Dashboard snapshot for Partners.
 * Never mutates member, loan, or partner state and mirrors memberService.getMemberFinancialTotals exactly.
 */
export function buildMemberPartnerSnapshot(
  member: MemberRecord,
  allLoans: MemberLoan[],
  allLoanRequests: LoanRequest[],
  allPaymentRequests: PaymentRequest[],
  allReceipts: OfficialReceipt[]
): MemberPartnerSnapshot {
  const memberLoans = allLoans.filter((l) => l.memberId === member.id);
  const disbursedLoans = memberLoans.filter(
    (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
  );
  const activeLoans = memberLoans.filter(
    (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE'
  );
  const completedLoans = memberLoans.filter((l) => l.loanStatus === 'COMPLETED');
  const pendingLoans = memberLoans.filter(
    (l) =>
      l.loanStatus === 'DRAFT' ||
      l.loanStatus === 'SUBMITTED' ||
      l.loanStatus === 'PENDING_APPROVAL' ||
      l.loanStatus === 'APPROVED' ||
      l.loanStatus === 'READY_FOR_DISBURSEMENT'
  );

  // Focus loan priority matches MemberDashboardLayout & memberService.getMemberFinancialTotals
  const focusDisbursedLoan =
    (member.activeLoanId ? disbursedLoans.find((l) => l.id === member.activeLoanId) : undefined) ||
    activeLoans[0] ||
    disbursedLoans[0] ||
    null;

  const primaryLoan =
    focusDisbursedLoan ||
    pendingLoans[0] ||
    memberLoans[0] ||
    null;

  // 1. কত টাকা লোন নিয়েছে
  const totalLoanTakenAmount =
    disbursedLoans.length > 0
      ? disbursedLoans.reduce((sum, l) => sum + (Number(l.approvedAmount) || 0), 0)
      : Number(member.totalLoanDisbursedAmount) || 0;
  const primaryLoanTakenAmount =
    focusDisbursedLoan?.approvedAmount ?? primaryLoan?.approvedAmount ?? totalLoanTakenAmount;

  // 2. কত টাকা পরিশোধ করবে (আসল + মুনাফা)
  const totalPayableAmount =
    disbursedLoans.length > 0
      ? disbursedLoans.reduce((sum, l) => {
          const payable =
            Number(l.totalPayableAmount) > 0
              ? Number(l.totalPayableAmount)
              : (Number(l.approvedAmount) || 0) + (Number(l.totalProfitAmount) || 0);
          return sum + payable;
        }, 0)
      : 0;
  const totalProfitAmount = disbursedLoans.reduce(
    (sum, l) => sum + (Number(l.totalProfitAmount) || 0),
    0
  );
  const regularInstallmentAmount =
    focusDisbursedLoan?.schedule?.find((s) => s.status !== 'PAID')?.totalAmount ||
    focusDisbursedLoan?.regularInstallmentAmount ||
    focusDisbursedLoan?.monthlyInstallmentAmount ||
    member.nextInstallmentAmount ||
    0;

  // 3. কতগুলো কিস্তি দিয়েছে
  const paidInstallmentsCount = focusDisbursedLoan
    ? Number(focusDisbursedLoan.installmentsPaidCount) || 0
    : 0;
  const totalInstallmentsCount = focusDisbursedLoan
    ? Number(
        focusDisbursedLoan.totalInstallments ||
          focusDisbursedLoan.installmentCount ||
          focusDisbursedLoan.schedule?.length ||
          0
      )
    : 0;
  const remainingInstallmentsCount = Math.max(0, totalInstallmentsCount - paidInstallmentsCount);
  const installmentProgressPercent =
    totalInstallmentsCount > 0
      ? Math.min(100, Math.round((paidInstallmentsCount / totalInstallmentsCount) * 100))
      : 0;

  // 5. কত টাকা জমা দিয়েছে (কিস্তি বাবদ জমা + মোট জমা)
  const fromLoansPaid = disbursedLoans.reduce(
    (s, l) => s + (Number(l.totalPrincipalRepaid) || 0) + (Number(l.totalProfitRepaid) || 0),
    0
  );
  const fromMemberPaid =
    (Number(member.totalLoanPrincipalPaid) || 0) + (Number(member.totalLoanProfitPaid) || 0);
  const totalInstallmentsPaid = disbursedLoans.length > 0 ? fromLoansPaid : fromMemberPaid;

  // 4. এখনো কত টাকা বাকি আছে
  const remainingLoanTotal = activeLoans.reduce((sum, l) => {
    const repaid = (Number(l.totalPrincipalRepaid) || 0) + (Number(l.totalProfitRepaid) || 0);
    const payable =
      Number(l.totalPayableAmount) > 0
        ? Number(l.totalPayableAmount)
        : (Number(l.approvedAmount) || 0) + (Number(l.totalProfitAmount) || 0);
    const rem =
      typeof l.outstandingTotal === 'number'
        ? Math.max(0, l.outstandingTotal)
        : Math.max(0, payable - repaid);
    return sum + rem;
  }, 0);
  const remainingLoanPrincipal = activeLoans.reduce(
    (sum, l) => sum + Math.max(0, Number(l.outstandingPrincipal) || 0),
    0
  );

  // Overdue calculations
  const todayIso = getLocalTodayDateISO();
  let overdueCount = 0;
  let overdueAmount = 0;
  activeLoans.forEach((l) => {
    if (Array.isArray(l.schedule)) {
      l.schedule.forEach((inst) => {
        if (inst.status === 'PAID') return;
        if (inst.status === 'OVERDUE' || (inst.dueDate && inst.dueDate < todayIso)) {
          overdueCount += 1;
          overdueAmount += Math.max(0, (Number(inst.totalAmount) || 0) - (Number(inst.paidAmount) || 0));
        }
      });
    }
  });

  const nextScheduleRow = focusDisbursedLoan?.schedule?.find((s) => s.status !== 'PAID');
  const nextInstallmentDate =
    focusDisbursedLoan?.nextInstallmentDueDate ||
    nextScheduleRow?.dueDate ||
    member.nextInstallmentDate ||
    (focusDisbursedLoan?.loanStatus === 'COMPLETED' ? 'সম্পন্ন' : '—');
  const nextInstallmentAmount =
    nextScheduleRow?.totalAmount ||
    member.nextInstallmentAmount ||
    focusDisbursedLoan?.regularInstallmentAmount ||
    focusDisbursedLoan?.monthlyInstallmentAmount ||
    0;

  // 6. কত টাকা সঞ্চয় জমা আছে
  const totalSavingsDeposits = Number(member.totalSavingsDeposits) || 0;
  const totalSavingsWithdrawals = Number(member.totalSavingsWithdrawals) || 0;
  const currentSavingsBalance = Math.max(0, totalSavingsDeposits - totalSavingsWithdrawals);
  const dpsBalance = Number(member.currentDpsBalance) || 0;

  const totalFeesPaid = (Number(member.admissionFeePaid) || 0) + (Number(member.insuranceFeePaid) || 0);
  const grandTotalDeposited = totalInstallmentsPaid + totalSavingsDeposits + totalFeesPaid;

  // Eligibility & Pending classification
  const admissionCleared =
    member.admissionFeeStatus === 'PAID' ||
    member.admissionFeeWaived === true ||
    (Number(member.admissionFeePaid) || 0) >= (Number(member.admissionFeeRequired) || 0);

  const insuranceCleared =
    member.insuranceStatus === 'PAID' ||
    member.insuranceFeeWaived === true ||
    (Number(member.insuranceFeePaid) || 0) >= (Number(member.insuranceFeeRequired) || 0);

  const initialSavingsCleared =
    member.initialSavingsStatus === 'PAID' ||
    member.initialSavingsWaived === true ||
    (Number(member.initialSavingsPaid) || 0) >= (Number(member.initialSavingsRequired) || 0);

  const hasNominee = Boolean(member.nominee?.name && member.nominee.name.trim().length > 0);
  const hasGuarantor = Boolean(member.guarantor?.name && member.guarantor.name.trim().length > 0);

  const missingEligibilityReasons: string[] = [];
  if (!admissionCleared) {
    const due = Math.max(0, (member.admissionFeeRequired || 0) - (member.admissionFeePaid || 0));
    missingEligibilityReasons.push(`ভর্তি ফি বকেয়া (৳${due})`);
  }
  if (!insuranceCleared) {
    const due = Math.max(0, (member.insuranceFeeRequired || 0) - (member.insuranceFeePaid || 0));
    missingEligibilityReasons.push(`ইনস্যুরেন্স ফান্ড বকেয়া (৳${due})`);
  }
  if (!initialSavingsCleared) {
    const due = Math.max(0, (member.initialSavingsRequired || 0) - (member.initialSavingsPaid || 0));
    missingEligibilityReasons.push(`প্রাথমিক সঞ্চয় বকেয়া (৳${due})`);
  }
  if (!hasNominee) missingEligibilityReasons.push('নমিনীর তথ্য অসম্পূর্ণ');
  if (!hasGuarantor) missingEligibilityReasons.push('জামিনদারের তথ্য অসম্পূর্ণ');

  const isEligibilityComplete =
    admissionCleared && insuranceCleared && initialSavingsCleared && hasNominee && hasGuarantor;

  const memberLoanRequests = allLoanRequests.filter((r) => r.memberId === member.id);
  const pendingLoanRequests = memberLoanRequests.filter((r) => r.status === 'PENDING');
  const memberPaymentRequests = allPaymentRequests.filter((p) => p.memberId === member.id);
  const pendingPaymentRequests = memberPaymentRequests.filter((p) => p.status === 'PENDING');

  const pendingReasons: string[] = [];
  if (member.status === 'ADMISSION_PENDING') {
    pendingReasons.push('সদস্য ভর্তি অনুমোদন পেন্ডিং');
  }
  if (pendingLoanRequests.length > 0 || pendingLoans.length > 0) {
    pendingReasons.push(
      `ঋণ আবেদন / অনুমোদন পেন্ডিং (${pendingLoanRequests.length + pendingLoans.length}টি)`
    );
  }
  if (pendingPaymentRequests.length > 0) {
    pendingReasons.push(`কিস্তি / সঞ্চয় পেমেন্ট অনুমোদন পেন্ডিং (${pendingPaymentRequests.length}টি)`);
  }
  if (!admissionCleared || !initialSavingsCleared) {
    pendingReasons.push('প্রাথমিক ভর্তি / সঞ্চয় ফি পেন্ডিং');
  }

  const isPending = pendingReasons.length > 0;
  const isReadyForLoan = member.status === 'ACTIVE' && isEligibilityComplete;
  const isReadyForNewLoan = isReadyForLoan && activeLoans.length === 0;

  let readinessCode: MemberPartnerSnapshot['readinessCode'] = 'INCOMPLETE';
  let readinessLabelBn = 'শর্ত অসম্পূর্ণ';
  if (member.status !== 'ACTIVE') {
    if (member.status === 'ADMISSION_PENDING') {
      readinessCode = 'PENDING';
      readinessLabelBn = 'ভর্তি পেন্ডিং';
    } else {
      readinessCode = 'INACTIVE';
      readinessLabelBn = member.status === 'SUSPENDED' ? 'স্থগিত' : 'নিষ্ক্রিয়';
    }
  } else if (isReadyForNewLoan) {
    readinessCode = 'READY_FOR_LOAN';
    readinessLabelBn = 'লোন নেওয়ার জন্য প্রস্তুত';
  } else if (activeLoans.length > 0) {
    readinessCode = 'ACTIVE_LOAN';
    readinessLabelBn = 'চলমান ঋণগ্রহীতা';
  } else if (isPending) {
    readinessCode = 'PENDING';
    readinessLabelBn = 'অনুমোদন পেন্ডিং';
  } else {
    readinessCode = 'INCOMPLETE';
    readinessLabelBn = 'লোন শর্ত অসম্পূর্ণ';
  }

  // KYC checks
  const kycChecks = [
    { ok: Boolean(member.photoUrl), label: 'সদস্যের ছবি' },
    { ok: Boolean(member.nidNumber && member.nidNumber.trim().length >= 8), label: 'NID নম্বর' },
    { ok: Boolean(member.nidFrontUrl), label: 'NID সামনের ছবি' },
    { ok: Boolean(member.nidBackUrl), label: 'NID পেছনের ছবি' },
    { ok: Boolean(member.agreementDocUrl), label: 'চুক্তিপত্র' },
    { ok: Boolean(member.mobileNumber && member.mobileNumber.trim().length >= 10), label: 'মোবাইল নম্বর' },
    { ok: hasNominee, label: 'নমিনীর তথ্য' },
    { ok: hasGuarantor, label: 'জামিনদারের তথ্য' },
  ];
  const passedKyc = kycChecks.filter((c) => c.ok).length;
  const kycCompletionPercent = Math.round((passedKyc / kycChecks.length) * 100);
  const kycMissingItems = kycChecks.filter((c) => !c.ok).map((c) => c.label);

  // Photos & Documents Gallery
  const photoItems: MemberPhotoDocumentItem[] = [
    { id: 'member-photo', label: 'সদস্যের প্রোফাইল ছবি', category: 'সদস্য', url: member.photoUrl },
    { id: 'member-nid-front', label: 'জাতীয় পরিচয়পত্র (সামনে)', category: 'সদস্য', url: member.nidFrontUrl },
    { id: 'member-nid-back', label: 'জাতীয় পরিচয়পত্র (পেছনে)', category: 'সদস্য', url: member.nidBackUrl },
    { id: 'member-agreement', label: 'সদস্য চুক্তিপত্র / ফরম', category: 'চুক্তি ও অন্যান্য', url: member.agreementDocUrl },
    { id: 'nominee-photo', label: 'নমিনির ছবি', category: 'নমিনি', url: member.nominee?.photoUrl },
    { id: 'nominee-nid-front', label: 'নমিনির NID (সামনে)', category: 'নমিনি', url: member.nominee?.nidFrontUrl },
    { id: 'nominee-nid-back', label: 'নমিনির NID (পেছনে)', category: 'নমিনি', url: member.nominee?.nidBackUrl },
    { id: 'guarantor-photo', label: 'জামিনদারের ছবি', category: 'জামিনদার', url: member.guarantor?.photoUrl },
    { id: 'guarantor-nid-front', label: 'জামিনদারের NID (সামনে)', category: 'জামিনদার', url: member.guarantor?.nidFrontUrl },
    { id: 'guarantor-nid-back', label: 'জামিনদারের NID (পেছনে)', category: 'জামিনদার', url: member.guarantor?.nidBackUrl },
  ];

  // Append extra documents from member.documents without duplicating already mapped URLs
  const seenUrls = new Set(photoItems.map((p) => p.url).filter(Boolean));
  if (Array.isArray(member.documents)) {
    member.documents.forEach((doc, idx) => {
      if (!doc?.fileUrl || seenUrls.has(doc.fileUrl)) return;
      seenUrls.add(doc.fileUrl);
      const cat: MemberPhotoDocumentItem['category'] =
        doc.category === 'NOMINEE'
          ? 'নমিনি'
          : doc.category === 'GUARANTOR'
          ? 'জামিনদার'
          : doc.category === 'MEMBER'
          ? 'সদস্য'
          : 'চুক্তি ও অন্যান্য';
      photoItems.push({
        id: doc.id || `extra-doc-${idx}`,
        label: doc.title || 'সংযুক্ত নথি / ছবি',
        category: cat,
        url: doc.fileUrl,
      });
    });
  }

  const uploadedPhotoCount = photoItems.filter((p) => Boolean(p.url)).length;

  // Official receipts (excluding pure savings deposits and reversed receipts)
  const activeReceipts = allReceipts.filter((r) => {
    if (r.memberId !== member.id) return false;
    const rNo = String(r.receiptNumber || '').trim();
    if (!rNo || /^RCP-.*-K\d+$/i.test(rNo)) return false;
    if (r.type === 'SAVINGS_DEPOSIT') return false;
    if (r.postedStatus === 'REVERSED') return false;
    if ((Number(r.amount) || 0) <= 0) return false;
    return true;
  });

  const officialInstallmentReceipts = activeReceipts
    .filter((r) => r.type === 'LOAN_INSTALLMENT' && !isDisbursementReceipt(r))
    .sort((a, b) => {
      const da = a.paymentDate || '';
      const db = b.paymentDate || '';
      if (da !== db) return db.localeCompare(da);
      return (b.installmentNumber || 0) - (a.installmentNumber || 0);
    });

  const disbursementAndFeeReceipts = activeReceipts
    .filter((r) => !(r.type === 'LOAN_INSTALLMENT' && !isDisbursementReceipt(r)))
    .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));

  return {
    member,
    memberLoans,
    disbursedLoans,
    activeLoans,
    completedLoans,
    pendingLoans,
    primaryLoan,
    primaryLoanTakenAmount,
    totalLoanTakenAmount,
    totalPayableAmount,
    totalProfitAmount,
    regularInstallmentAmount,
    paidInstallmentsCount,
    totalInstallmentsCount,
    remainingInstallmentsCount,
    installmentProgressPercent,
    remainingLoanTotal,
    remainingLoanPrincipal,
    overdueCount,
    overdueAmount,
    nextInstallmentDate,
    nextInstallmentAmount,
    totalInstallmentsPaid,
    totalFeesPaid,
    grandTotalDeposited,
    totalSavingsDeposits,
    totalSavingsWithdrawals,
    currentSavingsBalance,
    dpsBalance,
    admissionCleared,
    insuranceCleared,
    initialSavingsCleared,
    hasNominee,
    hasGuarantor,
    isEligibilityComplete,
    missingEligibilityReasons,
    isPending,
    pendingReasons,
    pendingLoanRequests,
    pendingPaymentRequests,
    isReadyForLoan,
    isReadyForNewLoan,
    readinessCode,
    readinessLabelBn,
    kycCompletionPercent,
    kycMissingItems,
    photoItems,
    uploadedPhotoCount,
    memberLoanRequests,
    memberPaymentRequests,
    officialInstallmentReceipts,
    disbursementAndFeeReceipts,
  };
}
